#!/usr/bin/env node
// Browser end-to-end: drive preview_visual over stdio MCP against the bundled CLI for every
// example in EN and PL. Skips (exit 0) when Chromium is unavailable unless CHALK_E2E_PREVIEW=required.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..");
const examplesDir = join(pkg, "../../examples");
const outDir = process.env.CHALK_E2E_OUT;
if (outDir) mkdirSync(outDir, { recursive: true });

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [join(pkg, "bundle/cli.js")],
  env: { ...process.env, CHALK_NO_OPEN: "1", CHALK_PORT: "0" },
  stderr: "ignore",
});
const client = new Client({ name: "chalk-e2e-preview", version: "0.0.0" });
await client.connect(transport);

let failed = 0;
const files = readdirSync(examplesDir).filter((f) => f.endsWith(".json")).sort();
for (const file of files) {
  const base = JSON.parse(readFileSync(join(examplesDir, file), "utf8"));
  for (const locale of ["en", "pl"]) {
    const lesson = { ...base, locale };
    const t0 = Date.now();
    const res = await client.callTool({ name: "preview_visual", arguments: { lesson } });
    const json = res.content.find((c) => c.type === "text");
    const data = json ? JSON.parse(json.text) : {};
    const img = res.content.find((c) => c.type === "image");
    if (data.error && /playwright|Chromium/i.test(data.error) && process.env.CHALK_E2E_PREVIEW !== "required") {
      console.log(`skip preview e2e: ${data.error}`);
      await client.close();
      process.exit(0);
    }
    const errors = [...(data.consoleErrors ?? []), ...(data.pageErrors ?? [])];
    const ok = !res.isError && data.ok && data.ready && img && errors.length === 0;
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} preview_visual ${file} [${locale}] (${Date.now() - t0} ms)${ok ? "" : " " + JSON.stringify({ ...data, screenshot: undefined })}`);
    if (outDir && img) writeFileSync(join(outDir, `${file.replace(/\.json$/, "")}-${locale}.png`), Buffer.from(img.data, "base64"));
  }
}
await client.close();
if (failed) {
  console.error(`${failed} preview check(s) failed`);
  process.exit(1);
}
