import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";

const updateDriverSchema = z.object({
  licenceNumber: z.string().min(4).optional(),
  licenceExpiry: z.string().optional(),
  available: z.boolean().optional(),
  archived: z.boolean().optional(),
  expectedVersion: z.number().int().positive().optional(),
  requestId: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const raw = await req.json();
  const parsed = updateDriverSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid driver update payload" }, { status: 400 });
  }

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager"],
    action: "DRIVER_UPDATE",
    objectType: "Driver",
    body: parsed.data,
    handler: async (tx, _auth, body) => {
      const existing = await tx.driver.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, "NOT_FOUND", "Driver not found");

      if (body.expectedVersion !== undefined && existing.version !== body.expectedVersion) {
        throw new HttpError(409, "STALE_VERSION", "Stale version: driver was modified concurrently");
      }

      if (body.licenceNumber) {
        const lic = body.licenceNumber.trim().toUpperCase();
        const dup = await tx.driver.findFirst({ where: { licenceNumber: lic, id: { not: id } } });
        if (dup) throw new HttpError(409, "DUPLICATE_LICENCE", `Licence ${lic} already exists`);
      }

      if (body.archived === true) {
        const activeTrip = await tx.trip.findFirst({
          where: { driverId: id, tripStatus: { in: ["Assigned", "Accepted", "InProgress"] } },
        });
        if (activeTrip) {
          throw new HttpError(409, "ACTIVE_RESERVATION", "Cannot archive driver with an active trip");
        }
      }

      const updated = await tx.driver.update({
        where: { id },
        data: {
          licenceNumber: body.licenceNumber ? body.licenceNumber.trim().toUpperCase() : existing.licenceNumber,
          licenceExpiry: body.licenceExpiry ? new Date(body.licenceExpiry) : existing.licenceExpiry,
          available: body.available ?? existing.available,
          archived: body.archived ?? existing.archived,
          version: { increment: 1 },
        },
        include: {
          user: { select: { id: true, fullName: true, email: true, role: true, active: true } },
        },
      });

      return {
        objectId: updated.id,
        data: { driver: updated },
        details: `Updated driver ${updated.licenceNumber} (available=${updated.available}, archived=${updated.archived})`,
      };
    },
  });
}
