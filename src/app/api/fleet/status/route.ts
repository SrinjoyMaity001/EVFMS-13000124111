import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { STALE_THRESHOLD_SECONDS } from "@/lib/alerts";

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let vehicleWhere: Record<string, unknown> = { archived: false };

  if (auth.role === "Driver") {
    const driver = await prisma.driver.findUnique({ where: { userId: auth.userId } });
    if (!driver) return NextResponse.json({ fleet: [] });

    const assignedTrips = await prisma.trip.findMany({
      where: {
        driverId: driver.id,
        tripStatus: { in: ["Assigned", "Accepted", "InProgress"] },
        vehicleId: { not: null },
      },
      select: { vehicleId: true },
    });
    const ids = assignedTrips.map((t) => t.vehicleId!).filter(Boolean);
    vehicleWhere = { archived: false, id: { in: ids } };
  }

  const vehicles = await prisma.vehicle.findMany({
    where: vehicleWhere,
    include: {
      telemetries: {
        orderBy: { observedAt: "desc" },
        take: 1,
      },
      alerts: {
        where: { resolvedAt: null },
      },
    },
    orderBy: { registration: "asc" },
  });

  const now = Date.now();
  const fleet = vehicles.map((v) => {
    const latest = v.telemetries[0] || null;
    const ageSeconds = latest ? Math.max(0, Math.round((now - latest.observedAt.getTime()) / 1000)) : null;
    const fresh = ageSeconds !== null && ageSeconds <= STALE_THRESHOLD_SECONDS;
    const readiness =
      v.vehicleStatus !== "Available"
        ? v.vehicleStatus
        : !fresh
        ? "Stale Telemetry"
        : latest && latest.soc < 20
        ? "Low Battery"
        : "Ready";

    return {
      ...v,
      latestTelemetry: latest,
      ageSeconds,
      fresh,
      readiness,
      activeAlertsCount: v.alerts.length,
    };
  });

  return NextResponse.json({ fleet });
}
