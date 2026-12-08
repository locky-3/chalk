import json
import subprocess
import sys
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "sympy_check.py"


def run(payload):
    out = subprocess.run(
        [sys.executable, "-I", str(SCRIPT)],
        input=json.dumps(payload),
        capture_output=True,
        text=True,
        timeout=30,
        check=True,
    )
    return json.loads(out.stdout)


def test_rejects_unknown_kind():
    result = run({"kind": "nope", "expr": "1"})
    assert result["ok"] is False
    assert "unknown kind" in result["error"]


def test_returns_json_object_for_valid_request():
    result = run({"kind": "numeric", "expr": "9,81", "expected": "9.81", "locale": "pl"})
    assert isinstance(result, dict)
    assert "ok" in result


def test_invalid_json_does_not_crash():
    out = subprocess.run([sys.executable, "-I", str(SCRIPT)], input="{", capture_output=True, text=True, timeout=30)
    assert out.returncode == 0
    assert json.loads(out.stdout)["ok"] is False
