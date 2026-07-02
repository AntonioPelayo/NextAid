"use client";

import "leaflet/dist/leaflet.css";
import { MapContainer, TileLayer, Polyline, CircleMarker, useMap } from "react-leaflet";
import { useEffect } from "react";
import type { LatLngExpression, LatLngBoundsExpression } from "leaflet";

type Props = {
  points: { lat: number; lon: number }[];
};

function FitBounds({ bounds }: { bounds: LatLngBoundsExpression }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(bounds, { padding: [20, 20] });
  }, [map, bounds]);
  return null;
}

export default function RouteMap({ points }: Props) {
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
        <FitBounds bounds={bounds} />
      </MapContainer>
    </div>
  );
}
