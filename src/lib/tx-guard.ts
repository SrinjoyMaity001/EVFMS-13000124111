import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { AuthContext, getAuthContext } from "./auth";

export class HttpError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function canonicalize(obj: unknown): string {
  if (obj === null || typeof obj !== "object") {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return "[" + obj.map(canonicalize).join(",") + "]";
  }
  const rec = obj as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  return (
    "{" +
    keys
      .filter((k) => k !== "requestId")
      .map((k) => JSON.stringify(k) + ":" + canonicalize(rec[k]))
      .join(",") +
    "}"
  );
}

export function computePayloadDigest(body: unknown): string {
  return crypto.createHash("sha256").update(canonicalize(body)).digest("hex");
}

export function sanitizeAuditDetails(details: unknown): string {
  const str = typeof details === "string" ? details : JSON.stringify(details);
  return str
    .replace(/"(password|passwordHash|token|tokenHash|simulatorKey|oldPassword|newPassword)"\s*:\s*"[^"]*"/gi, '"$1":"[REDACTED]"')
    .slice(0, 500);
}

type TxGuardOptions<TBody, TResult> = {
  req: NextRequest;
  allowedRoles?: Array<AuthContext["role"]>;
  action: string;
  objectType: string;
  body: TBody;
  handler: (
    tx: Prisma.TransactionClient,
    auth: AuthContext,
    body: TBody
  ) => Promise<{ status?: number; objectId: string; data: TResult; details?: string }>;
};

export async function executeWithTxGuard<TBody extends Record<string, unknown>, TResult>(
  opts: TxGuardOptions<TBody, TResult>
): Promise<NextResponse> {
  const auth = await getAuthContext(opts.req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized: invalid or expired session" }, { status: 401 });
  }
  if (opts.allowedRoles && !opts.allowedRoles.includes(auth.role)) {
    return NextResponse.json({ error: "Forbidden: insufficient role permissions" }, { status: 403 });
  }

  const requestId =
    opts.req.headers.get("x-request-id")?.trim() ||
    (typeof opts.body?.requestId === "string" ? opts.body.requestId.trim() : "") ||
    crypto.randomUUID();

  const payloadDigest = computePayloadDigest(opts.body);

  // Check idempotency receipt before opening mutation
  const existingReceipt = await prisma.commandReceipt.findUnique({
    where: {
      actorId_requestId: {
        actorId: auth.userId,
        requestId,
      },
    },
  });

  if (existingReceipt) {
    if (existingReceipt.payloadDigest !== payloadDigest) {
      return NextResponse.json(
        { error: "Conflict: reused RequestID with modified payload", code: "IDEMPOTENCY_CONFLICT" },
        { status: 409 }
      );
    }
    return NextResponse.json(JSON.parse(existingReceipt.resultBody), {
      status: existingReceipt.statusCode,
      headers: { "x-idempotent-replay": "true" },
    });
  }

  try {
    const txOut = await prisma.$transaction(async (tx) => {
      const res = await opts.handler(tx, auth, opts.body);
      const status = res.status ?? 200;

      await tx.auditEvent.create({
        data: {
          actorId: auth.userId,
          action: opts.action,
          objectType: opts.objectType,
          objectId: res.objectId,
          outcome: "Accepted",
          details: sanitizeAuditDetails(res.details ?? `${opts.action} succeeded`),
          requestId,
        },
      });

      await tx.commandReceipt.create({
        data: {
          actorId: auth.userId,
          requestId,
          payloadDigest,
          statusCode: status,
          resultBody: JSON.stringify(res.data),
        },
      });

      return { status, data: res.data };
    },
    { timeout: 20000 }
  );

    return NextResponse.json(txOut.data, { status: txOut.status });
  } catch (err) {
    if (err instanceof HttpError) {
      // Optionally log rejected attempt outside failed tx
      await prisma.auditEvent
        .create({
          data: {
            actorId: auth.userId,
            action: opts.action,
            objectType: opts.objectType,
            objectId: "N/A",
            outcome: "Rejected",
            details: sanitizeAuditDetails(`${err.code}: ${err.message}`),
            requestId,
          },
        })
        .catch(() => {});

      return NextResponse.json(
        { error: err.message, code: err.code, details: err.details },
        { status: err.status }
      );
    }

    const msg = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
