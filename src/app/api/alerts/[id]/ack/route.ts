import { NextRequest, NextResponse } from "next/server";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager", "Driver", "Technician"],
    action: "ALERT_ACKNOWLEDGE",
    objectType: "Alert",
    body,
    handler: async (tx, auth) => {
      const alert = await tx.alert.findUnique({ where: { id } });
      if (!alert) throw new HttpError(404, "NOT_FOUND", "Alert not found");

      if (auth.role === "Driver") {
        const driver = await tx.driver.findUnique({ where: { userId: auth.userId } });
        const hasTrip = driver
          ? await tx.trip.findFirst({
              where: {
                driverId: driver.id,
                vehicleId: alert.vehicleId,
                tripStatus: { in: ["Assigned", "Accepted", "InProgress"] },
              },
            })
          : null;
        if (!hasTrip) {
          throw new HttpError(403, "FORBIDDEN", "Driver can only acknowledge alerts on assigned vehicles");
        }
      }

      // Acknowledgement records acknowledgedBy/At but NEVER sets resolvedAt
      const updated = await tx.alert.update({
        where: { id },
        data: {
          acknowledgedBy: auth.fullName,
          acknowledgedAt: new Date(),
        },
        include: { vehicle: { select: { id: true, registration: true } } },
      });

      return {
        objectId: updated.id,
        data: { alert: updated },
        details: `Acknowledged ${updated.alertType} alert for ${updated.vehicle.registration} (still unresolved until condition clears)`,
      };
    },
  });
}
