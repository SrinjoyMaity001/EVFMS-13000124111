import fs from "fs";
import path from "path";
import assert from "assert";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SIM_KEY = process.env.SIMULATOR_API_KEY || "evfms-sim-key-2026";
const OUT_PATH = path.resolve(__dirname, "../../test_execution_results.json");

type TestCase = {
  id: string;
  fr: string;
  name: string;
  status: "PASS" | "FAIL";
  details: string;
};

const results: TestCase[] = [];

async function api(pathUrl: string, opts: { method?: string; token?: string; headers?: Record<string, string>; body?: unknown } = {}) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    ...(opts.headers || {}),
  };
  const res = await fetch(`${BASE}${pathUrl}`, {
    method: opts.method || "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json, raw: text };
}

async function runTest(id: string, fr: string, name: string, fn: () => Promise<string>) {
  try {
    const details = await fn();
    results.push({ id, fr, name, status: "PASS", details });
    console.log(`[PASS] ${id} (${fr}): ${name} -> ${details}`);
  } catch (err) {
    const details = err instanceof Error ? err.message : String(err);
    results.push({ id, fr, name, status: "FAIL", details });
    console.error(`[FAIL] ${id} (${fr}): ${name} -> ${details}`);
  }
}

async function main() {
  let managerToken = "";
  let driverToken = "";
  let techToken = "";
  let managerId = "";

  // FR1
  await runTest("TC-01", "FR1", "Reject invalid login credentials", async () => {
    const r = await api("/api/auth/login", { method: "POST", body: { email: "manager@evfms.in", password: "WrongPassword!" } });
    assert.strictEqual(r.status, 401);
    return "Returned 401 Unauthorized";
  });

  await runTest("TC-02", "FR1", "Valid Manager, Driver, Technician login & RBAC", async () => {
    const m = await api("/api/auth/login", { method: "POST", body: { email: "manager@evfms.in", password: "Demo@1234" } });
    assert.strictEqual(m.status, 200);
    managerToken = m.json.token as string;
    managerId = (m.json.user as { id: string }).id;

    const d = await api("/api/auth/login", { method: "POST", body: { email: "rohan.driver@evfms.in", password: "Demo@1234" } });
    assert.strictEqual(d.status, 200);
    driverToken = d.json.token as string;

    const t = await api("/api/auth/login", { method: "POST", body: { email: "debjit.tech@evfms.in", password: "Demo@1234" } });
    assert.strictEqual(t.status, 200);
    techToken = t.json.token as string;

    const forbidden = await api("/api/users", { token: driverToken });
    assert.strictEqual(forbidden.status, 403);
    return "All 3 roles authenticated; Driver blocked from /api/users with 403";
  });

  await runTest("TC-03", "FR1", "Block deactivating the final active Manager", async () => {
    const r = await api(`/api/users/${managerId}`, {
      method: "PATCH",
      token: managerToken,
      body: { active: false },
    });
    assert.strictEqual(r.status, 409);
    assert.strictEqual(r.json.code, "FINAL_MANAGER_LOCK");
    return "Blocked final manager deactivation with 409 FINAL_MANAGER_LOCK";
  });

  // FR2
  await runTest("TC-04", "FR2", "Reject duplicate vehicle registration", async () => {
    const r = await api("/api/vehicles", {
      method: "POST",
      token: managerToken,
      body: { registration: "WB-02-EV-1041", model: "Dup", capacityKWh: 40, consumptionKWhKm: 0.14, connectorType: "CCS2" },
    });
    assert.strictEqual(r.status, 409);
    return "Rejected duplicate registration WB-02-EV-1041 with 409";
  });

  // Fetch seeded entities for remaining tests
  const vehiclesRes = await api("/api/vehicles", { token: managerToken });
  const vehicles = vehiclesRes.json.vehicles as Array<{ id: string; registration: string; version: number }>;
  const v1041 = vehicles.find((v) => v.registration === "WB-02-EV-1041")!;
  const v1042 = vehicles.find((v) => v.registration === "WB-02-EV-1042")!;
  const v1043 = vehicles.find((v) => v.registration === "WB-02-EV-1043")!;
  const v1044 = vehicles.find((v) => v.registration === "WB-02-EV-1044")!;
  const v1045 = vehicles.find((v) => v.registration === "WB-02-EV-1045")!;

  const driversRes = await api("/api/drivers", { token: managerToken });
  const drivers = driversRes.json.drivers as Array<{ id: string; licenceNumber: string; user: { fullName: string } }>;
  const dRohan = drivers.find((d) => d.user.fullName === "Rohan Das")!;
  const dSubham = drivers.find((d) => d.user.fullName === "Subham Ghosh")!;
  const dArjun = drivers.find((d) => d.user.fullName === "Arjun Banerjee")!;

  // FR3 negative cases
  await runTest("TC-05", "FR3", "Reject trip dispatch with expired driver licence", async () => {
    const s = new Date(Date.now() + 7200e3).toISOString();
    const e = new Date(Date.now() + 10800e3).toISOString();
    const r = await api("/api/trips", {
      method: "POST",
      token: managerToken,
      body: { origin: "Salt Lake", destination: "Park Street", distanceKm: 10, plannedStart: s, plannedEnd: e, vehicleId: v1042.id, driverId: dArjun.id },
    });
    assert.strictEqual(r.status, 422, `Got ${r.status}: ${r.raw}`);
    return "Rejected Arjun Banerjee (expired 2025-05-01) with 422";
  });

  await runTest("TC-06", "FR3", "Reject trip dispatch with stale telemetry (>5 min)", async () => {
    const s = new Date(Date.now() + 7200e3).toISOString();
    const e = new Date(Date.now() + 10800e3).toISOString();
    const r = await api("/api/trips", {
      method: "POST",
      token: managerToken,
      body: { origin: "Salt Lake", destination: "Park Street", distanceKm: 10, plannedStart: s, plannedEnd: e, vehicleId: v1044.id, driverId: dSubham.id },
    });
    assert.strictEqual(r.status, 422, `Got ${r.status}: ${r.raw}`);
    return "Rejected WB-02-EV-1044 (12-min stale telemetry) with 422";
  });

  await runTest("TC-07", "FR3", "Reject trip violating 20% post-trip SoC reserve", async () => {
    const s = new Date(Date.now() + 7200e3).toISOString();
    const e = new Date(Date.now() + 10800e3).toISOString();
    const r = await api("/api/trips", {
      method: "POST",
      token: managerToken,
      body: { origin: "Sector V", destination: "Durgapur", distanceKm: 180, plannedStart: s, plannedEnd: e, vehicleId: v1042.id, driverId: dSubham.id },
    });
    assert.strictEqual(r.status, 422);
    return "Rejected 180 km trip on 68% SoC MG ZS EV (post-trip < 20%) with 422";
  });

  // FR4 & FR5
  await runTest("TC-08", "FR4", "Reject telemetry timestamp >60s in future", async () => {
    const future = new Date(Date.now() + 180 * 1000).toISOString();
    const r = await api("/api/telemetry", {
      method: "POST",
      headers: { "x-simulator-key": SIM_KEY },
      body: { vehicleId: v1041.id, latitude: 22.57, longitude: 88.43, soc: 80, odometerKm: 18425, observedAt: future },
    });
    assert.strictEqual(r.status, 400);
    assert.strictEqual(r.json.code, "FUTURE_TIMESTAMP");
    return "Rejected future telemetry (+180s) with 400 FUTURE_TIMESTAMP";
  });

  await runTest("TC-09", "FR5", "Alert acknowledge keeps alert active; fresh telemetry auto-resolves", async () => {
    const alertsRes = await api("/api/alerts", { token: managerToken });
    const alerts = alertsRes.json.alerts as Array<{ id: string; vehicleId: string; alertType: string }>;
    const staleAlert = alerts.find((a) => a.vehicleId === v1044.id && a.alertType === "StaleTelemetry");
    assert.ok(staleAlert, "Expected StaleTelemetry alert on WB-02-EV-1044");

    const ackRes = await api(`/api/alerts/${staleAlert.id}/ack`, { method: "POST", token: managerToken, body: {} });
    assert.strictEqual(ackRes.status, 200);
    assert.strictEqual((ackRes.json.alert as { resolvedAt: string | null }).resolvedAt, null);

    // Send fresh telemetry >= 20% SoC -> StaleTelemetry auto-resolves
    const telRes = await api("/api/telemetry", {
      method: "POST",
      headers: { "x-simulator-key": SIM_KEY },
      body: { vehicleId: v1044.id, latitude: 22.5839, longitude: 88.3428, soc: 72.0, odometerKm: 9545, observedAt: new Date().toISOString() },
    });
    assert.strictEqual(telRes.status, 201);

    const afterRes = await api("/api/alerts", { token: managerToken });
    const afterAlerts = afterRes.json.alerts as Array<{ id: string }>;
    assert.ok(!afterAlerts.some((a) => a.id === staleAlert.id), "Expected StaleTelemetry alert to auto-resolve");
    return "Ack preserved resolvedAt=null; fresh telemetry auto-resolved StaleTelemetry";
  });

  // FR6 & FR7
  const chargersRes = await api("/api/chargers", { token: managerToken });
  const chargers = chargersRes.json.chargers as Array<{ id: string; name: string; connectorType: string; enabled: boolean }>;
  const chCha = chargers.find((c) => c.connectorType === "CHAdeMO")!;
  const chCcs2 = chargers.find((c) => c.connectorType === "CCS2" && c.enabled)!;

  await runTest("TC-10", "FR6", "Reject disabled/incompatible charger booking", async () => {
    const s = new Date(Date.now() + 3600e3).toISOString();
    const e = new Date(Date.now() + 7200e3).toISOString();
    const r = await api("/api/bookings", {
      method: "POST",
      token: managerToken,
      body: { vehicleId: v1041.id, chargerId: chCha.id, startAt: s, endAt: e, targetSoC: 90, tariffINRkWh: 14.5 },
    });
    assert.strictEqual(r.status, 409);
    return "Rejected disabled CHAdeMO charger for CCS2 vehicle";
  });

  await runTest("TC-11", "FR7", "Charging session rejects decreasing meter & computes kWh/INR", async () => {
    const s = new Date(Date.now() + 18000e3).toISOString();
    const e = new Date(Date.now() + 21600e3).toISOString();
    const bRes = await api("/api/bookings", {
      method: "POST",
      token: managerToken,
      body: { vehicleId: v1042.id, chargerId: chCcs2.id, startAt: s, endAt: e, targetSoC: 90, tariffINRkWh: 15.0 },
    });
    assert.strictEqual(bRes.status, 201);
    const bookingId = (bRes.json.booking as { id: string }).id;

    const startRes = await api("/api/charging-sessions", {
      method: "POST",
      token: managerToken,
      body: { bookingId, startMeterKWh: 100.0 },
    });
    assert.strictEqual(startRes.status, 201);
    const sessionId = (startRes.json.session as { id: string }).id;

    const badEnd = await api(`/api/charging-sessions/${sessionId}`, {
      method: "PATCH",
      token: managerToken,
      body: { endMeterKWh: 90.0 },
    });
    assert.strictEqual(badEnd.status, 400);

    const goodEnd = await api(`/api/charging-sessions/${sessionId}`, {
      method: "PATCH",
      token: managerToken,
      body: { endMeterKWh: 120.0 },
    });
    assert.strictEqual(goodEnd.status, 200);
    const sess = goodEnd.json.session as { deliveredKWh: number; costINR: number };
    assert.strictEqual(sess.deliveredKWh, 20);
    assert.strictEqual(sess.costINR, 300);
    return "Rejected decreasing meter (400); computed 20 kWh * ₹15 = ₹300";
  });

  // FR8
  await runTest("TC-12", "FR8", "Block workshop allocation during InProgress trip", async () => {
    // Create, accept, start a short trip on v1041 + dRohan at +12h
    const s = new Date(Date.now() + 43200e3).toISOString();
    const e = new Date(Date.now() + 46800e3).toISOString();
    const tr = await api("/api/trips", {
      method: "POST",
      token: managerToken,
      body: { origin: "Sector V", destination: "New Town", distanceKm: 10, plannedStart: s, plannedEnd: e, vehicleId: v1041.id, driverId: dRohan.id },
    });
    assert.strictEqual(tr.status, 201, `Trip create failed: ${tr.raw}`);
    const tripId = (tr.json.trip as { id: string }).id;

    await api(`/api/trips/${tripId}`, { method: "PATCH", token: driverToken, body: { action: "accept" } });
    await api(`/api/trips/${tripId}`, { method: "PATCH", token: driverToken, body: { action: "start" } });

    const woRes = await api("/api/work-orders", {
      method: "POST",
      token: driverToken,
      body: { vehicleId: v1041.id, issueText: "Headlight flicker check" },
    });
    assert.strictEqual(woRes.status, 201);
    const woId = (woRes.json.workOrder as { id: string }).id;

    const usersRes = await api("/api/users", { token: managerToken });
    const tech = (usersRes.json.users as Array<{ id: string; role: string }>).find((u) => u.role === "Technician")!;

    const alloc = await api(`/api/work-orders/${woId}`, {
      method: "PATCH",
      token: managerToken,
      body: { action: "allocate", technicianId: tech.id },
    });
    assert.strictEqual(alloc.status, 409);
    assert.strictEqual(alloc.json.code, "RUNNING_TRIP_CONFLICT");

    // Complete trip cleanly
    await api(`/api/trips/${tripId}`, { method: "PATCH", token: driverToken, body: { action: "complete", endOdometer: 18430 } });
    return "Blocked workshop allocation during InProgress trip with 409 RUNNING_TRIP_CONFLICT";
  });

  // FR9
  await runTest("TC-13", "FR9", "Report rows match CSV export 1:1", async () => {
    const rep = await api("/api/reports?type=trips&status=Completed", { token: managerToken });
    assert.strictEqual(rep.status, 200);
    const rows = rep.json.rows as unknown[];

    const csv = await api("/api/reports/export?type=trips&status=Completed", { token: managerToken });
    assert.strictEqual(csv.status, 200);
    const csvLines = csv.raw.trim().split("\n");
    assert.strictEqual(csvLines.length - 1, rows.length);
    return `Verified exact row parity (${rows.length} rows) between UI JSON and CSV export`;
  });

  // FR10
  await runTest("TC-14", "FR10", "Optimistic concurrency (ExpectedVersion) & RequestID idempotency", async () => {
    const reqId = `idem-${Date.now()}`;
    const payload = { registration: `WB-02-EV-${Date.now().toString().slice(-4)}`, model: "Tata Punch EV", capacityKWh: 35, consumptionKWhKm: 0.13, connectorType: "CCS2" };

    const first = await api("/api/vehicles", { method: "POST", token: managerToken, headers: { "x-request-id": reqId }, body: payload });
    assert.strictEqual(first.status, 201);

    const replay = await api("/api/vehicles", { method: "POST", token: managerToken, headers: { "x-request-id": reqId }, body: payload });
    assert.strictEqual(replay.status, 201);
    assert.strictEqual((replay.json.vehicle as { id: string }).id, (first.json.vehicle as { id: string }).id);

    const conflict = await api("/api/vehicles", {
      method: "POST",
      token: managerToken,
      headers: { "x-request-id": reqId },
      body: { ...payload, model: "Modified Model" },
    });
    assert.strictEqual(conflict.status, 409);

    // ExpectedVersion conflict test
    const createdV = first.json.vehicle as { id: string; version: number };
    const stalePatch = await api(`/api/vehicles/${createdV.id}`, {
      method: "PATCH",
      token: managerToken,
      body: { model: "Updated", expectedVersion: 999 },
    });
    assert.strictEqual(stalePatch.status, 409);
    assert.strictEqual(stalePatch.json.code, "STALE_VERSION");

    // Audit secret exclusion check
    const audit = await api("/api/audit", { token: managerToken });
    assert.strictEqual(audit.status, 200);
    assert.ok(!audit.raw.includes("passwordHash"), "Audit output must never expose passwordHash");

    return "Verified RequestID replay, payload-mismatch 409, ExpectedVersion 409, and secret-free audit log";
  });

  const passed = results.filter((r) => r.status === "PASS").length;
  const summary = {
    executedAt: new Date().toISOString(),
    total: results.length,
    passed,
    failed: results.length - passed,
    results,
  };
  fs.writeFileSync(OUT_PATH, JSON.stringify(summary, null, 2));
  console.log(`\nVerification Complete: ${passed}/${results.length} PASSED. Saved to ${OUT_PATH}`);
  if (passed !== results.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
