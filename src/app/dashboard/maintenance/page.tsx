"use client";

import { useEffect, useState, useCallback } from "react";
import AppShell from "@/components/AppShell";
import { StatusPill } from "@/components/StatusPill";

type WorkOrder = {
  id: string;
  issueText: string;
  diagnosis: string | null;
  workNotes: string | null;
  workStatus: string;
  openedAt: string;
  closedAt: string | null;
  version: number;
  vehicle: { id: string; registration: string; model: string; vehicleStatus: string };
  reporter: { fullName: string; role: string };
  technician: { id: string; fullName: string } | null;
};

type Vehicle = { id: string; registration: string; model: string };
type TechUser = { id: string; fullName: string; role: string; active: boolean };

export default function MaintenancePage() {
  const [orders, setOrders] = useState<WorkOrder[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [techs, setTechs] = useState<TechUser[]>([]);
  const [role, setRole] = useState("Manager");

  const [vehicleId, setVehicleId] = useState("");
  const [issueText, setIssueText] = useState("");
  const [techPick, setTechPick] = useState<Record<string, string>>({});
  const [diagMap, setDiagMap] = useState<Record<string, string>>({});
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const meRes = await fetch("/api/auth/me");
    let r = "Manager";
    if (meRes.ok) {
      r = (await meRes.json()).user.role;
      setRole(r);
    }

    const [woRes, vRes] = await Promise.all([
      fetch("/api/work-orders"),
      fetch("/api/vehicles"),
    ]);
    if (woRes.ok) setOrders((await woRes.json()).workOrders || []);
    if (vRes.ok) {
      const vh = (await vRes.json()).vehicles || [];
      setVehicles(vh);
      if (!vehicleId && vh[0]) setVehicleId(vh[0].id);
    }

    if (r === "Manager") {
      const uRes = await fetch("/api/users");
      if (uRes.ok) {
        const allU: TechUser[] = (await uRes.json()).users || [];
        setTechs(allU.filter((u) => u.role === "Technician" && u.active));
      }
    }
  }, [vehicleId]);

  useEffect(() => {
    load();
  }, [load]);

  async function reportIssue(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    const res = await fetch("/api/work-orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vehicleId, issueText }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || "Failed to report issue");
    setMsg(`Work order created for ${d.workOrder.vehicle.registration}`);
    setIssueText("");
    load();
  }

  async function allocate(wo: WorkOrder) {
    setMsg("");
    setErr("");
    const technicianId = techPick[wo.id] || techs[0]?.id;
    if (!technicianId) return setErr("No active technician available");

    const res = await fetch(`/api/work-orders/${wo.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "allocate",
        technicianId,
        expectedVersion: wo.version,
      }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || "Allocation failed");
    setMsg(`Allocated ${wo.vehicle.registration} to workshop; vehicle set to Maintenance.`);
    load();
  }

  async function completeWork(wo: WorkOrder) {
    setMsg("");
    setErr("");
    const res = await fetch(`/api/work-orders/${wo.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "complete",
        diagnosis: diagMap[wo.id] || "Thermal & inverter check passed",
        workNotes: notesMap[wo.id] || "Replaced coolant sensor",
        expectedVersion: wo.version,
      }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || "Completion failed");
    setMsg(`Repair completed for ${wo.vehicle.registration}`);
    load();
  }

  async function closeOrder(wo: WorkOrder) {
    setMsg("");
    setErr("");
    const res = await fetch(`/api/work-orders/${wo.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "close", expectedVersion: wo.version }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || "Closure failed");
    setMsg(
      d.vehicleRestored
        ? `Closed work order; ${wo.vehicle.registration} restored to Available.`
        : `Closed work order; other open work orders remain on ${wo.vehicle.registration}.`
    );
    load();
  }

  return (
    <AppShell title="Maintenance & Workshop Work Orders">
      {msg && <div className="mb-4 px-3 py-2 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{msg}</div>}
      {err && <div className="mb-4 px-3 py-2 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">{err}</div>}

      {(role === "Manager" || role === "Driver") && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs mb-6">
          <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Report Vehicle Fault / Open Work Order</h2>
          <form onSubmit={reportIssue} className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="px-3 py-1.5 border border-[#E2E8F0] rounded bg-white">
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.registration} — {v.model}</option>
              ))}
            </select>
            <input
              required
              minLength={4}
              placeholder="Describe fault (e.g. Rear regenerative brake warning)"
              value={issueText}
              onChange={(e) => setIssueText(e.target.value)}
              className="md:col-span-2 px-3 py-1.5 border border-[#E2E8F0] rounded"
            />
            <button type="submit" className="py-1.5 px-3 bg-[#0F766E] text-white font-medium rounded cursor-pointer">
              Submit Issue Report
            </button>
          </form>
        </div>
      )}

      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs overflow-x-auto">
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Work Orders ({orders.length})</h2>
        <div className="space-y-3">
          {orders.map((wo) => (
            <div key={wo.id} className="p-3.5 rounded border border-[#E2E8F0] bg-[#F8FAFC] flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono-num text-sm font-semibold">{wo.vehicle.registration}</span>
                  <span className="text-xs text-[#64748B] ml-2">{wo.vehicle.model}</span>
                  <span className="text-xs text-[#64748B] ml-2">• Reported by {wo.reporter.fullName}</span>
                </div>
                <StatusPill status={wo.workStatus} />
              </div>

              <p className="text-xs text-[#0F172A]">
                <strong>Issue:</strong> {wo.issueText}
              </p>

              {wo.diagnosis && (
                <p className="text-xs text-[#475569]">
                  <strong>Diagnosis:</strong> {wo.diagnosis} {wo.workNotes ? `• Notes: ${wo.workNotes}` : ""}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {role === "Manager" && wo.workStatus === "Open" && (
                  <>
                    <select
                      value={techPick[wo.id] ?? techs[0]?.id ?? ""}
                      onChange={(e) => setTechPick({ ...techPick, [wo.id]: e.target.value })}
                      className="px-2.5 py-1 text-xs border border-[#E2E8F0] rounded bg-white"
                    >
                      {techs.map((t) => (
                        <option key={t.id} value={t.id}>{t.fullName}</option>
                      ))}
                    </select>
                    <button onClick={() => allocate(wo)} className="px-3 py-1 bg-[#0F766E] text-white text-xs rounded cursor-pointer">
                      Allocate to Workshop
                    </button>
                  </>
                )}

                {(role === "Technician" || role === "Manager") && wo.workStatus === "InProgress" && (
                  <>
                    <input
                      placeholder="Diagnosis"
                      value={diagMap[wo.id] ?? ""}
                      onChange={(e) => setDiagMap({ ...diagMap, [wo.id]: e.target.value })}
                      className="px-2.5 py-1 text-xs border border-[#E2E8F0] rounded bg-white"
                    />
                    <input
                      placeholder="Work notes"
                      value={notesMap[wo.id] ?? ""}
                      onChange={(e) => setNotesMap({ ...notesMap, [wo.id]: e.target.value })}
                      className="px-2.5 py-1 text-xs border border-[#E2E8F0] rounded bg-white"
                    />
                    <button onClick={() => completeWork(wo)} className="px-3 py-1 bg-[#0F172A] text-white text-xs rounded cursor-pointer">
                      Mark Repair Completed
                    </button>
                  </>
                )}

                {role === "Manager" && wo.workStatus === "Completed" && (
                  <button onClick={() => closeOrder(wo)} className="px-3 py-1 bg-[#0F766E] text-white text-xs rounded cursor-pointer">
                    Close & Restore Availability
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
