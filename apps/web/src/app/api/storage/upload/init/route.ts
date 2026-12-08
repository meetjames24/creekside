import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveActiveStorageAdapter } from "@/lib/storage-resolver";

const InitUploadBodySchema = z.object({
  episodeId: z.string().min(1),
  takeId: z.string().min(1),
  participantId: z.string().min(1),
  participantName: z.string().min(1),
  trackKind: z.enum(["video", "audio", "screen", "media"]),
  filename: z.string().min(1),
  mimeType: z.string().min(1),
  preferredProvider: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = InitUploadBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid upload init payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const adapter = await resolveActiveStorageAdapter(parsed.data.preferredProvider);
    if (!adapter) {
      return NextResponse.json(
        {
          mode: "opfs_local_only",
          message:
            "No cloud storage adapter configured yet. Recording will persist safely in local OPFS for backup download.",
        },
        { status: 200 }
      );
    }

    const clientOrigin =
      request.headers.get("origin") ??
      process.env.NEXT_PUBLIC_APP_URL ??
      "http://localhost:3000";

    const session = await adapter.initUpload({
      ...parsed.data,
      clientOrigin,
    });

    return NextResponse.json({
      mode: "direct_cloud",
      provider: adapter.provider,
      supportsParallelParts: adapter.supportsParallelParts,
      minChunkSizeBytes: adapter.minChunkSizeBytes,
      ...session,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to initialize upload session" },
      { status: 500 }
    );
  }
}
