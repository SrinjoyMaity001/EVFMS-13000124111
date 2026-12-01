"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Car,
  Route,
  Zap,
  Wrench,
  BarChart3,
  ShieldAlert,
  Radio,
  LogOut,
  KeyRound,
  Bell,
} from "lucide-react";

export type SessionUser = {
  userId: string;
  fullName: string;
  email: string;
  role: "Manager" | "Driver" | "Technician";
};

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, roles: ["Manager", "Driver", "Technician"] },
  { href: "/dashboard/fleet", label: "Vehicles & Drivers", icon: Car, roles: ["Manager"] },
  { href: "/dashboard/trips", label: "Trip Dispatch", icon: Route, roles: ["Manager", "Driver"] },
  { href: "/dashboard/charging", label: "Chargers & Billing", icon: Zap, roles: ["Manager"] },
  { href: "/dashboard/maintenance", label: "Maintenance", icon: Wrench, roles: ["Manager", "Driver", "Technician"] },
  { href: "/dashboard/reports", label: "Reports & CSV", icon: BarChart3, roles: ["Manager"] },
  { href: "/dashboard/audit", label: "Audit & Simulator", icon: ShieldAlert, roles: ["Manager"] },
];

export default function AppShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [alertCount, setAlertCount] = useState<number>(0);
  const [istTime, setIstTime] = useState<string>("");
  const [pwdOpen, setPwdOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwdMsg, setPwdMsg] = useState("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => {
        if (!r.ok) throw new Error("Unauthenticated");
        return r.json();
      })
      .then((d) => setUser(d.user))
      .catch(() => router.push("/login"));

    fetch("/api/alerts")
      .then((r) => (r.ok ? r.json() : { alerts: [] }))
      .then((d) => setAlertCount((d.alerts || []).length))
      .catch(() => {});

    const updateClock = () => {
      const now = new Date();
      setIstTime(
        now.toLocaleTimeString("en-IN", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        }) + " IST"
      );
    };
    updateClock();
    const t = setInterval(updateClock, 1000);
    return () => clearInterval(t);
  }, [router]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwdMsg("");
    const res = await fetch("/api/auth/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oldPassword, newPassword }),
    });
    const d = await res.json();
    if (!res.ok) {
      setPwdMsg(d.error || "Failed to update password");
      return;
    }
    setPwdOpen(false);
    router.push("/login");
  }

  const visibleNav = NAV_ITEMS.filter((item) => !user || item.roles.includes(user.role));

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* Fixed Left Sidebar (240px) */}
      <aside className="w-[240px] shrink-0 bg-white border-r border-[#E2E8F0] flex flex-col justify-between sticky top-0 h-screen">
        <div>
          <div className="h-14 px-4 border-b border-[#E2E8F0] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-[#0F172A]">EVFMS</span>
              <span className="w-2 h-2 rounded-full bg-emerald-500" title="System Online" />
            </div>
            <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-[#F0FDFA] text-[#0F766E] border border-[#0F766E]/20">
              v1.1
            </span>
          </div>

          <nav className="p-3 space-y-1">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                    active
                      ? "bg-[#0F172A] text-white"
                      : "text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* User Footer */}
        <div className="p-3 border-t border-[#E2E8F0] space-y-2">
          {user && (
            <div className="px-2 py-1">
              <p className="text-xs font-semibold text-[#0F172A] truncate">{user.fullName}</p>
              <p className="text-[11px] text-[#64748B] truncate">{user.role} • {user.email}</p>
            </div>
          )}
          <div className="flex gap-1.5">
            <button
              onClick={() => setPwdOpen(true)}
              className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 text-xs text-[#475569] hover:text-[#0F172A] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Password</span>
            </button>
            <button
              onClick={handleLogout}
              className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 text-xs text-rose-700 hover:bg-rose-50 bg-[#F8FAFC] border border-[#E2E8F0] rounded cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Slim Top Header (56px) */}
        <header className="h-14 bg-white border-b border-[#E2E8F0] px-6 flex items-center justify-between sticky top-0 z-10">
          <h1 className="text-base font-semibold text-[#0F172A]">{title}</h1>

          <div className="flex items-center gap-3">
            <span className="text-xs font-mono-num text-[#64748B] bg-[#F8FAFC] px-2.5 py-1 rounded border border-[#E2E8F0]">
              {istTime || "Syncing IST..."}
            </span>

            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#475569] hover:text-[#0F172A]"
            >
              <Bell className="w-3.5 h-3.5 text-amber-600" />
              <span>Alerts</span>
              <span className="font-mono-num px-1.5 py-0.2 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px]">
                {alertCount}
              </span>
            </Link>

            {user?.role === "Manager" && (
              <Link
                href="/dashboard/audit"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#F0FDFA] text-[#0F766E] border border-[#0F766E]/25 text-xs font-medium hover:bg-[#CCFBF1]"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Telemetry Simulator</span>
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1400px] w-full mx-auto">{children}</main>
      </div>

      {/* Password Change Modal */}
      {pwdOpen && (
        <div className="fixed inset-0 bg-slate-900/30 flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-lg w-full max-w-sm p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Change Password</h2>
            {pwdMsg && <p className="text-xs text-rose-700 mb-2">{pwdMsg}</p>}
            <form onSubmit={handleChangePassword} className="space-y-3">
              <input
                type="password"
                required
                placeholder="Current password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="New password (min 6 chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPwdOpen(false)}
                  className="px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs bg-[#0F766E] text-white rounded-md cursor-pointer"
                >
                  Update & Re-login
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
