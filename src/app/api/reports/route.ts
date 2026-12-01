import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { queryOperationalReport, ReportType } from "@/lib/reports-query";

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "Manager") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const type = (req.nextUrl.searchParams.get("type") || "trips") as ReportType;
  if (!["trips", "charging", "maintenance"].includes(type)) {
    return NextResponse.json({ error: "Invalid report type" }, { status: 400 });
  }

  try {
    const result = await queryOperationalReport({
      type,
      from: req.nextUrl.searchParams.get("from") || undefined,
      to: req.nextUrl.searchParams.get("to") || undefined,
      vehicleId: req.nextUrl.searchParams.get("vehicleId") || undefined,
      status: req.nextUrl.searchParams.get("status") || undefined,
    });
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Report query failed";
    if (msg === "REVERSED_DATE_RANGE" || msg.startsWith("INVALID_")) {
      return NextResponse.json({ error: "Invalid or reversed date range", code: msg }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
