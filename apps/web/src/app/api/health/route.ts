import { NextResponse } from "next/server";

export async function GET() {
  const livekitConfigured = Boolean(
    process.env.LIVEKIT_API_KEY &&
      process.env.LIVEKIT_API_SECRET &&
      process.env.NEXT_PUBLIC_LIVEKIT_URL
  );
  const databaseConfigured = Boolean(process.env.DATABASE_URL);
  const s3Configured = Boolean(
    process.env.S3_BUCKET &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY
  );
  const googleDriveConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );

  return NextResponse.json({
    ok: true,
    runtime: "vercel-nextjs",
    timestamp: Date.now(),
    services: {
      livekit: livekitConfigured,
      database: databaseConfigured,
      s3Storage: s3Configured,
      googleDrive: googleDriveConfigured,
    },
  });
}
