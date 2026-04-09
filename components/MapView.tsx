"use client";

// MapView wraps a Mapbox GL JS map.
// Key concepts covered in this file:
//  1. Initialising a map inside a React useEffect (runs once on mount)
//  2. Reacting to prop changes to fly the camera to a new chapter
//  3. Drawing GeoJSON features (markers + route line) on the map
//  4. Cleaning up map resources when the component unmounts

import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css"; // Required Mapbox styles
import { Trip } from "@/types/chapter";

interface MapViewProps {
  trip: Trip;
  activeChapterId: string | null;
  onChapterSelect: (id: string) => void;
}

export default function MapView({
  trip,
  activeChapterId,
  onChapterSelect,
}: MapViewProps) {
  // mapContainerRef attaches to the DOM element that Mapbox renders into
  const mapContainerRef = useRef<HTMLDivElement>(null);
  // mapRef holds the Mapbox map instance across renders without causing re-renders
  const mapRef = useRef<mapboxgl.Map | null>(null);
  // Track whether the map's style has fully loaded before we add sources/layers
  const mapLoadedRef = useRef(false);

  // --- Map initialisation (runs once on mount) ---
  useEffect(() => {
    if (!mapContainerRef.current) return;

    // Set the public token from env. Next.js exposes NEXT_PUBLIC_* vars to
    // the browser automatically.
    mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN ?? "";

    // Use the first chapter's location as the initial camera position
    const firstChapter = trip.chapters[0];

    const map = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: "mapbox://styles/mapbox/standard", // Mapbox Standard — supports light presets
      center: firstChapter.location.center,
      zoom: firstChapter.location.zoom,
      pitch: firstChapter.location.pitch,
      bearing: firstChapter.location.bearing,
    });

    mapRef.current = map;

    map.on("load", () => {
      mapLoadedRef.current = true;

      // --- Draw the route line connecting all chapter locations ---
      // Part 1: connect chapter centers with straight lines
      const coordinates = trip.chapters.map((c) => c.location.center);

      map.addSource("route", {
        type: "geojson",
        data: {
          type: "Feature",
          geometry: { type: "LineString", coordinates },
          properties: {},
        },
      });

      map.addLayer({
        id: "route-line",
        type: "line",
        source: "route",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#6366f1", // Indigo — matches the sidebar accent colour
          "line-width": 3,
          "line-dasharray": [2, 2],
        },
      });

      // --- Add a clickable marker for each chapter ---
      trip.chapters.forEach((chapter) => {
        // Create a small styled DOM element to use as a custom marker
        const el = document.createElement("div");
        el.style.cssText = `
          width: 14px;
          height: 14px;
          border-radius: 50%;
          background: #6366f1;
          border: 2px solid white;
          cursor: pointer;
          transition: transform 0.2s;
        `;
        el.addEventListener("mouseenter", () => {
          el.style.transform = "scale(1.4)";
        });
        el.addEventListener("mouseleave", () => {
          el.style.transform = "scale(1)";
        });

        // Clicking a marker updates the active chapter in TripApp
        el.addEventListener("click", () => onChapterSelect(chapter.id));

        new mapboxgl.Marker({ element: el })
          .setLngLat(chapter.location.center)
          .addTo(map);
      });

      // Apply the light preset for the first chapter
      if (firstChapter.lightPreset) {
        (map as mapboxgl.Map & { setConfigProperty: (s: string, k: string, v: unknown) => void })
          .setConfigProperty("basemap", "lightPreset", firstChapter.lightPreset);
      }
    });

    // Cleanup: remove the map instance when the component unmounts
    return () => {
      map.remove();
      mapRef.current = null;
      mapLoadedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Empty deps — we only want this to run once on mount

  // --- Camera animation: fly to the active chapter ---
  useEffect(() => {
    if (!mapRef.current || !mapLoadedRef.current || !activeChapterId) return;

    const chapter = trip.chapters.find((c) => c.id === activeChapterId);
    if (!chapter) return;

    // easeTo provides a smooth camera transition
    mapRef.current.easeTo({
      center: chapter.location.center,
      zoom: chapter.location.zoom,
      pitch: chapter.location.pitch,
      bearing: chapter.location.bearing,
      duration: 2000, // ms
    });

    // Update the light preset to match the chapter's time of day
    if (chapter.lightPreset) {
      (mapRef.current as mapboxgl.Map & { setConfigProperty: (s: string, k: string, v: unknown) => void })
        .setConfigProperty("basemap", "lightPreset", chapter.lightPreset);
    }
  }, [activeChapterId, trip.chapters]);

  return (
    // The container must have explicit dimensions for Mapbox to render correctly
    <div ref={mapContainerRef} className="w-full h-full" />
  );
}
