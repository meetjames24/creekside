import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveActiveStorageAdapter } from "@/lib/storage-resolver";

const PartUrlBodySchema = z.object({
  uploadSessionId: z.string().min(1),
  storageKey: z.string().min(1),
  partNumber: z.number().int().min(1),
  byteStart: z.number().int().min(0),
  byteEnd: z.number().int().min(0),
  totalBytes: z.number().int().min(1).optional(),
  directSessionUrl: z.string().optional(),
  preferredProvider: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = PartUrlBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid part-url payload", details: parsed.error.flatten() },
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

    const target = await adapter.getPartUploadTarget(parsed.data);
    return NextResponse.json(target);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to sign part URL" },
      { status: 500 }
    );
  }
}
