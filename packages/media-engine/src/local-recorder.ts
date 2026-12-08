import { VIDEO_QUALITY_CONFIG, type VideoQualityPreset } from "@studio/shared";
import { OpfsChunkStore, type OpfsRecordingManifest } from "./opfs-store";
import { WavAudioRecorder } from "./wav-recorder";
import {
  ProgressiveChunkUploader,
  type UploadProgressSnapshot,
} from "./chunk-uploader";

export interface LocalRecorderCallbacks {
  onChunkSaved?: (stats: {
    takeId: string;
    partNumber: number;
    recordedBytes: number;
    chunkBytes: number;
  }) => void;
  onUploadProgress?: (snapshot: UploadProgressSnapshot) => void;
  onError?: (error: Error) => void;
}

export interface LocalStopResult {
  takeId: string;
  storageDirKey: string;
  totalBytes: number;
  mimeType: string;
  wavBlob: Blob | null;
  uploadSnapshot: UploadProgressSnapshot;
}

/**
 * Dual-Track Browser Local Master Recorder.
 *
 * 1. Captures full-resolution local video (up to 4K 30fps / 1080p 60fps) into
 *    crash-safe OPFS chunks AND streams them progressively via ProgressiveChunkUploader.
 * 2. Simultaneously captures an independent uncompressed 48 kHz WAV audio master.
 */
export class LocalRecorderEngine {
  private recorder: MediaRecorder | null = null;
  private readonly store = new OpfsChunkStore();
  private readonly wavRecorder = new WavAudioRecorder();
  private readonly uploader = new ProgressiveChunkUploader();
  private manifest: OpfsRecordingManifest | null = null;
  private storageDirKey = "";
  private partCounter = 0;
  private memoryFallbackChunks: Blob[] = [];
  private activeMimeType = "video/webm;codecs=vp9,opus";

  static pickBestMimeType(): string {
    if (typeof MediaRecorder === "undefined") return "video/webm";
    const candidates = [
      "video/mp4;codecs=avc1.640028,mp4a.40.2",
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ];
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    }
    return "video/webm";
  }

  async start(params: {
    stream: MediaStream;
    episodeId: string;
    takeId: string;
    participantId: string;
    participantName: string;
    trackKind?: "video" | "screen";
    quality: VideoQualityPreset;
    anchorServerTs: number;
    clockOffsetMs: number;
    callbacks?: LocalRecorderCallbacks;
  }): Promise<{ mimeType: string; usingOpfs: boolean; storageDirKey: string }> {
    const preset = VIDEO_QUALITY_CONFIG[params.quality];
    const trackKind = params.trackKind ?? "video";
    this.activeMimeType = LocalRecorderEngine.pickBestMimeType();
    this.partCounter = 0;
    this.memoryFallbackChunks = [];
    this.storageDirKey = `${params.takeId}_${trackKind}`;

    const nowHostMs = Date.now() + params.clockOffsetMs;
    const usingOpfs = OpfsChunkStore.isSupported();

    this.manifest = {
      takeId: params.takeId,
      episodeId: params.episodeId,
      participantId: params.participantId,
      participantName: params.participantName,
      trackKind,
      mimeType: this.activeMimeType,
      startedAtMs: Date.now(),
      anchorServerTs: params.anchorServerTs,
      startOffsetMs: Math.round(nowHostMs - params.anchorServerTs),
      totalBytes: 0,
      completedRecording: false,
      completedUpload: false,
      chunks: [],
    };

    if (usingOpfs) {
      await this.store.saveManifest(this.storageDirKey, this.manifest);
    }

    const ext = this.activeMimeType.includes("mp4") ? "mp4" : "webm";
    await this.uploader.init({
      storageDirKey: this.storageDirKey,
      episodeId: params.episodeId,
      takeId: params.takeId,
      participantId: params.participantId,
      participantName: params.participantName,
      trackKind,
      filename: `${trackKind}_${params.takeId}.${ext}`,
      mimeType: this.activeMimeType,
      onProgress: params.callbacks?.onUploadProgress,
    });

    // Start parallel uncompressed 48 kHz WAV capture for primary mic
    if (trackKind === "video" && params.stream.getAudioTracks().length > 0) {
      try {
        this.wavRecorder.start(params.stream);
      } catch {
        // Ignore if AudioContext cannot start
      }
    }

    const recorder = new MediaRecorder(params.stream, {
      mimeType: this.activeMimeType,
      videoBitsPerSecond: preset.videoBps,
      audioBitsPerSecond: 256_000,
    });

    recorder.ondataavailable = async (event) => {
      if (!event.data || event.data.size === 0 || !this.manifest) return;
      const partNumber = ++this.partCounter;
      const byteStart = this.manifest.totalBytes;
      const byteEnd = byteStart + event.data.size - 1;
      this.manifest.totalBytes += event.data.size;

      try {
        if (usingOpfs) {
          const filename = await this.store.writeChunk(
            this.storageDirKey,
            partNumber,
            event.data
          );
          this.manifest.chunks.push({
            partNumber,
            filename,
            sizeBytes: event.data.size,
            byteStart,
            byteEnd,
            createdAt: Date.now(),
            uploaded: false,
          });
          await this.store.saveManifest(this.storageDirKey, this.manifest);
        } else {
          this.memoryFallbackChunks.push(event.data);
        }

        // Feed progressive direct-to-storage uploader immediately
        this.uploader.enqueueChunk(event.data);

        params.callbacks?.onChunkSaved?.({
          takeId: params.takeId,
          partNumber,
          recordedBytes: this.manifest.totalBytes,
          chunkBytes: event.data.size,
        });
      } catch (err) {
        params.callbacks?.onError?.(
          err instanceof Error ? err : new Error("Failed to persist recording chunk")
        );
      }
    };

    this.recorder = recorder;
    recorder.start(5000);

    return {
      mimeType: this.activeMimeType,
      usingOpfs,
      storageDirKey: this.storageDirKey,
    };
  }

  async stop(): Promise<LocalStopResult | null> {
    if (!this.recorder || !this.manifest) return null;
    const takeId = this.manifest.takeId;
    const storageDirKey = this.storageDirKey;
    const mimeType = this.activeMimeType;

    await new Promise<void>((resolve) => {
      if (!this.recorder || this.recorder.state === "inactive") {
        resolve();
        return;
      }
      this.recorder.onstop = () => resolve();
      this.recorder.stop();
    });

    const wavBlob = await this.wavRecorder.stop();
    const uploadSnapshot = await this.uploader.finalize();

    const totalBytes = this.manifest.totalBytes;
    this.recorder = null;

    return {
      takeId,
      storageDirKey,
      totalBytes,
      mimeType,
      wavBlob,
      uploadSnapshot,
    };
  }

  async exportLocalDownload(storageDirKey: string): Promise<Blob> {
    if (OpfsChunkStore.isSupported()) {
      return this.store.assembleLocalBlob(storageDirKey, this.activeMimeType);
    }
    return new Blob(this.memoryFallbackChunks, { type: this.activeMimeType });
  }
}
