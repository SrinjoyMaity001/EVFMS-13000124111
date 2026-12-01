import { Prisma } from "@prisma/client";
import { STALE_THRESHOLD_SECONDS } from "./alerts";

export type CheckResult = {
  checkName: "Resource" | "Licence" | "Schedule" | "Telemetry" | "Energy";
  passed: boolean;
  reason: string;
};

export async function validateTripDispatch(
  tx: Prisma.TransactionClient,
  params: {
    tripId?: string;
    vehicleId: string;
    driverId: string;
    distanceKm: number;
    plannedStart: Date;
    plannedEnd: Date;
  }
): Promise<{ eligible: boolean; checks: CheckResult[]; postTripSoC: number | null; currentSoC: number | null }> {
  const checks: CheckResult[] = [];
  const now = new Date();

  const vehicle = await tx.vehicle.findUnique({ where: { id: params.vehicleId } });
  const driver = await tx.driver.findUnique({
    where: { id: params.driverId },
    include: { user: true },
  });

  // 1. Resource availability check
  if (!vehicle || vehicle.archived || vehicle.vehicleStatus !== "Available") {
    checks.push({
      checkName: "Resource",
      passed: false,
      reason: !vehicle
        ? "Vehicle not found"
        : vehicle.archived
        ? "Vehicle is archived"
        : `Vehicle status is ${vehicle.vehicleStatus} (must be Available)`,
    });
  } else if (!driver || driver.archived || !driver.available || !driver.user.active) {
    checks.push({
      checkName: "Resource",
      passed: false,
      reason: !driver
        ? "Driver not found"
        : driver.archived
        ? "Driver is archived"
        : !driver.user.active
        ? "Driver account is inactive"
        : "Driver is marked unavailable",
    });
  } else {
    checks.push({
      checkName: "Resource",
      passed: true,
      reason: `${vehicle.registration} & ${driver.user.fullName} are available`,
    });
  }

  // 2. Licence validity check
  if (!driver) {
    checks.push({ checkName: "Licence", passed: false, reason: "Driver not found" });
  } else if (driver.licenceExpiry < params.plannedEnd) {
    checks.push({
      checkName: "Licence",
      passed: false,
      reason: `Licence ${driver.licenceNumber} expired on ${driver.licenceExpiry.toISOString().slice(0, 10)}`,
    });
  } else {
    checks.push({
      checkName: "Licence",
      passed: true,
      reason: `Licence ${driver.licenceNumber} valid through ${driver.licenceExpiry.toISOString().slice(0, 10)}`,
    });
  }

  // 3. Schedule overlap check (Trips + Charging Bookings)
  const conflictingTrip = await tx.trip.findFirst({
    where: {
      ...(params.tripId ? { id: { not: params.tripId } } : {}),
      tripStatus: { in: ["Assigned", "Accepted", "InProgress"] },
      OR: [{ vehicleId: params.vehicleId }, { driverId: params.driverId }],
      plannedStart: { lt: params.plannedEnd },
      plannedEnd: { gt: params.plannedStart },
    },
  });

  const conflictingBooking = await tx.booking.findFirst({
    where: {
      vehicleId: params.vehicleId,
      bookingStatus: { in: ["Reserved", "Active"] },
      startAt: { lt: params.plannedEnd },
      endAt: { gt: params.plannedStart },
    },
  });

  if (conflictingTrip) {
    checks.push({
      checkName: "Schedule",
      passed: false,
      reason: `Overlaps existing ${conflictingTrip.tripStatus} trip (${conflictingTrip.origin} -> ${conflictingTrip.destination})`,
    });
  } else if (conflictingBooking) {
    checks.push({
      checkName: "Schedule",
      passed: false,
      reason: `Overlaps existing ${conflictingBooking.bookingStatus} charging reservation`,
    });
  } else {
    checks.push({
      checkName: "Schedule",
      passed: true,
      reason: "No overlapping trip or charging reservation",
    });
  }

  // 4. Telemetry freshness check (<= 300s)
  const latest = await tx.telemetry.findFirst({
    where: { vehicleId: params.vehicleId },
    orderBy: { observedAt: "desc" },
  });

  let currentSoC: number | null = null;
  let postTripSoC: number | null = null;

  if (!latest) {
    checks.push({
      checkName: "Telemetry",
      passed: false,
      reason: "No telemetry readings recorded for this vehicle",
    });
    checks.push({
      checkName: "Energy",
      passed: false,
      reason: "Cannot compute 20% SoC reserve without telemetry",
    });
  } else {
    currentSoC = latest.soc;
    const ageSec = Math.round((now.getTime() - latest.observedAt.getTime()) / 1000);
    if (ageSec > STALE_THRESHOLD_SECONDS) {
      checks.push({
        checkName: "Telemetry",
        passed: false,
        reason: `Telemetry is stale (${ageSec}s old; max ${STALE_THRESHOLD_SECONDS}s)`,
      });
    } else {
      checks.push({
        checkName: "Telemetry",
        passed: true,
        reason: `Fresh telemetry (${ageSec}s old, SoC ${latest.soc.toFixed(1)}%)`,
      });
    }

    // 5. 20% Battery Reserve check
    if (vehicle) {
      const requiredKWh = params.distanceKm * vehicle.consumptionKWhKm;
      const socDrop = (requiredKWh / vehicle.capacityKWh) * 100;
      postTripSoC = Number((latest.soc - socDrop).toFixed(2));
      if (postTripSoC < 20.0) {
        checks.push({
          checkName: "Energy",
          passed: false,
          reason: `Post-trip SoC ${postTripSoC.toFixed(1)}% is below 20.0% minimum reserve (needs ${requiredKWh.toFixed(2)} kWh)`,
        });
      } else {
        checks.push({
          checkName: "Energy",
          passed: true,
          reason: `Post-trip SoC ${postTripSoC.toFixed(1)}% meets ≥ 20.0% reserve (${requiredKWh.toFixed(2)} kWh trip)`,
        });
      }
    } else {
      checks.push({ checkName: "Energy", passed: false, reason: "Vehicle not found" });
    }
  }

  return {
    eligible: checks.every((c) => c.passed),
    checks,
    postTripSoC,
    currentSoC,
  };
}
