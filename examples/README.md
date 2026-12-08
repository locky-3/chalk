# Examples

Polished bilingual (EN + PL) lessons. Each file is a plain `Lesson` JSON. They are validated in the
`chalk-mcp` tests and the MCP Inspector e2e test, served as `chalk://examples/<name>`, and listed on the
viewer's dev page. Every number in them was checked with SymPy (`python/sympy_check.py`), and the
quicksort trace was produced by `python/tracer.py`, not written by hand.

| File | Subject | Visual | What the student discovers |
|---|---|---|---|
| `projectile-range-45.json` | physics | ode | the range peaks at 45° because of a trade-off between flight time and horizontal speed |
| `pendulum-period.json` | physics | ode | the period is amplitude-independent only for small swings (80° → ≈1.14 T₀) |
| `derivative-as-tangent.json` | math | math | secant slopes converge to the tangent slope; f′(a) = 0 at ±√2 |
| `integral-as-area.json` | math | math | Riemann sums converge to the area; left sums undershoot on rising curves |
| `quicksort.json` | cs | algorithm | partitioning puts the pivot in its final place; recursion on both sides |
