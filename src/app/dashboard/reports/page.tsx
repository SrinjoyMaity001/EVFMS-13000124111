"use client";

import { useEffect, useState, useCallback } from "react";
import AppShell from "@/components/AppShell";
import { Download } from "lucide-react";

type Vehicle = { id: string; registration: string };

export default function ReportsPage() {
  const [type, setType] = useState<"trips" | "charging" | "maintenance">("trips");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [status, setStatus] = useState("");
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [kpis, setKpis] = useState<Record<string, number | string> | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch("/api/vehicles")
      .then((r) => (r.ok ? r.json() : { vehicles: [] }))
      .then((d) => setVehicles(d.vehicles || []));
  }, []);

  const buildQueryString = useCallback(() => {
    const p = new URLSearchParams({ type });
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (vehicleId) p.set("vehicleId", vehicleId);
    if (status) p.set("status", status);
    return p.toString();
  }, [type, from, to, vehicleId, status]);

  const loadReport = useCallback(async () => {
    setErr("");
    const res = await fetch(`/api/reports?${buildQueryString()}`);
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "Failed to load report");
      return;
    }
    setKpis(d.kpis);
    setColumns(d.columns || []);
    setRows(d.rows || []);
  }, [buildQueryString]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  return (
    <AppShell title="Operational Reports & CSV Export">
      {err && <div className="mb-4 px-3 py-2 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">{err}</div>}

      {/* KPI Summary Strip */}
      {kpis && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-3">
            <p className="text-[11px] text-[#64748B]">Active Vehicles</p>
            <p className="text-lg font-semibold font-mono-num">{kpis.totalActiveVehicles}</p>
          </div>
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-3">
            <p className="text-[11px] text-[#64748B]">Active Trips</p>
            <p className="text-lg font-semibold font-mono-num">{kpis.activeTrips}</p>
          </div>
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-3">
            <p className="text-[11px] text-[#64748B]">Completed Distance</p>
            <p className="text-lg font-semibold font-mono-num">{kpis.completedDistanceKm} km</p>
          </div>
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-3">
            <p className="text-[11px] text-[#64748B]">Charging Energy / Cost</p>
            <p className="text-lg font-semibold font-mono-num">{kpis.deliveredEnergyKWh} kWh / ₹{kpis.totalChargingCostINR}</p>
          </div>
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-3">
            <p className="text-[11px] text-[#64748B]">Open Maintenance (Current Snapshot)</p>
            <p className="text-lg font-semibold font-mono-num">{kpis.openMaintenanceCount}</p>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-3 text-xs items-end">
          <div>
            <label className="block text-[#475569] mb-1">Report Type</label>
            <select value={type} onChange={(e) => { setType(e.target.value as "trips" | "charging" | "maintenance"); setStatus(""); }} className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded bg-white">
              <option value="trips">Trips Report</option>
              <option value="charging">Charging Energy & Cost</option>
              <option value="maintenance">Maintenance Orders</option>
            </select>
          </div>
          <div>
            <label className="block text-[#475569] mb-1">From Date</label>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded font-mono-num" />
          </div>
          <div>
            <label className="block text-[#475569] mb-1">To Date</label>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded font-mono-num" />
          </div>
          <div>
            <label className="block text-[#475569] mb-1">Vehicle</label>
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded bg-white">
              <option value="">All Vehicles</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.registration}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[#475569] mb-1">Status</label>
            <input placeholder="e.g. Completed" value={status} onChange={(e) => setStatus(e.target.value)} className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded" />
          </div>
          <a
            href={`/api/reports/export?${buildQueryString()}`}
            className="inline-flex items-center justify-center gap-1.5 py-1.5 px-3 bg-[#0F766E] hover:bg-[#115E59] text-white font-medium rounded"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </a>
        </div>
      </div>

      {/* Filtered Rows Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs overflow-x-auto">
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">
          Filtered Rows ({rows.length}) — Matches CSV Export 1:1
        </h2>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[#E2E8F0] text-[#64748B] text-left">
              {columns.map((c) => (
                <th key={c} className="py-2 pr-3 font-medium">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={Math.max(1, columns.length)} className="py-6 text-center text-[#64748B]">
                  No matching rows for the selected filters.
                </td>
              </tr>
            ) : (
              rows.map((r, idx) => (
                <tr key={idx}>
                  {Object.values(r).map((val, j) => (
                    <td key={j} className="py-2 pr-3 font-mono-num whitespace-nowrap">
                      {String(val)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
