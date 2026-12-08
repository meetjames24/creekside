import { NextResponse } from "next/server";
import { STORAGE_PROVIDERS } from "@studio/shared";

export async function GET() {
  const s3Ready = Boolean(
    process.env.S3_BUCKET &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY
  );
  const googleDriveReady = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );

  return NextResponse.json({
    providers: STORAGE_PROVIDERS.map((p) => ({
      ...p,
      configuredViaEnv:
        p.id === "google_drive"
          ? googleDriveReady
          : p.id === "cloudflare_r2" ||
              p.id === "backblaze_b2" ||
              p.id === "aws_s3" ||
              p.id === "s3_compatible"
            ? s3Ready
            : false,
    })),
  });
}
