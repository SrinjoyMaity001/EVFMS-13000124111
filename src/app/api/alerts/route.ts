import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const includeResolved = req.nextUrl.searchParams.get("resolved") === "true";

  let vehicleIdsFilter: string[] | null = null;
  if (auth.role === "Driver") {
    const driver = await prisma.driver.findUnique({ where: { userId: auth.userId } });
    if (!driver) return NextResponse.json({ alerts: [] });
    const trips = await prisma.trip.findMany({
      where: { driverId: driver.id, vehicleId: { not: null }, tripStatus: { in: ["Assigned", "Accepted", "InProgress"] } },
      select: { vehicleId: true },
    });
    vehicleIdsFilter = trips.map((t) => t.vehicleId!).filter(Boolean);
    if (vehicleIdsFilter.length === 0) return NextResponse.json({ alerts: [] });
  }

  const alerts = await prisma.alert.findMany({
    where: {
      ...(includeResolved ? {} : { resolvedAt: null }),
      ...(vehicleIdsFilter ? { vehicleId: { in: vehicleIdsFilter } } : {}),
    },
    include: {
      vehicle: { select: { id: true, registration: true, model: true } },
    },
    orderBy: [{ resolvedAt: "asc" }, { lastSeen: "desc" }],
  });

  return NextResponse.json({ alerts });
}
