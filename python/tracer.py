"""Run a Chalk Python example and emit its bounded execution trace."""

import ast
import builtins
from collections import deque
import inspect
import io
import itertools
import json
import math
import signal
import sys
import time
import types


FILENAME = "<chalk>"
MAX_STEPS = 2000
TIMEOUT_MS = 3000
MAX_STDOUT = 64 * 1024
MAX_ITEMS = 200
MAX_DEPTH = 4
IMPORTS = {"math", "collections", "heapq", "itertools", "functools"}
BLOCKED_NAMES = {
    "__builtins__", "__import__", "open", "exec", "eval", "compile",
    "globals", "locals", "vars", "breakpoint", "help", "exit", "quit",
}
SAFE_BUILTINS = """
__build_class__ abs all any ascii bin bool bytearray bytes callable chr classmethod
complex dict divmod enumerate filter float format frozenset hash hex int isinstance
issubclass iter len list map max min next object oct ord pow property range repr
reversed round set slice sorted staticmethod str sum super tuple type zip
ArithmeticError AssertionError AttributeError EOFError Exception IndexError KeyError
LookupError NameError OverflowError RuntimeError StopIteration TypeError ValueError
ZeroDivisionError
""".split()


class SandboxViolation(Exception):
    def __init__(self, message, line=None):
        super().__init__(message)
        self.lineno = line


class TraceLimit(BaseException):
    pass


class Deadline(BaseException):
    pass


def guard_source(tree):
    for node in ast.walk(tree):
        if isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            raise SandboxViolation(f"Attribute {node.attr} is restricted", node.lineno)
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load) and node.id in BLOCKED_NAMES:
            raise SandboxViolation(f"Name {node.id} is restricted", node.lineno)
        names = []
        if isinstance(node, ast.Import):
            names = [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom):
            names = [node.module] if not node.level else [None]
            if any(alias.name.startswith("__") for alias in node.names):
                raise SandboxViolation("Dunder imports are restricted", node.lineno)
        for name in names:
            if name not in IMPORTS:
                raise SandboxViolation(f"Import {name!r} is restricted", node.lineno)


def guarded_import(name, globals=None, locals=None, fromlist=(), level=0):
    if level or name not in IMPORTS or any(attr.startswith("__") for attr in fromlist or ()):
        raise SandboxViolation(f"Import {name!r} is restricted")
    return builtins.__import__(name, globals, locals, fromlist, level)


def guarded_getattr(obj, name, *default):
    if isinstance(name, str) and name.startswith("__"):
        raise SandboxViolation(f"Attribute {name} is restricted")
    return getattr(obj, name, *default)


class CapturedOutput(io.StringIO):
    def __init__(self):
        super().__init__()
        self.remaining = MAX_STDOUT
        self.truncated = False
        self.previous = 0

    def write(self, text):
        prefix = text[: self.remaining + 1].encode("utf-8", errors="replace")
        if len(prefix) > self.remaining:
            prefix = prefix[: self.remaining].decode("utf-8", errors="ignore").encode("utf-8")
            self.truncated = True
        self.remaining -= len(prefix)
        super().write(prefix.decode("utf-8"))
        if self.truncated:
            self.remaining = 0
        return len(text)

    def print(self, *values, sep=" ", end="\n", flush=False):
        builtins.print(*values, sep=sep, end=end, flush=flush, file=self)

    def delta(self):
        end = self.tell()
        self.seek(self.previous)
        text = self.read()
        self.previous = end
        return text


def class_fields(value):
    """Inspect stored values without invoking user properties or repr methods."""
    fields = {}
    cls = type(value)
    for base in type.__getattribute__(cls, "__mro__"):
        members = type.__getattribute__(base, "__dict__")
        dictionary = members.get("__dict__")
        if type(dictionary) is types.GetSetDescriptorType:
            fields.update(itertools.islice(
                dictionary.__get__(value, cls).items(), MAX_ITEMS + 1
            ))
        for name, descriptor in members.items():
            if type(descriptor) is types.MemberDescriptorType and not name.startswith("__"):
                try:
                    fields.setdefault(name, descriptor.__get__(value, cls))
                except AttributeError:
                    pass
            if len(fields) > MAX_ITEMS:
                return fields
    return fields


def type_name(value):
    return type.__getattribute__(type(value), "__name__")


def visible(name, value):
    return not name.startswith("__") and not isinstance(value, (types.ModuleType, types.BuiltinFunctionType))


class Snapshot:
    def __init__(self):
        self.remaining = 4000

    def encode(self, value, depth=0, ancestors=frozenset()):
        self.remaining -= 1
        kind = type(value)
        if kind in (type(None), bool):
            return value
        if kind is str:
            return value if len(value) <= MAX_ITEMS else {"$trunc": repr(value[:MAX_ITEMS])}
        if kind is int:
            return value if value.bit_length() <= 1023 else {"$trunc": "<large int>"}
        if kind is float:
            return value if math.isfinite(value) else {"$float": str(value)}

        name = type_name(value)
        if depth >= MAX_DEPTH or self.remaining < 0 or id(value) in ancestors:
            return {"$trunc": f"<{name}>"}
        path = ancestors | {id(value)}

        def encode_item(item):
            return self.encode(item, depth + 1, path)

        if kind in (list, tuple, dict, set, frozenset, deque):
            if len(value) > MAX_ITEMS:
                return {"$trunc": f"<{name} with {len(value)} items>"}
            if kind is dict:
                return {"$dict": [[encode_item(k), encode_item(v)] for k, v in value.items()]}
            if kind in (set, frozenset):
                items = [encode_item(item) for item in value]
                try:
                    return {"$set": sorted(items)}
                except TypeError:
                    return {"$set": sorted(items, key=json.dumps)}
            items = [encode_item(item) for item in value]
            return {"$tuple": items} if kind is tuple else items

        if kind is types.FunctionType:
            return {"$repr": f"<function {value.__qualname__}>"}
        if type.__getattribute__(kind, "__module__") == "__chalk__":
            fields = class_fields(value)
            if len(fields) > MAX_ITEMS:
                return {"$trunc": f"<{name} with more than {MAX_ITEMS} fields>"}
            return {"$obj": name, "fields": {
                k: encode_item(v) for k, v in fields.items() if isinstance(k, str) and visible(k, v)
            }}
        return {"$repr": f"<{name}>"} if kind is not range else {"$repr": repr(value)}


def error_info(error):
    # Avoid calling user-defined formatting while recording an exception.
    if isinstance(error, SyntaxError):
        return {"type": type_name(error), "message": error.msg[:1000]}
    args = BaseException.args.__get__(error)
    message = args[0][:1000] if args and type(args[0]) is str else ""
    return {"type": type_name(error), "message": message}


def argument_names(code):
    count = code.co_argcount + code.co_kwonlyargcount
    count += bool(code.co_flags & inspect.CO_VARARGS) + bool(code.co_flags & inspect.CO_VARKEYWORDS)
    return code.co_varnames[:count]


def run_trace(request):
    code = request["code"]
    trace = {
        "version": 1, "language": "python", "code": code,
        "steps": [], "truncated": False, "stdout": "",
    }
    if "input" in request:
        trace["input"] = request["input"]
    stdin = io.StringIO(request.get("input", ""), newline=None)
    output = CapturedOutput()

    def read_input(prompt=""):
        output.print(prompt, end="")
        line = stdin.readline()
        if not line:
            raise EOFError("EOF when reading a line")
        return line.removesuffix("\n")

    env = {name: getattr(builtins, name) for name in SAFE_BUILTINS}
    env.update(__import__=guarded_import, getattr=guarded_getattr, print=output.print, input=read_input)
    max_steps = min(request.get("maxSteps", MAX_STEPS), MAX_STEPS)
    timeout = min(request.get("timeoutMs", TIMEOUT_MS), TIMEOUT_MS) / 1000
    steps = trace["steps"]
    active = {}
    call_ids = itertools.count()
    stop_line = None
    deadline = time.monotonic() + timeout

    def timed_out(*_):
        raise Deadline()

    def on_event(frame, event, arg):
        nonlocal stop_line
        if frame.f_code.co_filename != FILENAME:
            return None
        if time.monotonic() >= deadline:
            stop_line = max(1, frame.f_lineno)
            raise Deadline()
        if len(steps) >= max_steps:
            trace["truncated"] = True
            raise TraceLimit()
        stack_frames = []
        parent = frame.f_back
        while parent is not None:
            if parent in active:
                stack_frames.append((parent, active[parent]))
            parent = parent.f_back
        stack = [
            {**info, "line": max(1, ancestor.f_lineno)}
            for ancestor, info in reversed(stack_frames)
        ]
        snapshot = Snapshot()
        first = event == "call"
        if first:
            active[frame] = {
                "frameId": next(call_ids),
                "parentFrameId": stack[-1]["frameId"] if stack else None,
                "func": frame.f_code.co_name,
            }
        info = active[frame]
        local_values = frame.f_locals
        current = {**info, "line": max(1, frame.f_lineno)}
        if first:
            current["args"] = {name: snapshot.encode(local_values[name])
                               for name in argument_names(frame.f_code)}
        stack.append(current)
        values = {k: v for k, v in local_values.items() if visible(k, v)}
        locals_ = {k: snapshot.encode(v) for k, v in values.items()}
        step = {
            "i": len(steps), "event": event, "line": current["line"],
            "frameId": info["frameId"], "func": info["func"],
            "stack": stack, "locals": locals_,
        }
        ids = {
            k: id(v) % (2**31) for k, v in values.items()
            if type(v) in (list, tuple, dict, set, frozenset, deque)
            or type.__getattribute__(type(v), "__module__") == "__chalk__"
        }
        if ids:
            step["ids"] = ids
        delta = output.delta()
        if delta:
            step["stdout"] = delta
        if event == "return":
            step["returnValue"] = snapshot.encode(arg)
            del active[frame]
        if event == "exception":
            step["exception"] = error_info(arg[1])
        steps.append(step)
        return on_event

    try:
        tree = ast.parse(code, filename=FILENAME)
        guard_source(tree)
        program = compile(tree, FILENAME, "exec", dont_inherit=True)
        has_timer = hasattr(signal, "setitimer")
        if has_timer:
            signal.signal(signal.SIGALRM, timed_out)
            signal.setitimer(signal.ITIMER_REAL, max(0.000001, deadline - time.monotonic()))
        try:
            sys.settrace(on_event)
            exec(program, {"__builtins__": env, "__name__": "__chalk__"})
        finally:
            sys.settrace(None)
            if has_timer:
                signal.setitimer(signal.ITIMER_REAL, 0)
    except TraceLimit:
        pass
    except BaseException as error:
        if isinstance(error, Deadline):
            trace["error"] = {"type": "TimeoutError", "message": "Trace execution timed out"}
        else:
            trace["error"] = error_info(error)
        line = stop_line
        if isinstance(error, (SandboxViolation, SyntaxError)):
            line = error.lineno
        tb = error.__traceback__
        while tb:
            if tb.tb_frame.f_code.co_filename == FILENAME:
                line = tb.tb_lineno
            tb = tb.tb_next
        if line is not None:
            trace["error"]["line"] = line

    delta = output.delta()
    if steps and delta:
        steps[-1]["stdout"] = steps[-1].get("stdout", "") + delta
    trace["stdout"] = output.getvalue()
    trace["truncated"] |= output.truncated
    return trace


if __name__ == "__main__":
    json.dump(run_trace(json.load(sys.stdin)), sys.stdout, allow_nan=False, separators=(",", ":"))
