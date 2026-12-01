import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "Manager") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const action = req.nextUrl.searchParams.get("action")?.trim() || undefined;
  const objectType = req.nextUrl.searchParams.get("objectType")?.trim() || undefined;
  const outcome = req.nextUrl.searchParams.get("outcome")?.trim() || undefined;
  const limit = Math.min(200, Number(req.nextUrl.searchParams.get("limit") || "100"));

  const events = await prisma.auditEvent.findMany({
    where: {
      ...(action ? { action: { contains: action } } : {}),
      ...(objectType ? { objectType } : {}),
      ...(outcome ? { outcome } : {}),
    },
    orderBy: { occurredAt: "desc" },
    take: limit,
  });

  return NextResponse.json({ events });
}
