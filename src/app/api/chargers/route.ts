import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { executeWithTxGuard } from "@/lib/tx-guard";

const createChargerSchema = z.object({
  name: z.string().min(2),
  location: z.string().min(2),
  connectorType: z.enum(["CCS2", "Type2", "CHAdeMO"]),
  powerKW: z.number().positive(),
  enabled: z.boolean().optional(),
  requestId: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const chargers = await prisma.charger.findMany({ orderBy: { name: "asc" } });
  return NextResponse.json({ chargers });
}

export async function POST(req: NextRequest) {
  const raw = await req.json();
  const parsed = createChargerSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid charger payload" }, { status: 400 });
  }

  return executeWithTxGuard({
    req,
    allowedRoles: ["Manager"],
    action: "CHARGER_CREATE",
    objectType: "Charger",
    body: parsed.data,
    handler: async (tx, _auth, body) => {
      const charger = await tx.charger.create({
        data: {
          name: body.name.trim(),
          location: body.location.trim(),
          connectorType: body.connectorType,
          powerKW: body.powerKW,
          enabled: body.enabled ?? true,
        },
      });
      return {
        status: 201,
        objectId: charger.id,
        data: { charger },
        details: `Added charger ${charger.name} (${charger.connectorType}, ${charger.powerKW} kW)`,
      };
    },
  });
}
