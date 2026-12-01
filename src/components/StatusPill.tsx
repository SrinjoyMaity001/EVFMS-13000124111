import React from "react";

const TONE_MAP: Record<string, string> = {
  // Emerald
  Available: "bg-emerald-50 text-emerald-800 border-emerald-200",
  Ready: "bg-emerald-50 text-emerald-800 border-emerald-200",
  Completed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  Closed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  Accepted: "bg-emerald-50 text-emerald-800 border-emerald-200",
  Active: "bg-emerald-50 text-emerald-800 border-emerald-200",
  Enabled: "bg-emerald-50 text-emerald-800 border-emerald-200",
  // Sky
  Assigned: "bg-sky-50 text-sky-800 border-sky-200",
  Reserved: "bg-sky-50 text-sky-800 border-sky-200",
  InProgress: "bg-sky-50 text-sky-800 border-sky-200",
  Planned: "bg-slate-100 text-slate-700 border-slate-200",
  Open: "bg-sky-50 text-sky-800 border-sky-200",
  // Amber
  Warning: "bg-amber-50 text-amber-800 border-amber-200",
  StaleTelemetry: "bg-amber-50 text-amber-800 border-amber-200",
  "Stale Telemetry": "bg-amber-50 text-amber-800 border-amber-200",
  // Rose
  Critical: "bg-rose-50 text-rose-800 border-rose-200",
  LowBattery: "bg-rose-50 text-rose-800 border-rose-200",
  "Low Battery": "bg-rose-50 text-rose-800 border-rose-200",
  Maintenance: "bg-rose-50 text-rose-800 border-rose-200",
  Rejected: "bg-rose-50 text-rose-800 border-rose-200",
  Cancelled: "bg-slate-100 text-slate-600 border-slate-200",
  Retired: "bg-slate-100 text-slate-600 border-slate-200",
  Disabled: "bg-slate-100 text-slate-600 border-slate-200",
};

export function StatusPill({ status }: { status: string }) {
  const cls = TONE_MAP[status] || "bg-slate-100 text-slate-700 border-slate-200";
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded border ${cls}`}>
      {status}
    </span>
  );
}
