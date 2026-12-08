import { NextResponse } from "next/server";
import { z } from "zod";
import { createStorageAdapter } from "@studio/storage";
import { resolveActiveStorageAdapter } from "@/lib/storage-resolver";

const TestS3Schema = z.object({
  type: z.literal("s3"),
  provider: z
    .enum(["cloudflare_r2", "backblaze_b2", "aws_s3", "s3_compatible"])
    .default("s3_compatible"),
  bucket: z.string().min(1),
  region: z.string().default("auto"),
  endpoint: z.string().optional(),
  accessKeyId: z.string().min(1),
  secretAccessKey: z.string().min(1),
});

const TestGoogleDriveSchema = z.object({
  type: z.literal("google_drive"),
});

const TestPayloadSchema = z.discriminatedUnion("type", [
  TestS3Schema,
  TestGoogleDriveSchema,
]);

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = TestPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, message: "Invalid storage credentials payload." },
        { status: 400 }
      );
    }

    if (parsed.data.type === "google_drive") {
      const adapter = await resolveActiveStorageAdapter("google_drive");
      if (!adapter || adapter.provider !== "google_drive") {
        return NextResponse.json({
          ok: false,
          message: "Google Drive is not connected yet. Click Connect Google Drive first.",
        });
      }
      return NextResponse.json(await adapter.verifyConnection());
    }

    const adapter = createStorageAdapter({
      type: "s3",
      provider: parsed.data.provider,
      bucket: parsed.data.bucket,
      region: parsed.data.region,
      endpoint: parsed.data.endpoint || undefined,
      accessKeyId: parsed.data.accessKeyId,
      secretAccessKey: parsed.data.secretAccessKey,
    });

    return NextResponse.json(await adapter.verifyConnection());
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message: err instanceof Error ? err.message : "Connection test failed.",
      },
      { status: 500 }
    );
  }
}
