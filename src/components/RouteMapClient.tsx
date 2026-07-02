"use client";

import dynamic from "next/dynamic";

const RouteMap = dynamic(() => import("@/components/RouteMap"), {
  ssr: false,
  loading: () => (
    <div className="h-80 rounded-lg border border-black/10 dark:border-white/10 animate-pulse" />
  ),
});

export default RouteMap;
