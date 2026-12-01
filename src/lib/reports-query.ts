import { prisma } from "./prisma";

export type ReportType = "trips" | "charging" | "maintenance";

export type ReportFilter = {
  type: ReportType;
  from?: string;
  to?: string;
  vehicleId?: string;
  status?: string;
};

export async function queryOperationalReport(filter: ReportFilter) {
  const fromDate = filter.from ? new Date(filter.from) : undefined;
  const toDate = filter.to ? new Date(filter.to) : undefined;

  if (fromDate && isNaN(fromDate.getTime())) {
    throw new Error("INVALID_FROM_DATE");
  }
  if (toDate && isNaN(toDate.getTime())) {
    throw new Error("INVALID_TO_DATE");
  }
  if (fromDate && toDate && fromDate > toDate) {
    throw new Error("REVERSED_DATE_RANGE");
  }

  // Inclusive end-of-day if date-only string provided
  if (toDate && filter.to && filter.to.length <= 10) {
    toDate.setHours(23, 59, 59, 999);
  }

  const [totalActiveVehicles, activeTrips, completedTripsForKpi, completedChargingForKpi, openMaintenanceSnapshot] =
    await Promise.all([
      prisma.vehicle.count({ where: { archived: false, vehicleStatus: { not: "Retired" } } }),
      prisma.trip.count({ where: { tripStatus: { in: ["Assigned", "Accepted", "InProgress"] } } }),
      prisma.trip.findMany({
        where: {
          tripStatus: "Completed",
          ...(fromDate || toDate
            ? {
                actualEnd: {
                  ...(fromDate ? { gte: fromDate } : {}),
                  ...(toDate ? { lte: toDate } : {}),
                },
              }
            : {}),
        },
        select: { distanceKm: true },
      }),
      prisma.chargeSession.findMany({
        where: {
          sessionStatus: "Completed",
          ...(fromDate || toDate
            ? {
                actualEnd: {
                  ...(fromDate ? { gte: fromDate } : {}),
                  ...(toDate ? { lte: toDate } : {}),
                },
              }
            : {}),
        },
        select: { deliveredKWh: true, costINR: true },
      }),
      prisma.workOrder.count({
        where: { workStatus: { in: ["Open", "InProgress", "Completed"] } },
      }),
    ]);

  const completedDistanceKm = Number(
    completedTripsForKpi.reduce((acc, t) => acc + t.distanceKm, 0).toFixed(2)
  );
  const deliveredEnergyKWh = Number(
    completedChargingForKpi.reduce((acc, s) => acc + (s.deliveredKWh ?? 0), 0).toFixed(2)
  );
  const totalChargingCostINR = Number(
    completedChargingForKpi.reduce((acc, s) => acc + (s.costINR ?? 0), 0).toFixed(2)
  );

  const kpis = {
    totalActiveVehicles,
    activeTrips,
    completedDistanceKm,
    deliveredEnergyKWh,
    totalChargingCostINR,
    openMaintenanceCount: openMaintenanceSnapshot,
    openMaintenanceLabel: "Current Snapshot",
  };

  if (filter.type === "trips") {
    const trips = await prisma.trip.findMany({
      where: {
        ...(filter.vehicleId ? { vehicleId: filter.vehicleId } : {}),
        ...(filter.status ? { tripStatus: filter.status } : {}),
        ...(fromDate || toDate
          ? {
              plannedStart: {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
              },
            }
          : {}),
      },
      include: {
        vehicle: { select: { registration: true, model: true } },
        driver: { include: { user: { select: { fullName: true } } } },
      },
      orderBy: { plannedStart: "desc" },
    });

    const rows = trips.map((t) => ({
      id: t.id,
      vehicle: t.vehicle?.registration ?? "Unassigned",
      driver: t.driver?.user.fullName ?? "Unassigned",
      route: `${t.origin} -> ${t.destination}`,
      distanceKm: t.distanceKm,
      status: t.tripStatus,
      plannedStart: t.plannedStart.toISOString(),
      actualEnd: t.actualEnd ? t.actualEnd.toISOString() : "-",
    }));

    return { kpis, columns: ["Trip ID", "Vehicle", "Driver", "Route", "Distance (km)", "Status", "Planned Start", "Actual End"], rows };
  }

  if (filter.type === "charging") {
    const sessions = await prisma.chargeSession.findMany({
      where: {
        ...(filter.status ? { sessionStatus: filter.status } : {}),
        ...(filter.vehicleId ? { booking: { vehicleId: filter.vehicleId } } : {}),
        ...(fromDate || toDate
          ? {
              actualStart: {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
              },
            }
          : {}),
      },
      include: {
        booking: {
          include: {
            vehicle: { select: { registration: true } },
            charger: { select: { name: true } },
          },
        },
      },
      orderBy: { actualStart: "desc" },
    });

    const rows = sessions.map((s) => ({
      id: s.id,
      vehicle: s.booking.vehicle.registration,
      charger: s.booking.charger.name,
      startMeterKWh: s.startMeterKWh,
      endMeterKWh: s.endMeterKWh ?? "-",
      deliveredKWh: s.deliveredKWh ?? 0,
      tariffINRkWh: s.tariffINRkWh,
      costINR: s.costINR ?? 0,
      status: s.sessionStatus,
      actualEnd: s.actualEnd ? s.actualEnd.toISOString() : "-",
    }));

    return {
      kpis,
      columns: ["Session ID", "Vehicle", "Charger", "Start Meter (kWh)", "End Meter (kWh)", "Delivered (kWh)", "Tariff (INR/kWh)", "Cost (INR)", "Status", "Actual End"],
      rows,
    };
  }

  // maintenance
  const orders = await prisma.workOrder.findMany({
    where: {
      ...(filter.vehicleId ? { vehicleId: filter.vehicleId } : {}),
      ...(filter.status ? { workStatus: filter.status } : {}),
      ...(fromDate || toDate
        ? {
            openedAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    },
    include: {
      vehicle: { select: { registration: true } },
      reporter: { select: { fullName: true } },
      technician: { select: { fullName: true } },
    },
    orderBy: { openedAt: "desc" },
  });

  const rows = orders.map((w) => ({
    id: w.id,
    vehicle: w.vehicle.registration,
    reporter: w.reporter.fullName,
    technician: w.technician?.fullName ?? "Unassigned",
    issue: w.issueText,
    diagnosis: w.diagnosis ?? "-",
    status: w.workStatus,
    openedAt: w.openedAt.toISOString(),
  }));

  return {
    kpis,
    columns: ["WorkOrder ID", "Vehicle", "Reporter", "Technician", "Issue", "Diagnosis", "Status", "Opened At"],
    rows,
  };
}
