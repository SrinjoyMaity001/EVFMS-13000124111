"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, useCallback } from "react";
import AppShell, { SessionUser } from "@/components/AppShell";
import { StatusPill } from "@/components/StatusPill";
import type { MapVehicle } from "@/components/FleetMap";
import { CheckCircle2, AlertTriangle, Car, Route, Zap, Wrench } from "lucide-react";

const FleetMap = dynamic(() => import("@/components/FleetMap"), {
  ssr: false,
  loading: () => <div className="h-[320px] bg-slate-100 rounded-md animate-pulse" />,
});

type AlertItem = {
  id: string;
  alertType: string;
  severity: string;
  firstSeen: string;
  lastSeen: string;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
  vehicle: { id: string; registration: string; model: string };
};

type TripItem = {
  id: string;
  origin: string;
  destination: string;
  distanceKm: number;
  tripStatus: string;
  plannedStart: string;
  plannedEnd: string;
  version: number;
  vehicle: { registration: string; model: string } | null;
};

type WorkOrderItem = {
  id: string;
  issueText: string;
  diagnosis: string | null;
  workNotes: string | null;
  workStatus: string;
  openedAt: string;
  version: number;
  vehicle: { id: string; registration: string; model: string };
};

export default function DashboardOverviewPage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [fleet, setFleet] = useState<MapVehicle[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [kpis, setKpis] = useState<Record<string, number | string> | null>(null);
  const [trips, setTrips] = useState<TripItem[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderItem[]>([]);
  const [diagMap, setDiagMap] = useState<Record<string, string>>({});
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");

  const loadAll = useCallback(async () => {
    const meRes = await fetch("/api/auth/me");
    if (!meRes.ok) return;
    const meData = await meRes.json();
    const u: SessionUser = meData.user;
    setUser(u);

    const [fleetRes, alertRes] = await Promise.all([
      fetch("/api/fleet/status"),
      fetch("/api/alerts"),
    ]);
    if (fleetRes.ok) setFleet((await fleetRes.json()).fleet || []);
    if (alertRes.ok) setAlerts((await alertRes.json()).alerts || []);

    if (u.role === "Manager") {
      const repRes = await fetch("/api/reports?type=trips");
      if (repRes.ok) setKpis((await repRes.json()).kpis);
    } else if (u.role === "Driver") {
      const trRes = await fetch("/api/trips");
      if (trRes.ok) setTrips((await trRes.json()).trips || []);
    } else if (u.role === "Technician") {
      const woRes = await fetch("/api/work-orders");
      if (woRes.ok) setWorkOrders((await woRes.json()).workOrders || []);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function ackAlert(id: string) {
    setMsg("");
    const res = await fetch(`/api/alerts/${id}/ack`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      setMsg("Alert acknowledged (remains active until underlying condition clears).");
      loadAll();
    }
  }

  async function handleTripAction(trip: TripItem, action: string) {
    setMsg("");
    const res = await fetch(`/api/trips/${trip.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, expectedVersion: trip.version }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg(`Error: ${d.error}`);
      return;
    }
    setMsg(`Trip updated to ${d.trip.tripStatus}`);
    loadAll();
  }

  async function handleTechComplete(wo: WorkOrderItem) {
    setMsg("");
    const diagnosis = diagMap[wo.id] || "Inspected and resolved fault";
    const workNotes = notesMap[wo.id] || "Standard workshop bench test passed";
    const res = await fetch(`/api/work-orders/${wo.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "complete",
        diagnosis,
        workNotes,
        expectedVersion: wo.version,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg(`Error: ${d.error}`);
      return;
    }
    setMsg(`Work order ${wo.id} marked Completed.`);
    loadAll();
  }

  return (
    <AppShell title={user ? `${user.role} Overview` : "Dashboard Overview"}>
      {msg && (
        <div className="mb-4 px-3 py-2 rounded-md bg-[#F0FDFA] border border-[#0F766E]/30 text-xs text-[#0F766E]">
          {msg}
        </div>
      )}

      {/* MANAGER VIEW */}
      {user?.role === "Manager" && (
        <div className="space-y-6">
          {/* 5 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-[#64748B] mb-1">
                <span>Active Vehicles</span>
                <Car className="w-4 h-4 text-[#0F766E]" />
              </div>
              <p className="text-2xl font-semibold font-mono-num text-[#0F172A]">
                {kpis?.totalActiveVehicles ?? "-"}
              </p>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-[#64748B] mb-1">
                <span>Active Trips</span>
                <Route className="w-4 h-4 text-sky-600" />
              </div>
              <p className="text-2xl font-semibold font-mono-num text-[#0F172A]">
                {kpis?.activeTrips ?? "-"}
              </p>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-[#64748B] mb-1">
                <span>Completed Distance</span>
                <Route className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-semibold font-mono-num text-[#0F172A]">
                {kpis?.completedDistanceKm ?? 0} <span className="text-xs font-normal text-[#64748B]">km</span>
              </p>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-[#64748B] mb-1">
                <span>Charging Cost</span>
                <Zap className="w-4 h-4 text-amber-600" />
              </div>
              <p className="text-2xl font-semibold font-mono-num text-[#0F172A]">
                ₹{kpis?.totalChargingCostINR ?? 0}
              </p>
              <p className="text-[11px] text-[#64748B] font-mono-num">{kpis?.deliveredEnergyKWh ?? 0} kWh</p>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-[#64748B] mb-1">
                <span>Open Maintenance</span>
                <Wrench className="w-4 h-4 text-rose-600" />
              </div>
              <p className="text-2xl font-semibold font-mono-num text-[#0F172A]">
                {kpis?.openMaintenanceCount ?? 0}
              </p>
              <p className="text-[11px] text-[#64748B]">Current Snapshot</p>
            </div>
          </div>

          {/* Map + Active Alerts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">Live Kolkata Fleet Map</h2>
                  <p className="text-xs text-[#64748B]">Real-time vehicle GPS, SoC% & telemetry freshness</p>
                </div>
                <span className="text-[11px] font-mono-num text-[#64748B]">Stale threshold: 300s</span>
              </div>
              <FleetMap vehicles={fleet} />

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[#64748B] text-left">
                      <th className="py-2 font-medium">Vehicle</th>
                      <th className="py-2 font-medium">SoC</th>
                      <th className="py-2 font-medium">Odometer</th>
                      <th className="py-2 font-medium">Freshness</th>
                      <th className="py-2 font-medium">Readiness</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {fleet.map((v) => (
                      <tr key={v.id}>
                        <td className="py-2">
                          <span className="font-mono-num font-medium text-[#0F172A]">{v.registration}</span>
                          <span className="block text-[11px] text-[#64748B]">{v.model}</span>
                        </td>
                        <td className="py-2 font-mono-num">
                          {v.latestTelemetry ? `${v.latestTelemetry.soc.toFixed(1)}%` : "-"}
                        </td>
                        <td className="py-2 font-mono-num">
                          {v.latestTelemetry ? `${v.latestTelemetry.odometerKm.toLocaleString()} km` : "-"}
                        </td>
                        <td className="py-2 font-mono-num text-[#64748B]">
                          {(v as unknown as { fresh: boolean; ageSeconds: number | null }).fresh
                            ? `Fresh (${(v as unknown as { ageSeconds: number }).ageSeconds}s)`
                            : `Stale (${(v as unknown as { ageSeconds: number | null }).ageSeconds ?? "∞"}s)`}
                        </td>
                        <td className="py-2">
                          <StatusPill status={v.readiness} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Active Alerts Panel */}
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-[#0F172A]">Active Alerts</h2>
                <span className="text-xs font-mono-num text-[#64748B]">{alerts.length} unresolved</span>
              </div>
              <div className="space-y-3">
                {alerts.length === 0 ? (
                  <div className="p-4 text-center text-xs text-[#64748B] bg-[#F8FAFC] rounded-md border border-[#E2E8F0]">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 mx-auto mb-1" />
                    No active fleet alerts.
                  </div>
                ) : (
                  alerts.map((a) => (
                    <div key={a.id} className="p-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-mono-num text-xs font-semibold text-[#0F172A]">
                          {a.vehicle.registration}
                        </span>
                        <StatusPill status={a.alertType} />
                      </div>
                      <p className="text-[11px] text-[#64748B]">
                        Severity: <strong>{a.severity}</strong> • Last seen:{" "}
                        <span className="font-mono-num">{new Date(a.lastSeen).toLocaleTimeString()}</span>
                      </p>
                      {a.acknowledgedBy ? (
                        <p className="text-[11px] text-[#0F766E]">
                          Ack by {a.acknowledgedBy} at {new Date(a.acknowledgedAt!).toLocaleTimeString()}
                        </p>
                      ) : (
                        <button
                          onClick={() => ackAlert(a.id)}
                          className="w-full py-1 px-2 text-xs font-medium bg-white hover:bg-[#F0FDFA] text-[#0F766E] border border-[#0F766E]/30 rounded cursor-pointer"
                        >
                          Acknowledge Alert
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DRIVER VIEW */}
      {user?.role === "Driver" && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
            <h2 className="text-sm font-semibold text-[#0F172A] mb-3">My Assigned Trips</h2>
            {trips.length === 0 ? (
              <p className="text-xs text-[#64748B]">No trips currently assigned.</p>
            ) : (
              <div className="space-y-3">
                {trips.map((t) => (
                  <div key={t.id} className="p-3.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[#0F172A]">
                          {t.origin} → {t.destination}
                        </span>
                        <StatusPill status={t.tripStatus} />
                      </div>
                      <p className="text-xs text-[#64748B] mt-1 font-mono-num">
                        {t.vehicle?.registration || "Unassigned"} • {t.distanceKm} km • Planned:{" "}
                        {new Date(t.plannedStart).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {t.tripStatus === "Assigned" && (
                        <>
                          <button
                            onClick={() => handleTripAction(t, "accept")}
                            className="px-3 py-1.5 text-xs font-medium bg-[#0F766E] text-white rounded cursor-pointer"
                          >
                            Accept Trip
                          </button>
                          <button
                            onClick={() => handleTripAction(t, "reject")}
                            className="px-3 py-1.5 text-xs font-medium bg-white border border-rose-200 text-rose-700 rounded cursor-pointer"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {t.tripStatus === "Accepted" && (
                        <button
                          onClick={() => handleTripAction(t, "start")}
                          className="px-3 py-1.5 text-xs font-medium bg-[#0F766E] text-white rounded cursor-pointer"
                        >
                          Start Trip (20% Reserve Check)
                        </button>
                      )}
                      {t.tripStatus === "InProgress" && (
                        <button
                          onClick={() => handleTripAction(t, "complete")}
                          className="px-3 py-1.5 text-xs font-medium bg-[#0F172A] text-white rounded cursor-pointer"
                        >
                          Complete Trip
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
              <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Assigned Vehicle Status</h2>
              {fleet.length === 0 ? (
                <p className="text-xs text-[#64748B]">No active vehicle assigned.</p>
              ) : (
                fleet.map((v) => (
                  <div key={v.id} className="p-3 rounded border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between">
                    <div>
                      <p className="font-mono-num text-sm font-semibold">{v.registration}</p>
                      <p className="text-xs text-[#64748B]">{v.model}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono-num text-sm font-semibold text-[#0F766E]">
                        {v.latestTelemetry ? `${v.latestTelemetry.soc.toFixed(1)}% SoC` : "No Telemetry"}
                      </p>
                      <StatusPill status={v.readiness} />
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
              <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Assigned Vehicle Alerts</h2>
              {alerts.length === 0 ? (
                <p className="text-xs text-[#64748B]">No active alerts on your assigned vehicle.</p>
              ) : (
                alerts.map((a) => (
                  <div key={a.id} className="p-3 rounded border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      <span className="text-xs font-medium">{a.alertType}</span>
                    </div>
                    {!a.acknowledgedBy ? (
                      <button
                        onClick={() => ackAlert(a.id)}
                        className="px-2.5 py-1 text-xs border border-[#0F766E]/30 text-[#0F766E] rounded cursor-pointer"
                      >
                        Acknowledge
                      </button>
                    ) : (
                      <span className="text-[11px] text-[#64748B]">Ack by {a.acknowledgedBy}</span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TECHNICIAN VIEW */}
      {user?.role === "Technician" && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
          <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Assigned Maintenance Work Orders</h2>
          {workOrders.length === 0 ? (
            <p className="text-xs text-[#64748B]">No work orders assigned to you.</p>
          ) : (
            <div className="space-y-4">
              {workOrders.map((wo) => (
                <div key={wo.id} className="p-4 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-mono-num text-sm font-semibold text-[#0F172A]">
                        {wo.vehicle.registration}
                      </span>
                      <span className="text-xs text-[#64748B] ml-2">{wo.vehicle.model}</span>
                    </div>
                    <StatusPill status={wo.workStatus} />
                  </div>
                  <p className="text-xs text-[#0F172A]">
                    <strong>Reported Issue:</strong> {wo.issueText}
                  </p>
                  {wo.workStatus === "InProgress" ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      <input
                        type="text"
                        placeholder="Diagnosis findings (required)"
                        value={diagMap[wo.id] ?? ""}
                        onChange={(e) => setDiagMap({ ...diagMap, [wo.id]: e.target.value })}
                        className="px-3 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded"
                      />
                      <input
                        type="text"
                        placeholder="Repair / work notes"
                        value={notesMap[wo.id] ?? ""}
                        onChange={(e) => setNotesMap({ ...notesMap, [wo.id]: e.target.value })}
                        className="px-3 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded"
                      />
                      <button
                        onClick={() => handleTechComplete(wo)}
                        className="md:col-span-2 py-1.5 px-3 text-xs font-medium bg-[#0F766E] text-white rounded cursor-pointer w-fit"
                      >
                        Record Diagnosis & Complete Repair
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-[#475569]">
                      <strong>Diagnosis:</strong> {wo.diagnosis || "-"} • <strong>Notes:</strong> {wo.workNotes || "-"}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
