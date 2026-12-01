import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext, sanitizeUser } from "@/lib/auth";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";

const createUserSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(["Manager", "Driver", "Technician"]),
  requestId: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "Manager") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ users: users.map((u) => sanitizeUser(u)) });
}

export async function POST(req: NextRequest) {
  const raw = await req.json();
  const parsed = createUserSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid user payload", details: parsed.error.flatten() }, { status: 400 });
  }

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager"],
    action: "USER_CREATE",
    objectType: "User",
    body: parsed.data,
    handler: async (tx, _auth, body) => {
      const email = body.email.trim().toLowerCase();
      const dup = await tx.user.findUnique({ where: { email } });
      if (dup) {
        throw new HttpError(409, "DUPLICATE_EMAIL", `Email ${email} already exists`);
      }
      const passwordHash = await bcrypt.hash(body.password, 10);
      const created = await tx.user.create({
        data: {
          fullName: body.fullName.trim(),
          email,
          passwordHash,
          role: body.role,
          active: true,
        },
      });
      const safe = sanitizeUser(created);
      return {
        status: 201,
        objectId: created.id,
        data: { user: safe },
        details: `Created ${created.role} account for ${created.email}`,
      };
    },
  });
}
