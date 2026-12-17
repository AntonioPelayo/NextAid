"use client";

import "leaflet/dist/leaflet.css";
import { MapContainer, TileLayer, Polyline, CircleMarker, Marker, Popup, useMap } from "react-leaflet";
import { useEffect, useMemo } from "react";
import { divIcon, type LatLng, type LatLngExpression, type LatLngBoundsExpression } from "leaflet";
import { renderToStaticMarkup } from "react-dom/server";
import { iconAndColorFor, type NutritionCategory } from "@/lib/nutritionIcons";
import { formatDistance, formatDuration } from "@/lib/format";
import { pointAtDistance, type RoutePoint } from "@/lib/routeGeo";
import { useWorkoutHover } from "@/components/WorkoutHoverContext";

export type NutritionMarker = {
  id: string;
  lat: number;
  lon: number;
  distanceM: number;
  timeOffsetSec: number | null;
  clockTimeMs: number | null;
  category: NutritionCategory;
  subtype: string;
  label: string;
};

type Props = {
  points: { lat: number; lon: number }[];
  markers?: NutritionMarker[];
  /** Cumulative distance in meters at each point, parallel to `points`. Enables syncing the hover marker with the elevation/fueling charts. */
  distances?: number[];
  /** Tailwind height class for the map box. */
  heightClass?: string;
};

/** Finds the route point index nearest a given lat/lng, for translating map hover into a distance offset. */
function nearestDistanceM(
  latlng: LatLng,
  points: { lat: number; lon: number }[],
  distances: number[]
): number | null {
  let bestIdx = -1;
  let bestDistSq = Infinity;
  for (let i = 0; i < points.length; i++) {
    const dLat = points[i].lat - latlng.lat;
    const dLon = points[i].lon - latlng.lng;
    const distSq = dLat * dLat + dLon * dLon;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestIdx = i;
    }
  }
  return bestIdx >= 0 ? distances[bestIdx] : null;
}

function nutritionDivIcon(category: NutritionCategory, subtype: string) {
  const { Icon, color } = iconAndColorFor(category, subtype);
  const html = renderToStaticMarkup(
    <div
      style={{
        background: color,
        borderRadius: "9999px",
        width: 22,
        height: 22,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        border: "2px solid white",
        boxShadow: "0 1px 3px rgba(0,0,0,0.4)",
      }}
    >
      <Icon color="white" size={12} strokeWidth={2.5} />
    </div>
  );

  return divIcon({
    html,
    className: "",
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

function FitBounds({ bounds }: { bounds: LatLngBoundsExpression }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(bounds, { padding: [20, 20] });
  }, [map, bounds]);
  return null;
}

export default function RouteMap({ points, markers = [], distances, heightClass = "h-80" }: Props) {
  const { displayDistanceM, setHoveredDistanceM, togglePinnedDistanceM } = useWorkoutHover();

  const iconCache = useMemo(() => {
    const cache = new Map<string, ReturnType<typeof nutritionDivIcon>>();
    for (const m of markers) {
      const key = `${m.category}:${m.subtype}`;
      if (!cache.has(key)) cache.set(key, nutritionDivIcon(m.category, m.subtype));
    }
    return cache;
  }, [markers]);

  const hoverPoint = useMemo(() => {
    if (displayDistanceM == null || !distances || distances.length !== points.length) return null;
    return pointAtDistance(points as RoutePoint[], distances, displayDistanceM);
  }, [displayDistanceM, distances, points]);

  // Memoized on `points` (not recomputed on every hover-driven re-render) so
  // the FitBounds effect below, which depends on `bounds`, doesn't re-run
  // (and reset the user's zoom/pan) every time the hover point changes.
  const positions: LatLngExpression[] = useMemo(() => points.map((p) => [p.lat, p.lon]), [points]);
  const bounds: LatLngBoundsExpression = positions as LatLngBoundsExpression;

  const polylineEventHandlers = useMemo(() => {
    if (!distances) return undefined;
    return {
      mousemove: (e: { latlng: LatLng }) => {
        const d = nearestDistanceM(e.latlng, points, distances);
        if (d != null) setHoveredDistanceM(d);
      },
      mouseout: () => setHoveredDistanceM(null),
      click: (e: { latlng: LatLng }) => {
        const d = nearestDistanceM(e.latlng, points, distances);
        if (d != null) togglePinnedDistanceM(d);
      },
    };
  }, [distances, points, setHoveredDistanceM, togglePinnedDistanceM]);

  if (points.length === 0) {
    return (
      <div className={`flex items-center justify-center ${heightClass} rounded-xl border border-black/10 bg-white text-sm text-black/50`}>
        No route data
      </div>
    );
  }

  const start = positions[0];
  const end = positions[positions.length - 1];

  return (
    <div className={`${heightClass} rounded-xl overflow-hidden border border-black/10 bg-white`}>
      <MapContainer
        center={start}
        zoom={13}
        scrollWheelZoom={true}
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Polyline
          positions={positions}
          pathOptions={{ color: "#2563eb", weight: 4 }}
          eventHandlers={polylineEventHandlers}
        />
        <CircleMarker center={start} radius={6} pathOptions={{ color: "#16a34a", fillOpacity: 1 }} />
        <CircleMarker center={end} radius={6} pathOptions={{ color: "#dc2626", fillOpacity: 1 }} />
        {hoverPoint && (
          <CircleMarker
            center={[hoverPoint.lat, hoverPoint.lon]}
            radius={8}
            pathOptions={{ color: "#f59e0b", fillColor: "#f59e0b", fillOpacity: 1, weight: 2 }}
            interactive={false}
          />
        )}
        {markers.map((m) => (
          <Marker
            key={m.id}
            position={[m.lat, m.lon]}
            icon={iconCache.get(`${m.category}:${m.subtype}`)}
          >
            <Popup>
              <div className="text-xs text-black/60">
                {m.clockTimeMs != null ? `${new Date(m.clockTimeMs).toLocaleTimeString()} · ` : ""}
                {m.timeOffsetSec != null ? `${formatDuration(m.timeOffsetSec)} · ` : ""}
                {formatDistance(m.distanceM)}
              </div>
              <div>{m.label}</div>
            </Popup>
          </Marker>
        ))}
        <FitBounds bounds={bounds} />
      </MapContainer>
    </div>
  );
}
