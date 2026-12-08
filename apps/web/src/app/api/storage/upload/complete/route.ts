import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveActiveStorageAdapter } from "@/lib/storage-resolver";

const CompleteBodySchema = z.object({
  uploadSessionId: z.string().min(1),
  storageKey: z.string().min(1),
  totalBytes: z.number().int().min(0),
  preferredProvider: z.string().optional(),
  parts: z.array(
    z.object({
      partNumber: z.number().int().min(1),
      etag: z.string().optional(),
      size: z.number().int().min(0),
    })
  ),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = CompleteBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid complete payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const adapter = await resolveActiveStorageAdapter(parsed.data.preferredProvider);
    if (!adapter) {
      return NextResponse.json(
        { error: "No cloud storage adapter is configured." },
        { status: 400 }
      );
    }

    const result = await adapter.completeUpload(parsed.data);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to complete upload" },
      { status: 500 }
    );
  }
}
