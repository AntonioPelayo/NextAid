"use client";

import "leaflet/dist/leaflet.css";
import { MapContainer, TileLayer, Polyline, CircleMarker, Marker, Popup, useMap } from "react-leaflet";
import { useEffect, useMemo } from "react";
import { divIcon, type LatLngExpression, type LatLngBoundsExpression } from "leaflet";
import { renderToStaticMarkup } from "react-dom/server";
import { iconAndColorFor, type NutritionCategory } from "@/lib/nutritionIcons";
import { formatDistance, formatDuration } from "@/lib/format";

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
};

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

export default function RouteMap({ points, markers = [] }: Props) {
  const iconCache = useMemo(() => {
    const cache = new Map<string, ReturnType<typeof nutritionDivIcon>>();
    for (const m of markers) {
      const key = `${m.category}:${m.subtype}`;
      if (!cache.has(key)) cache.set(key, nutritionDivIcon(m.category, m.subtype));
    }
    return cache;
  }, [markers]);

  if (points.length === 0) {
    return (
      <div className="flex items-center justify-center h-80 rounded-lg border border-black/10 dark:border-white/10 text-sm text-black/50">
        No route data
      </div>
    );
  }

  const positions: LatLngExpression[] = points.map((p) => [p.lat, p.lon]);
  const bounds: LatLngBoundsExpression = positions as LatLngBoundsExpression;
  const start = positions[0];
  const end = positions[positions.length - 1];

  return (
    <div className="h-80 rounded-lg overflow-hidden border border-black/10 dark:border-white/10">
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
        <Polyline positions={positions} pathOptions={{ color: "#2563eb", weight: 4 }} />
        <CircleMarker center={start} radius={6} pathOptions={{ color: "#16a34a", fillOpacity: 1 }} />
        <CircleMarker center={end} radius={6} pathOptions={{ color: "#dc2626", fillOpacity: 1 }} />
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
