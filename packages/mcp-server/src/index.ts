#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createChalkServer } from "./server.js";

async function main(): Promise<void> {
  const { mcp } = createChalkServer();
  await mcp.connect(new StdioServerTransport());
  // stdout is the MCP channel: log to stderr only.
  console.error("[chalk] MCP server ready on stdio");
}

main().catch((err: unknown) => {
  console.error("[chalk] fatal:", err);
  process.exit(1);
});
