"use client";

import dynamic from "next/dynamic";

const RouteMap = dynamic(() => import("@/components/RouteMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[460px] rounded-xl border border-black/10 bg-white animate-pulse" />
  ),
});

export default RouteMap;
