"use client";

// TimelineSidebar renders the trip details alongside a scrollable list of
// chapters. Clicking a chapter updates the active chapter, which triggers
// the map camera animation in MapView.

import { Trip } from "@/types/chapter";

interface TimelineSidebarProps {
  trip: Trip;
  activeChapterId: string | null;
  isPlaying: boolean;
  onChapterSelect: (id: string) => void;
  onPlayToggle: () => void;
  onReset: () => void;
}

export default function TimelineSidebar({
  trip,
  activeChapterId,
  isPlaying,
  onChapterSelect,
  onPlayToggle,
  onReset,
}: TimelineSidebarProps) {
  return (
    <div className="flex h-full flex-col bg-gray-900 border-l border-gray-800">
      {/* ---- Header ---- */}
      <div className="shrink-0 p-6 pb-4 border-b border-gray-800">
        <h2 className="text-xl font-bold text-white leading-tight">
          {trip.title}
        </h2>
        <p className="mt-1 text-sm text-gray-400 leading-relaxed">
          {trip.description}
        </p>

        {/* Controls */}
        <div className="mt-4 flex gap-2">
          {/* Auto-play toggles between Play and Pause */}
          <button
            onClick={onPlayToggle}
            className="flex-1 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500"
          >
            {isPlaying ? "⏸ Pause" : "▶ Auto-play"}
          </button>

          {/* Reset returns to the creation screen */}
          <button
            onClick={onReset}
            className="rounded-lg bg-gray-800 px-4 py-2 text-sm font-semibold text-gray-300 transition hover:bg-gray-700"
          >
            ↩ Reset
          </button>
        </div>
      </div>

      {/* ---- Chapter list (scrollable) ---- */}
      <div className="flex-1 overflow-y-auto p-4 space-y-2">
        {trip.chapters.map((chapter, index) => {
          const isActive = chapter.id === activeChapterId;

          return (
            <button
              key={chapter.id}
              onClick={() => onChapterSelect(chapter.id)}
              className={`w-full text-left rounded-xl p-4 transition-all ${
                isActive
                  ? "bg-indigo-600/20 ring-1 ring-indigo-500"
                  : "bg-gray-800 hover:bg-gray-700"
              }`}
            >
              {/* Chapter number + time */}
              <div className="flex items-center gap-2 mb-1">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isActive
                      ? "bg-indigo-500 text-white"
                      : "bg-gray-700 text-gray-400"
                  }`}
                >
                  {index + 1}
                </span>
                <span className="text-xs text-gray-400">{chapter.schedule}</span>
              </div>

              {/* Chapter title */}
              <h3
                className={`font-semibold leading-snug ${
                  isActive ? "text-white" : "text-gray-200"
                }`}
              >
                {chapter.title}
              </h3>

              {/* Chapter description — only visible when active */}
              {isActive && (
                <p className="mt-2 text-sm text-gray-300 leading-relaxed">
                  {chapter.description}
                </p>
              )}

              {/* Light preset badge */}
              <span className="mt-2 inline-block rounded-full bg-gray-700 px-2 py-0.5 text-xs text-gray-400 capitalize">
                {chapter.lightPreset}
              </span>
            </button>
          );
        })}
      </div>

      {/* ---- Footer ---- */}
      <div className="shrink-0 px-4 py-3 border-t border-gray-800 text-center text-xs text-gray-600">
        {trip.chapters.length} stops · Built with Mapbox &amp; Claude
      </div>
    </div>
  );
}
