"use client";

import { useEffect, useState, useCallback } from "react";
import AppShell from "@/components/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { CheckCircle2, XCircle } from "lucide-react";

type Trip = {
  id: string;
  origin: string;
  destination: string;
  distanceKm: number;
  plannedStart: string;
  plannedEnd: string;
  tripStatus: string;
  version: number;
  vehicle: { id: string; registration: string; model: string; capacityKWh: number; consumptionKWhKm: number } | null;
  driver: { id: string; licenceNumber: string; user: { fullName: string } } | null;
};

type FleetVehicle = {
  id: string;
  registration: string;
  model: string;
  capacityKWh: number;
  consumptionKWhKm: number;
  readiness: string;
  latestTelemetry: { soc: number } | null;
  fresh: boolean;
};

type Driver = {
  id: string;
  licenceNumber: string;
  licenceExpiry: string;
  available: boolean;
  user: { fullName: string };
};

type CheckResult = { checkName: string; passed: boolean; reason: string };

export default function TripsPage() {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [fleet, setFleet] = useState<FleetVehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [role, setRole] = useState<string>("Manager");

  const [origin, setOrigin] = useState("Salt Lake Sector V");
  const [destination, setDestination] = useState("Kolkata Airport (CCU)");
  const [distanceKm, setDistanceKm] = useState("24");
  const [vehicleId, setVehicleId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [validationChecks, setValidationChecks] = useState<CheckResult[] | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const meRes = await fetch("/api/auth/me");
    if (meRes.ok) setRole((await meRes.json()).user.role);

    const [tRes, fRes, dRes] = await Promise.all([
      fetch("/api/trips"),
      fetch("/api/fleet/status"),
      fetch("/api/drivers"),
    ]);
    if (tRes.ok) setTrips((await tRes.json()).trips || []);
    if (fRes.ok) {
      const fl = (await fRes.json()).fleet || [];
      setFleet(fl);
      if (!vehicleId && fl[0]) setVehicleId(fl[0].id);
    }
    if (dRes.ok) {
      const dr = (await dRes.json()).drivers || [];
      setDrivers(dr);
      if (!driverId && dr[0]) setDriverId(dr[0].id);
    }
  }, [vehicleId, driverId]);

  useEffect(() => {
    load();
  }, [load]);

  // Live client-side preview of 20% SoC & telemetry freshness
  const selectedVehicle = fleet.find((v) => v.id === vehicleId);
  const dist = Number(distanceKm) || 0;
  const reqKWh = selectedVehicle ? dist * selectedVehicle.consumptionKWhKm : 0;
  const currentSoC = selectedVehicle?.latestTelemetry?.soc ?? null;
  const postTripSoC =
    selectedVehicle && currentSoC !== null
      ? Number((currentSoC - (reqKWh / selectedVehicle.capacityKWh) * 100).toFixed(1))
      : null;

  async function createAndAssign(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    setValidationChecks(null);

    const start = new Date(Date.now() + 15 * 60 * 1000);
    const end = new Date(start.getTime() + 90 * 60 * 1000);

    const res = await fetch("/api/trips", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        origin,
        destination,
        distanceKm: Number(distanceKm),
        plannedStart: start.toISOString(),
        plannedEnd: end.toISOString(),
        vehicleId: vehicleId || null,
        driverId: driverId || null,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "Dispatch validation failed");
      if (d.details?.checks) setValidationChecks(d.details.checks);
      return;
    }
    if (d.validation?.checks) setValidationChecks(d.validation.checks);
    setMsg(`Trip ${d.trip.tripStatus}: ${d.trip.origin} → ${d.trip.destination}`);
    load();
  }

  async function runAction(t: Trip, action: string) {
    setMsg("");
    setErr("");
    const res = await fetch(`/api/trips/${t.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, expectedVersion: t.version }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || "Action failed");
    setMsg(`Trip ${t.id} updated to ${d.trip.tripStatus}`);
    load();
  }

  return (
    <AppShell title="Trip Planning & 20% Reserve Dispatch">
      {msg && <div className="mb-4 px-3 py-2 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{msg}</div>}
      {err && <div className="mb-4 px-3 py-2 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">{err}</div>}

      {role === "Manager" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          <div className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
            <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Plan & Assign Trip</h2>
            <form onSubmit={createAndAssign} className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-[#475569] mb-1">Origin</label>
                <input required value={origin} onChange={(e) => setOrigin(e.target.value)} className="w-full px-3 py-1.5 border border-[#E2E8F0] rounded" />
              </div>
              <div>
                <label className="block text-[#475569] mb-1">Destination</label>
                <input required value={destination} onChange={(e) => setDestination(e.target.value)} className="w-full px-3 py-1.5 border border-[#E2E8F0] rounded" />
              </div>
              <div>
                <label className="block text-[#475569] mb-1">Distance (km)</label>
                <input required type="number" step="0.5" value={distanceKm} onChange={(e) => setDistanceKm(e.target.value)} className="w-full px-3 py-1.5 border border-[#E2E8F0] rounded font-mono-num" />
              </div>
              <div>
                <label className="block text-[#475569] mb-1">Vehicle</label>
                <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="w-full px-3 py-1.5 border border-[#E2E8F0] rounded bg-white">
                  {fleet.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.registration} ({v.latestTelemetry ? `${v.latestTelemetry.soc.toFixed(0)}%` : "No Tel"} • {v.readiness})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[#475569] mb-1">Driver</label>
                <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className="w-full px-3 py-1.5 border border-[#E2E8F0] rounded bg-white">
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.user.fullName} (Exp: {d.licenceExpiry.slice(0, 10)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <button type="submit" className="w-full py-1.5 px-3 bg-[#0F766E] hover:bg-[#115E59] text-white font-medium rounded cursor-pointer">
                  Validate & Dispatch Trip
                </button>
              </div>
            </form>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
            <h2 className="text-sm font-semibold text-[#0F172A] mb-2">Pre-Dispatch Energy & Safety Check</h2>
            {selectedVehicle && (
              <div className="text-xs space-y-1.5 mb-3 p-2.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] font-mono-num">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Current SoC:</span>
                  <span>{currentSoC !== null ? `${currentSoC.toFixed(1)}%` : "N/A"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Trip Energy:</span>
                  <span>{reqKWh.toFixed(2)} kWh</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span className="text-[#64748B]">Est. Post-Trip SoC:</span>
                  <span className={postTripSoC !== null && postTripSoC >= 20 ? "text-emerald-700" : "text-rose-700"}>
                    {postTripSoC !== null ? `${postTripSoC}% (Min 20%)` : "N/A"}
                  </span>
                </div>
              </div>
            )}

            {validationChecks && (
              <div className="space-y-1.5">
                {validationChecks.map((c) => (
                  <div key={c.checkName} className="flex items-start gap-1.5 text-[11px]">
                    {c.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <span className="font-semibold">{c.checkName}:</span>{" "}
                      <span className="text-[#475569]">{c.reason}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Trips Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs overflow-x-auto">
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">All Trips ({trips.length})</h2>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[#E2E8F0] text-[#64748B] text-left">
              <th className="py-2">Route</th>
              <th className="py-2">Distance</th>
              <th className="py-2">Vehicle</th>
              <th className="py-2">Driver</th>
              <th className="py-2">Status</th>
              <th className="py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {trips.map((t) => (
              <tr key={t.id}>
                <td className="py-2 font-medium">{t.origin} → {t.destination}</td>
                <td className="py-2 font-mono-num">{t.distanceKm} km</td>
                <td className="py-2 font-mono-num">{t.vehicle?.registration || "-"}</td>
                <td className="py-2">{t.driver?.user.fullName || "-"}</td>
                <td className="py-2"><StatusPill status={t.tripStatus} /></td>
                <td className="py-2 text-right space-x-2">
                  {["Planned", "Assigned", "Accepted"].includes(t.tripStatus) && (
                    <button onClick={() => runAction(t, "cancel")} className="text-rose-700 hover:underline cursor-pointer">
                      Cancel
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
