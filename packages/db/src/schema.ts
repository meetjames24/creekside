import {
  pgTable,
  text,
  timestamp,
  integer,
  bigint,
  boolean,
  jsonb,
  doublePrecision,
} from "drizzle-orm/pg-core";

export const workspaces = pgTable("workspaces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  ownerEmail: text("owner_email").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const storageConnections = pgTable("storage_connections", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(), // cloudflare_r2 | backblaze_b2 | google_drive | s3_compatible | ...
  displayName: text("display_name").notNull(),
  /** AES-256-GCM encrypted JSON blob containing keys / OAuth refresh tokens */
  encryptedCredentials: text("encrypted_credentials").notNull(),
  /** Non-sensitive config: bucket, region, endpoint, rootFolderId */
  publicConfig: jsonb("public_config").$type<Record<string, unknown>>().default({}).notNull(),
  isDefault: boolean("is_default").default(false).notNull(),
  lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const studios = pgTable("studios", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  defaultQuality: text("default_quality").default("4k_30").notNull(),
  defaultLayout: text("default_layout").default("grid").notNull(),
  storageConnectionId: text("storage_connection_id").references(() => storageConnections.id, {
    onDelete: "set null",
  }),
  brandKit: jsonb("brand_kit")
    .$type<{
      logoUrl?: string;
      backgroundColor?: string;
      accentColor?: string;
      tileRadiusPx?: number;
    }>()
    .default({})
    .notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const episodes = pgTable("episodes", {
  id: text("id").primaryKey(),
  studioId: text("studio_id")
    .notNull()
    .references(() => studios.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  roomCode: text("room_code").notNull().unique(),
  status: text("status").default("scheduled").notNull(), // scheduled | live | uploading | ready
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const takes = pgTable("takes", {
  id: text("id").primaryKey(),
  episodeId: text("episode_id")
    .notNull()
    .references(() => episodes.id, { onDelete: "cascade" }),
  takeNumber: integer("take_number").notNull(),
  anchorServerTs: bigint("anchor_server_ts", { mode: "number" }).notNull(),
  stoppedAtTs: bigint("stopped_at_ts", { mode: "number" }),
  status: text("status").default("recording").notNull(), // recording | uploading | processing | ready
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const tracks = pgTable("tracks", {
  id: text("id").primaryKey(),
  takeId: text("take_id")
    .notNull()
    .references(() => takes.id, { onDelete: "cascade" }),
  participantId: text("participant_id").notNull(),
  participantName: text("participant_name").notNull(),
  participantRole: text("participant_role").notNull(),
  kind: text("kind").notNull(), // video | audio | screen | media
  mimeType: text("mime_type").notNull(),
  width: integer("width"),
  height: integer("height"),
  fps: doublePrecision("fps"),
  sampleRate: integer("sample_rate"),
  /** Offset in ms relative to take.anchorServerTs */
  startOffsetMs: integer("start_offset_ms").default(0).notNull(),
  driftPpm: doublePrecision("drift_ppm").default(0).notNull(),
  storageConnectionId: text("storage_connection_id").references(() => storageConnections.id, {
    onDelete: "set null",
  }),
  storageKey: text("storage_key"),
  externalUrl: text("external_url"),
  uploadSessionId: text("upload_session_id"),
  recordedBytes: bigint("recorded_bytes", { mode: "number" }).default(0).notNull(),
  uploadedBytes: bigint("uploaded_bytes", { mode: "number" }).default(0).notNull(),
  status: text("status").default("recording").notNull(), // recording | uploading | uploaded | remuxed
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const trackChunks = pgTable("track_chunks", {
  id: text("id").primaryKey(),
  trackId: text("track_id")
    .notNull()
    .references(() => tracks.id, { onDelete: "cascade" }),
  partNumber: integer("part_number").notNull(),
  byteStart: bigint("byte_start", { mode: "number" }).notNull(),
  byteEnd: bigint("byte_end", { mode: "number" }).notNull(),
  durationMs: integer("duration_ms"),
  startServerTs: bigint("start_server_ts", { mode: "number" }),
  etag: text("etag"),
  status: text("status").default("pending").notNull(), // pending | uploaded | failed
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const markers = pgTable("markers", {
  id: text("id").primaryKey(),
  takeId: text("take_id")
    .notNull()
    .references(() => takes.id, { onDelete: "cascade" }),
  timestampMs: integer("timestamp_ms").notNull(),
  label: text("label").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const exportJobs = pgTable("export_jobs", {
  id: text("id").primaryKey(),
  takeId: text("take_id")
    .notNull()
    .references(() => takes.id, { onDelete: "cascade" }),
  format: text("format").notNull(), // mp4_16_9 | mp4_9_16 | fcpxml | resolve_edl | wav_master
  config: jsonb("config").$type<Record<string, unknown>>().default({}).notNull(),
  status: text("status").default("queued").notNull(), // queued | rendering | completed | failed
  progressPercent: integer("progress_percent").default(0).notNull(),
  outputStorageKey: text("output_storage_key"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
