"use client";

import { useEffect, useState, useCallback } from "react";
import AppShell from "@/components/AppShell";
import { StatusPill } from "@/components/StatusPill";

type Charger = {
  id: string;
  name: string;
  location: string;
  connectorType: string;
  powerKW: number;
  enabled: boolean;
  version: number;
};

type Booking = {
  id: string;
  startAt: string;
  endAt: string;
  targetSoC: number;
  tariffINRkWh: number;
  bookingStatus: string;
  version: number;
  vehicle: { id: string; registration: string; connectorType: string };
  charger: { id: string; name: string; connectorType: string };
  chargeSession: {
    id: string;
    startMeterKWh: number;
    endMeterKWh: number | null;
    deliveredKWh: number | null;
    costINR: number | null;
    sessionStatus: string;
    version: number;
  } | null;
};

type Vehicle = { id: string; registration: string; connectorType: string };

export default function ChargingPage() {
  const [chargers, setChargers] = useState<Charger[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vehicleId, setVehicleId] = useState("");
  const [chargerId, setChargerId] = useState("");
  const [targetSoC, setTargetSoC] = useState("90");
  const [tariff, setTariff] = useState("14.50");
  const [endMeters, setEndMeters] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const [cRes, bRes, vRes] = await Promise.all([
      fetch("/api/chargers"),
      fetch("/api/bookings"),
      fetch("/api/vehicles"),
    ]);
    if (cRes.ok) {
      const ch = (await cRes.json()).chargers || [];
      setChargers(ch);
      if (!chargerId && ch[0]) setChargerId(ch[0].id);
    }
    if (bRes.ok) setBookings((await bRes.json()).bookings || []);
    if (vRes.ok) {
      const vh = (await vRes.json()).vehicles || [];
      setVehicles(vh);
      if (!vehicleId && vh[0]) setVehicleId(vh[0].id);
    }
  }, [chargerId, vehicleId]);

  useEffect(() => {
    load();
  }, [load]);

  async function createBooking(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    const startAt = new Date(Date.now() + 10 * 60 * 1000);
    const endAt = new Date(startAt.getTime() + 60 * 60 * 1000);
    const res = await fetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vehicleId,
        chargerId,
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        targetSoC: Number(targetSoC),
        tariffINRkWh: Number(tariff),
      }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || "Booking failed");
    setMsg(`Reserved slot on ${d.booking.charger.name} for ${d.booking.vehicle.registration}`);
    load();
  }

  async function startSession(b: Booking) {
    setMsg("");
    setErr("");
    const res = await fetch("/api/charging-sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bookingId: b.id,
        startMeterKWh: 120.0,
        expectedVersion: b.version,
      }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || "Failed to start session");
    setMsg(`Started charging session (Start Meter: 120.0 kWh)`);
    load();
  }

  async function completeSession(b: Booking) {
    if (!b.chargeSession) return;
    setMsg("");
    setErr("");
    const endVal = Number(endMeters[b.id] || b.chargeSession.startMeterKWh + 22.0);
    const res = await fetch(`/api/charging-sessions/${b.chargeSession.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endMeterKWh: endVal,
        expectedVersion: b.chargeSession.version,
      }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || "Failed to complete session");
    setMsg(`Completed: ${d.session.deliveredKWh} kWh delivered • Cost: ₹${d.session.costINR}`);
    load();
  }

  async function cancelBooking(b: Booking) {
    setMsg("");
    setErr("");
    const res = await fetch(`/api/bookings/${b.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel", expectedVersion: b.version }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || "Cancel failed");
    setMsg(`Cancelled booking ${b.id}`);
    load();
  }

  return (
    <AppShell title="Charging Stations, Reservations & INR Billing">
      {msg && <div className="mb-4 px-3 py-2 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{msg}</div>}
      {err && <div className="mb-4 px-3 py-2 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">{err}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <div className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
          <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Depot Chargers ({chargers.length})</h2>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[#64748B] text-left">
                <th className="py-2">Charger Name</th>
                <th className="py-2">Location</th>
                <th className="py-2">Connector</th>
                <th className="py-2">Power</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {chargers.map((c) => (
                <tr key={c.id}>
                  <td className="py-2 font-medium">{c.name}</td>
                  <td className="py-2 text-[#475569]">{c.location}</td>
                  <td className="py-2 font-mono-num">{c.connectorType}</td>
                  <td className="py-2 font-mono-num">{c.powerKW} kW</td>
                  <td className="py-2"><StatusPill status={c.enabled ? "Enabled" : "Disabled"} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
          <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Reserve Charging Slot</h2>
          <form onSubmit={createBooking} className="space-y-2.5 text-xs">
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="w-full px-3 py-1.5 border border-[#E2E8F0] rounded bg-white">
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.registration} ({v.connectorType})</option>
              ))}
            </select>
            <select value={chargerId} onChange={(e) => setChargerId(e.target.value)} className="w-full px-3 py-1.5 border border-[#E2E8F0] rounded bg-white">
              {chargers.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.connectorType} • {c.enabled ? "Enabled" : "Disabled"})</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min="1" max="100" value={targetSoC} onChange={(e) => setTargetSoC(e.target.value)} placeholder="Target SoC %" className="px-3 py-1.5 border border-[#E2E8F0] rounded font-mono-num" />
              <input type="number" step="0.5" value={tariff} onChange={(e) => setTariff(e.target.value)} placeholder="Tariff ₹/kWh" className="px-3 py-1.5 border border-[#E2E8F0] rounded font-mono-num" />
            </div>
            <button type="submit" className="w-full py-1.5 bg-[#0F766E] text-white font-medium rounded cursor-pointer">
              Confirm Reservation
            </button>
          </form>
        </div>
      </div>

      {/* Reservations & Sessions Ledger */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs overflow-x-auto">
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Charging Reservations & Energy Cost Ledger</h2>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[#E2E8F0] text-[#64748B] text-left">
              <th className="py-2">Vehicle</th>
              <th className="py-2">Charger</th>
              <th className="py-2">Tariff</th>
              <th className="py-2">Delivered</th>
              <th className="py-2">Cost (INR)</th>
              <th className="py-2">Status</th>
              <th className="py-2 text-right">Session Control</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {bookings.map((b) => (
              <tr key={b.id}>
                <td className="py-2 font-mono-num font-medium">{b.vehicle.registration}</td>
                <td className="py-2">{b.charger.name}</td>
                <td className="py-2 font-mono-num">₹{b.tariffINRkWh.toFixed(2)}/kWh</td>
                <td className="py-2 font-mono-num">
                  {b.chargeSession?.deliveredKWh != null ? `${b.chargeSession.deliveredKWh} kWh` : "-"}
                </td>
                <td className="py-2 font-mono-num font-semibold text-[#0F172A]">
                  {b.chargeSession?.costINR != null ? `₹${b.chargeSession.costINR.toFixed(2)}` : "-"}
                </td>
                <td className="py-2"><StatusPill status={b.bookingStatus} /></td>
                <td className="py-2 text-right space-x-2">
                  {b.bookingStatus === "Reserved" && (
                    <>
                      <button onClick={() => startSession(b)} className="px-2 py-1 bg-[#0F766E] text-white rounded text-[11px] cursor-pointer">
                        Start Session
                      </button>
                      <button onClick={() => cancelBooking(b)} className="text-rose-700 hover:underline text-[11px] cursor-pointer">
                        Cancel
                      </button>
                    </>
                  )}
                  {b.bookingStatus === "Active" && b.chargeSession && (
                    <span className="inline-flex items-center gap-1.5">
                      <input
                        type="number"
                        step="0.5"
                        placeholder="End kWh"
                        value={endMeters[b.id] ?? String(b.chargeSession.startMeterKWh + 22)}
                        onChange={(e) => setEndMeters({ ...endMeters, [b.id]: e.target.value })}
                        className="w-20 px-2 py-1 border border-[#E2E8F0] rounded font-mono-num text-[11px]"
                      />
                      <button onClick={() => completeSession(b)} className="px-2 py-1 bg-[#0F172A] text-white rounded text-[11px] cursor-pointer">
                        Complete
                      </button>
                    </span>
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
