import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";

const cancelBookingSchema = z.object({
  action: z.literal("cancel"),
  expectedVersion: z.number().int().positive().optional(),
  requestId: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const raw = await req.json();
  const parsed = cancelBookingSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Invalid booking action" }, { status: 400 });

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager"],
    action: "BOOKING_CANCEL",
    objectType: "Booking",
    body: parsed.data,
    handler: async (tx, _auth, body) => {
      const existing = await tx.booking.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, "NOT_FOUND", "Booking not found");
      if (body.expectedVersion !== undefined && existing.version !== body.expectedVersion) {
        throw new HttpError(409, "STALE_VERSION", "Stale version: booking modified concurrently");
      }
      if (existing.bookingStatus !== "Reserved") {
        throw new HttpError(
          409,
          "INVALID_TRANSITION",
          `Only Reserved bookings can be cancelled (current: ${existing.bookingStatus})`
        );
      }

      const updated = await tx.booking.update({
        where: { id },
        data: { bookingStatus: "Cancelled", version: { increment: 1 } },
      });

      return {
        objectId: updated.id,
        data: { booking: updated },
        details: `Cancelled charging reservation ${updated.id}`,
      };
    },
  });
}
