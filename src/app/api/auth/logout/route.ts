import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext, SESSION_COOKIE } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.session.update({
      where: { id: auth.sessionId },
      data: { revoked: true },
    });
    await tx.auditEvent.create({
      data: {
        actorId: auth.userId,
        action: "AUTH_LOGOUT",
        objectType: "Session",
        objectId: auth.sessionId,
        outcome: "Accepted",
        details: `User ${auth.email} signed out and session revoked`,
        requestId: req.headers.get("x-request-id") || `logout-${Date.now()}`,
      },
    });
  });

  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
