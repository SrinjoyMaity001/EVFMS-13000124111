import { Prisma } from "@prisma/client";

export const STALE_THRESHOLD_SECONDS = 300;
export const LOW_BATTERY_THRESHOLD_PCT = 20.0;

async function upsertOrResolveAlert(
  tx: Prisma.TransactionClient,
  vehicleId: string,
  alertType: "LowBattery" | "StaleTelemetry" | "Maintenance",
  severity: "Critical" | "Warning" | "Info",
  active: boolean,
  now: Date
) {
  const existing = await tx.alert.findFirst({
    where: { vehicleId, alertType, resolvedAt: null },
  });

  if (active) {
    if (existing) {
      await tx.alert.update({
        where: { id: existing.id },
        data: { lastSeen: now, severity },
      });
    } else {
      await tx.alert.create({
        data: {
          vehicleId,
          alertType,
          severity,
          firstSeen: now,
          lastSeen: now,
        },
      });
    }
  } else if (existing) {
    await tx.alert.update({
      where: { id: existing.id },
      data: { resolvedAt: now },
    });
  }
}

export async function evaluateVehicleAlerts(
  tx: Prisma.TransactionClient,
  vehicleId: string,
  now: Date = new Date()
) {
  const vehicle = await tx.vehicle.findUnique({ where: { id: vehicleId } });
  if (!vehicle || vehicle.archived) return;

  const latest = await tx.telemetry.findFirst({
    where: { vehicleId },
    orderBy: { observedAt: "desc" },
  });

  const ageSeconds = latest
    ? (now.getTime() - latest.observedAt.getTime()) / 1000
    : Number.POSITIVE_INFINITY;
  const isStale = !latest || ageSeconds > STALE_THRESHOLD_SECONDS;
  const isLowBattery = latest ? latest.soc < LOW_BATTERY_THRESHOLD_PCT : false;
  const isMaintenance = vehicle.vehicleStatus === "Maintenance";

  await upsertOrResolveAlert(tx, vehicleId, "StaleTelemetry", "Warning", isStale, now);
  await upsertOrResolveAlert(tx, vehicleId, "LowBattery", "Critical", isLowBattery, now);
  await upsertOrResolveAlert(tx, vehicleId, "Maintenance", "Info", isMaintenance, now);
}
