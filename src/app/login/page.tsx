"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, ArrowRight } from "lucide-react";

const DEMO_ACCOUNTS = [
  { label: "Fleet Manager", name: "Srinjoy Maity", email: "manager@evfms.in", role: "Manager" },
  { label: "EV Driver", name: "Rohan Das", email: "rohan.driver@evfms.in", role: "Driver" },
  { label: "Maintenance Tech", name: "Debjit Roy", email: "debjit.tech@evfms.in", role: "Technician" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function doLogin(targetEmail: string, targetPassword: string) {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign-in failed");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error while signing in");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    doLogin(email, password);
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-[380px] bg-white border border-[#E2E8F0] rounded-lg shadow-xs p-6">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="w-8 h-8 rounded-md bg-[#0F766E] flex items-center justify-center text-white">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-base font-semibold tracking-tight text-[#0F172A]">EVFMS</span>
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
            </div>
            <p className="text-xs text-[#64748B]">EV Fleet Management System</p>
          </div>
        </div>

        <h1 className="text-lg font-semibold text-[#0F172A] mb-1">Sign in to operations</h1>
        <p className="text-xs text-[#64748B] mb-5">
          Role-based access for Fleet Managers, Drivers & Technicians.
        </p>

        {error && (
          <div className="mb-4 px-3 py-2 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">Email address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="manager@evfms.in"
              className="w-full px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#0F766E]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#0F766E]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2 px-3 bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <span>{loading ? "Signing in..." : "Sign in"}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#E2E8F0]">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#64748B] mb-2.5">
            Quick Demo Login (Password: Demo@1234)
          </p>
          <div className="grid grid-cols-1 gap-1.5">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                disabled={loading}
                onClick={() => {
                  setEmail(acc.email);
                  setPassword("Demo@1234");
                  doLogin(acc.email, "Demo@1234");
                }}
                className="w-full px-3 py-2 text-left bg-[#F8FAFC] hover:bg-[#F0FDFA] border border-[#E2E8F0] hover:border-[#0F766E]/40 rounded-md transition-colors flex items-center justify-between cursor-pointer"
              >
                <div>
                  <span className="text-xs font-medium text-[#0F172A] block">{acc.label}</span>
                  <span className="text-[11px] text-[#64748B] font-mono-num">{acc.email}</span>
                </div>
                <span className="text-[11px] font-medium text-[#0F766E]">{acc.name} →</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-4 text-[11px] text-[#64748B]">
        EVFMS Prototype • Srinjoy Maity (13000124111) • Techno Main Salt Lake
      </p>
    </div>
  );
}
