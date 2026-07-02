import { XMLParser } from "fast-xml-parser";

export type TrackPoint = {
  lat: number;
  lon: number;
  ele: number | null;
  time: string | null;
};

export type ParsedGpx = {
  points: TrackPoint[];
  distanceM: number;
  durationSec: number;
  startedAt: Date | null;
};

function toArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function haversineMeters(a: TrackPoint, b: TrackPoint): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function parseGpx(xml: string): ParsedGpx {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });
  const doc = parser.parse(xml);

  const gpx = doc.gpx;
  if (!gpx) throw new Error("Not a valid GPX file");

  const tracks = toArray(gpx.trk);
  const points: TrackPoint[] = [];

  for (const trk of tracks) {
    const segments = toArray(trk.trkseg);
    for (const seg of segments) {
      const trkpts = toArray(seg.trkpt);
      for (const pt of trkpts) {
        points.push({
          lat: parseFloat(pt["@_lat"]),
          lon: parseFloat(pt["@_lon"]),
          ele: pt.ele !== undefined ? parseFloat(pt.ele) : null,
          time: pt.time ?? null,
        });
      }
    }
  }

  if (points.length === 0) {
    const routePts = toArray(gpx.rte?.rtept);
    for (const pt of routePts) {
      points.push({
        lat: parseFloat(pt["@_lat"]),
        lon: parseFloat(pt["@_lon"]),
        ele: pt.ele !== undefined ? parseFloat(pt.ele) : null,
        time: pt.time ?? null,
      });
    }
  }

  if (points.length === 0) {
    throw new Error("No track or route points found in GPX file");
  }

  let distanceM = 0;
  for (let i = 1; i < points.length; i++) {
    distanceM += haversineMeters(points[i - 1], points[i]);
  }

  const first = points[0];
  const last = points[points.length - 1];
  let durationSec = 0;
  let startedAt: Date | null = null;
  if (first.time && last.time) {
    startedAt = new Date(first.time);
    durationSec = Math.max(
      0,
      Math.round((new Date(last.time).getTime() - startedAt.getTime()) / 1000)
    );
  }

  return { points, distanceM, durationSec, startedAt };
}
