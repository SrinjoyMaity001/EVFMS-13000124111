import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";
import { evaluateVehicleAlerts } from "@/lib/alerts";

const createVehicleSchema = z.object({
  registration: z.string().min(3),
  model: z.string().min(2),
  capacityKWh: z.number().positive(),
  consumptionKWhKm: z.number().positive(),
  connectorType: z.enum(["CCS2", "Type2", "CHAdeMO"]),
  vehicleStatus: z.enum(["Available", "Maintenance", "Retired"]).optional(),
  requestId: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const q = req.nextUrl.searchParams.get("q")?.trim() || "";
  const includeArchived = req.nextUrl.searchParams.get("archived") === "true";

  const vehicles = await prisma.vehicle.findMany({
    where: {
      ...(includeArchived ? {} : { archived: false }),
      ...(q
        ? {
            OR: [
              { registration: { contains: q } },
              { model: { contains: q } },
            ],
          }
        : {}),
    },
    orderBy: { registration: "asc" },
  });

  return NextResponse.json({ vehicles });
}

export async function POST(req: NextRequest) {
  const raw = await req.json();
  const parsed = createVehicleSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid vehicle payload", details: parsed.error.flatten() }, { status: 400 });
  }

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager"],
    action: "VEHICLE_CREATE",
    objectType: "Vehicle",
    body: parsed.data,
    handler: async (tx, _auth, body) => {
      const reg = body.registration.trim().toUpperCase();
      const dup = await tx.vehicle.findUnique({ where: { registration: reg } });
      if (dup) {
        throw new HttpError(409, "DUPLICATE_REGISTRATION", `Vehicle ${reg} already exists`);
      }

      const vehicle = await tx.vehicle.create({
        data: {
          registration: reg,
          model: body.model.trim(),
          capacityKWh: body.capacityKWh,
          consumptionKWhKm: body.consumptionKWhKm,
          connectorType: body.connectorType,
          vehicleStatus: body.vehicleStatus ?? "Available",
        },
      });

      await evaluateVehicleAlerts(tx, vehicle.id);

      return {
        status: 201,
        objectId: vehicle.id,
        data: { vehicle },
        details: `Added vehicle ${vehicle.registration} (${vehicle.model})`,
      };
    },
  });
}
