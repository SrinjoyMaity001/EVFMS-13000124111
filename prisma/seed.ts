import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { evaluateVehicleAlerts } from "../src/lib/alerts";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding EVFMS Kolkata Fleet database...");

  // Clear existing data in dependency order
  await prisma.commandReceipt.deleteMany();
  await prisma.auditEvent.deleteMany();
  await prisma.alert.deleteMany();
  await prisma.workOrder.deleteMany();
  await prisma.chargeSession.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.charger.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.telemetry.deleteMany();
  await prisma.driver.deleteMany();
  await prisma.vehicle.deleteMany();
  await prisma.session.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash("Demo@1234", 10);

  // 1. Users
  const manager = await prisma.user.create({
    data: {
      fullName: "Srinjoy Maity",
      email: "manager@evfms.in",
      passwordHash,
      role: "Manager",
      active: true,
    },
  });

  const uRohan = await prisma.user.create({
    data: { fullName: "Rohan Das", email: "rohan.driver@evfms.in", passwordHash, role: "Driver" },
  });
  const uSubham = await prisma.user.create({
    data: { fullName: "Subham Ghosh", email: "subham.driver@evfms.in", passwordHash, role: "Driver" },
  });
  const uArjun = await prisma.user.create({
    data: { fullName: "Arjun Banerjee", email: "arjun.driver@evfms.in", passwordHash, role: "Driver" },
  });
  const techDebjit = await prisma.user.create({
    data: { fullName: "Debjit Roy", email: "debjit.tech@evfms.in", passwordHash, role: "Technician" },
  });

  // 2. Drivers
  const dRohan = await prisma.driver.create({
    data: {
      userId: uRohan.id,
      licenceNumber: "WB02-20230041982",
      licenceExpiry: new Date("2029-08-15T00:00:00Z"),
      available: true,
    },
  });
  const dSubham = await prisma.driver.create({
    data: {
      userId: uSubham.id,
      licenceNumber: "WB02-20220018744",
      licenceExpiry: new Date("2028-11-30T00:00:00Z"),
      available: true,
    },
  });
  await prisma.driver.create({
    data: {
      userId: uArjun.id,
      licenceNumber: "WB02-20200099112",
      licenceExpiry: new Date("2025-05-01T00:00:00Z"), // Intentionally expired
      available: true,
    },
  });

  // 3. Vehicles
  const v1 = await prisma.vehicle.create({
    data: {
      registration: "WB-02-EV-1041",
      model: "Tata Nexon EV Max",
      capacityKWh: 40.5,
      consumptionKWhKm: 0.145,
      connectorType: "CCS2",
      vehicleStatus: "Available",
    },
  });
  const v2 = await prisma.vehicle.create({
    data: {
      registration: "WB-02-EV-1042",
      model: "MG ZS EV Excite",
      capacityKWh: 50.3,
      consumptionKWhKm: 0.155,
      connectorType: "CCS2",
      vehicleStatus: "Available",
    },
  });
  const v3 = await prisma.vehicle.create({
    data: {
      registration: "WB-02-EV-1043",
      model: "Mahindra XUV400 EL",
      capacityKWh: 39.4,
      consumptionKWhKm: 0.150,
      connectorType: "CCS2",
      vehicleStatus: "Available",
    },
  });
  const v4 = await prisma.vehicle.create({
    data: {
      registration: "WB-02-EV-1044",
      model: "Tata Tiago EV LR",
      capacityKWh: 24.0,
      consumptionKWhKm: 0.125,
      connectorType: "Type2",
      vehicleStatus: "Available",
    },
  });
  const v5 = await prisma.vehicle.create({
    data: {
      registration: "WB-02-EV-1045",
      model: "BYD e6 MPV",
      capacityKWh: 71.7,
      consumptionKWhKm: 0.175,
      connectorType: "CCS2",
      vehicleStatus: "Maintenance",
    },
  });

  // 4. Telemetry (Fresh & 12-min Stale)
  const now = new Date();
  const minAgo = (m: number) => new Date(now.getTime() - m * 60 * 1000);

  await prisma.telemetry.createMany({
    data: [
      { id: "TEL-SEED-1041", vehicleId: v1.id, observedAt: minAgo(1), latitude: 22.5726, longitude: 88.4312, soc: 84.0, odometerKm: 18420, source: "Simulator-OBD" },
      { id: "TEL-SEED-1042", vehicleId: v2.id, observedAt: minAgo(2), latitude: 22.6012, longitude: 88.4673, soc: 68.0, odometerKm: 24110, source: "Simulator-OBD" },
      { id: "TEL-SEED-1043", vehicleId: v3.id, observedAt: minAgo(1), latitude: 22.5535, longitude: 88.3526, soc: 17.0, odometerKm: 12890, source: "Simulator-OBD" },
      { id: "TEL-SEED-1044", vehicleId: v4.id, observedAt: minAgo(12), latitude: 22.5839, longitude: 88.3428, soc: 72.0, odometerKm: 9540, source: "Simulator-OBD" },
      { id: "TEL-SEED-1045", vehicleId: v5.id, observedAt: minAgo(2), latitude: 22.5133, longitude: 88.4018, soc: 55.0, odometerKm: 41300, source: "Simulator-OBD" },
    ],
  });

  // 5. Chargers
  const c1 = await prisma.charger.create({
    data: { name: "Salt Lake Hub DC-01", location: "Sector V Depot", connectorType: "CCS2", powerKW: 60, enabled: true },
  });
  const c2 = await prisma.charger.create({
    data: { name: "Salt Lake Hub DC-02", location: "Sector V Depot", connectorType: "CCS2", powerKW: 50, enabled: true },
  });
  const c3 = await prisma.charger.create({
    data: { name: "New Town Depot AC-01", location: "Eco Park Bay", connectorType: "Type2", powerKW: 22, enabled: true },
  });
  await prisma.charger.create({
    data: { name: "Howrah Bay DC-03", location: "Howrah Terminal", connectorType: "CHAdeMO", powerKW: 50, enabled: false },
  });

  // 6. Trips (4 Completed, 1 Assigned for Rohan, 1 Planned)
  const hrsAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000);
  const hrsAhead = (h: number) => new Date(now.getTime() + h * 3600 * 1000);

  await prisma.trip.createMany({
    data: [
      {
        origin: "Salt Lake Sector V",
        destination: "Park Street Hub",
        distanceKm: 14.5,
        plannedStart: hrsAgo(72),
        plannedEnd: hrsAgo(70),
        actualStart: hrsAgo(72),
        actualEnd: hrsAgo(71),
        startOdometer: 18350,
        endOdometer: 18364.5,
        vehicleId: v1.id,
        driverId: dRohan.id,
        tripStatus: "Completed",
      },
      {
        origin: "New Town Eco Park",
        destination: "Howrah Junction",
        distanceKm: 22.0,
        plannedStart: hrsAgo(48),
        plannedEnd: hrsAgo(46),
        actualStart: hrsAgo(48),
        actualEnd: hrsAgo(47),
        startOdometer: 24060,
        endOdometer: 24082,
        vehicleId: v2.id,
        driverId: dSubham.id,
        tripStatus: "Completed",
      },
      {
        origin: "Howrah Junction",
        destination: "Ballygunge Depot",
        distanceKm: 18.5,
        plannedStart: hrsAgo(28),
        plannedEnd: hrsAgo(26),
        actualStart: hrsAgo(28),
        actualEnd: hrsAgo(27),
        startOdometer: 12850,
        endOdometer: 12868.5,
        vehicleId: v3.id,
        driverId: dRohan.id,
        tripStatus: "Completed",
      },
      {
        origin: "Salt Lake Sector V",
        destination: "Rajarhat IT Park",
        distanceKm: 16.0,
        plannedStart: hrsAgo(12),
        plannedEnd: hrsAgo(10),
        actualStart: hrsAgo(12),
        actualEnd: hrsAgo(11),
        startOdometer: 24094,
        endOdometer: 24110,
        vehicleId: v2.id,
        driverId: dSubham.id,
        tripStatus: "Completed",
      },
      {
        origin: "Salt Lake Sector V",
        destination: "Netaji Subhas Airport",
        distanceKm: 19.5,
        plannedStart: hrsAhead(1),
        plannedEnd: hrsAhead(2),
        vehicleId: v1.id,
        driverId: dRohan.id,
        tripStatus: "Assigned",
      },
      {
        origin: "Park Street",
        destination: "Esplanade Terminal",
        distanceKm: 8.5,
        plannedStart: hrsAhead(4),
        plannedEnd: hrsAhead(5),
        tripStatus: "Planned",
      },
    ],
  });

  // 7. Charging Bookings & Sessions (3 Completed + 1 Reserved)
  const b1 = await prisma.booking.create({
    data: { vehicleId: v1.id, chargerId: c1.id, startAt: hrsAgo(60), endAt: hrsAgo(59), targetSoC: 90, tariffINRkWh: 14.5, bookingStatus: "Completed" },
  });
  await prisma.chargeSession.create({
    data: { bookingId: b1.id, actualStart: hrsAgo(60), actualEnd: hrsAgo(59), startMeterKWh: 100.0, endMeterKWh: 124.0, deliveredKWh: 24.0, tariffINRkWh: 14.5, costINR: 348.0, sessionStatus: "Completed" },
  });

  const b2 = await prisma.booking.create({
    data: { vehicleId: v2.id, chargerId: c2.id, startAt: hrsAgo(36), endAt: hrsAgo(35), targetSoC: 85, tariffINRkWh: 14.5, bookingStatus: "Completed" },
  });
  await prisma.chargeSession.create({
    data: { bookingId: b2.id, actualStart: hrsAgo(36), actualEnd: hrsAgo(35), startMeterKWh: 200.0, endMeterKWh: 222.0, deliveredKWh: 22.0, tariffINRkWh: 14.5, costINR: 319.0, sessionStatus: "Completed" },
  });

  const b3 = await prisma.booking.create({
    data: { vehicleId: v4.id, chargerId: c3.id, startAt: hrsAgo(18), endAt: hrsAgo(17), targetSoC: 95, tariffINRkWh: 14.5, bookingStatus: "Completed" },
  });
  await prisma.chargeSession.create({
    data: { bookingId: b3.id, actualStart: hrsAgo(18), actualEnd: hrsAgo(17), startMeterKWh: 50.0, endMeterKWh: 64.0, deliveredKWh: 14.0, tariffINRkWh: 14.5, costINR: 203.0, sessionStatus: "Completed" },
  });

  await prisma.booking.create({
    data: { vehicleId: v3.id, chargerId: c1.id, startAt: hrsAhead(3), endAt: hrsAhead(4), targetSoC: 85, tariffINRkWh: 14.5, bookingStatus: "Reserved" },
  });

  // 8. Work Orders (1 Closed, 1 InProgress on BYD e6 MPV)
  await prisma.workOrder.create({
    data: {
      vehicleId: v2.id,
      reporterId: uSubham.id,
      technicianId: techDebjit.id,
      issueText: "Routine 20,000 km brake pad & regen calibration",
      diagnosis: "Front brake pads at 40%; regen recalibrated",
      workNotes: "Cleared diagnostics and road-tested",
      workStatus: "Closed",
      openedAt: hrsAgo(96),
      closedAt: hrsAgo(80),
    },
  });

  await prisma.workOrder.create({
    data: {
      vehicleId: v5.id,
      reporterId: manager.id,
      technicianId: techDebjit.id,
      issueText: "DC fast-charge thermal coolant valve warning",
      workStatus: "InProgress",
      openedAt: hrsAgo(6),
    },
  });

  // 9. Evaluate Alerts across all 5 vehicles
  await prisma.$transaction(
    async (tx) => {
      for (const v of [v1, v2, v3, v4, v5]) {
        await evaluateVehicleAlerts(tx, v.id, now);
      }
      await tx.auditEvent.create({
        data: {
          actorId: manager.id,
          action: "SYSTEM_SEED",
          objectType: "Database",
          objectId: "EVFMS-KOLKATA",
          outcome: "Accepted",
          details: "Seeded 5 Kolkata EVs, 4 Chargers, 6 Trips, 4 Bookings, 2 WorkOrders & Active Alerts",
          requestId: "seed-initial-2026",
        },
      });
    },
    { timeout: 30000 }
  );

  console.log("Seed completed successfully!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
