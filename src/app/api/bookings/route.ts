import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";

const createBookingSchema = z.object({
  vehicleId: z.string().min(1),
  chargerId: z.string().min(1),
  startAt: z.string().min(1),
  endAt: z.string().min(1),
  targetSoC: z.number().min(1).max(100),
  tariffINRkWh: z.number().positive(),
  requestId: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const bookings = await prisma.booking.findMany({
    include: {
      vehicle: true,
      charger: true,
      chargeSession: true,
    },
    orderBy: { startAt: "desc" },
  });

  return NextResponse.json({ bookings });
}

export async function POST(req: NextRequest) {
  const raw = await req.json();
  const parsed = createBookingSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid booking payload", details: parsed.error.flatten() }, { status: 400 });
  }

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager"],
    action: "BOOKING_CREATE",
    objectType: "Booking",
    body: parsed.data,
    handler: async (tx, _auth, body) => {
      const startAt = new Date(body.startAt);
      const endAt = new Date(body.endAt);
      if (isNaN(startAt.getTime()) || isNaN(endAt.getTime()) || endAt <= startAt) {
        throw new HttpError(400, "INVALID_PERIOD", "endAt must be after startAt");
      }

      const vehicle = await tx.vehicle.findUnique({ where: { id: body.vehicleId } });
      if (!vehicle || vehicle.archived || vehicle.vehicleStatus === "Retired") {
        throw new HttpError(404, "VEHICLE_UNAVAILABLE", "Vehicle not found or retired");
      }

      const charger = await tx.charger.findUnique({ where: { id: body.chargerId } });
      if (!charger) throw new HttpError(404, "CHARGER_NOT_FOUND", "Charger not found");
      if (!charger.enabled) {
        throw new HttpError(409, "CHARGER_DISABLED", `Charger ${charger.name} is currently disabled`);
      }
      if (charger.connectorType !== vehicle.connectorType) {
        throw new HttpError(
          422,
          "INCOMPATIBLE_CONNECTOR",
          `Connector mismatch: ${vehicle.registration} uses ${vehicle.connectorType}, ${charger.name} is ${charger.connectorType}`
        );
      }

      const overlapBooking = await tx.booking.findFirst({
        where: {
          bookingStatus: { in: ["Reserved", "Active"] },
          OR: [{ vehicleId: body.vehicleId }, { chargerId: body.chargerId }],
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
      });
      if (overlapBooking) {
        throw new HttpError(409, "BOOKING_CONFLICT", "Time window overlaps an existing Reserved or Active booking");
      }

      const overlapTrip = await tx.trip.findFirst({
        where: {
          vehicleId: body.vehicleId,
          tripStatus: { in: ["Assigned", "Accepted", "InProgress"] },
          plannedStart: { lt: endAt },
          plannedEnd: { gt: startAt },
        },
      });
      if (overlapTrip) {
        throw new HttpError(409, "TRIP_CONFLICT", "Time window overlaps an active or assigned trip for this vehicle");
      }

      const booking = await tx.booking.create({
        data: {
          vehicleId: body.vehicleId,
          chargerId: body.chargerId,
          startAt,
          endAt,
          targetSoC: body.targetSoC,
          tariffINRkWh: body.tariffINRkWh,
          bookingStatus: "Reserved",
        },
        include: { vehicle: true, charger: true },
      });

      return {
        status: 201,
        objectId: booking.id,
        data: { booking },
        details: `Reserved ${charger.name} for ${vehicle.registration} (target ${booking.targetSoC}% @ ₹${booking.tariffINRkWh}/kWh)`,
      };
    },
  });
}
