# Chalk

**Turn any MCP-capable coding agent into a real teacher.**

Ask *"Explain why projectile range is maximal at 45°"*. Instead of a wall of text, your agent builds an
interactive lesson and Chalk opens it in your browser:

1. **Intuition first:** a story or a question, never a formula.
2. **Prediction:** you commit a guess before the simulation unlocks.
3. **Live simulation** with sliders, computed by tested engines (ODE integrators, Rapier physics, Mafs plots,
   real Python execution traces).
4. **Step-by-step derivation** where every formula highlights the matching part of the visual.
5. **Common misconceptions.**
6. **A check question** whose answer is verified by **SymPy**, never by the model.

English and Polish are first-class (*"Wytłumacz, dlaczego zasięg rzutu jest największy przy 45°"* gives a
Polish lesson with decimal commas, `tg`, and Polish labels; an EN/PL toggle switches everything).

> **[Demo GIF placeholder: `docs/demo.gif`]**: the projectile lesson from prediction to verified answer.

🇵🇱 [Przeczytaj po polsku](README.pl.md)

---

## Why

LLMs explain well but compute badly. Chalk splits the work: **the model plans and explains, deterministic
code computes and renders.** Physics and math are integrated or evaluated by tested engines, algorithms are
executed for real and traced, and answers are checked by SymPy. The model never invents numbers or traces.

Scope: any physics phenomenon, math concept or algorithm. There is no fixed catalog: a double pendulum is
just a new `ode` lesson the agent writes; no engine code is needed.

## Install

Requirements: **Node.js ≥ 20**, **Python ≥ 3.10 with SymPy** (`pip install sympy`; if you have
[uv](https://docs.astral.sh/uv/), Chalk uses `uv run --with sympy` automatically), and optionally Chromium
for `preview_visual` (`npx playwright-core install chromium-headless-shell`).

> ⚠️ `chalk-mcp` is not published to npm yet. Until it is, use [From source](#from-source) and replace
> `npx -y chalk-mcp` with `node /path/to/chalk/packages/mcp-server/bundle/cli.js`.

### Claude Code

```bash
claude mcp add chalk -- npx -y chalk-mcp
npx -y chalk-mcp install-skill claude            # copies the skill to .claude/skills/chalk/
# or for all projects:  npx -y chalk-mcp install-skill claude --global   (~/.claude/skills/chalk/)
```

### Codex

Add the server to `~/.codex/config.toml`:

```toml
[mcp_servers.chalk]
command = "npx"
args = ["-y", "chalk-mcp"]
```

or run `codex mcp add chalk -- npx -y chalk-mcp`. Then give Codex the teacher instructions, either as a
skill or as an AGENTS.md section:

```bash
npx -y chalk-mcp install-skill codex --global    # ~/.agents/skills/chalk/SKILL.md (Codex skills)
# or append the AGENTS.md section to your global instructions:
cat "$(npx -y chalk-mcp skill-path)/AGENTS.md" >> ~/.codex/AGENTS.md
```

### Cursor, Antigravity and other MCP clients

Register a stdio server with command `npx` and args `["-y", "chalk-mcp"]`, e.g. in `.cursor/mcp.json`:

```json
{ "mcpServers": { "chalk": { "command": "npx", "args": ["-y", "chalk-mcp"] } } }
```

Then add the rules from [`skills/chalk/AGENTS.md`](skills/chalk/AGENTS.md) to the client's rules or
instructions file.

### From source

```bash
git clone https://github.com/locky-3/chalk && cd chalk
pnpm install && pnpm build && pnpm bundle
claude mcp add chalk -- node "$PWD/packages/mcp-server/bundle/cli.js"
node packages/mcp-server/bundle/cli.js install-skill claude
```

## Use it

Just ask, in English or Polish:

- *"Explain why projectile range is maximal at 45°."*
- *"Simulate a double pendulum."* / *"Zasymuluj wahadło podwójne."*
- *"Show me what the derivative really is."* / *"Wytłumacz, czym jest całka oznaczona."*
- *"Pokaż jak działa ten kod:"* followed by your quicksort

The agent calls `list_templates`, writes the lesson, verifies every number with `verify_math` (and traces
code with `trace_code`), runs `validate_lesson`, and calls `show_lesson`, which opens
`http://127.0.0.1:4747/?lesson=…`. Interact, then go back to the chat: the agent reads what you did with
`get_student_activity` and adapts. A wrong prediction gets an explanation of that specific misconception.

### MCP tools

| Tool | What it does |
|---|---|
| `list_templates` | few-shot templates per visual kind (projectile, pendulum, springs, collisions, RC, waves, tangent, Riemann, unit circle, …) |
| `validate_lesson` | Zod schema + semantic checks (highlight ids exist, params in range, expressions parse, no orphan math, primary-locale text) |
| `preview_visual` | headless Chromium render → screenshot, console errors and reported metrics |
| `show_lesson` | validate, store, push to the viewer over WebSocket, open the browser; returns `url` and `lessonId` |
| `trace_code` | runs Python in a restricted sandbox (3 s, 2000 steps, whitelisted imports) and returns the real trace |
| `verify_math` | SymPy: `equivalent`, `solve`, `simplify`, `numeric`; accepts `9,81` and `9.81`, `tg` and `tan` |
| `get_student_activity` | predictions, slider changes, steps viewed and answers for a lesson |

Resources: `chalk://schema` (Lesson JSON Schema), `chalk://glossary` (EN↔PL terms), `chalk://examples/*`.

### Configuration

| Variable | Default | Meaning |
|---|---|---|
| `CHALK_PORT` | `4747` | viewer port (the next free port is used if it is taken) |
| `CHALK_NO_OPEN` | unset | `1` = never open a browser automatically |
| `CHALK_PYTHON` | auto | Python interpreter with SymPy |

The viewer server binds to `127.0.0.1` only and rejects requests for other host names.

## How it works

```
agent ──MCP/stdio──▶ chalk-mcp ──HTTP/WS (127.0.0.1)──▶ viewer (React, KaTeX, Mafs, three.js)
                       │  ├─ @chalk/schema   Zod lesson schema → JSON Schema
                       │  ├─ @chalk/sims     ode (RK4/RK45), world (Rapier), math, code sandbox
                       │  ├─ @chalk/algo     trace → arrays, pointers, trees, graphs, call stack
                       │  └─ @chalk/i18n     EN/PL UI, glossary, formatNumber, KaTeX macros
                       └─ python/  sympy_check.py (answers)   tracer.py (sys.settrace sandbox)
```

A lesson is JSON: `hook → prediction → visual → steps → misconceptions → check → summary`. Visual kinds,
from most to least deterministic: `ode` (declare state + derivatives as math expressions; the engine
integrates), `world` (rigid bodies, joints, friction via Rapier), `math` (functions, tangents, areas,
fields, 3D surfaces bound to sliders), `algorithm` (real execution trace), and `code` (escape hatch: p5.js /
three.js in a network-less, CSP-locked sandboxed iframe that must declare its equations and a sanity
metric). Expressions are parsed with a whitelisted mathjs grammar and never `eval`'d.

Full contracts: [`docs/CONTRACTS.md`](docs/CONTRACTS.md). Design decisions: [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Contributing

Contributions are welcome, especially templates, translations and new visual primitives.

```bash
pnpm install
pnpm build          # schema → i18n → sims/algo → mcp-server/viewer
pnpm test           # vitest in every package
pnpm typecheck
pnpm test:py        # pytest for python/ (via uv)
pnpm dev:viewer     # viewer dev server; the dev page lists every example in EN and PL
pnpm bundle && pnpm test:e2e   # bundle chalk-mcp; MCP Inspector + headless preview_visual e2e
```

- **Where things live:** see the ownership table in [`docs/CONTRACTS.md`](docs/CONTRACTS.md). The schema
  (`packages/schema`) is the single source of truth. Propose changes to it in
  [`docs/CONTRACT_REQUESTS.md`](docs/CONTRACT_REQUESTS.md).
- **Both languages:** every user-facing string goes through `@chalk/i18n` (`t()`), and every
  `LocalizedText` in templates and examples has both `en` and `pl`. Terms follow
  [`packages/i18n/glossary.json`](packages/i18n/glossary.json).
- **No invented numbers:** compute numbers in examples and templates with `python/sympy_check.py` or an
  engine test, and produce algorithm traces with `python/tracer.py`.
- **Tests:** new engines need tests against analytic solutions, and new templates need a test of their key claim.
- **Commits:** conventional commits (`feat(sims): …`, `fix(viewer): …`), with code and comments in English.
- **New template:** add it to `packages/sims/src/templates/`, export it from `templates/index.ts`, and make
  sure it passes Zod + semantic validation with zero warnings (a test checks this automatically).

## License

[MIT](LICENSE)
