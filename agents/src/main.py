"""
Entry point for the Trip Planner CrewAI agents.

Usage (called by Next.js as a subprocess):
  python -m src.main "A day exploring temples in Kyoto"

The script runs the full Curator → Planner → Writer pipeline and prints
the final Trip JSON to stdout. All logs go to stderr so the parent process
can cleanly parse stdout as JSON.

Exit codes:
  0 — success (Trip JSON printed to stdout)
  1 — failure (error message printed to stderr)
"""

import json
import re
import sys


def _extract_json(text: str) -> dict | list | None:
    """
    Robustly extract a JSON object or array from CrewAI's raw output.

    CrewAI agents sometimes wrap their JSON in markdown code fences,
    add preamble text, or include CrewAI's own verbose logging boxes.
    This function tries multiple strategies in priority order.
    """
    if not text or not text.strip():
        return None

    # Strategy 1: strip CrewAI tracing boxes and markdown fences, then parse directly
    cleaned = re.sub(r"```(?:json)?\s*", "", text)
    cleaned = re.sub(r"```", "", cleaned)
    cleaned = cleaned.strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        pass

    # Strategy 2: find the first { ... } or [ ... ] block
    for start_char, end_char in [('{', '}'), ('[', ']')]:
        start = text.find(start_char)
        if start == -1:
            continue

        # Walk forward tracking nesting depth to find the matching close
        depth = 0
        in_string = False
        escape_next = False
        for i, ch in enumerate(text[start:], start=start):
            if escape_next:
                escape_next = False
                continue
            if ch == '\\' and in_string:
                escape_next = True
                continue
            if ch == '"':
                in_string = not in_string
                continue
            if in_string:
                continue
            if ch == start_char:
                depth += 1
            elif ch == end_char:
                depth -= 1
                if depth == 0:
                    candidate = text[start:i + 1]
                    try:
                        return json.loads(candidate)
                    except json.JSONDecodeError:
                        break  # malformed — try next strategy

    # Strategy 3: look for a JSON code block explicitly
    code_block_match = re.search(r"```(?:json)?\s*(\{[\s\S]*?\}|\[[\s\S]*?\])\s*```", text)
    if code_block_match:
        try:
            return json.loads(code_block_match.group(1))
        except json.JSONDecodeError:
            pass

    return None


def _log(msg: str) -> None:
    """Emit a progress message to stdout using the STDOUT_LOG: prefix.

    The Next.js parent process reads these lines and forwards them to the
    browser as SSE events — mirroring trip-planner-ai's convention.
    """
    print(f"STDOUT_LOG: {msg}", flush=True)


def run(query: str) -> dict:
    """Run the full Curator → Planner → Writer pipeline."""
    from src.crew import TripPlannerCrew

    print(f"[main] Starting trip generation for: {query!r}", file=sys.stderr)

    _log("Searching for spots...")
    crew_instance = TripPlannerCrew().crew()

    # Redirect sys.stdout → sys.stderr before kickoff so CrewAI's verbose output
    # (box borders, agent logs) goes to stderr and never contaminates stdout.
    # This mirrors trip-planner-ai's approach: keep verbose=True but redirect stdout.
    real_stdout = sys.stdout
    sys.stdout = sys.stderr
    try:
        result = crew_instance.kickoff(inputs={"query": query})
    finally:
        sys.stdout = real_stdout

    _log("Planning route...")

    # CrewAI returns a CrewOutput object; .raw gives the final task's string output
    raw_output = result.raw if hasattr(result, "raw") else str(result)

    print(f"[main] Raw output length: {len(raw_output)} chars", file=sys.stderr)
    print(f"[main] Raw output preview: {raw_output[:300]}", file=sys.stderr)

    trip = _extract_json(raw_output)

    if trip is None:
        _log("Retrying JSON extraction...")
        print("[main] JSON extraction failed — retrying with a direct writer call", file=sys.stderr)
        trip = _retry_writer(query, raw_output)

    if trip is None or not isinstance(trip, dict):
        raise ValueError(f"Could not extract valid Trip JSON from output:\n{raw_output[:500]}")

    _log("Finalizing itinerary...")
    return trip


def _retry_writer(query: str, planner_output: str) -> dict | None:
    """
    If the crew's final output is not valid JSON, ask the Writer agent
    to try again with explicit instructions.
    """
    import anthropic

    client = anthropic.Anthropic()
    prompt = f"""The following is a travel itinerary plan. Convert it to valid Trip JSON.

ITINERARY PLAN:
{planner_output}

OUTPUT FORMAT (JSON only, no markdown, no explanation):
{{
  "title": "...",
  "description": "...",
  "chapters": [
    {{
      "id": "slug-id",
      "title": "Place Name",
      "description": "2-3 vivid sentences...",
      "schedule": "9:00 AM",
      "location": {{
        "center": [longitude, latitude],
        "zoom": 16,
        "pitch": 60,
        "bearing": 0
      }},
      "lightPreset": "day",
      "cameraStyle": "orbit"
    }}
  ]
}}"""

    message = client.messages.create(
        model="claude-haiku-4-5-20251001",
        max_tokens=4096,
        messages=[{"role": "user", "content": prompt}],
    )
    raw = message.content[0].text if message.content else ""
    return _extract_json(raw)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python -m src.main <query>", file=sys.stderr)
        sys.exit(1)

    query = sys.argv[1]

    try:
        trip = run(query)
        # Print JSON to stdout with a prefix so the Next.js parent can identify it
        # among any other stdout lines (MAP_FOCUS events, etc.).
        # Mirrors trip-planner-ai's TRIP_RESULT: convention.
        print(f"TRIP_RESULT: {json.dumps(trip, ensure_ascii=False)}")
    except Exception as e:
        print(f"[main] Fatal error: {e}", file=sys.stderr)
        sys.exit(1)
