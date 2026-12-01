"use client";

import { useEffect, useState, useCallback } from "react";
import AppShell from "@/components/AppShell";
import { StatusPill } from "@/components/StatusPill";

type Vehicle = {
  id: string;
  registration: string;
  model: string;
  capacityKWh: number;
  consumptionKWhKm: number;
  connectorType: string;
  vehicleStatus: string;
  archived: boolean;
  version: number;
};

type Driver = {
  id: string;
  licenceNumber: string;
  licenceExpiry: string;
  available: boolean;
  archived: boolean;
  version: number;
  user: { id: string; fullName: string; email: string; active: boolean };
};

type StaffUser = {
  id: string;
  fullName: string;
  email: string;
  role: string;
  active: boolean;
  version: number;
};

export default function FleetPage() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [search, setSearch] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Add vehicle form
  const [reg, setReg] = useState("");
  const [model, setModel] = useState("");
  const [cap, setCap] = useState("40.5");
  const [cons, setCons] = useState("0.145");
  const [conn, setConn] = useState("CCS2");

  // Add staff form
  const [uName, setUName] = useState("");
  const [uEmail, setUEmail] = useState("");
  const [uPwd, setUPwd] = useState("Demo@1234");
  const [uRole, setURole] = useState("Driver");

  const load = useCallback(async () => {
    const q = encodeURIComponent(search);
    const [vRes, dRes, uRes] = await Promise.all([
      fetch(`/api/vehicles?q=${q}`),
      fetch(`/api/drivers?q=${q}`),
      fetch(`/api/users`),
    ]);
    if (vRes.ok) setVehicles((await vRes.json()).vehicles || []);
    if (dRes.ok) setDrivers((await dRes.json()).drivers || []);
    if (uRes.ok) setUsers((await uRes.json()).users || []);
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  async function addVehicle(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    const res = await fetch("/api/vehicles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        registration: reg,
        model,
        capacityKWh: Number(cap),
        consumptionKWhKm: Number(cons),
        connectorType: conn,
      }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || "Failed to add vehicle");
    setMsg(`Added vehicle ${d.vehicle.registration}`);
    setReg("");
    setModel("");
    load();
  }

  async function archiveVehicle(v: Vehicle) {
    setMsg("");
    setErr("");
    const res = await fetch(`/api/vehicles/${v.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: true, expectedVersion: v.version }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || "Failed to archive");
    setMsg(`Archived ${v.registration}`);
    load();
  }

  async function addStaff(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName: uName, email: uEmail, password: uPwd, role: uRole }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || "Failed to create user");
    setMsg(`Created ${d.user.role} account for ${d.user.email}`);
    setUName("");
    setUEmail("");
    load();
  }

  async function toggleUserActive(u: StaffUser) {
    setMsg("");
    setErr("");
    const res = await fetch(`/api/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !u.active, expectedVersion: u.version }),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || "Failed to update user");
    setMsg(`${u.fullName} is now ${d.user.active ? "Active" : "Inactive"}`);
    load();
  }

  return (
    <AppShell title="Vehicles, Drivers & Staff Registry">
      {msg && <div className="mb-4 px-3 py-2 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{msg}</div>}
      {err && <div className="mb-4 px-3 py-2 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">{err}</div>}

      <div className="mb-4 flex items-center justify-between gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search registration, model, driver name or licence..."
          className="w-full max-w-md px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <div className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs overflow-x-auto">
          <h2 className="text-sm font-semibold text-[#0F172A] mb-3">EV Fleet Vehicles ({vehicles.length})</h2>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[#64748B] text-left">
                <th className="py-2">Registration</th>
                <th className="py-2">Model</th>
                <th className="py-2">Capacity</th>
                <th className="py-2">Cons.</th>
                <th className="py-2">Connector</th>
                <th className="py-2">Status</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {vehicles.map((v) => (
                <tr key={v.id}>
                  <td className="py-2 font-mono-num font-medium">{v.registration}</td>
                  <td className="py-2">{v.model}</td>
                  <td className="py-2 font-mono-num">{v.capacityKWh} kWh</td>
                  <td className="py-2 font-mono-num">{v.consumptionKWhKm} kWh/km</td>
                  <td className="py-2 font-mono-num">{v.connectorType}</td>
                  <td className="py-2"><StatusPill status={v.vehicleStatus} /></td>
                  <td className="py-2 text-right">
                    <button
                      onClick={() => archiveVehicle(v)}
                      className="text-[11px] text-rose-700 hover:underline cursor-pointer"
                    >
                      Archive
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
          <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Register New EV</h2>
          <form onSubmit={addVehicle} className="space-y-2.5 text-xs">
            <input required placeholder="Registration (e.g. WB-02-EV-1099)" value={reg} onChange={(e) => setReg(e.target.value)} className="w-full px-3 py-1.5 border border-[#E2E8F0] rounded" />
            <input required placeholder="Model (e.g. Tata Punch EV)" value={model} onChange={(e) => setModel(e.target.value)} className="w-full px-3 py-1.5 border border-[#E2E8F0] rounded" />
            <div className="grid grid-cols-2 gap-2">
              <input required type="number" step="0.1" placeholder="Capacity kWh" value={cap} onChange={(e) => setCap(e.target.value)} className="px-3 py-1.5 border border-[#E2E8F0] rounded font-mono-num" />
              <input required type="number" step="0.001" placeholder="kWh/km" value={cons} onChange={(e) => setCons(e.target.value)} className="px-3 py-1.5 border border-[#E2E8F0] rounded font-mono-num" />
            </div>
            <select value={conn} onChange={(e) => setConn(e.target.value)} className="w-full px-3 py-1.5 border border-[#E2E8F0] rounded bg-white">
              <option value="CCS2">CCS2</option>
              <option value="Type2">Type2</option>
              <option value="CHAdeMO">CHAdeMO</option>
            </select>
            <button type="submit" className="w-full py-1.5 bg-[#0F766E] text-white font-medium rounded cursor-pointer">
              Add Vehicle
            </button>
          </form>
        </div>
      </div>

      {/* Drivers & Staff Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs overflow-x-auto">
          <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Driver Profiles & Licences</h2>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[#64748B] text-left">
                <th className="py-2">Driver</th>
                <th className="py-2">Licence No.</th>
                <th className="py-2">Expiry</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {drivers.map((d) => {
                const expired = new Date(d.licenceExpiry) < new Date();
                return (
                  <tr key={d.id}>
                    <td className="py-2 font-medium">{d.user.fullName}</td>
                    <td className="py-2 font-mono-num">{d.licenceNumber}</td>
                    <td className={`py-2 font-mono-num ${expired ? "text-rose-700 font-semibold" : ""}`}>
                      {d.licenceExpiry.slice(0, 10)} {expired ? "(Expired)" : ""}
                    </td>
                    <td className="py-2"><StatusPill status={d.available ? "Available" : "Maintenance"} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
          <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Staff Accounts & RBAC</h2>
          <form onSubmit={addStaff} className="grid grid-cols-2 gap-2 mb-4 text-xs">
            <input required placeholder="Full Name" value={uName} onChange={(e) => setUName(e.target.value)} className="px-2.5 py-1.5 border border-[#E2E8F0] rounded" />
            <input required type="email" placeholder="Email" value={uEmail} onChange={(e) => setUEmail(e.target.value)} className="px-2.5 py-1.5 border border-[#E2E8F0] rounded" />
            <select value={uRole} onChange={(e) => setURole(e.target.value)} className="px-2.5 py-1.5 border border-[#E2E8F0] rounded bg-white">
              <option value="Driver">Driver</option>
              <option value="Technician">Technician</option>
              <option value="Manager">Manager</option>
            </select>
            <button type="submit" className="py-1.5 bg-[#0F172A] text-white font-medium rounded cursor-pointer">
              Create Account
            </button>
          </form>

          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[#64748B] text-left">
                <th className="py-1.5">Name</th>
                <th className="py-1.5">Role</th>
                <th className="py-1.5">State</th>
                <th className="py-1.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-1.5">
                    <span className="font-medium">{u.fullName}</span>
                    <span className="block text-[11px] text-[#64748B]">{u.email}</span>
                  </td>
                  <td className="py-1.5">{u.role}</td>
                  <td className="py-1.5"><StatusPill status={u.active ? "Active" : "Disabled"} /></td>
                  <td className="py-1.5 text-right">
                    <button onClick={() => toggleUserActive(u)} className="text-[11px] text-[#0F766E] hover:underline cursor-pointer">
                      {u.active ? "Deactivate" : "Activate"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
