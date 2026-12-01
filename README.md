# EV Fleet Management System (EVFMS)

[![Live Deployment](https://img.shields.io/badge/Live%20Demo-Vercel-0F766E?style=flat-square)](https://evfms-13000124111.vercel.app)

- **Live Production URL:** https://evfms-13000124111.vercel.app
- **Author:** Srinjoy Maity (Roll No: `13000124111`)  
- **Course:** CSE (5th Semester), Techno Main Salt Lake (`@ESC501`)

## Overview
Full-stack operational web platform for Electric Vehicle (EV) fleet management built with **Next.js 15 (App Router)**, **TypeScript**, **Tailwind CSS**, **Prisma ORM**, and **SQLite** (PostgreSQL-compatible).

### Implemented Functional Requirements (`FR1`–`FR10`)
- **FR1:** Role-Based Authentication (`Manager`, `Driver`, `Technician`), password change, session revocation, and final-manager deactivation lock.
- **FR2:** Vehicle & Driver Profile Management with search, archive guards, and duplicate checks.
- **FR3:** Trip Planning & Dispatch enforcing **20% post-trip SoC reserve**, fresh telemetry (`<= 300s`), valid driver licence, and zero booking overlaps.
- **FR4:** Simulated Vehicle Telemetry Ingestion (`POST /api/telemetry`) & live Kolkata Leaflet fleet map.
- **FR5:** Automated Alert Lifecycle (`LowBattery < 20%`, `StaleTelemetry > 300s`, `Maintenance`) with separate acknowledgement vs auto-resolution.
- **FR6:** Charging Station & Connector-Compatible Slot Reservations (`CCS2`, `Type2`, `CHAdeMO`).
- **FR7:** Charging Session Metering (`DeliveredKWh = end - start`, `CostINR = kWh * tariff`).
- **FR8:** Maintenance Work-Order Workflow with running-trip workshop interlock.
- **FR9:** Filtered Operational Reports (`Trips`, `Charging`, `Maintenance`) with 1:1 matching CSV export.
- **FR10:** Transactional Audit Trail, Optimistic Concurrency (`ExpectedVersion`), and Idempotency (`RequestID` + `PayloadDigest`).

## Local Setup (Offline-Ready Demo)
```bash
npm install
npx prisma generate
npx prisma db push
npx prisma db seed
npm run dev
```
Open `http://localhost:3000` and use the 1-click **Quick Demo Login** buttons (password for all accounts: `Demo@1234`):
- **Fleet Manager:** `manager@evfms.in`
- **EV Driver:** `rohan.driver@evfms.in`
- **Maintenance Technician:** `debjit.tech@evfms.in`

## Automated Verification
```bash
npm run verify
```
Runs `scripts/verify_all_frs.ts` covering all 14 positive and negative test cases across `FR1`–`FR10`.
