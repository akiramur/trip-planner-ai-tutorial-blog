// Core data types for the tour planner app.
// Keeping these simple and explicit makes the data flow easy to follow
// throughout the tutorial.

export interface Location {
  center: [number, number]; // [longitude, latitude] — Mapbox uses lon/lat order
  zoom: number;             // 0 (world) → 22 (building-level)
  pitch: number;            // 0 = top-down, 60-75 = cinematic tilt
  bearing: number;          // compass heading in degrees (0 = north)
}

// Mapbox Standard style supports four built-in lighting presets
export type LightPreset = "dawn" | "day" | "dusk" | "night";

// Describes how the camera should behave when visiting a chapter location
export type CameraStyle = "orbit" | "flyover" | "street" | "panorama" | "tilt_down";

export interface Chapter {
  id: string;
  type?: "place" | "food";
  title: string;
  description: string;
  schedule: string;          // Human-readable time, e.g. "9:00 AM"
  location: Location;
  lightPreset: LightPreset;
  cameraStyle: CameraStyle;
  mapboxId?: string;
  address?: string;
  unsplashQuery?: string;
  routeGeometry?: unknown;
  visualEffects?: {
    fog?: number;
    floodLightColor?: string;
  };
  imageUrl?: string;
}

export interface Trip {
  title: string;
  description: string;
  chapters: Chapter[];
}
