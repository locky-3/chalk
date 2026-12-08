#!/usr/bin/env python3
"""SymPy verification for Chalk (owner: LEAD).

Protocol (see /packages/schema/src/tools.ts and /docs/CONTRACTS.md):

  one-shot:  one JSON VerifyMathInput on stdin  -> one JSON VerifyMathResult on stdout
  --serve:   JSON lines on stdin, one JSON line per request on stdout (persistent worker);
             each request may carry an "id" which is echoed back.

    {"kind": "numeric", "expr": "9,81*2", "expected": "19.62", "tolerance": 0.01, "locale": "pl"}
 -> {"ok": true, "equal": true, "value": 19.62, "result": "19.6200000000000", "latex": "19.62"}

Input is untrusted (it can come from a student). It is checked against a character and identifier
whitelist and parsed with an empty __builtins__; unknown identifiers become SymPy symbols.

Accepted notations: decimal comma (`9,81`) and decimal point, thin-space thousands, `^` for powers,
Unicode `−·×÷²³π√`, Polish function names (`tg`, `ctg`, `arctg`, `arcctg`, `ln`), equations `a = b`.
Commas are decimal separators when the locale is `pl`, when `;` is used as the list separator,
or when the expression has no parentheses (a bare number typed as `40,77`).
"""
from __future__ import annotations

import json
import math
import random
import re
import sys
from typing import Any

import sympy as sp
from sympy.parsing.sympy_parser import (
    convert_xor,
    function_exponentiation,
    implicit_application,
    implicit_multiplication,
    parse_expr,
    standard_transformations,
)

KINDS = {"equivalent", "solve", "simplify", "numeric"}
MAX_LEN = 2000

FUNCTIONS: dict[str, Any] = {
    "sin": sp.sin, "cos": sp.cos, "tan": sp.tan, "cot": sp.cot, "sec": sp.sec, "csc": sp.csc,
    "asin": sp.asin, "acos": sp.acos, "atan": sp.atan, "acot": sp.acot, "atan2": sp.atan2,
    "sinh": sp.sinh, "cosh": sp.cosh, "tanh": sp.tanh, "asinh": sp.asinh, "acosh": sp.acosh, "atanh": sp.atanh,
    "exp": sp.exp, "log": sp.log, "sqrt": sp.sqrt, "cbrt": sp.cbrt, "root": sp.root, "abs": sp.Abs, "Abs": sp.Abs,
    "sign": sp.sign, "floor": sp.floor, "ceiling": sp.ceiling, "factorial": sp.factorial, "binomial": sp.binomial,
    "Min": sp.Min, "Max": sp.Max, "min": sp.Min, "max": sp.Max, "Rational": sp.Rational, "Integer": sp.Integer,
    "Float": sp.Float, "Symbol": sp.Symbol, "diff": sp.diff, "integrate": sp.integrate, "limit": sp.limit,
    "Derivative": sp.Derivative, "Integral": sp.Integral, "oo": sp.oo, "pi": sp.pi, "E": sp.E, "I": sp.I,
    "gamma": sp.gamma, "erf": sp.erf, "elliptic_k": sp.elliptic_k, "elliptic_e": sp.elliptic_e, "Sum": sp.Sum,
    "summation": sp.summation, "N": sp.N,
}

# Aliases applied to identifiers before parsing (Polish and common alternatives).
ALIASES = {
    "tg": "tan", "ctg": "cot", "cotg": "cot", "arctg": "atan", "arcctg": "acot", "arctan": "atan",
    "arcsin": "asin", "arccos": "acos", "arccot": "acot", "ln": "log", "e": "E", "inf": "oo",
    "cosec": "csc", "sh": "sinh", "ch": "cosh", "th": "tanh",
}

SAFE_CHARS = re.compile(r"^[A-Za-z0-9_+\-*/^().,;=<>!\s]*$")
IDENT = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
# No split_symbols: multi-letter names like `v0`, `range`, `alpha` stay single symbols.
TRANSFORMS = standard_transformations + (convert_xor, implicit_multiplication, implicit_application, function_exponentiation)


class InputError(ValueError):
    pass


def normalize(text: str, locale: str | None) -> str:
    """Turn a human/locale-specific expression into canonical SymPy syntax."""
    s = text.strip()
    if len(s) > MAX_LEN:
        raise InputError(f"expression longer than {MAX_LEN} characters")
    s = (
        s.replace("−", "-").replace("·", "*").replace("⋅", "*").replace("×", "*")
        .replace("÷", "/").replace("²", "^2").replace("³", "^3").replace("π", "pi")
        .replace("√(", "sqrt(").replace("≤", "<=").replace("≥", ">=").replace(":", "/")
    )
    # Thousands separators: thin/no-break spaces between digit groups.
    s = re.sub(r"(?<=\d)[    ](?=\d{3}(?!\d))", "", s)
    decimal_comma = locale == "pl" or ";" in s or "(" not in s
    if decimal_comma:
        s = re.sub(r"(?<=\d),(?=\d)", ".", s)
        s = s.replace(";", ",")
    if not SAFE_CHARS.match(s):
        bad = sorted({c for c in s if not SAFE_CHARS.match(c)})
        raise InputError(f"unsupported character(s): {' '.join(bad)}")

    def alias(m: re.Match[str]) -> str:
        word = m.group(0)
        if word.startswith("_") or "__" in word:
            raise InputError(f"identifier not allowed: {word}")
        if len(word) > 24:
            raise InputError(f"identifier too long: {word[:24]}…")
        return ALIASES.get(word, word)

    return IDENT.sub(alias, s)


def _split_equation(s: str) -> tuple[str, str] | None:
    parts = re.split(r"(?<![<>=!])=(?!=)", s)
    if len(parts) == 1:
        return None
    if len(parts) != 2:
        raise InputError("an equation may contain only one '='")
    return parts[0], parts[1]


def parse(text: str, locale: str | None) -> sp.Expr | sp.Equality:
    s = normalize(text, locale)
    if not s:
        raise InputError("empty expression")
    eq = _split_equation(s)
    if eq:
        return sp.Eq(_parse_one(eq[0]), _parse_one(eq[1]))
    return _parse_one(s)


def _parse_one(s: str) -> sp.Expr:
    global_dict: dict[str, Any] = {"__builtins__": {}}
    global_dict.update(FUNCTIONS)
    # `Function` lets auto_symbol turn unknown calls like f(x) into undefined SymPy functions.
    global_dict.update({"Integer": sp.Integer, "Float": sp.Float, "Rational": sp.Rational, "Symbol": sp.Symbol, "Function": sp.Function})
    try:
        expr = parse_expr(s, local_dict={}, global_dict=global_dict, transformations=TRANSFORMS, evaluate=True)
    except Exception as exc:  # noqa: BLE001 - surface any parse failure as a message
        raise InputError(f"cannot parse {s!r}: {type(exc).__name__}: {exc}") from None
    if not isinstance(expr, (sp.Basic, int, float)):
        raise InputError(f"{s!r} is not a math expression")
    return sp.sympify(expr)


def as_zero_form(e: sp.Basic) -> sp.Expr:
    return e.lhs - e.rhs if isinstance(e, sp.Equality) else e  # type: ignore[union-attr]


def to_float(e: sp.Basic) -> float | None:
    try:
        v = complex(sp.N(e, 30))
    except (TypeError, ValueError):
        return None
    if abs(v.imag) > 1e-12 * max(1.0, abs(v.real)):
        return None
    return float(v.real)


def numerically_equal(a: sp.Expr, b: sp.Expr, samples: int = 6) -> bool | None:
    """Compare at random points; None when no point could be evaluated."""
    symbols = sorted((a.free_symbols | b.free_symbols), key=str)
    rng = random.Random(1234)
    checked = 0
    for _ in range(samples * 3):
        point = {s: sp.Float(rng.uniform(0.31, 2.71)) for s in symbols}
        va, vb = to_float(a.subs(point)), to_float(b.subs(point))
        if va is None or vb is None or not (math.isfinite(va) and math.isfinite(vb)):
            continue
        if not math.isclose(va, vb, rel_tol=1e-9, abs_tol=1e-12):
            return False
        checked += 1
        if checked >= samples:
            break
    return True if checked else None


def result_fields(e: sp.Basic) -> dict[str, Any]:
    out: dict[str, Any] = {"result": sp.sstr(e), "latex": sp.latex(e)}
    if not getattr(e, "free_symbols", None) and not isinstance(e, sp.Equality):
        v = to_float(e)
        if v is not None and math.isfinite(v):
            out["value"] = v
    return out


def handle(req: dict[str, Any]) -> dict[str, Any]:
    kind = req.get("kind")
    if kind not in KINDS:
        return {"ok": False, "error": f"unknown kind {kind!r}; expected one of {sorted(KINDS)}"}
    expr_text = req.get("expr")
    if not isinstance(expr_text, str) or not expr_text.strip():
        return {"ok": False, "error": "expr must be a non-empty string"}
    locale = req.get("locale")
    expected_text = req.get("expected")
    try:
        expr = parse(expr_text, locale)
        expected = parse(expected_text, locale) if isinstance(expected_text, str) and expected_text.strip() else None

        if kind == "simplify":
            simplified = sp.simplify(expr)
            return {"ok": True, **result_fields(simplified)}

        if kind == "numeric":
            value = to_float(expr)
            if value is None:
                free = sorted(map(str, getattr(expr, "free_symbols", set())))
                return {"ok": False, "error": f"not a real number (free symbols: {', '.join(free) or 'none'})"}
            out: dict[str, Any] = {"ok": True, "value": value, "result": sp.sstr(sp.N(expr, 15)), "latex": sp.latex(sp.N(expr, 6))}
            if expected is not None:
                target = to_float(expected)
                if target is None:
                    return {"ok": False, "error": "expected is not a real number"}
                tol = req.get("tolerance")
                if isinstance(tol, (int, float)):
                    out["equal"] = abs(value - target) <= float(tol) + 1e-12
                else:
                    out["equal"] = math.isclose(value, target, rel_tol=1e-6, abs_tol=1e-12)
            return out

        if kind == "equivalent":
            if expected is None:
                return {"ok": False, "error": "equivalent needs `expected`"}
            a, b = as_zero_form(expr), as_zero_form(expected)
            if isinstance(expr, sp.Equality) != isinstance(expected, sp.Equality):
                return {"ok": True, "equal": False, "result": "one side is an equation and the other is not"}
            if isinstance(expr, sp.Equality):
                # Equations are equivalent if one zero-form is a non-zero constant multiple of the other.
                ratio = sp.simplify(a / b) if b != 0 else None
                equal = bool(ratio is not None and ratio.free_symbols == set() and ratio != 0)
                return {"ok": True, "equal": equal, **result_fields(sp.simplify(a))}
            diff = sp.simplify(a - b)
            if diff == 0:
                equal: bool | None = True
            elif diff.free_symbols:
                equal = numerically_equal(a, b)
            else:
                v = to_float(diff)
                equal = v is not None and abs(v) < 1e-12
            if equal is None:
                return {"ok": False, "error": "could not decide equivalence (expressions not evaluable)"}
            return {"ok": True, "equal": bool(equal), **result_fields(sp.simplify(a))}

        # solve
        target = as_zero_form(expr)
        var_name = req.get("variable")
        if isinstance(var_name, str) and var_name.strip():
            var = sp.Symbol(normalize(var_name, locale))
        else:
            free = sorted(target.free_symbols, key=str)
            if len(free) != 1:
                return {"ok": False, "error": f"specify `variable` (free symbols: {', '.join(map(str, free)) or 'none'})"}
            var = free[0]
        solutions = sp.solve(target, var, dict=False)
        sols = [sp.simplify(s) for s in (solutions if isinstance(solutions, list) else [solutions])]
        out = {
            "ok": True,
            "solutions": [sp.sstr(s) for s in sols],
            "result": sp.sstr(sols),
            "latex": ", ".join(f"{sp.latex(var)} = {sp.latex(s)}" for s in sols),
        }
        if expected is not None:
            exp_vals = expected.args if isinstance(expected, sp.Tuple) else [expected]
            out["equal"] = len(exp_vals) == len(sols) and all(
                any(sp.simplify(e - s) == 0 for s in sols) for e in exp_vals
            )
        return out
    except InputError as exc:
        return {"ok": False, "error": str(exc)}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}


def _respond(req: Any) -> dict[str, Any]:
    if not isinstance(req, dict):
        return {"ok": False, "error": "request must be a JSON object"}
    rid = req.pop("id", None)
    out = handle(req)
    if rid is not None:
        out["id"] = rid
    return out


def main(argv: list[str]) -> int:
    if "--serve" in argv:
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            try:
                out = _respond(json.loads(line))
            except json.JSONDecodeError as exc:
                out = {"ok": False, "error": f"invalid JSON: {exc}"}
            sys.stdout.write(json.dumps(out, ensure_ascii=False) + "\n")
            sys.stdout.flush()
        return 0
    try:
        req = json.loads(sys.stdin.read() or "{}")
    except json.JSONDecodeError as exc:
        print(json.dumps({"ok": False, "error": f"invalid JSON: {exc}"}))
        return 0
    print(json.dumps(_respond(req), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
