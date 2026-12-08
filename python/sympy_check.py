#!/usr/bin/env python3
"""SymPy verification for Chalk (owner: LEAD).

Protocol: one JSON object on stdin (VerifyMathInput), one JSON object on stdout
(VerifyMathResult). See /packages/schema/src/tools.ts and /docs/CONTRACTS.md.

    {"kind": "numeric", "expr": "9,81*2", "expected": "19.62", "tolerance": 0.01, "locale": "pl"}
 -> {"ok": true, "equal": true, "value": 19.62, "result": "19.6200000000000"}

PHASE 0 STUB: only the I/O contract is implemented. Locale-aware parsing
(decimal commas, tg/ctg/arctg) and the four kinds land in Phase 2.
"""
from __future__ import annotations

import json
import sys
from typing import Any

KINDS = {"equivalent", "solve", "simplify", "numeric"}


def handle(request: dict[str, Any]) -> dict[str, Any]:
    kind = request.get("kind")
    if kind not in KINDS:
        return {"ok": False, "error": f"unknown kind {kind!r}; expected one of {sorted(KINDS)}"}
    if not isinstance(request.get("expr"), str) or not request["expr"].strip():
        return {"ok": False, "error": "expr must be a non-empty string"}
    return {"ok": False, "error": "sympy_check is a Phase 0 stub; implemented in Phase 2"}


def main() -> int:
    try:
        request = json.loads(sys.stdin.read() or "{}")
    except json.JSONDecodeError as exc:
        print(json.dumps({"ok": False, "error": f"invalid JSON: {exc}"}))
        return 0
    print(json.dumps(handle(request), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
