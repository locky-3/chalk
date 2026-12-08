#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { runCli } from "./cli.js";
import { SERVER_VERSION, createChalkServer } from "./server.js";

async function main(): Promise<void> {
  const code = runCli(process.argv.slice(2), SERVER_VERSION);
  if (code !== undefined) process.exit(code);
  const chalk = createChalkServer();
  await chalk.mcp.connect(new StdioServerTransport());
  // stdout is the MCP channel: log to stderr only.
  console.error("[chalk] MCP server ready on stdio");
  const shutdown = () => {
    void chalk.close().finally(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  process.stdin.on("end", shutdown);
}

main().catch((err: unknown) => {
  console.error("[chalk] fatal:", err);
  process.exit(1);
});
