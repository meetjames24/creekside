import { z } from "zod";

export const ParticipantRoleSchema = z.enum([
  "host",
  "cohost",
  "guest",
  "producer",
  "audience",
]);
export type ParticipantRole = z.infer<typeof ParticipantRoleSchema>;

export const VideoQualityPresetSchema = z.enum([
  "4k_30",
  "1080p_60",
  "1080p_30",
  "720p_30",
]);
export type VideoQualityPreset = z.infer<typeof VideoQualityPresetSchema>;

export const VIDEO_QUALITY_CONFIG: Record<
  VideoQualityPreset,
  { label: string; width: number; height: number; fps: number; videoBps: number }
> = {
  "4k_30": {
    label: "4K Ultra HD (30 fps)",
    width: 3840,
    height: 2160,
    fps: 30,
    videoBps: 24_000_000,
  },
  "1080p_60": {
    label: "1080p Full HD (60 fps)",
    width: 1920,
    height: 1080,
    fps: 60,
    videoBps: 16_000_000,
  },
  "1080p_30": {
    label: "1080p Full HD (30 fps)",
    width: 1920,
    height: 1080,
    fps: 30,
    videoBps: 10_000_000,
  },
  "720p_30": {
    label: "720p HD (30 fps)",
    width: 1280,
    height: 720,
    fps: 30,
    videoBps: 6_000_000,
  },
};

export const StageLayoutModeSchema = z.enum([
  "grid",
  "speaker",
  "presentation",
  "vertical_9_16",
]);
export type StageLayoutMode = z.infer<typeof StageLayoutModeSchema>;

export const StorageProviderTypeSchema = z.enum([
  "cloudflare_r2",
  "backblaze_b2",
  "aws_s3",
  "s3_compatible",
  "google_drive",
  "dropbox",
  "onedrive",
  "local_download",
]);
export type StorageProviderType = z.infer<typeof StorageProviderTypeSchema>;

export interface StorageProviderMeta {
  id: StorageProviderType;
  name: string;
  tagline: string;
  approxCostPerTb: string;
  directBrowserUpload: boolean;
  supportsParallelParts: boolean;
  status: "ready" | "planned";
}

export const STORAGE_PROVIDERS: StorageProviderMeta[] = [
  {
    id: "cloudflare_r2",
    name: "Cloudflare R2",
    tagline: "Zero egress fees, fast CDN scrubbing, S3-compatible multipart.",
    approxCostPerTb: "$15/TB (10 GB free, $0 egress)",
    directBrowserUpload: true,
    supportsParallelParts: true,
    status: "ready",
  },
  {
    id: "backblaze_b2",
    name: "Backblaze B2",
    tagline: "Cheapest cloud object storage with S3-compatible multipart.",
    approxCostPerTb: "$6/TB (10 GB free)",
    directBrowserUpload: true,
    supportsParallelParts: true,
    status: "ready",
  },
  {
    id: "google_drive",
    name: "Google Drive",
    tagline: "Host connects once; guests upload directly via Resumable API.",
    approxCostPerTb: "$0 extra (uses Google One / Workspace)",
    directBrowserUpload: true,
    supportsParallelParts: false,
    status: "ready",
  },
  {
    id: "s3_compatible",
    name: "MinIO / NAS / Wasabi / S3",
    tagline: "Self-hosted Mac/NAS MinIO ($0/mo) or any S3-compatible bucket.",
    approxCostPerTb: "$0/TB self-hosted or ~$7/TB Wasabi",
    directBrowserUpload: true,
    supportsParallelParts: true,
    status: "ready",
  },
  {
    id: "dropbox",
    name: "Dropbox",
    tagline: "Direct chunked upload sessions into your Dropbox folder.",
    approxCostPerTb: "$0 extra (existing plan)",
    directBrowserUpload: true,
    supportsParallelParts: false,
    status: "planned",
  },
  {
    id: "onedrive",
    name: "Microsoft OneDrive",
    tagline: "Graph API resumable upload sessions to OneDrive / SharePoint.",
    approxCostPerTb: "$0 extra (Microsoft 365)",
    directBrowserUpload: true,
    supportsParallelParts: false,
    status: "planned",
  },
];

export const LowerThirdSchema = z.object({
  visible: z.boolean(),
  title: z.string().max(80),
  subtitle: z.string().max(120).optional(),
  accentColor: z.string().default("#ef4444"),
});
export type LowerThird = z.infer<typeof LowerThirdSchema>;

export const ClipMarkerSchema = z.object({
  id: z.string(),
  takeId: z.string(),
  timestampMs: z.number().nonnegative(),
  label: z.string().max(140),
  createdBy: z.string(),
  createdAt: z.number(),
});
export type ClipMarker = z.infer<typeof ClipMarkerSchema>;

export const StudioChatMessageSchema = z.object({
  id: z.string(),
  senderId: z.string(),
  senderName: z.string(),
  senderRole: ParticipantRoleSchema,
  channel: z.enum(["public", "backstage"]),
  text: z.string().max(2000),
  sentAt: z.number(),
});
export type StudioChatMessage = z.infer<typeof StudioChatMessageSchema>;

/**
 * Real-time messages sent over LiveKit DataChannels (no separate WebSocket server needed).
 */
export const DataChannelMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("SYNC_PING"),
    clientTs: z.number(),
    senderId: z.string(),
  }),
  z.object({
    type: z.literal("SYNC_PONG"),
    clientTs: z.number(),
    hostTs: z.number(),
    targetId: z.string(),
  }),
  z.object({
    type: z.literal("RECORD_COUNTDOWN"),
    takeId: z.string(),
    secondsRemaining: z.number().int().min(0).max(10),
    anchorServerTs: z.number(),
  }),
  z.object({
    type: z.literal("RECORD_START"),
    takeId: z.string(),
    anchorServerTs: z.number(),
    quality: VideoQualityPresetSchema,
  }),
  z.object({
    type: z.literal("RECORD_STOP"),
    takeId: z.string(),
    stoppedAt: z.number(),
  }),
  z.object({
    type: z.literal("UPLOAD_PROGRESS"),
    takeId: z.string(),
    participantId: z.string(),
    recordedBytes: z.number().nonnegative(),
    uploadedBytes: z.number().nonnegative(),
    percent: z.number().min(0).max(100),
    isRecordingLocal: z.boolean(),
    localResolution: z.string().optional(),
  }),
  z.object({
    type: z.literal("CLIP_MARKER"),
    marker: ClipMarkerSchema,
  }),
  z.object({
    type: z.literal("STUDIO_CHAT"),
    message: StudioChatMessageSchema,
  }),
  z.object({
    type: z.literal("LAYOUT_CHANGE"),
    layout: StageLayoutModeSchema,
    pinnedParticipantId: z.string().nullable().optional(),
  }),
  z.object({
    type: z.literal("LOWER_THIRD"),
    lowerThird: LowerThirdSchema,
  }),
  z.object({
    type: z.literal("REMOTE_CONTROL"),
    targetParticipantId: z.string(),
    action: z.enum(["mute_mic", "unmute_request", "toggle_cam", "move_backstage"]),
  }),
]);

export type DataChannelMessage = z.infer<typeof DataChannelMessageSchema>;

export function formatDurationMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
}

export * from "./fcpxml";
