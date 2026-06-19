// AI-powered trip generation API route.
// This file runs on the server (Node.js runtime), so the ANTHROPIC_API_KEY
// environment variable is never exposed to the browser.

import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";
import { injectRouteGeometries } from "@/lib/route-geometry";

// Instantiate the Anthropic client once — it reads ANTHROPIC_API_KEY
// automatically from process.env.
const client = new Anthropic();

export async function POST(req: NextRequest) {
  const { query } = await req.json();

  if (!query || typeof query !== "string") {
    return NextResponse.json({ error: "Missing query" }, { status: 400 });
  }

  // The system prompt instructs Claude to return structured JSON that matches
  // our Trip type. Being explicit about the schema reduces parsing errors.
  const systemPrompt = `You are a trip planning assistant. Create a trip itinerary as JSON.
Return ONLY valid JSON with this exact structure:
{
  "title": "Trip title",
  "description": "Short trip description",
  "chapters": [
    {
      "id": "unique-id",
      "title": "Place name",
      "description": "2-3 sentence description of this place and why it's interesting",
      "schedule": "9:00 AM",
      "location": {
        "center": [longitude, latitude],
        "zoom": 15,
        "pitch": 60,
        "bearing": 0
      },
      "lightPreset": "day",
      "cameraStyle": "orbit"
    }
  ]
}

Rules:
- Include 3-5 chapters
- Use accurate coordinates for real places
- lightPreset must be one of: dawn, day, dusk, night (match the time of day)
- cameraStyle must be one of: orbit, flyover, street, panorama
- zoom: 14-17 for city spots, 12-14 for landmarks
- pitch: 45-75 for cinematic views
- Schedule the day from morning to evening`;

  const message = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 2000,
    system: systemPrompt,
    messages: [{ role: "user", content: `Create a trip for: ${query}` }],
  });

  const content = message.content[0];
  if (content.type !== "text") {
    return NextResponse.json(
      { error: "Failed to generate trip" },
      { status: 500 }
    );
  }

  // Claude sometimes wraps the JSON in markdown code fences — extract just the
  // JSON object using a regex so we can parse it safely.
  const jsonMatch = content.text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    return NextResponse.json(
      { error: "Invalid response format" },
      { status: 500 }
    );
  }

  try {
    const trip = JSON.parse(jsonMatch[0]);
    if (Array.isArray(trip?.chapters)) {
      await injectRouteGeometries(trip.chapters);
    }
    return NextResponse.json(trip);
  } catch {
    return NextResponse.json({ error: "JSON parse error" }, { status: 500 });
  }
}
