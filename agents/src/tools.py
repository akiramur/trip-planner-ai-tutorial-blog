"""
Mapbox tools for CrewAI agents.

All tools call the Next.js MCP Bridge endpoint (/api/mcp-bridge),
which proxies requests to the @mapbox/mcp-server running via stdio.

Actual tool names exposed by @mapbox/mcp-server:
  ForwardGeocodeTool, PoiSearchTool, DirectionsTool,
  ReverseGeocodeTool, IsochroneTool, CategorySearchTool,
  StaticMapImageTool, MatrixTool

Environment variables:
  MCP_BRIDGE_URL  — URL of the bridge (default: http://localhost:3000/api/mcp-bridge)
"""

import json
import os
import sys
from typing import Optional

import httpx
from crewai.tools import BaseTool
from pydantic import BaseModel, Field

MCP_BRIDGE_URL = os.getenv("MCP_BRIDGE_URL", "http://localhost:3000/api/mcp-bridge")

# Language for search queries — injected by main.py
_locale: str = "en"


def _log_output(msg: str) -> None:
    """Write a log line to stderr (stdout is reserved for the final JSON output)."""
    print(msg, file=sys.stderr, flush=True)


def _map_focus(event_type: str, payload: dict) -> None:
    """
    Emit a MAP_FOCUS event to stdout so the Next.js parent can update the map.
    The parent process reads JSON lines from stdout; non-Trip lines are filtered out.
    """
    print(json.dumps({"MAP_FOCUS": event_type, **payload}), flush=True)


def _call_bridge(tool_name: str, args: dict) -> str:
    """Call the MCP bridge and return the result text."""
    try:
        response = httpx.post(
            MCP_BRIDGE_URL,
            json={"toolName": tool_name, "args": args},
            timeout=30.0,
        )
        response.raise_for_status()
        data = response.json()

        # MCP returns { content: [{ type: "text", text: "..." }] }
        content = data.get("content", [])
        if content and content[0].get("type") == "text":
            return content[0]["text"]
        return json.dumps(data)
    except httpx.HTTPError as e:
        _log_output(f"[MCP Bridge error] {tool_name}: {e}")
        return json.dumps({"error": str(e)})


# ---------------------------------------------------------------------------
# MapboxSearchTool — ForwardGeocodeTool
# ---------------------------------------------------------------------------

class MapboxSearchInput(BaseModel):
    q: str = Field(description="Place name or address to search for")
    language: str = Field(default="en", description="Language for results (en, ja, etc.)")
    limit: int = Field(default=3, ge=1, le=10, description="Maximum number of results")
    proximity_longitude: Optional[float] = Field(default=None, description="Longitude bias for nearby results")
    proximity_latitude: Optional[float] = Field(default=None, description="Latitude bias for nearby results")
    country: Optional[list[str]] = Field(default=None, description="ISO country codes, e.g. ['jp']")


class MapboxSearchTool(BaseTool):
    name: str = "mapbox_search"
    description: str = (
        "Convert a place name or address into geographic coordinates (ForwardGeocodeTool). "
        "Use for specific named places (landmarks, parks, streets, areas). "
        "Returns: {results: [{name, full_address, coordinates: [lng, lat]}]}"
    )
    args_schema: type[BaseModel] = MapboxSearchInput

    def _run(
        self,
        q: str,
        language: str = "en",
        limit: int = 3,
        proximity_longitude: Optional[float] = None,
        proximity_latitude: Optional[float] = None,
        country: Optional[list[str]] = None,
    ) -> str:
        args: dict = {
            "q": q,
            "language": language,
            "limit": limit,
            "format": "json_string",
        }
        if proximity_longitude is not None and proximity_latitude is not None:
            args["proximity"] = {"longitude": proximity_longitude, "latitude": proximity_latitude}
        if country:
            args["country"] = country

        raw = _call_bridge("ForwardGeocodeTool", args)
        _log_output(f"[mapbox_search] {q!r} → {raw[:120]}")

        try:
            data = json.loads(raw)
            features = data.get("features", data.get("results", []))
            results = [
                {
                    "name": f.get("properties", {}).get("name") or f.get("place_name", ""),
                    "full_address": (
                        f.get("properties", {}).get("full_address")
                        or f.get("place_name", "")
                    ),
                    "coordinates": (
                        f.get("geometry", {}).get("coordinates")
                        or f.get("center", [])
                    ),
                }
                for f in features
            ]
            return json.dumps({"results": results})
        except (json.JSONDecodeError, KeyError):
            return raw


# ---------------------------------------------------------------------------
# MapboxPoiSearchTool — PoiSearchTool
# ---------------------------------------------------------------------------

class MapboxPoiSearchInput(BaseModel):
    q: str = Field(description="POI search query (e.g. 'ramen restaurant', 'temple', 'park')")
    language: str = Field(default="en", description="Language for results (en, ja, etc.)")
    limit: int = Field(default=5, ge=1, le=10, description="Maximum results")
    proximity_longitude: Optional[float] = Field(default=None, description="Search near this longitude")
    proximity_latitude: Optional[float] = Field(default=None, description="Search near this latitude")
    country: Optional[list[str]] = Field(
        default=None,
        description="ISO country codes to restrict results, e.g. ['jp']. "
                    "Do NOT combine with poi_category.",
    )
    types: Optional[list[str]] = Field(
        default=None,
        description="Feature types to return, e.g. ['poi']. "
                    "NEVER combine with poi_category — they conflict and return 0 results.",
    )


class MapboxPoiSearchTool(BaseTool):
    name: str = "mapbox_poi_search"
    description: str = (
        "Search for points of interest (restaurants, temples, museums, parks, etc.) using PoiSearchTool. "
        "Use for category-based discovery, not named-place lookup. "
        "CRITICAL: never combine poi_category and types=['poi'] — they return 0 results. "
        "Returns: {results: [{name, full_address, coordinates: [lng, lat], mapbox_id, feature_type}]}"
    )
    args_schema: type[BaseModel] = MapboxPoiSearchInput

    _AREA_TYPES = {"neighborhood", "locality", "district", "region", "country"}

    def _run(
        self,
        q: str,
        language: str = "en",
        limit: int = 5,
        proximity_longitude: Optional[float] = None,
        proximity_latitude: Optional[float] = None,
        country: Optional[list[str]] = None,
        types: Optional[list[str]] = None,
    ) -> str:
        args: dict = {
            "q": q,
            "language": language,
            "limit": limit,
            "format": "json_string",
        }
        if proximity_longitude is not None and proximity_latitude is not None:
            args["proximity"] = {"longitude": proximity_longitude, "latitude": proximity_latitude}
        if country:
            args["country"] = country
        if types:
            args["types"] = types

        raw = _call_bridge("PoiSearchTool", args)
        _log_output(f"[mapbox_poi_search] {q!r} → {raw[:120]}")

        try:
            data = json.loads(raw)
            features = data.get("features", data.get("results", []))
            results = []
            for f in features:
                props = f.get("properties", {})
                feature_type = props.get("feature_type", props.get("result_type", ""))
                if feature_type in self._AREA_TYPES:
                    continue
                results.append(
                    {
                        "name": props.get("name") or f.get("place_name", ""),
                        "full_address": (
                            props.get("full_address") or f.get("place_name", "")
                        ),
                        "coordinates": (
                            f.get("geometry", {}).get("coordinates")
                            or f.get("center", [])
                        ),
                        "mapbox_id": props.get("mapbox_id", ""),
                        "feature_type": feature_type,
                    }
                )
            return json.dumps({"results": results})
        except (json.JSONDecodeError, KeyError):
            return raw


# ---------------------------------------------------------------------------
# MapboxDirectionsTool — DirectionsTool
# ---------------------------------------------------------------------------

class Coordinate(BaseModel):
    longitude: float
    latitude: float


class MapboxDirectionsInput(BaseModel):
    coordinates: list[Coordinate] = Field(
        description="Waypoints in order (minimum 2). Each has longitude and latitude.",
        min_length=2,
    )
    routing_profile: str = Field(
        default="driving-traffic",
        description="'walking', 'driving', 'cycling', or 'driving-traffic'",
    )


class MapboxDirectionsTool(BaseTool):
    name: str = "mapbox_directions"
    description: str = (
        "Calculate a route between two or more locations using DirectionsTool. "
        "Returns GeoJSON route geometry and travel duration. "
        "Pass all waypoints in a single call — do not split into pairs. "
        "Returns: {routeGeometry: GeoJSON LineString, legDurations: [seconds, ...]} "
        "legDurations[i] is the travel time in seconds for the segment between waypoint i and i+1."
    )
    args_schema: type[BaseModel] = MapboxDirectionsInput

    def _run(
        self,
        coordinates: list[Coordinate],
        routing_profile: str = "driving-traffic",
    ) -> str:
        coord_list = []
        for c in coordinates:
            if hasattr(c, "model_dump"):
                coord_list.append(c.model_dump())
            elif isinstance(c, dict):
                coord_list.append(c)
            else:
                coord_list.append({"longitude": c.longitude, "latitude": c.latitude})
        args = {
            "coordinates": coord_list,
            "routing_profile": routing_profile,
            "geometries": "geojson",
        }

        raw = _call_bridge("DirectionsTool", args)
        _log_output(f"[mapbox_directions] {len(coord_list)} waypoints, profile={routing_profile}")

        if len(coord_list) >= 2:
            _map_focus("DIRECTIONS", {
                "from": [coord_list[0]["longitude"], coord_list[0]["latitude"]],
                "to": [coord_list[-1]["longitude"], coord_list[-1]["latitude"]],
            })

        try:
            data = json.loads(raw)
            routes = data.get("routes", [])
            if routes:
                route = routes[0]
                geometry = route.get("geometry")
                leg_durations = [leg["duration"] for leg in route.get("legs", [])]
                result: dict = {"routeGeometry": geometry}
                if leg_durations:
                    result["legDurations"] = leg_durations
                return json.dumps(result)
        except (json.JSONDecodeError, KeyError):
            pass
        return raw
