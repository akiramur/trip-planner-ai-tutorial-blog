/**
 * MCP Bridge — proxies Mapbox MCP tool calls from the Python CrewAI agents.
 *
 * The Python agents cannot talk to the Mapbox MCP server directly because
 * the server is managed by the Next.js process (singleton over stdio).
 * Instead, agents POST to this endpoint, which forwards the call through
 * the shared MCP client and returns the result.
 *
 * Request:  { toolName: string; args: Record<string, unknown> }
 * Response: { content: [{ type: string; text: string }] }
 */

import { NextRequest, NextResponse } from "next/server";
import { callMCPTool } from "@/lib/mcp-client";

export async function POST(request: NextRequest) {
  const { toolName, args } = await request.json();

  if (!toolName || typeof toolName !== "string") {
    return NextResponse.json({ error: "Missing toolName" }, { status: 400 });
  }

  const result = await callMCPTool(toolName, args ?? {});
  return NextResponse.json(result);
}
