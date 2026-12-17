"use client";

import "leaflet/dist/leaflet.css";
import {
  CircleMarker,
  LayersControl,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  ScaleControl,
  TileLayer,
  useMap,
} from "react-leaflet";
import { useEffect, useMemo } from "react";
import { divIcon, latLng, type LatLng, type LatLngExpression, type LatLngBoundsExpression } from "leaflet";
import { renderToStaticMarkup } from "react-dom/server";
import { iconAndColorFor, type NutritionCategory } from "@/lib/nutritionIcons";
import { formatClock, formatMiles, formatTimeOfDay } from "@/lib/format";
import { groupMarkers, mileLabels } from "@/lib/markers";
import { pointAtDistance, type RoutePoint } from "@/lib/routeGeo";
import { useWorkoutHover } from "@/components/WorkoutHoverContext";

const ROUTE_COLOR = "#2f5d3c"; // forest-700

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

/** A label on the route: a mile number, or S, F or S/F for start and finish. */
function labelIcon(label: string, filled: boolean) {
  const width = label.length > 2 ? 30 : 20;
  const html = renderToStaticMarkup(
    <div
      style={{
        background: filled ? ROUTE_COLOR : "white",
        color: filled ? "white" : ROUTE_COLOR,
        border: `2px solid ${ROUTE_COLOR}`,
        borderRadius: "9999px",
        width,
        height: 20,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        font: "600 10px/1 var(--font-geist-sans), sans-serif",
      }}
    >
      {label}
    </div>
  );
  return divIcon({ html, className: "", iconSize: [width, 20], iconAnchor: [width / 2, 10] });
}

const LEGEND: { category: NutritionCategory; label: string }[] = [
  { category: "FOOD", label: "Food" },
  { category: "HYDRATION", label: "Drink" },
  { category: "AID_STATION", label: "Aid station" },
];

/** Start and finish closer than this share one label. */
const LOOP_M = 200;

function when(m: NutritionMarker): string {
  const time =
    m.clockTimeMs != null
      ? formatTimeOfDay(m.clockTimeMs)
      : m.timeOffsetSec != null
      ? formatClock(m.timeOffsetSec)
      : null;
  return [formatMiles(m.distanceM), time].filter(Boolean).join(" · ");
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

  const groups = useMemo(() => groupMarkers(markers), [markers]);
  const miles = useMemo(() => {
    if (!distances || distances.length !== points.length || distances.length === 0) return [];
    return mileLabels(distances[distances.length - 1]).flatMap(({ mile, distanceM }) => {
      const at = pointAtDistance(points as RoutePoint[], distances, distanceM);
      return at ? [{ mile, position: [at.lat, at.lon] as [number, number], icon: labelIcon(String(mile), false) }] : [];
    });
  }, [points, distances]);
  const ends = useMemo(() => {
    if (points.length === 0) return [];
    const at = (p: { lat: number; lon: number }): [number, number] => [p.lat, p.lon];
    const start = at(points[0]);
    const finish = at(points[points.length - 1]);
    if (latLng(start).distanceTo(finish) <= LOOP_M) {
      return [{ label: "S/F", position: start, icon: labelIcon("S/F", true) }];
    }
    return [
      { label: "F", position: finish, icon: labelIcon("F", true) },
      { label: "S", position: start, icon: labelIcon("S", true) },
    ];
  }, [points]);
  const legend = LEGEND.filter(({ category }) => markers.some((m) => m.category === category));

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

  return (
    // `isolate` keeps Leaflet's high z-indexes under the rest of the page.
    <div className={`${heightClass} relative isolate overflow-hidden rounded-xl border border-black/10 bg-white`}>
      <MapContainer center={start} zoom={13} scrollWheelZoom={true} style={{ height: "100%", width: "100%" }}>
        <LayersControl position="topright">
          <LayersControl.BaseLayer checked name="Topo">
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, SRTM | Style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>)'
              url="https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png"
              maxZoom={17}
            />
          </LayersControl.BaseLayer>
          <LayersControl.BaseLayer name="Streets">
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              maxZoom={19}
            />
          </LayersControl.BaseLayer>
        </LayersControl>
        <ScaleControl position="topleft" metric={false} />

        {/* White edge so the route stands out from trails and contour lines. */}
        <Polyline positions={positions} pathOptions={{ color: "white", weight: 8, opacity: 0.9 }} interactive={false} />
        <Polyline positions={positions} pathOptions={{ color: ROUTE_COLOR, weight: 4 }} interactive={false} />
        {/* Invisible and wide, so hovering and clicking don't need precision. */}
        <Polyline
          positions={positions}
          pathOptions={{ color: ROUTE_COLOR, weight: 24, opacity: 0 }}
          eventHandlers={polylineEventHandlers}
        />

        {miles.map((m) => (
          <Marker key={m.mile} position={m.position} icon={m.icon} interactive={false} keyboard={false} zIndexOffset={-1000} />
        ))}
        {ends.map((e) => (
          <Marker key={e.label} position={e.position} icon={e.icon} interactive={false} keyboard={false} zIndexOffset={-900} />
        ))}

        {hoverPoint && (
          <CircleMarker
            center={[hoverPoint.lat, hoverPoint.lon]}
            radius={8}
            pathOptions={{ color: "white", fillColor: "#f59e0b", fillOpacity: 1, weight: 2 }}
            interactive={false}
          />
        )}
        {groups.map(({ id, lead, others }) => {
          const isStation = lead.category === "AID_STATION";
          const events = isStation ? others : [lead, ...others];
          return (
            <Marker key={id} position={[lead.lat, lead.lon]} icon={iconCache.get(`${lead.category}:${lead.subtype}`)}>
              <Popup>
                <div className="text-xs text-black/60">{when(lead)}</div>
                {isStation && <div className="font-semibold">{lead.label}</div>}
                {events.map((m) => (
                  <div key={m.id}>{m.label}</div>
                ))}
              </Popup>
            </Marker>
          );
        })}
        <FitBounds bounds={bounds} />
      </MapContainer>

      {legend.length > 0 && (
        <ul className="pointer-events-none absolute bottom-10 right-2 z-[1000] flex gap-3 rounded-md bg-white/90 px-2 py-1 text-xs shadow-sm">
          {legend.map(({ category, label }) => (
            <li key={category} className="flex items-center gap-1">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: iconAndColorFor(category, "").color }}
              />
              {label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
