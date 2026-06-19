"use client";

// TripApp is the top-level client component that owns all shared state
// and orchestrates communication between the sidebar and the map.

import { useState, useEffect, useRef } from "react";
import { Trip } from "@/types/chapter";
import { sampleTrip } from "@/data/sample-trip";
import MapView from "./MapView";
import TimelineSidebar from "./TimelineSidebar";

export default function TripApp() {
  // --- State ---
  const [trip, setTrip] = useState<Trip | null>(null);
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [progressMessage, setProgressMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [query, setQuery] = useState("");

  // We keep a ref to the interval so we can clear it reliably
  const playIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // --- Auto-play logic ---
  // When isPlaying flips to true, start cycling through chapters every 4 s.
  // When it flips to false (or the component unmounts), stop the interval.
  useEffect(() => {
    if (!isPlaying || !trip) return;

    playIntervalRef.current = setInterval(() => {
      setActiveChapterId((currentId) => {
        const chapters = trip.chapters;
        const currentIndex = chapters.findIndex((c) => c.id === currentId);
        const nextIndex = currentIndex + 1;

        // Stop auto-play when we reach the last chapter
        if (nextIndex >= chapters.length) {
          setIsPlaying(false);
          return currentId;
        }

        return chapters[nextIndex].id;
      });
    }, 4000);

    return () => {
      if (playIntervalRef.current) clearInterval(playIntervalRef.current);
    };
  }, [isPlaying, trip]);

  // --- Trip creation ---
  async function handleCreateTrip(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;

    setIsCreating(true);
    setProgressMessage("Starting up agents...");
    setErrorMessage("");

    try {
      // Try the CrewAI multi-agent pipeline first (Curator → Planner → Writer).
      // The API streams SSE events: log (progress), result (trip), error.
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });

      if (!res.ok || !res.body) throw new Error("Agent API error");

      // Read SSE stream line by line
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let agentTrip: Trip | null = null;
      let agentError: string | null = null;

      outer: while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        let eventType = "";
        for (const line of lines) {
          if (line.startsWith("event: ")) {
            eventType = line.slice("event: ".length).trim();
          } else if (line.startsWith("data: ")) {
            try {
              const payload = JSON.parse(line.slice("data: ".length));
              if (eventType === "log") {
                setProgressMessage(payload.message);
              } else if (eventType === "result") {
                agentTrip = payload.trip;
                break outer;
              } else if (eventType === "error") {
                agentError = payload.message;
                break outer;
              }
            } catch { /* ignore malformed SSE data */ }
          }
        }
      }

      if (agentTrip) {
        setTrip(agentTrip);
        setActiveChapterId(agentTrip.chapters[0]?.id ?? null);
        setProgressMessage("");
        setIsCreating(false);
        return;
      }

      if (agentError) throw new Error(agentError);
      throw new Error("No result from agent");

    } catch (agentErr) {
      console.warn("CrewAI agent unavailable, falling back to /api/trip:", agentErr);
      setProgressMessage("Falling back to direct API...");

      try {
        // Fallback: simple single-call Claude API
        const res = await fetch("/api/trip", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query }),
        });

        if (!res.ok) throw new Error("Trip API error");

        const data: Trip = await res.json();
        setTrip(data);
        setActiveChapterId(data.chapters[0]?.id ?? null);
        setProgressMessage("");
      } catch (tripErr) {
        console.warn("All APIs unavailable — using sample trip data.", tripErr);
        setErrorMessage("Could not generate trip. Showing sample data.");
        setTrip(sampleTrip);
        setActiveChapterId(sampleTrip.chapters[0]?.id ?? null);
        setProgressMessage("");
      }
    } finally {
      setIsCreating(false);
    }
  }

  // Reset to the creation screen
  function handleReset() {
    setTrip(null);
    setActiveChapterId(null);
    setIsPlaying(false);
    setQuery("");
  }

  // --- Render: Creation screen ---
  if (!trip) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-900">
        <div className="w-full max-w-lg px-6">
          <h1 className="mb-2 text-4xl font-bold text-white">Trip Planner</h1>
          <p className="mb-8 text-gray-400">
            行きたい場所を入力してください。インタラクティブな旅行プランを作成します。
          </p>

          <form onSubmit={handleCreateTrip} className="flex flex-col gap-4">
            <textarea
              className="w-full rounded-xl bg-gray-800 px-4 py-3 text-white placeholder-gray-500 outline-none ring-1 ring-gray-700 focus:ring-indigo-500 resize-none"
              rows={3}
              placeholder="例：京都で寺院と街歩きを楽しむ1日"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              disabled={isCreating}
            />

            <button
              type="submit"
              disabled={isCreating || !query.trim()}
              className="rounded-xl bg-indigo-600 px-6 py-3 font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isCreating ? "プランを作成中…" : "旅行プランを作成"}
            </button>
          </form>

          {/* Progress indicator */}
          {isCreating && progressMessage && (
            <div className="mt-6 flex items-center gap-3 text-sm text-gray-400">
              <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
              <span>{progressMessage}</span>
            </div>
          )}

          {/* Error message */}
          {errorMessage && !isCreating && (
            <div className="mt-6 rounded-lg bg-red-900/40 px-4 py-3 text-sm text-red-300">
              {errorMessage}
            </div>
          )}

          <button
            onClick={() => {
              setTrip(sampleTrip);
              setActiveChapterId(sampleTrip.chapters[0]?.id ?? null);
            }}
            className="mt-4 w-full text-sm text-gray-500 hover:text-gray-300 transition"
          >
            または東京のサンプルデータを表示 →
          </button>
        </div>
      </div>
    );
  }

  // --- Render: Trip view (map + sidebar) ---
  return (
    <div className="flex h-screen overflow-hidden bg-gray-900">
      {/* Map takes all remaining horizontal space */}
      <div className="flex-1">
        <MapView
          trip={trip}
          activeChapterId={activeChapterId}
          onChapterSelect={setActiveChapterId}
        />
      </div>

      {/* Fixed-width sidebar */}
      <div className="w-[380px] shrink-0">
        <TimelineSidebar
          trip={trip}
          activeChapterId={activeChapterId}
          isPlaying={isPlaying}
          onChapterSelect={setActiveChapterId}
          onPlayToggle={() => setIsPlaying((p) => !p)}
          onReset={handleReset}
        />
      </div>
    </div>
  );
}
