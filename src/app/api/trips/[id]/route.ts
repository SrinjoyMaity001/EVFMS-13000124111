import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";
import { validateTripDispatch } from "@/lib/trip-validation";

const tripActionSchema = z.object({
  action: z.enum(["assign", "accept", "reject", "start", "complete", "cancel"]),
  vehicleId: z.string().optional(),
  driverId: z.string().optional(),
  actualStart: z.string().optional(),
  actualEnd: z.string().optional(),
  startOdometer: z.number().nonnegative().optional(),
  endOdometer: z.number().nonnegative().optional(),
  expectedVersion: z.number().int().positive().optional(),
  requestId: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const raw = await req.json();
  const parsed = tripActionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid trip action payload" }, { status: 400 });
  }

  return executeWithTxGuard<typeof parsed.data, Record<string, unknown>>({
    req,
    allowedRoles: ["Manager", "Driver"],
    action: `TRIP_${parsed.data.action.toUpperCase()}`,
    objectType: "Trip",
    body: parsed.data,
    handler: async (tx, auth, body) => {
      const trip = await tx.trip.findUnique({
        where: { id },
        include: { driver: true },
      });
      if (!trip) throw new HttpError(404, "NOT_FOUND", "Trip not found");

      if (body.expectedVersion !== undefined && trip.version !== body.expectedVersion) {
        throw new HttpError(409, "STALE_VERSION", "Stale version: trip was modified concurrently");
      }

      const isAssignedDriver = trip.driver?.userId === auth.userId;

      if (body.action === "assign") {
        if (auth.role !== "Manager") {
          throw new HttpError(403, "FORBIDDEN", "Only Manager can assign trips");
        }
        if (trip.tripStatus !== "Planned") {
          throw new HttpError(409, "INVALID_TRANSITION", `Cannot assign trip in ${trip.tripStatus} status`);
        }
        if (!body.vehicleId || !body.driverId) {
          throw new HttpError(400, "MISSING_RESOURCES", "vehicleId and driverId are required");
        }

        const val = await validateTripDispatch(tx, {
          tripId: trip.id,
          vehicleId: body.vehicleId,
          driverId: body.driverId,
          distanceKm: trip.distanceKm,
          plannedStart: trip.plannedStart,
          plannedEnd: trip.plannedEnd,
        });
        if (!val.eligible) {
          const msg = val.checks.filter((c) => !c.passed).map((c) => `${c.checkName}: ${c.reason}`).join("; ");
          throw new HttpError(422, "DISPATCH_VALIDATION_FAILED", msg, val);
        }

        const updated = await tx.trip.update({
          where: { id: trip.id },
          data: {
            vehicleId: body.vehicleId,
            driverId: body.driverId,
            tripStatus: "Assigned",
            version: { increment: 1 },
          },
          include: { vehicle: true, driver: { include: { user: { select: { id: true, fullName: true } } } } },
        });
        return { objectId: updated.id, data: { trip: updated, validation: val }, details: `Assigned trip ${updated.id}` };
      }

      if (body.action === "accept") {
        if (auth.role === "Driver" && !isAssignedDriver) {
          throw new HttpError(403, "FORBIDDEN", "Only the assigned driver can accept this trip");
        }
        if (trip.tripStatus !== "Assigned") {
          throw new HttpError(409, "INVALID_TRANSITION", `Cannot accept trip in ${trip.tripStatus} status`);
        }
        const updated = await tx.trip.update({
          where: { id: trip.id },
          data: { tripStatus: "Accepted", version: { increment: 1 } },
        });
        return { objectId: updated.id, data: { trip: updated }, details: `Driver accepted trip ${updated.id}` };
      }

      if (body.action === "reject") {
        if (auth.role === "Driver" && !isAssignedDriver) {
          throw new HttpError(403, "FORBIDDEN", "Only the assigned driver can reject this trip");
        }
        if (trip.tripStatus !== "Assigned") {
          throw new HttpError(409, "INVALID_TRANSITION", `Cannot reject trip in ${trip.tripStatus} status`);
        }
        const updated = await tx.trip.update({
          where: { id: trip.id },
          data: {
            tripStatus: "Planned",
            vehicleId: null,
            driverId: null,
            version: { increment: 1 },
          },
        });
        return { objectId: updated.id, data: { trip: updated }, details: `Driver rejected trip ${updated.id}; returned to Planned` };
      }

      if (body.action === "start") {
        if (auth.role === "Driver" && !isAssignedDriver) {
          throw new HttpError(403, "FORBIDDEN", "Only the assigned driver can start this trip");
        }
        if (trip.tripStatus !== "Accepted" || !trip.vehicleId || !trip.driverId) {
          throw new HttpError(409, "INVALID_TRANSITION", `Cannot start trip in ${trip.tripStatus} status`);
        }

        const val = await validateTripDispatch(tx, {
          tripId: trip.id,
          vehicleId: trip.vehicleId,
          driverId: trip.driverId,
          distanceKm: trip.distanceKm,
          plannedStart: trip.plannedStart,
          plannedEnd: trip.plannedEnd,
        });
        if (!val.eligible) {
          const msg = val.checks.filter((c) => !c.passed).map((c) => `${c.checkName}: ${c.reason}`).join("; ");
          throw new HttpError(422, "START_VALIDATION_FAILED", msg, val);
        }

        const latestTel = await tx.telemetry.findFirst({
          where: { vehicleId: trip.vehicleId },
          orderBy: { observedAt: "desc" },
        });

        const updated = await tx.trip.update({
          where: { id: trip.id },
          data: {
            tripStatus: "InProgress",
            actualStart: body.actualStart ? new Date(body.actualStart) : new Date(),
            startOdometer: body.startOdometer ?? latestTel?.odometerKm ?? 0,
            version: { increment: 1 },
          },
        });
        return { objectId: updated.id, data: { trip: updated, validation: val }, details: `Started trip ${updated.id}` };
      }

      if (body.action === "complete") {
        if (auth.role === "Driver" && !isAssignedDriver) {
          throw new HttpError(403, "FORBIDDEN", "Only the assigned driver can complete this trip");
        }
        if (trip.tripStatus !== "InProgress") {
          throw new HttpError(409, "INVALID_TRANSITION", `Cannot complete trip in ${trip.tripStatus} status`);
        }

        const actualEnd = body.actualEnd ? new Date(body.actualEnd) : new Date();
        if (trip.actualStart && actualEnd < trip.actualStart) {
          throw new HttpError(400, "INVALID_TIME", "actualEnd cannot be earlier than actualStart");
        }

        const startOdo = trip.startOdometer ?? 0;
        const endOdo = body.endOdometer ?? startOdo + trip.distanceKm;
        if (endOdo < startOdo) {
          throw new HttpError(400, "DECREASING_ODOMETER", `endOdometer (${endOdo}) cannot be less than startOdometer (${startOdo})`);
        }

        const updated = await tx.trip.update({
          where: { id: trip.id },
          data: {
            tripStatus: "Completed",
            actualEnd,
            endOdometer: endOdo,
            version: { increment: 1 },
          },
        });
        return { objectId: updated.id, data: { trip: updated }, details: `Completed trip ${updated.id} (endOdo=${endOdo} km)` };
      }

      // cancel
      if (auth.role === "Driver" && !isAssignedDriver) {
        throw new HttpError(403, "FORBIDDEN", "Forbidden");
      }
      if (!["Planned", "Assigned", "Accepted"].includes(trip.tripStatus)) {
        throw new HttpError(409, "INVALID_TRANSITION", `Cannot cancel trip in ${trip.tripStatus} status`);
      }
      const updated = await tx.trip.update({
        where: { id: trip.id },
        data: { tripStatus: "Cancelled", version: { increment: 1 } },
      });
      return { objectId: updated.id, data: { trip: updated }, details: `Cancelled trip ${updated.id}` };
    },
  });
}
