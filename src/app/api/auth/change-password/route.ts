import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext, SESSION_COOKIE } from "@/lib/auth";

const changePwdSchema = z.object({
  oldPassword: z.string().min(1),
  newPassword: z.string().min(6),
});

export async function POST(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const raw = await req.json();
  const parsed = changePwdSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid password payload (min 6 chars)" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { id: auth.userId } });
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const valid = await bcrypt.compare(parsed.data.oldPassword, user.passwordHash);
  if (!valid) {
    return NextResponse.json({ error: "Current password is incorrect" }, { status: 400 });
  }

  const newHash = await bcrypt.hash(parsed.data.newPassword, 10);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash, version: { increment: 1 } },
    });
    await tx.session.updateMany({
      where: { userId: user.id, revoked: false },
      data: { revoked: true },
    });
    await tx.auditEvent.create({
      data: {
        actorId: user.id,
        action: "AUTH_CHANGE_PASSWORD",
        objectType: "User",
        objectId: user.id,
        outcome: "Accepted",
        details: `Password updated and active sessions revoked for ${user.email}`,
        requestId: req.headers.get("x-request-id") || `chpwd-${Date.now()}`,
      },
    });
  });

  const res = NextResponse.json({ ok: true, message: "Password updated; please sign in again." });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
