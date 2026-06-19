/**
 * Agent API route — spawns the Python CrewAI pipeline and streams progress
 * to the browser via Server-Sent Events (SSE).
 *
 * SSE event types (mirrors trip-planner-ai):
 *   event: log     { message: string }   — STDOUT_LOG: lines from Python
 *   event: result  { trip: Trip }        — TRIP_RESULT: line (final output)
 *   event: error   { message: string }   — process error or non-zero exit
 */

import { NextRequest } from "next/server";
import { spawn } from "child_process";
import { existsSync } from "fs";
import { join } from "path";
import { injectRouteGeometries } from "@/lib/route-geometry";

export const maxDuration = 300;

const LOG_PREFIX = "STDOUT_LOG: ";
const TRIP_PREFIX = "TRIP_RESULT: ";

function getPythonPath(): string {
  const agentsDir = join(process.cwd(), "agents");
  const venvBin = join(agentsDir, ".venv", "bin", "python");
  const venvBinWin = join(agentsDir, ".venv", "Scripts", "python.exe");
  if (existsSync(venvBin)) return venvBin;
  if (existsSync(venvBinWin)) return venvBinWin;
  return "python3";
}

export async function POST(request: NextRequest) {
  const { query } = await request.json();

  if (!query || typeof query !== "string") {
    return new Response(JSON.stringify({ error: "Missing query" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const enqueue = (event: string, data: object) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // client already disconnected
        }
      };

      const pythonPath = getPythonPath();
      const agentsDir = join(process.cwd(), "agents");

      console.log(`[agent] Spawning: ${pythonPath} -m src.main "${query}"`);

      const child = spawn(pythonPath, ["-m", "src.main", query], {
        cwd: agentsDir,
        env: {
          ...process.env,
          MCP_BRIDGE_URL:
            process.env.MCP_BRIDGE_URL ?? "http://localhost:3000/api/mcp-bridge",
          ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY ?? "",
        },
      });

      let lineBuffer = "";
      let fullStdout = "";
      let stderrOutput = "";

      // Drain stderr to prevent pipe buffer overflow
      // (main.py redirects sys.stdout → sys.stderr during kickoff, so verbose
      // CrewAI output flows here in large bursts)
      child.stderr.on("data", (chunk: Buffer) => {
        const text = chunk.toString();
        stderrOutput += text;
        process.stderr.write(text);
      });

      child.stdout.on("data", (chunk: Buffer) => {
        const text = chunk.toString();
        fullStdout += text;
        lineBuffer += text;

        // Flush complete lines
        const lines = lineBuffer.split("\n");
        lineBuffer = lines.pop() ?? "";

        for (const line of lines) {
          if (line.startsWith(LOG_PREFIX)) {
            enqueue("log", { message: line.slice(LOG_PREFIX.length).trim() });
          }
          // TRIP_RESULT is handled in child.on('close') after route injection
        }
      });

      child.on("error", (err) => {
        console.error("[agent] Failed to spawn process:", err.message);
        enqueue("error", { message: err.message });
        controller.close();
      });

      child.on("close", async (code) => {
        // Flush any remaining partial line
        if (lineBuffer.startsWith(LOG_PREFIX)) {
          enqueue("log", { message: lineBuffer.slice(LOG_PREFIX.length).trim() });
        }

        if (code !== 0) {
          console.error(`[agent] Process exited with code ${code}`);
          console.error("[agent] stderr:", stderrOutput.slice(-800));
          enqueue("error", {
            message: `Agent failed (exit code ${code}). Check server logs.`,
          });
          controller.close();
          return;
        }

        // Find the TRIP_RESULT line
        const tripLine = fullStdout
          .split("\n")
          .find((l) => l.startsWith(TRIP_PREFIX));

        if (!tripLine) {
          enqueue("error", { message: "Agent returned no result." });
          controller.close();
          return;
        }

        let trip;
        try {
          trip = JSON.parse(tripLine.slice(TRIP_PREFIX.length).trim());
        } catch {
          enqueue("error", { message: "Agent returned malformed JSON." });
          controller.close();
          return;
        }

        // Inject real route geometries from the Mapbox Directions API.
        // LLMs cannot reliably reproduce large coordinate arrays, so we fetch
        // them server-side — mirroring trip-planner-ai's approach.
        if (Array.isArray(trip?.chapters)) {
          enqueue("log", { message: "Fetching route geometries..." });
          await injectRouteGeometries(trip.chapters);
        }

        enqueue("result", { trip });
        controller.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
