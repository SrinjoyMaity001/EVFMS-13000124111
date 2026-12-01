import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";

const completeSessionSchema = z.object({
  endMeterKWh: z.number().nonnegative(),
  actualEnd: z.string().optional(),
  expectedVersion: z.number().int().positive().optional(),
  requestId: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const raw = await req.json();
  const parsed = completeSessionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid complete session payload" }, { status: 400 });
  }

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager"],
    action: "CHARGE_SESSION_COMPLETE",
    objectType: "ChargeSession",
    body: parsed.data,
    handler: async (tx, _auth, body) => {
      const session = await tx.chargeSession.findUnique({
        where: { id },
        include: { booking: { include: { vehicle: true, charger: true } } },
      });
      if (!session) throw new HttpError(404, "NOT_FOUND", "Charging session not found");
      if (body.expectedVersion !== undefined && session.version !== body.expectedVersion) {
        throw new HttpError(409, "STALE_VERSION", "Stale version: session modified concurrently");
      }
      if (session.sessionStatus !== "Active") {
        throw new HttpError(409, "INVALID_TRANSITION", `Session is already ${session.sessionStatus}`);
      }

      const actualEnd = body.actualEnd ? new Date(body.actualEnd) : new Date();
      if (isNaN(actualEnd.getTime()) || actualEnd < session.actualStart) {
        throw new HttpError(400, "INVALID_TIME", "actualEnd cannot be earlier than actualStart");
      }
      if (body.endMeterKWh < session.startMeterKWh) {
        throw new HttpError(
          400,
          "DECREASING_METER",
          `endMeterKWh (${body.endMeterKWh}) cannot be less than startMeterKWh (${session.startMeterKWh})`
        );
      }

      const deliveredKWh = Number((body.endMeterKWh - session.startMeterKWh).toFixed(2));
      const costINR = Number((deliveredKWh * session.tariffINRkWh).toFixed(2));

      const updated = await tx.chargeSession.update({
        where: { id },
        data: {
          actualEnd,
          endMeterKWh: body.endMeterKWh,
          deliveredKWh,
          costINR,
          sessionStatus: "Completed",
          version: { increment: 1 },
        },
        include: { booking: { include: { vehicle: true, charger: true } } },
      });

      await tx.booking.update({
        where: { id: session.bookingId },
        data: { bookingStatus: "Completed", version: { increment: 1 } },
      });

      return {
        objectId: updated.id,
        data: { session: updated },
        details: `Completed session for ${session.booking.vehicle.registration}: ${deliveredKWh} kWh @ ₹${session.tariffINRkWh}/kWh = ₹${costINR}`,
      };
    },
  });
}
