import json
from pathlib import Path
import subprocess
import sys

import pytest


def trace(code, **options):
    result = subprocess.run(
        [sys.executable, "-I", str(Path(__file__).resolve().parents[1] / "tracer.py")],
        input=json.dumps({"code": code, **options}),
        text=True,
        capture_output=True,
        check=True,
        timeout=5,
    )
    return json.loads(result.stdout)


def test_loop_shape_and_lines():
    result = trace("total = 0\nfor i in range(3):\n    total += i\n")
    assert set(result) == {"version", "language", "code", "steps", "stdout", "truncated"}
    assert (result["version"], result["language"], result["truncated"]) == (1, "python", False)
    steps = result["steps"]
    assert [s["i"] for s in steps] == list(range(len(steps)))
    assert steps[0]["event"] == "call"
    assert [s["locals"]["total"] for s in steps if s["event"] == "line" and s["line"] == 3] == [0, 0, 1]
    assert steps[-1]["locals"]["total"] == 3
    assert steps[-1]["returnValue"] is None
    for step in steps:
        assert set(step) <= {"i", "event", "line", "frameId", "func", "locals", "ids", "stack", "stdout", "returnValue", "exception"}
        assert step["line"] >= 1
        assert step["frameId"] == step["stack"][-1]["frameId"]
        assert step["stack"][0]["parentFrameId"] is None


def test_recursion_frames_and_args():
    result = trace("def f(n, *extra, **options):\n    return n + f(n - 1) if n else 0\nf(3, 5, mode=True)\n")
    steps = result["steps"]
    calls = [s for s in steps if s["event"] == "call"]
    assert [s["frameId"] for s in calls] == list(range(5))
    assert calls[1]["stack"][-1]["args"] == {
        "n": 3, "extra": {"$tuple": [5]}, "options": {"$dict": [["mode", True]]},
    }
    assert [f["parentFrameId"] for f in calls[-1]["stack"]] == [None, 0, 1, 2, 3]
    assert [s["returnValue"] for s in steps if s["event"] == "return" and s["func"] == "f"] == [0, 1, 3, 6]


def test_uncaught_error_keeps_exception_step():
    result = trace("x = 1\n1 / 0")
    event = next(s for s in result["steps"] if s["event"] == "exception")
    assert event["exception"]["type"] == "ZeroDivisionError"
    assert event["line"] == result["error"]["line"] == 2


@pytest.mark.parametrize("limit, count", [(5, 5), (5000, 2000)])
def test_step_cap_stops_execution(limit, count):
    result = trace("for i in range(5000):\n    pass\nprint('finished')", maxSteps=limit)
    assert len(result["steps"]) == count
    assert result["truncated"]
    assert result["stdout"] == ""


def test_timeout():
    result = trace("while True: pass", timeoutMs=1)
    assert result["error"]["type"] == "TimeoutError"


@pytest.mark.parametrize("code", ["import os", "open('test.txt')", "x = (1).__class__", "getattr(1, '__class__')"])
def test_blocked_operations(code):
    result = trace(code)
    assert result["error"]["type"] == "SandboxViolation"
    assert result["error"]["line"] == 1


def test_input_stdout_deltas_and_byte_cap():
    result = trace("name = input('Name? ')\nprint(name)\nprint('ą' * 40000)\nprint('extra')", input="Ada\n")
    assert result["input"] == "Ada\n"
    assert result["truncated"]
    assert result["stdout"].startswith("Name? Ada\n")
    assert len(result["stdout"].encode("utf-8")) == 65536
    assert result["stdout"] == "".join(s.get("stdout", "") for s in result["steps"])


def test_encoding_and_container_identity():
    result = trace("""from collections import deque
class Node:
    __slots__ = ('left', 'value')
    def __init__(self):
        self.left = None
        self.value = 7
node = Node()
alias = node
edges = {1: [2]}
values = (float('inf'), {3, 1})
queue = deque([3])
loop = []
loop.append(loop)
big = list(range(201))
deep = [[[[[0]]]]]
""")
    final = result["steps"][-1]
    assert final["locals"]["node"] == {"$obj": "Node", "fields": {"left": None, "value": 7}}
    assert final["ids"]["node"] == final["ids"]["alias"]
    assert final["locals"]["edges"] == {"$dict": [[1, [2]]]}
    assert final["locals"]["values"] == {"$tuple": [{"$float": "inf"}, {"$set": [1, 3]}]}
    assert final["locals"]["queue"] == [3]
    assert "$trunc" in final["locals"]["loop"][0]
    assert "$trunc" in final["locals"]["deep"][0][0][0][0]
    assert "$trunc" in final["locals"]["big"]
