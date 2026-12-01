import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { evaluateVehicleAlerts } from "@/lib/alerts";

const telemetrySchema = z.object({
  readingId: z.string().min(2).optional(),
  vehicleId: z.string().min(1),
  observedAt: z.string().optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  soc: z.number().min(0).max(100),
  odometerKm: z.number().nonnegative(),
  source: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const simKey = req.headers.get("x-simulator-key")?.trim();
  const expectedKey = process.env.SIMULATOR_API_KEY || "evfms-sim-key-2026";
  const auth = await getAuthContext(req);

  const authorizedBySimKey = simKey && simKey === expectedKey;
  const authorizedByManager = auth && auth.role === "Manager";

  if (!authorizedBySimKey && !authorizedByManager) {
    return NextResponse.json({ error: "Unauthorized: valid simulator key or Manager session required" }, { status: 401 });
  }

  const raw = await req.json();
  const parsed = telemetrySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid telemetry reading", details: parsed.error.flatten() }, { status: 400 });
  }

  const body = parsed.data;
  const readingId = body.readingId?.trim() || `TEL-${crypto.randomUUID().slice(0, 8)}`;
  const observedAt = body.observedAt ? new Date(body.observedAt) : new Date();

  if (isNaN(observedAt.getTime())) {
    return NextResponse.json({ error: "Invalid observedAt timestamp" }, { status: 400 });
  }

  const now = new Date();
  if (observedAt.getTime() - now.getTime() > 60 * 1000) {
    return NextResponse.json(
      { error: "Timestamp cannot be more than 60 seconds in the future", code: "FUTURE_TIMESTAMP" },
      { status: 400 }
    );
  }

  const vehicle = await prisma.vehicle.findUnique({ where: { id: body.vehicleId } });
  if (!vehicle || vehicle.archived) {
    return NextResponse.json({ error: "Unknown or archived vehicle", code: "UNKNOWN_VEHICLE" }, { status: 404 });
  }

  const dup = await prisma.telemetry.findUnique({ where: { id: readingId } });
  if (dup) {
    return NextResponse.json({ error: `Duplicate readingId: ${readingId}`, code: "DUPLICATE_READING" }, { status: 409 });
  }

  const reading = await prisma.$transaction(async (tx) => {
    const created = await tx.telemetry.create({
      data: {
        id: readingId,
        vehicleId: body.vehicleId,
        observedAt,
        latitude: body.latitude,
        longitude: body.longitude,
        soc: body.soc,
        odometerKm: body.odometerKm,
        source: body.source?.trim() || (authorizedBySimKey ? "Simulator-OBD" : "Manager-Simulator"),
      },
    });

    await evaluateVehicleAlerts(tx, body.vehicleId, now);

    await tx.auditEvent.create({
      data: {
        actorId: auth?.userId ?? "TELEMETRY_SIMULATOR",
        action: "TELEMETRY_INGEST",
        objectType: "Telemetry",
        objectId: created.id,
        outcome: "Accepted",
        details: `Ingested ${vehicle.registration} SoC=${created.soc}%, Odo=${created.odometerKm}km`,
        requestId: readingId,
      },
    });

    return created;
  });

  return NextResponse.json({ reading, accepted: true }, { status: 201 });
}
