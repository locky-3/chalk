import { cpSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { findAssetDir } from "./paths.js";

export const HELP = `chalk-mcp — MCP server that turns coding agents into teachers

Usage:
  chalk-mcp                         start the MCP server on stdio (what your agent runs)
  chalk-mcp install-skill [target] [--global] [--dir <path>]
                                    copy the Chalk teacher skill into place
      target: claude (default) -> .claude/skills/chalk/      (--global: ~/.claude/skills/chalk/)
              codex | agents   -> .agents/skills/chalk/      (--global: ~/.agents/skills/chalk/)
  chalk-mcp skill-path              print where the bundled skill files are
  chalk-mcp --version | --help

Environment:
  CHALK_PORT=4747       viewer port (next free port is used if taken)
  CHALK_NO_OPEN=1       never open a browser automatically
  CHALK_PYTHON=python3  Python with SymPy (otherwise python3/python, then \`uv run --with sympy\`)
`;

export function findSkillDir(): string | undefined {
  return findAssetDir({ env: "CHALK_SKILL_DIR", monorepo: "../../../skills/chalk", packaged: "skill", marker: "SKILL.md" });
}

/** Handle CLI subcommands. Returns an exit code, or undefined to start the MCP server. */
export function runCli(argv: string[], version: string, out: (s: string) => void = (s) => process.stderr.write(s)): number | undefined {
  const [cmd, ...rest] = argv;
  if (cmd === undefined) return undefined;
  if (cmd === "--help" || cmd === "-h" || cmd === "help") {
    out(HELP);
    return 0;
  }
  if (cmd === "--version" || cmd === "-v") {
    out(`${version}\n`);
    return 0;
  }
  const skill = findSkillDir();
  if (cmd === "skill-path") {
    if (!skill) {
      out("skill files not found\n");
      return 1;
    }
    out(`${skill}\n`);
    return 0;
  }
  if (cmd === "install-skill") {
    if (!skill) {
      out("skill files not found in this chalk-mcp installation\n");
      return 1;
    }
    const global = rest.includes("--global");
    const dirFlag = rest.indexOf("--dir");
    const target = rest.find((a, i) => !a.startsWith("--") && rest[i - 1] !== "--dir") ?? "claude";
    if (!["claude", "codex", "agents"].includes(target)) {
      out(`unknown target "${target}" (use claude, codex or agents)\n`);
      return 2;
    }
    const base = global ? homedir() : process.cwd();
    const dest =
      dirFlag >= 0 && rest[dirFlag + 1]
        ? resolve(rest[dirFlag + 1]!)
        : join(base, target === "claude" ? ".claude" : ".agents", "skills", "chalk");
    mkdirSync(dest, { recursive: true });
    cpSync(join(skill, "SKILL.md"), join(dest, "SKILL.md"));
    if (existsSync(join(skill, "FULL_LESSONS.md"))) cpSync(join(skill, "FULL_LESSONS.md"), join(dest, "FULL_LESSONS.md"));
    if (existsSync(join(skill, "AGENTS.md")) && target !== "claude") cpSync(join(skill, "AGENTS.md"), join(dest, "AGENTS.md"));
    out(`Installed the Chalk skill to ${dest}\n`);
    if (target !== "claude") out(`Tip: for AGENTS.md-based setups, append ${join(dest, "AGENTS.md")} to ~/.codex/AGENTS.md\n`);
    return 0;
  }
  out(`unknown command "${cmd}"\n\n${HELP}`);
  return 2;
}
