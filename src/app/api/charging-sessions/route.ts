import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";

const startSessionSchema = z.object({
  bookingId: z.string().min(1),
  startMeterKWh: z.number().nonnegative(),
  actualStart: z.string().optional(),
  expectedVersion: z.number().int().positive().optional(),
  requestId: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sessions = await prisma.chargeSession.findMany({
    include: {
      booking: {
        include: { vehicle: true, charger: true },
      },
    },
    orderBy: { actualStart: "desc" },
  });
  return NextResponse.json({ sessions });
}

export async function POST(req: NextRequest) {
  const raw = await req.json();
  const parsed = startSessionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid start session payload" }, { status: 400 });
  }

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager"],
    action: "CHARGE_SESSION_START",
    objectType: "ChargeSession",
    body: parsed.data,
    handler: async (tx, _auth, body) => {
      const booking = await tx.booking.findUnique({
        where: { id: body.bookingId },
        include: { chargeSession: true, vehicle: true, charger: true },
      });
      if (!booking) throw new HttpError(404, "NOT_FOUND", "Booking not found");
      if (body.expectedVersion !== undefined && booking.version !== body.expectedVersion) {
        throw new HttpError(409, "STALE_VERSION", "Stale version: booking modified concurrently");
      }
      if (booking.bookingStatus !== "Reserved" || booking.chargeSession) {
        throw new HttpError(409, "INVALID_TRANSITION", `Cannot start session for booking in ${booking.bookingStatus} status`);
      }

      const actualStart = body.actualStart ? new Date(body.actualStart) : new Date();

      await tx.booking.update({
        where: { id: booking.id },
        data: { bookingStatus: "Active", version: { increment: 1 } },
      });

      const session = await tx.chargeSession.create({
        data: {
          bookingId: booking.id,
          actualStart,
          startMeterKWh: body.startMeterKWh,
          tariffINRkWh: booking.tariffINRkWh,
          sessionStatus: "Active",
        },
        include: {
          booking: { include: { vehicle: true, charger: true } },
        },
      });

      return {
        status: 201,
        objectId: session.id,
        data: { session },
        details: `Started charging session for ${booking.vehicle.registration} at ${booking.charger.name} (startMeter=${body.startMeterKWh} kWh)`,
      };
    },
  });
}
