import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sanitizeUser } from "@/lib/auth";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";

const updateUserSchema = z.object({
  active: z.boolean().optional(),
  role: z.enum(["Manager", "Driver", "Technician"]).optional(),
  fullName: z.string().min(2).optional(),
  expectedVersion: z.number().int().positive().optional(),
  requestId: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const raw = await req.json();
  const parsed = updateUserSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
  }

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager"],
    action: "USER_UPDATE",
    objectType: "User",
    body: parsed.data,
    handler: async (tx, _auth, body) => {
      const target = await tx.user.findUnique({ where: { id } });
      if (!target) {
        throw new HttpError(404, "NOT_FOUND", "User not found");
      }
      if (body.expectedVersion !== undefined && target.version !== body.expectedVersion) {
        throw new HttpError(409, "STALE_VERSION", "Stale version: user was modified concurrently");
      }

      const nextActive = body.active ?? target.active;
      const nextRole = body.role ?? target.role;

      // Prevent deactivating or demoting the final active Manager
      if (target.role === "Manager" && target.active && (!nextActive || nextRole !== "Manager")) {
        const otherActiveManagers = await tx.user.count({
          where: {
            role: "Manager",
            active: true,
            id: { not: target.id },
          },
        });
        if (otherActiveManagers === 0) {
          throw new HttpError(
            409,
            "FINAL_MANAGER_LOCK",
            "Cannot deactivate or demote the final active Manager"
          );
        }
      }

      const updated = await tx.user.update({
        where: { id: target.id },
        data: {
          active: nextActive,
          role: nextRole,
          fullName: body.fullName?.trim() ?? target.fullName,
          version: { increment: 1 },
        },
      });

      if (!nextActive) {
        await tx.session.updateMany({
          where: { userId: target.id, revoked: false },
          data: { revoked: true },
        });
      }

      return {
        objectId: updated.id,
        data: { user: sanitizeUser(updated) },
        details: `Updated user ${updated.email} (active=${updated.active}, role=${updated.role})`,
      };
    },
  });
}
