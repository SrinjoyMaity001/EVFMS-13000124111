import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { queryOperationalReport, ReportType } from "@/lib/reports-query";

function csvEscape(val: unknown): string {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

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

    const lines = [
      result.columns.map(csvEscape).join(","),
      ...result.rows.map((r) => Object.values(r).map(csvEscape).join(",")),
    ];

    return new NextResponse(lines.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="evfms_${type}_report.csv"`,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Export failed";
    if (msg === "REVERSED_DATE_RANGE" || msg.startsWith("INVALID_")) {
      return NextResponse.json({ error: "Invalid or reversed date range", code: msg }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
