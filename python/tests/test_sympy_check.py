import json
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from sympy_check import handle, normalize  # noqa: E402

SCRIPT = Path(__file__).resolve().parent.parent / "sympy_check.py"


@pytest.mark.parametrize(
    "text,locale,expected",
    [
        ("9,81", "pl", "9.81"),
        ("9,81", None, "9.81"),
        ("12 345,6", "pl", "12345.6"),
        ("tg(x)", "pl", "tan(x)"),
        ("arctg x", "pl", "atan x"),
        ("ln(x)", "en", "log(x)"),
        ("2·3", "en", "2*3"),
        ("x²", "en", "x^2"),
        ("max(1,2)", "en", "max(1,2)"),
        ("max(1;2,5)", "en", "max(1,2.5)"),
    ],
)
def test_normalize(text, locale, expected):
    assert normalize(text, locale) == expected


@pytest.mark.parametrize("bad", ["__import__('os')", "x.__class__", "open('f')", "[1,2]", "lambda: 1", "'a'", "a{b}"])
def test_rejects_unsafe_input(bad):
    r = handle({"kind": "simplify", "expr": bad})
    assert r["ok"] is False


def test_open_is_a_symbol_not_a_builtin():
    # Without parentheses `open` is just a symbol; with a call it must not reach builtins.
    r = handle({"kind": "simplify", "expr": "open(1)"})
    assert r["ok"] is False or "open" in r["result"]


def test_numeric_decimal_comma_and_tolerance():
    r = handle({"kind": "numeric", "expr": "40,77", "expected": "20**2/9.81", "tolerance": 0.05, "locale": "pl"})
    assert r["ok"] and r["equal"] is True
    r = handle({"kind": "numeric", "expr": "40.9", "expected": "20^2/9,81", "tolerance": 0.05, "locale": "pl"})
    assert r["ok"] and r["equal"] is False


def test_numeric_default_relative_tolerance():
    assert handle({"kind": "numeric", "expr": "sqrt(2)", "expected": "1.41421356"})["equal"] is True
    assert handle({"kind": "numeric", "expr": "1.414", "expected": "sqrt(2)"})["equal"] is False


def test_numeric_value():
    r = handle({"kind": "numeric", "expr": "2*pi"})
    assert r["ok"] and abs(r["value"] - 6.283185307) < 1e-6


def test_numeric_with_symbols_fails():
    assert handle({"kind": "numeric", "expr": "x+1"})["ok"] is False


@pytest.mark.parametrize(
    "a,b,locale,equal",
    [
        ("2*sin(a)*cos(a)", "sin(2a)", "en", True),
        ("tg x", "sin(x)/cos(x)", "pl", True),
        ("v0^2*sin(2*alpha)/g", "2*v0^2*sin(alpha)*cos(alpha)/g", "en", True),
        ("x^2", "x^3", "en", False),
        ("(x+1)^2", "x^2+2x+1", "en", True),
        ("y = 2x", "2y = 4x", "en", True),
    ],
)
def test_equivalent(a, b, locale, equal):
    r = handle({"kind": "equivalent", "expr": a, "expected": b, "locale": locale})
    assert r["ok"], r
    assert r["equal"] is equal


def test_simplify():
    r = handle({"kind": "simplify", "expr": "sin(x)^2 + cos(x)^2"})
    assert r["ok"] and r["result"] == "1" and r["value"] == 1.0


def test_solve():
    r = handle({"kind": "solve", "expr": "x^2 = 4", "variable": "x"})
    assert r["ok"] and sorted(r["solutions"]) == ["-2", "2"]
    r = handle({"kind": "solve", "expr": "sin(2a) - 1", "variable": "a"})
    assert r["ok"] and "pi/4" in r["solutions"]


def test_solve_needs_variable_when_ambiguous():
    assert handle({"kind": "solve", "expr": "a*x + b"})["ok"] is False


def test_serve_mode_echoes_ids():
    proc = subprocess.run(
        [sys.executable, "-I", str(SCRIPT), "--serve"],
        input='{"id": 7, "kind": "numeric", "expr": "1+1", "expected": "2"}\nnot json\n',
        capture_output=True,
        text=True,
        timeout=60,
    )
    lines = [json.loads(line) for line in proc.stdout.strip().splitlines()]
    assert lines[0] == {**lines[0], "id": 7, "equal": True}
    assert lines[1]["ok"] is False


def test_unknown_name_call_is_implicit_multiplication():
    # Students write a(b+c) meaning a*(b+c); unknown names are symbols, not functions.
    r = handle({"kind": "simplify", "expr": "f(x) + f(x)"})
    assert r["ok"] and r["result"] == "2*f*x"


def test_special_functions():
    r = handle({"kind": "numeric", "expr": "2/pi*elliptic_k(sin(80*pi/360)^2)"})
    assert r["ok"] and abs(r["value"] - 1.1375) < 1e-3
