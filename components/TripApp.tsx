"use client";

// TripApp is the top-level client component that owns all shared state
// and orchestrates communication between the sidebar and the map.
//
// Part 1: Two-screen structure
//   - Creation screen (trip === null): form + "load sample" shortcut
//   - Trip view (trip !== null): map + sidebar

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

          {/* Part 1: form is present but submission is wired up in Part 3 */}
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              alert("第1回はサンプルデータのみ対応しています。\n下のボタンから東京のサンプルデータを表示してください。");
            }}
          >
            <textarea
              className="w-full rounded-xl bg-gray-800 px-4 py-3 text-white placeholder-gray-500 outline-none ring-1 ring-gray-700 focus:ring-indigo-500 resize-none"
              rows={3}
              placeholder="例：京都で寺院と街歩きを楽しむ1日"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />

            <button
              type="submit"
              disabled={!query.trim()}
              className="rounded-xl bg-indigo-600 px-6 py-3 font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              旅行プランを作成
            </button>
          </form>

          {/* Part 1 helper: load the sample trip instantly without an API key */}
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
