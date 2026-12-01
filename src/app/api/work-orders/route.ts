import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";

const createWorkOrderSchema = z.object({
  vehicleId: z.string().min(1),
  issueText: z.string().min(4),
  requestId: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let where: Record<string, unknown> = {};
  if (auth.role === "Technician") {
    where = { technicianId: auth.userId };
  } else if (auth.role === "Driver") {
    where = { reporterId: auth.userId };
  }

  const workOrders = await prisma.workOrder.findMany({
    where,
    include: {
      vehicle: true,
      reporter: { select: { id: true, fullName: true, role: true } },
      technician: { select: { id: true, fullName: true, email: true } },
    },
    orderBy: { openedAt: "desc" },
  });

  return NextResponse.json({ workOrders });
}

export async function POST(req: NextRequest) {
  const raw = await req.json();
  const parsed = createWorkOrderSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid work-order payload (issueText min 4 chars)" }, { status: 400 });
  }

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager", "Driver"],
    action: "WORKORDER_REPORT",
    objectType: "WorkOrder",
    body: parsed.data,
    handler: async (tx, auth, body) => {
      const vehicle = await tx.vehicle.findUnique({ where: { id: body.vehicleId } });
      if (!vehicle || vehicle.archived) {
        throw new HttpError(404, "UNKNOWN_VEHICLE", "Vehicle not found or archived");
      }

      const wo = await tx.workOrder.create({
        data: {
          vehicleId: body.vehicleId,
          reporterId: auth.userId,
          issueText: body.issueText.trim(),
          workStatus: "Open",
        },
        include: {
          vehicle: true,
          reporter: { select: { id: true, fullName: true, role: true } },
        },
      });

      return {
        status: 201,
        objectId: wo.id,
        data: { workOrder: wo },
        details: `Reported issue for ${vehicle.registration}: ${wo.issueText}`,
      };
    },
  });
}
