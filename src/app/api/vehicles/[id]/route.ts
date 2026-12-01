import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";
import { evaluateVehicleAlerts } from "@/lib/alerts";

const updateVehicleSchema = z.object({
  registration: z.string().min(3).optional(),
  model: z.string().min(2).optional(),
  capacityKWh: z.number().positive().optional(),
  consumptionKWhKm: z.number().positive().optional(),
  connectorType: z.enum(["CCS2", "Type2", "CHAdeMO"]).optional(),
  vehicleStatus: z.enum(["Available", "Maintenance", "Retired"]).optional(),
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
  const parsed = updateVehicleSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid vehicle update payload" }, { status: 400 });
  }

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager"],
    action: "VEHICLE_UPDATE",
    objectType: "Vehicle",
    body: parsed.data,
    handler: async (tx, _auth, body) => {
      const existing = await tx.vehicle.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, "NOT_FOUND", "Vehicle not found");

      if (body.expectedVersion !== undefined && existing.version !== body.expectedVersion) {
        throw new HttpError(409, "STALE_VERSION", "Stale version: vehicle was modified concurrently");
      }

      if (body.registration) {
        const reg = body.registration.trim().toUpperCase();
        const dup = await tx.vehicle.findFirst({
          where: { registration: reg, id: { not: id } },
        });
        if (dup) throw new HttpError(409, "DUPLICATE_REGISTRATION", `Registration ${reg} already exists`);
      }

      if (body.archived === true) {
        const activeTrip = await tx.trip.findFirst({
          where: { vehicleId: id, tripStatus: { in: ["Assigned", "Accepted", "InProgress"] } },
        });
        const activeBooking = await tx.booking.findFirst({
          where: { vehicleId: id, bookingStatus: { in: ["Reserved", "Active"] } },
        });
        if (activeTrip || activeBooking) {
          throw new HttpError(
            409,
            "ACTIVE_RESERVATION",
            "Cannot archive vehicle with an active trip or charging reservation"
          );
        }
      }

      const updated = await tx.vehicle.update({
        where: { id },
        data: {
          registration: body.registration ? body.registration.trim().toUpperCase() : existing.registration,
          model: body.model?.trim() ?? existing.model,
          capacityKWh: body.capacityKWh ?? existing.capacityKWh,
          consumptionKWhKm: body.consumptionKWhKm ?? existing.consumptionKWhKm,
          connectorType: body.connectorType ?? existing.connectorType,
          vehicleStatus: body.vehicleStatus ?? existing.vehicleStatus,
          archived: body.archived ?? existing.archived,
          version: { increment: 1 },
        },
      });

      await evaluateVehicleAlerts(tx, updated.id);

      return {
        objectId: updated.id,
        data: { vehicle: updated },
        details: `Updated vehicle ${updated.registration} (status=${updated.vehicleStatus}, archived=${updated.archived})`,
      };
    },
  });
}
