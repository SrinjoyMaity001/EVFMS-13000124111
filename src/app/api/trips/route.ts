import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";
import { validateTripDispatch } from "@/lib/trip-validation";

const createTripSchema = z.object({
  origin: z.string().min(2),
  destination: z.string().min(2),
  distanceKm: z.number().positive(),
  plannedStart: z.string().min(1),
  plannedEnd: z.string().min(1),
  vehicleId: z.string().optional().nullable(),
  driverId: z.string().optional().nullable(),
  requestId: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let driverFilter = {};
  if (auth.role === "Driver") {
    const driver = await prisma.driver.findUnique({ where: { userId: auth.userId } });
    if (!driver) return NextResponse.json({ trips: [] });
    driverFilter = { driverId: driver.id };
  }

  const trips = await prisma.trip.findMany({
    where: driverFilter,
    include: {
      vehicle: true,
      driver: {
        include: {
          user: { select: { id: true, fullName: true, email: true } },
        },
      },
    },
    orderBy: { plannedStart: "desc" },
  });

  return NextResponse.json({ trips });
}

export async function POST(req: NextRequest) {
  const raw = await req.json();
  const parsed = createTripSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid trip payload", details: parsed.error.flatten() }, { status: 400 });
  }

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager"],
    action: "TRIP_CREATE",
    objectType: "Trip",
    body: parsed.data,
    handler: async (tx, _auth, body) => {
      const plannedStart = new Date(body.plannedStart);
      const plannedEnd = new Date(body.plannedEnd);
      if (isNaN(plannedStart.getTime()) || isNaN(plannedEnd.getTime()) || plannedEnd <= plannedStart) {
        throw new HttpError(400, "INVALID_WINDOW", "plannedEnd must be after plannedStart");
      }

      const hasAssignment = Boolean(body.vehicleId && body.driverId);
      if ((body.vehicleId && !body.driverId) || (!body.vehicleId && body.driverId)) {
        throw new HttpError(400, "PARTIAL_ASSIGNMENT", "Both vehicleId and driverId are required when assigning");
      }

      let validationResult = null;
      if (hasAssignment && body.vehicleId && body.driverId) {
        validationResult = await validateTripDispatch(tx, {
          vehicleId: body.vehicleId,
          driverId: body.driverId,
          distanceKm: body.distanceKm,
          plannedStart,
          plannedEnd,
        });
        if (!validationResult.eligible) {
          const failedReasons = validationResult.checks
            .filter((c) => !c.passed)
            .map((c) => `${c.checkName}: ${c.reason}`)
            .join("; ");
          throw new HttpError(422, "DISPATCH_VALIDATION_FAILED", failedReasons, validationResult);
        }
      }

      const trip = await tx.trip.create({
        data: {
          origin: body.origin.trim(),
          destination: body.destination.trim(),
          distanceKm: body.distanceKm,
          plannedStart,
          plannedEnd,
          vehicleId: body.vehicleId || null,
          driverId: body.driverId || null,
          tripStatus: hasAssignment ? "Assigned" : "Planned",
        },
        include: {
          vehicle: true,
          driver: { include: { user: { select: { id: true, fullName: true, email: true } } } },
        },
      });

      return {
        status: 201,
        objectId: trip.id,
        data: { trip, validation: validationResult },
        details: `${trip.tripStatus} trip ${trip.origin} -> ${trip.destination} (${trip.distanceKm} km)`,
      };
    },
  });
}
