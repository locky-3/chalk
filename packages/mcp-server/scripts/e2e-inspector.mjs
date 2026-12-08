// End-to-end test through the official MCP Inspector CLI against the bundled server (bundle/cli.js).
// Run after `pnpm build && pnpm --filter chalk-mcp bundle`:  node scripts/e2e-inspector.mjs
import { execFile } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import assert from "node:assert/strict";

const run = promisify(execFile);
const pkgDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const inspector = join(pkgDir, "node_modules/.bin/mcp-inspector");
const server = ["node", join(pkgDir, "bundle/cli.js")];
const env = { ...process.env, CHALK_NO_OPEN: "1", CHALK_PORT: "0" };

async function inspect(args) {
  const { stdout } = await run(inspector, ["--cli", ...server, ...args], { env, maxBuffer: 64 * 1024 * 1024, timeout: 120_000 });
  return JSON.parse(stdout);
}

function toolJson(result) {
  const text = result.content?.find((c) => c.type === "text")?.text;
  return JSON.parse(text);
}

const results = [];
async function step(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push(`ok   ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    results.push(`FAIL ${name}: ${e.message}`);
    process.exitCode = 1;
  }
}

await step("tools/list exposes all 7 tools", async () => {
  const { tools } = await inspect(["--method", "tools/list"]);
  assert.deepEqual(
    tools.map((t) => t.name).sort(),
    ["get_student_activity", "list_templates", "preview_visual", "show_lesson", "trace_code", "validate_lesson", "verify_math"],
  );
});

await step("resources/list includes schema, glossary, examples", async () => {
  const { resources } = await inspect(["--method", "resources/list"]);
  const uris = resources.map((r) => r.uri);
  assert.ok(uris.includes("chalk://schema") && uris.includes("chalk://glossary"));
  assert.ok(uris.some((u) => u.startsWith("chalk://examples/")));
});

await step("list_templates returns templates", async () => {
  const list = toolJson(await inspect(["--method", "tools/call", "--tool-name", "list_templates"]));
  assert.ok(list.length >= 1 && list.some((t) => t.id === "projectile"));
});

const examplesDir = join(pkgDir, "examples");
for (const file of readdirSync(examplesDir).filter((f) => f.endsWith(".json"))) {
  await step(`validate_lesson ${file}`, async () => {
    const lesson = readFileSync(join(examplesDir, file), "utf8");
    const r = toolJson(await inspect(["--method", "tools/call", "--tool-name", "validate_lesson", "--tool-arg", `lesson=${lesson}`]));
    assert.equal(r.ok, true, JSON.stringify(r.issues?.filter((i) => i.severity === "error")));
  });
}

await step("verify_math numeric with Polish decimal comma", async () => {
  const r = toolJson(
    await inspect(["--method", "tools/call", "--tool-name", "verify_math", "--tool-arg", "kind=numeric", "--tool-arg", "expr=40,77", "--tool-arg", "expected=20^2/9.81", "--tool-arg", "tolerance=0.01", "--tool-arg", "locale=pl"]),
  );
  assert.equal(r.equal, true);
});

await step("show_lesson returns a viewer URL", async () => {
  const lesson = readFileSync(join(examplesDir, "projectile-range-45.json"), "utf8");
  const r = toolJson(await inspect(["--method", "tools/call", "--tool-name", "show_lesson", "--tool-arg", `lesson=${lesson}`]));
  assert.equal(r.ok, true);
  assert.match(r.url, /^http:\/\/127\.0\.0\.1:\d+\/\?lesson=projectile-range-45$/);
});

console.log(results.join("\n"));
