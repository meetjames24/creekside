import { NextResponse } from "next/server";
import { setGoogleDriveRefreshTokenCookie } from "@/lib/storage-resolver";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");

  if (error || !code) {
    return NextResponse.redirect(
      `${origin}/settings/storage?error=${encodeURIComponent(
        error ?? "Google Drive authorization cancelled."
      )}`
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI ||
    `${origin}/api/storage/google-drive/callback`;

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      `${origin}/settings/storage?error=${encodeURIComponent(
        "Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET."
      )}`
    );
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    const detail = await tokenRes.text();
    return NextResponse.redirect(
      `${origin}/settings/storage?error=${encodeURIComponent(
        `Google token exchange failed: ${detail.slice(0, 120)}`
      )}`
    );
  }

  const data = (await tokenRes.json()) as { refresh_token?: string };
  if (!data.refresh_token) {
    return NextResponse.redirect(
      `${origin}/settings/storage?error=${encodeURIComponent(
        "Google did not return a refresh token. Revoke app access in your Google Account and reconnect."
      )}`
    );
  }

  await setGoogleDriveRefreshTokenCookie(data.refresh_token);
  return NextResponse.redirect(`${origin}/settings/storage?connected=google_drive`);
}
