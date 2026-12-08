import { NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { z } from "zod";
import { ParticipantRoleSchema } from "@studio/shared";

const TokenRequestSchema = z.object({
  roomName: z.string().min(2).max(100),
  participantName: z.string().min(1).max(80),
  participantId: z.string().min(1).max(100).optional(),
  role: ParticipantRoleSchema.default("guest"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = TokenRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid token request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    const livekitUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;

    if (!apiKey || !apiSecret || !livekitUrl) {
      return NextResponse.json({
        mode: "local_preview",
        livekitUrl: null,
        token: null,
        message:
          "LiveKit Cloud environment variables are not configured yet. Running in Local Preview Studio mode.",
      });
    }

    const { roomName, participantName, role } = parsed.data;
    const identity =
      parsed.data.participantId ??
      `${role}_${participantName.toLowerCase().replace(/[^a-z0-9]/g, "")}_${Date.now().toString(36)}`;

    const token = new AccessToken(apiKey, apiSecret, {
      identity,
      name: participantName,
      metadata: JSON.stringify({ role }),
      ttl: "6h",
    });

    const canPublishMedia = role === "host" || role === "cohost" || role === "guest";

    token.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish: canPublishMedia,
      canSubscribe: true,
      canPublishData: role !== "audience",
      roomAdmin: role === "host" || role === "cohost" || role === "producer",
    });

    return NextResponse.json({
      mode: "livekit",
      livekitUrl,
      token: await token.toJwt(),
      identity,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate LiveKit token" },
      { status: 500 }
    );
  }
}
