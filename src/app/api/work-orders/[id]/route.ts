import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";
import { evaluateVehicleAlerts } from "@/lib/alerts";

const updateWorkOrderSchema = z.object({
  action: z.enum(["allocate", "complete", "close"]),
  technicianId: z.string().optional(),
  diagnosis: z.string().optional(),
  workNotes: z.string().optional(),
  expectedVersion: z.number().int().positive().optional(),
  requestId: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const raw = await req.json();
  const parsed = updateWorkOrderSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid work-order action payload" }, { status: 400 });
  }

  return executeWithTxGuard<typeof parsed.data, Record<string, unknown>>({
    req,
    allowedRoles: ["Manager", "Technician"],
    action: `WORKORDER_${parsed.data.action.toUpperCase()}`,
    objectType: "WorkOrder",
    body: parsed.data,
    handler: async (tx, auth, body) => {
      const wo = await tx.workOrder.findUnique({
        where: { id },
        include: { vehicle: true },
      });
      if (!wo) throw new HttpError(404, "NOT_FOUND", "Work order not found");
      if (body.expectedVersion !== undefined && wo.version !== body.expectedVersion) {
        throw new HttpError(409, "STALE_VERSION", "Stale version: work order modified concurrently");
      }

      if (body.action === "allocate") {
        if (auth.role !== "Manager") {
          throw new HttpError(403, "FORBIDDEN", "Only Manager can allocate work orders");
        }
        if (wo.workStatus !== "Open") {
          throw new HttpError(409, "INVALID_TRANSITION", `Can only allocate Open work orders (current: ${wo.workStatus})`);
        }
        if (!body.technicianId) {
          throw new HttpError(400, "MISSING_TECHNICIAN", "technicianId is required");
        }
        const tech = await tx.user.findUnique({ where: { id: body.technicianId } });
        if (!tech || tech.role !== "Technician" || !tech.active) {
          throw new HttpError(400, "INVALID_TECHNICIAN", "Selected user is not an active Technician");
        }

        // Reject workshop allocation during an InProgress trip!
        const runningTrip = await tx.trip.findFirst({
          where: { vehicleId: wo.vehicleId, tripStatus: "InProgress" },
        });
        if (runningTrip) {
          throw new HttpError(
            409,
            "RUNNING_TRIP_CONFLICT",
            `Cannot move ${wo.vehicle.registration} to workshop while trip ${runningTrip.id} is InProgress`
          );
        }

        await tx.vehicle.update({
          where: { id: wo.vehicleId },
          data: { vehicleStatus: "Maintenance", version: { increment: 1 } },
        });

        const updated = await tx.workOrder.update({
          where: { id: wo.id },
          data: {
            technicianId: tech.id,
            workStatus: "InProgress",
            version: { increment: 1 },
          },
          include: {
            vehicle: true,
            technician: { select: { id: true, fullName: true } },
          },
        });

        await evaluateVehicleAlerts(tx, wo.vehicleId);

        return {
          objectId: updated.id,
          data: { workOrder: updated },
          details: `Allocated work order ${updated.id} for ${wo.vehicle.registration} to ${tech.fullName}`,
        };
      }

      if (body.action === "complete") {
        if (auth.role === "Technician" && wo.technicianId !== auth.userId) {
          throw new HttpError(403, "FORBIDDEN", "Only the assigned Technician can complete this work order");
        }
        if (wo.workStatus !== "InProgress") {
          throw new HttpError(409, "INVALID_TRANSITION", `Work order must be InProgress to complete (current: ${wo.workStatus})`);
        }
        if (!body.diagnosis?.trim()) {
          throw new HttpError(400, "MISSING_DIAGNOSIS", "Diagnosis notes are required to complete work order");
        }

        const updated = await tx.workOrder.update({
          where: { id: wo.id },
          data: {
            diagnosis: body.diagnosis.trim(),
            workNotes: body.workNotes?.trim() ?? wo.workNotes,
            workStatus: "Completed",
            version: { increment: 1 },
          },
          include: { vehicle: true },
        });

        return {
          objectId: updated.id,
          data: { workOrder: updated },
          details: `Completed repair work on ${wo.vehicle.registration}: ${updated.diagnosis}`,
        };
      }

      // close
      if (auth.role !== "Manager") {
        throw new HttpError(403, "FORBIDDEN", "Only Manager can close completed work orders");
      }
      if (wo.workStatus !== "Completed") {
        throw new HttpError(409, "INVALID_TRANSITION", `Work order must be Completed before closing (current: ${wo.workStatus})`);
      }

      const updated = await tx.workOrder.update({
        where: { id: wo.id },
        data: {
          workStatus: "Closed",
          closedAt: new Date(),
          version: { increment: 1 },
        },
        include: { vehicle: true },
      });

      const remainingOpen = await tx.workOrder.count({
        where: {
          vehicleId: wo.vehicleId,
          id: { not: wo.id },
          workStatus: { in: ["Open", "InProgress", "Completed"] },
        },
      });

      if (remainingOpen === 0 && wo.vehicle.vehicleStatus === "Maintenance") {
        await tx.vehicle.update({
          where: { id: wo.vehicleId },
          data: { vehicleStatus: "Available", version: { increment: 1 } },
        });
      }

      await evaluateVehicleAlerts(tx, wo.vehicleId);

      return {
        objectId: updated.id,
        data: { workOrder: updated, vehicleRestored: remainingOpen === 0 },
        details: `Closed work order ${updated.id} for ${wo.vehicle.registration} (remainingOpen=${remainingOpen})`,
      };
    },
  });
}
