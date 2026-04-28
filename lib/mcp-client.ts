/**
 * Singleton Mapbox MCP client.
 *
 * The Mapbox MCP server (@mapbox/mapbox-mcp-server) runs as a child process
 * over stdio. We keep a single long-lived instance to avoid the overhead of
 * spawning a new process on every request.
 *
 * globalThis caching prevents the singleton from being lost during Next.js
 * Hot Module Replacement (HMR) in development.
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

// Extend globalThis so TypeScript accepts our cache keys
declare global {
  // eslint-disable-next-line no-var
  var __mcpClient: Client | undefined;
  // eslint-disable-next-line no-var
  var __mcpClientPromise: Promise<Client> | undefined;
}

async function createClient(): Promise<Client> {
  const transport = new StdioClientTransport({
    command: "npx",
    args: ["-y", "@mapbox/mcp-server"],
    env: {
      ...process.env,
      // The MCP server reads MAPBOX_ACCESS_TOKEN from its environment.
      MAPBOX_ACCESS_TOKEN: process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN ?? "",
    },
  });

  const client = new Client(
    { name: "trip-planner-tutorial", version: "1.0.0" },
    { capabilities: {} }
  );

  await client.connect(transport);
  return client;
}

export async function getMCPClient(): Promise<Client> {
  // Return cached client if available (handles HMR in dev)
  if (globalThis.__mcpClient) return globalThis.__mcpClient;

  // Deduplicate concurrent initialisation calls
  if (!globalThis.__mcpClientPromise) {
    globalThis.__mcpClientPromise = createClient().then((c) => {
      globalThis.__mcpClient = c;
      return c;
    });
  }

  return globalThis.__mcpClientPromise;
}

export interface MCPToolResult {
  content: Array<{ type: string; text?: string }>;
}

export async function callMCPTool(
  toolName: string,
  args: Record<string, unknown>
): Promise<MCPToolResult> {
  const client = await getMCPClient();
  const result = await client.callTool({ name: toolName, arguments: args });
  return result as MCPToolResult;
}
