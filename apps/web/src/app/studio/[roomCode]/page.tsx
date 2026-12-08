"use client";

import { Suspense, use, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ParticipantRoleSchema,
  VideoQualityPresetSchema,
} from "@studio/shared";
import { GreenRoom, type GreenRoomConfig } from "@/components/GreenRoom";
import { LiveStudio } from "@/components/LiveStudio";

function StudioRoomContent({ roomCode }: { roomCode: string }) {
  const searchParams = useSearchParams();

  const initialTitle = searchParams.get("title") ?? "Episode no.25";
  const demoMode = searchParams.get("demo") === "1";
  const parsedRole = ParticipantRoleSchema.safeParse(searchParams.get("role"));
  const initialRole = parsedRole.success ? parsedRole.data : "host";
  const parsedQuality = VideoQualityPresetSchema.safeParse(
    searchParams.get("quality")
  );
  const initialQuality = parsedQuality.success ? parsedQuality.data : "4k_30";

  const [joinedConfig, setJoinedConfig] = useState<GreenRoomConfig | null>(null);
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);

  if (!joinedConfig) {
    return (
      <GreenRoom
        episodeTitle={initialTitle}
        initialRole={initialRole}
        initialQuality={initialQuality}
        demoMode={demoMode}
        onJoin={(cfg, stream) => {
          setPreviewStream(stream);
          setJoinedConfig(cfg);
        }}
      />
    );
  }

  return (
    <LiveStudio
      roomCode={decodeURIComponent(roomCode)}
      initialTitle={initialTitle}
      config={joinedConfig}
      initialStream={previewStream}
      demoMode={demoMode}
    />
  );
}

export default function StudioRoomPage({
  params,
}: {
  params: Promise<{ roomCode: string }>;
}) {
  const { roomCode } = use(params);
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0e0f12] text-sm text-[#8b92a5]">
          Loading studio...
        </div>
      }
    >
      <StudioRoomContent roomCode={roomCode} />
    </Suspense>
  );
}
