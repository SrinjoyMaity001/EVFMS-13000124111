import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { executeWithTxGuard, HttpError } from "@/lib/tx-guard";

const updateChargerSchema = z.object({
  enabled: z.boolean().optional(),
  powerKW: z.number().positive().optional(),
  expectedVersion: z.number().int().positive().optional(),
  requestId: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const raw = await req.json();
  const parsed = updateChargerSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Invalid charger update" }, { status: 400 });

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager"],
    action: "CHARGER_UPDATE",
    objectType: "Charger",
    body: parsed.data,
    handler: async (tx, _auth, body) => {
      const existing = await tx.charger.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, "NOT_FOUND", "Charger not found");
      if (body.expectedVersion !== undefined && existing.version !== body.expectedVersion) {
        throw new HttpError(409, "STALE_VERSION", "Stale version: charger modified concurrently");
      }

      const updated = await tx.charger.update({
        where: { id },
        data: {
          enabled: body.enabled ?? existing.enabled,
          powerKW: body.powerKW ?? existing.powerKW,
          version: { increment: 1 },
        },
      });

      return {
        objectId: updated.id,
        data: { charger: updated },
        details: `Updated charger ${updated.name} (enabled=${updated.enabled})`,
      };
    },
  });
}
