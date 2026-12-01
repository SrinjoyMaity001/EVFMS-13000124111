"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";

export type MapVehicle = {
  id: string;
  registration: string;
  model: string;
  readiness: string;
  latestTelemetry: {
    latitude: number;
    longitude: number;
    soc: number;
    odometerKm: number;
    observedAt: string;
  } | null;
};

export default function FleetMap({ vehicles }: { vehicles: MapVehicle[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [22.5726, 88.4018],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 18,
    }).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!layerRef.current) return;
    layerRef.current.clearLayers();

    vehicles.forEach((v) => {
      if (!v.latestTelemetry) return;
      const color =
        v.readiness === "Ready"
          ? "#0F766E"
          : v.readiness === "Stale Telemetry"
          ? "#D97706"
          : "#E11D48";

      const marker = L.circleMarker(
        [v.latestTelemetry.latitude, v.latestTelemetry.longitude],
        {
          radius: 9,
          fillColor: color,
          color: "#FFFFFF",
          weight: 2,
          opacity: 1,
          fillOpacity: 0.9,
        }
      );

      marker.bindPopup(
        `<div style="font-family:Inter,sans-serif;font-size:12px;line-height:1.4">
          <strong>${v.registration}</strong><br/>
          <span style="color:#475569">${v.model}</span><br/>
          SoC: <b>${v.latestTelemetry.soc.toFixed(1)}%</b> • ${v.readiness}<br/>
          Odo: ${v.latestTelemetry.odometerKm.toLocaleString()} km
        </div>`
      );
      marker.addTo(layerRef.current!);
    });
  }, [vehicles]);

  return <div ref={containerRef} className="w-full h-[320px] rounded-md border border-[#E2E8F0] z-0" />;
}
