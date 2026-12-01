import crypto from "crypto";
import { NextRequest } from "next/server";
import { prisma } from "./prisma";

export const SESSION_COOKIE = "evfms_session";

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function sanitizeUser<T extends Record<string, unknown>>(user: T): Omit<T, "passwordHash"> {
  const { passwordHash: _ph, ...safe } = user;
  return safe;
}

export type AuthContext = {
  userId: string;
  fullName: string;
  email: string;
  role: "Manager" | "Driver" | "Technician";
  sessionId: string;
};

export async function getAuthContext(req: NextRequest): Promise<AuthContext | null> {
  const authHeader = req.headers.get("authorization");
  let rawToken: string | undefined;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    rawToken = authHeader.slice(7).trim();
  } else {
    rawToken = req.cookies.get(SESSION_COOKIE)?.value;
  }

  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!session || session.revoked || session.expiresAt <= new Date() || !session.user.active) {
    return null;
  }

  return {
    userId: session.user.id,
    fullName: session.user.fullName,
    email: session.user.email,
    role: session.user.role as AuthContext["role"],
    sessionId: session.id,
  };
}
