"use client";

import { useEffect, useState, useCallback } from "react";
import AppShell from "@/components/AppShell";
import { StatusPill } from "@/components/StatusPill";

type AuditEvent = {
  id: string;
  actorId: string;
  action: string;
  objectType: string;
  objectId: string;
  outcome: string;
  details: string;
  occurredAt: string;
  requestId: string;
};

type Vehicle = { id: string; registration: string; model: string };

export default function AuditSimulatorPage() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [outcomeFilter, setOutcomeFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");

  // Telemetry simulator form
  const [vehicleId, setVehicleId] = useState("");
  const [lat, setLat] = useState("22.5726");
  const [lng, setLng] = useState("88.4312");
  const [soc, setSoc] = useState("78.5");
  const [odo, setOdo] = useState("18445");
  const [simMsg, setSimMsg] = useState("");
  const [simErr, setSimErr] = useState("");

  const load = useCallback(async () => {
    const p = new URLSearchParams();
    if (outcomeFilter) p.set("outcome", outcomeFilter);
    if (actionFilter) p.set("action", actionFilter);

    const [aRes, vRes] = await Promise.all([
      fetch(`/api/audit?${p.toString()}`),
      fetch("/api/vehicles"),
    ]);
    if (aRes.ok) setEvents((await aRes.json()).events || []);
    if (vRes.ok) {
      const vh = (await vRes.json()).vehicles || [];
      setVehicles(vh);
      if (!vehicleId && vh[0]) setVehicleId(vh[0].id);
    }
  }, [outcomeFilter, actionFilter, vehicleId]);

  useEffect(() => {
    load();
  }, [load]);

  async function sendTelemetry(e: React.FormEvent) {
    e.preventDefault();
    setSimMsg("");
    setSimErr("");
    const res = await fetch("/api/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vehicleId,
        latitude: Number(lat),
        longitude: Number(lng),
        soc: Number(soc),
        odometerKm: Number(odo),
        observedAt: new Date().toISOString(),
        source: "Web-Telemetry-Simulator",
      }),
    });
    const d = await res.json();
    if (!res.ok) return setSimErr(d.error || "Telemetry rejected");
    setSimMsg(`Ingested Reading ${d.reading.id} (SoC ${d.reading.soc}%) & re-evaluated alerts.`);
    load();
  }

  return (
    <AppShell title="Transactional Audit Trail & Telemetry Simulator">
      {/* Live Telemetry Simulator Panel */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs mb-6">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">Simulated Vehicle Telemetry Injector (FR4 / FR5)</h2>
            <p className="text-xs text-[#64748B]">
              Push fresh GPS, SoC% and odometer readings to clear stale/low-battery alerts or test validation.
            </p>
          </div>
          <span className="text-[11px] font-mono-num px-2 py-0.5 rounded bg-[#F0FDFA] text-[#0F766E] border border-[#0F766E]/25">
            POST /api/telemetry
          </span>
        </div>

        {simMsg && <div className="mb-3 px-3 py-1.5 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{simMsg}</div>}
        {simErr && <div className="mb-3 px-3 py-1.5 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">{simErr}</div>}

        <form onSubmit={sendTelemetry} className="grid grid-cols-2 md:grid-cols-6 gap-3 text-xs items-end">
          <div className="col-span-2 md:col-span-1">
            <label className="block text-[#475569] mb-1">Vehicle</label>
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded bg-white">
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.registration}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[#475569] mb-1">Latitude</label>
            <input type="number" step="0.0001" value={lat} onChange={(e) => setLat(e.target.value)} className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded font-mono-num" />
          </div>
          <div>
            <label className="block text-[#475569] mb-1">Longitude</label>
            <input type="number" step="0.0001" value={lng} onChange={(e) => setLng(e.target.value)} className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded font-mono-num" />
          </div>
          <div>
            <label className="block text-[#475569] mb-1">Battery SoC (%)</label>
            <input type="number" step="0.5" min="0" max="100" value={soc} onChange={(e) => setSoc(e.target.value)} className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded font-mono-num" />
          </div>
          <div>
            <label className="block text-[#475569] mb-1">Odometer (km)</label>
            <input type="number" step="1" value={odo} onChange={(e) => setOdo(e.target.value)} className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded font-mono-num" />
          </div>
          <button type="submit" className="py-1.5 px-3 bg-[#0F766E] hover:bg-[#115E59] text-white font-medium rounded cursor-pointer">
            Send Reading
          </button>
        </form>
      </div>

      {/* Audit Trail */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 className="text-sm font-semibold text-[#0F172A]">Immutable Non-Secret Audit Log ({events.length})</h2>
          <div className="flex gap-2 text-xs">
            <input
              placeholder="Filter action (e.g. TRIP_)"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="px-2.5 py-1 border border-[#E2E8F0] rounded"
            />
            <select value={outcomeFilter} onChange={(e) => setOutcomeFilter(e.target.value)} className="px-2.5 py-1 border border-[#E2E8F0] rounded bg-white">
              <option value="">All Outcomes</option>
              <option value="Accepted">Accepted</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
        </div>

        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[#E2E8F0] text-[#64748B] text-left">
              <th className="py-2">Timestamp</th>
              <th className="py-2">Action</th>
              <th className="py-2">Object</th>
              <th className="py-2">Outcome</th>
              <th className="py-2">Details</th>
              <th className="py-2">Request ID</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {events.map((ev) => (
              <tr key={ev.id}>
                <td className="py-2 font-mono-num text-[#64748B] whitespace-nowrap">
                  {new Date(ev.occurredAt).toLocaleString()}
                </td>
                <td className="py-2 font-mono-num font-medium">{ev.action}</td>
                <td className="py-2 font-mono-num">{ev.objectType}</td>
                <td className="py-2"><StatusPill status={ev.outcome} /></td>
                <td className="py-2 text-[#475569]">{ev.details}</td>
                <td className="py-2 font-mono-num text-[11px] text-[#64748B]">{ev.requestId.slice(0, 14)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
