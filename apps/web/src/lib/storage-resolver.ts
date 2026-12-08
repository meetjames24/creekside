import crypto from "crypto";
import { cookies } from "next/headers";
import { createStorageAdapter, type StorageAdapter } from "@studio/storage";

const COOKIE_NAME = "studio_gdrive_token";

function getCipherKey(): Buffer {
  const raw =
    process.env.ENCRYPTION_KEY ||
    process.env.STUDIO_JWT_SECRET ||
    "studio-dev-fallback-key-32-bytes!";
  return crypto.createHash("sha256").update(raw).digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getCipherKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function decryptSecret(token: string): string | null {
  try {
    const buf = Buffer.from(token, "base64url");
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", getCipherKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export async function setGoogleDriveRefreshTokenCookie(refreshToken: string) {
  const store = await cookies();
  store.set(COOKIE_NAME, encryptSecret(refreshToken), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 180, // 180 days
  });
}

export async function getGoogleDriveRefreshToken(): Promise<string | null> {
  if (process.env.GOOGLE_DRIVE_REFRESH_TOKEN) {
    return process.env.GOOGLE_DRIVE_REFRESH_TOKEN;
  }
  const store = await cookies();
  const raw = store.get(COOKIE_NAME)?.value;
  if (!raw) return null;
  return decryptSecret(raw);
}

export async function resolveActiveStorageAdapter(
  preferredProvider?: string
): Promise<StorageAdapter | null> {
  const gdriveClientId = process.env.GOOGLE_CLIENT_ID;
  const gdriveClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const gdriveRefresh = await getGoogleDriveRefreshToken();

  const s3Ready = Boolean(
    process.env.S3_BUCKET &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY
  );
  const gdriveReady = Boolean(gdriveClientId && gdriveClientSecret && gdriveRefresh);

  if (preferredProvider === "google_drive" && gdriveReady) {
    return createStorageAdapter({
      type: "google_drive",
      clientId: gdriveClientId!,
      clientSecret: gdriveClientSecret!,
      refreshToken: gdriveRefresh!,
    });
  }

  if (s3Ready) {
    return createStorageAdapter({
      type: "s3",
      provider: "s3_compatible",
      bucket: process.env.S3_BUCKET!,
      region: process.env.S3_REGION ?? "auto",
      endpoint: process.env.S3_ENDPOINT || undefined,
      accessKeyId: process.env.S3_ACCESS_KEY_ID!,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
    });
  }

  if (gdriveReady) {
    return createStorageAdapter({
      type: "google_drive",
      clientId: gdriveClientId!,
      clientSecret: gdriveClientSecret!,
      refreshToken: gdriveRefresh!,
    });
  }

  return null;
}
