import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";

const createDriverSchema = z.object({
  userId: z.string().min(1),
  licenceNumber: z.string().min(4),
  licenceExpiry: z.string().min(1),
  available: z.boolean().optional(),
  requestId: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const q = req.nextUrl.searchParams.get("q")?.trim() || "";
  const includeArchived = req.nextUrl.searchParams.get("archived") === "true";

  const drivers = await prisma.driver.findMany({
    where: {
      ...(includeArchived ? {} : { archived: false }),
      ...(q
        ? {
            OR: [
              { licenceNumber: { contains: q } },
              { user: { fullName: { contains: q } } },
            ],
          }
        : {}),
    },
    include: {
      user: {
        select: { id: true, fullName: true, email: true, role: true, active: true },
      },
    },
    orderBy: { user: { fullName: "asc" } },
  });

  return NextResponse.json({ drivers });
}

export async function POST(req: NextRequest) {
  const raw = await req.json();
  const parsed = createDriverSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid driver payload", details: parsed.error.flatten() }, { status: 400 });
  }

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager"],
    action: "DRIVER_CREATE",
    objectType: "Driver",
    body: parsed.data,
    handler: async (tx, _auth, body) => {
      const linkedUser = await tx.user.findUnique({ where: { id: body.userId } });
      if (!linkedUser || linkedUser.role !== "Driver") {
        throw new HttpError(400, "INVALID_LINKED_USER", "Driver profile must link to an existing Driver user account");
      }

      const dupUser = await tx.driver.findUnique({ where: { userId: body.userId } });
      if (dupUser) {
        throw new HttpError(409, "DUPLICATE_DRIVER_USER", "Driver profile already exists for this user");
      }

      const lic = body.licenceNumber.trim().toUpperCase();
      const dupLic = await tx.driver.findUnique({ where: { licenceNumber: lic } });
      if (dupLic) {
        throw new HttpError(409, "DUPLICATE_LICENCE", `Licence ${lic} already exists`);
      }

      const driver = await tx.driver.create({
        data: {
          userId: body.userId,
          licenceNumber: lic,
          licenceExpiry: new Date(body.licenceExpiry),
          available: body.available ?? true,
        },
        include: {
          user: { select: { id: true, fullName: true, email: true, role: true, active: true } },
        },
      });

      return {
        status: 201,
        objectId: driver.id,
        data: { driver },
        details: `Created driver profile ${driver.licenceNumber} for ${driver.user.fullName}`,
      };
    },
  });
}
