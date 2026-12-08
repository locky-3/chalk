import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "./cli.js";

describe("cli", () => {
  it("returns undefined without args (start server)", () => {
    expect(runCli([], "0.0.0")).toBeUndefined();
  });
  it("prints help and version", () => {
    let out = "";
    expect(runCli(["--help"], "1.2.3", (s) => (out += s))).toBe(0);
    expect(out).toContain("install-skill");
    out = "";
    runCli(["--version"], "1.2.3", (s) => (out += s));
    expect(out.trim()).toBe("1.2.3");
  });
  it("installs the skill into a directory", () => {
    const dir = join(mkdtempSync(join(tmpdir(), "chalk-")), "skill");
    expect(runCli(["install-skill", "codex", "--dir", dir], "0", () => undefined)).toBe(0);
    expect(readFileSync(join(dir, "SKILL.md"), "utf8")).toContain("name: chalk");
    expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toContain("Chalk");
  });
  it("rejects unknown targets", () => {
    expect(runCli(["install-skill", "emacs"], "0", () => undefined)).toBe(2);
  });
});
