import { OpfsChunkStore } from "./opfs-store";

export interface UploadProgressSnapshot {
  mode: "direct_cloud" | "opfs_local_only";
  provider?: string;
  recordedBytes: number;
  uploadedBytes: number;
  percent: number;
  inFlight: boolean;
  completed: boolean;
  lastError?: string;
}

interface UploadSessionInfo {
  mode: "direct_cloud" | "opfs_local_only";
  provider?: string;
  supportsParallelParts?: boolean;
  minChunkSizeBytes?: number;
  uploadSessionId?: string;
  storageKey?: string;
  directSessionUrl?: string;
}

/**
 * Progressive Direct-to-Storage Browser Uploader.
 *
 * Streams local recording chunks directly from the browser to the configured
 * storage destination (Cloudflare R2, Backblaze B2, AWS S3, MinIO, or Google Drive)
 * with zero video bytes passing through Vercel.
 *
 * Automatically handles:
 * - Buffering chunks up to the provider's required minimum part size (5 MiB for S3, 256 KiB multiple for Drive)
 * - Retrying transient network failures with exponential backoff
 * - Falling back cleanly to crash-safe OPFS local storage if no cloud provider is configured yet
 */
export class ProgressiveChunkUploader {
  private readonly store = new OpfsChunkStore();
  private session: UploadSessionInfo | null = null;
  private pendingBlobs: Blob[] = [];
  private pendingBytes = 0;
  private recordedBytes = 0;
  private uploadedBytes = 0;
  private nextPartNumber = 1;
  private nextByteOffset = 0;
  private uploadedParts: Array<{ partNumber: number; etag?: string; size: number }> = [];
  private uploading = false;
  private finalized = false;
  private storageDirKey = "";
  private onProgress?: (snapshot: UploadProgressSnapshot) => void;

  async init(params: {
    storageDirKey: string;
    episodeId: string;
    takeId: string;
    participantId: string;
    participantName: string;
    trackKind: "video" | "audio" | "screen" | "media";
    filename: string;
    mimeType: string;
    onProgress?: (snapshot: UploadProgressSnapshot) => void;
  }): Promise<UploadSessionInfo> {
    this.storageDirKey = params.storageDirKey;
    this.onProgress = params.onProgress;
    this.pendingBlobs = [];
    this.pendingBytes = 0;
    this.recordedBytes = 0;
    this.uploadedBytes = 0;
    this.nextPartNumber = 1;
    this.nextByteOffset = 0;
    this.uploadedParts = [];
    this.finalized = false;

    try {
      const res = await fetch("/api/storage/upload/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          episodeId: params.episodeId,
          takeId: params.takeId,
          participantId: params.participantId,
          participantName: params.participantName,
          trackKind: params.trackKind,
          filename: params.filename,
          mimeType: params.mimeType,
        }),
      });

      if (!res.ok) {
        this.session = { mode: "opfs_local_only" };
      } else {
        this.session = (await res.json()) as UploadSessionInfo;
      }
    } catch {
      this.session = { mode: "opfs_local_only" };
    }

    // Persist session identifiers into OPFS manifest for crash recovery
    if (this.session.mode === "direct_cloud" && OpfsChunkStore.isSupported()) {
      const manifest = await this.store.readManifest(this.storageDirKey);
      if (manifest) {
        manifest.uploadSessionId = this.session.uploadSessionId;
        manifest.storageKey = this.session.storageKey;
        manifest.directSessionUrl = this.session.directSessionUrl;
        await this.store.saveManifest(this.storageDirKey, manifest);
      }
    }

    this.emit();
    return this.session;
  }

  enqueueChunk(blob: Blob): void {
    this.recordedBytes += blob.size;
    if (this.session?.mode !== "direct_cloud") {
      // OPFS-only mode: chunks are already persisted safely to local disk
      this.uploadedBytes = this.recordedBytes;
      this.emit();
      return;
    }

    this.pendingBlobs.push(blob);
    this.pendingBytes += blob.size;
    this.emit();

    const minSize = this.session.minChunkSizeBytes ?? 5 * 1024 * 1024;
    if (this.pendingBytes >= minSize && !this.uploading) {
      void this.flushPending(false);
    }
  }

  async finalize(): Promise<UploadProgressSnapshot> {
    this.finalized = true;

    if (this.session?.mode !== "direct_cloud") {
      this.uploadedBytes = this.recordedBytes;
      if (OpfsChunkStore.isSupported()) {
        const manifest = await this.store.readManifest(this.storageDirKey);
        if (manifest) {
          manifest.completedRecording = true;
          await this.store.saveManifest(this.storageDirKey, manifest);
        }
      }
      return this.emit(true);
    }

    // Wait for any in-flight part upload to finish before flushing the tail
    while (this.uploading) {
      await new Promise((r) => setTimeout(r, 150));
    }

    if (this.pendingBytes > 0) {
      await this.flushPending(true);
    }

    if (this.session.uploadSessionId && this.session.storageKey) {
      await fetch("/api/storage/upload/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uploadSessionId: this.session.uploadSessionId,
          storageKey: this.session.storageKey,
          totalBytes: this.recordedBytes,
          parts: this.uploadedParts,
        }),
      }).catch(() => {});
    }

    if (OpfsChunkStore.isSupported()) {
      const manifest = await this.store.readManifest(this.storageDirKey);
      if (manifest) {
        manifest.completedRecording = true;
        manifest.completedUpload = true;
        await this.store.saveManifest(this.storageDirKey, manifest);
      }
    }

    return this.emit(true);
  }

  private async flushPending(isFinalFlush: boolean): Promise<void> {
    if (!this.session || this.session.mode !== "direct_cloud") return;
    if (this.pendingBytes === 0) return;

    this.uploading = true;
    this.emit();

    try {
      const batchBlob = new Blob(this.pendingBlobs);
      this.pendingBlobs = [];
      this.pendingBytes = 0;

      const partNumber = this.nextPartNumber++;
      const byteStart = this.nextByteOffset;
      const byteEnd = byteStart + batchBlob.size - 1;
      this.nextByteOffset += batchBlob.size;

      const targetRes = await fetch("/api/storage/upload/part-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uploadSessionId: this.session.uploadSessionId,
          storageKey: this.session.storageKey,
          partNumber,
          byteStart,
          byteEnd,
          totalBytes: isFinalFlush ? this.recordedBytes : undefined,
          directSessionUrl: this.session.directSessionUrl,
        }),
      });

      if (!targetRes.ok) {
        throw new Error(`Failed to obtain signed upload URL (${targetRes.status})`);
      }

      const target = (await targetRes.json()) as {
        url: string;
        method: "PUT" | "POST";
        headers: Record<string, string>;
      };

      const etag = await this.putWithRetry(target.url, target.method, target.headers, batchBlob);

      this.uploadedParts.push({
        partNumber,
        etag,
        size: batchBlob.size,
      });
      this.uploadedBytes += batchBlob.size;
      this.emit();
    } catch (err) {
      this.emit(false, err instanceof Error ? err.message : "Upload retry pending");
    } finally {
      this.uploading = false;
      const minSize = this.session?.minChunkSizeBytes ?? 5 * 1024 * 1024;
      if (!this.finalized && this.pendingBytes >= minSize) {
        void this.flushPending(false);
      }
    }
  }

  private async putWithRetry(
    url: string,
    method: "PUT" | "POST",
    headers: Record<string, string>,
    body: Blob,
    maxAttempts = 4
  ): Promise<string | undefined> {
    let lastErr: Error | null = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await fetch(url, {
          method,
          headers,
          body,
        });
        // Google Drive returns 308 Resume Incomplete for non-final chunks; S3 returns 200
        if (res.ok || res.status === 308) {
          return res.headers.get("etag")?.replace(/"/g, "") ?? undefined;
        }
        lastErr = new Error(`Upload returned HTTP ${res.status}`);
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error("Network upload error");
      }
      await new Promise((r) => setTimeout(r, 800 * Math.pow(2, attempt - 1)));
    }
    throw lastErr ?? new Error("Upload failed after retries");
  }

  private emit(completed = false, lastError?: string): UploadProgressSnapshot {
    const percent =
      completed
        ? 100
        : this.recordedBytes === 0
          ? 0
          : Math.min(99, Math.round((this.uploadedBytes / this.recordedBytes) * 100));

    const snapshot: UploadProgressSnapshot = {
      mode: this.session?.mode ?? "opfs_local_only",
      provider: this.session?.provider,
      recordedBytes: this.recordedBytes,
      uploadedBytes: this.uploadedBytes,
      percent,
      inFlight: this.uploading,
      completed,
      lastError,
    };
    this.onProgress?.(snapshot);
    return snapshot;
  }
}
