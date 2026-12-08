export interface OpfsChunkRecord {
  partNumber: number;
  filename: string;
  sizeBytes: number;
  byteStart: number;
  byteEnd: number;
  createdAt: number;
  uploaded: boolean;
  etag?: string;
}

export interface OpfsRecordingManifest {
  takeId: string;
  episodeId: string;
  participantId: string;
  participantName: string;
  trackKind: "video" | "audio" | "screen" | "media";
  mimeType: string;
  startedAtMs: number;
  anchorServerTs: number;
  startOffsetMs: number;
  totalBytes: number;
  completedRecording: boolean;
  completedUpload: boolean;
  uploadSessionId?: string;
  storageKey?: string;
  directSessionUrl?: string;
  chunks: OpfsChunkRecord[];
}

export interface StorageEstimateInfo {
  supported: boolean;
  persisted: boolean;
  usageBytes: number;
  quotaBytes: number;
  freeBytes: number;
}

/**
 * Crash-safe Origin Private File System (OPFS) chunk store.
 * Stores local recording chunks directly on disk (not RAM) so 2+ hour 4K
 * sessions survive tab crashes, battery loss, or network drops.
 */
export class OpfsChunkStore {
  static isSupported(): boolean {
    return typeof navigator !== "undefined" && Boolean(navigator.storage?.getDirectory);
  }

  static async getStorageInfo(): Promise<StorageEstimateInfo> {
    if (typeof navigator === "undefined" || !navigator.storage?.estimate) {
      return {
        supported: false,
        persisted: false,
        usageBytes: 0,
        quotaBytes: 0,
        freeBytes: 0,
      };
    }

    let persisted = false;
    try {
      if (navigator.storage.persisted) {
        persisted = await navigator.storage.persisted();
        if (!persisted && navigator.storage.persist) {
          persisted = await navigator.storage.persist();
        }
      }
    } catch {
      persisted = false;
    }

    const estimate = await navigator.storage.estimate();
    const usageBytes = estimate.usage ?? 0;
    const quotaBytes = estimate.quota ?? 0;
    return {
      supported: OpfsChunkStore.isSupported(),
      persisted,
      usageBytes,
      quotaBytes,
      freeBytes: Math.max(0, quotaBytes - usageBytes),
    };
  }

  private async getRecordingsRoot(): Promise<FileSystemDirectoryHandle> {
    const root = await navigator.storage.getDirectory();
    return root.getDirectoryHandle("studio-recordings", { create: true });
  }

  private async getTakeDir(storageDirKey: string): Promise<FileSystemDirectoryHandle> {
    const recordingsDir = await this.getRecordingsRoot();
    return recordingsDir.getDirectoryHandle(storageDirKey, { create: true });
  }

  async writeChunk(storageDirKey: string, partNumber: number, blob: Blob): Promise<string> {
    const dir = await this.getTakeDir(storageDirKey);
    const filename = `chunk-${String(partNumber).padStart(6, "0")}.bin`;
    const fileHandle = await dir.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    return filename;
  }

  async readChunk(storageDirKey: string, filename: string): Promise<Blob> {
    const dir = await this.getTakeDir(storageDirKey);
    const fileHandle = await dir.getFileHandle(filename);
    return fileHandle.getFile();
  }

  async saveManifest(storageDirKey: string, manifest: OpfsRecordingManifest): Promise<void> {
    const dir = await this.getTakeDir(storageDirKey);
    const fileHandle = await dir.getFileHandle("manifest.json", { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(JSON.stringify(manifest, null, 2));
    await writable.close();
  }

  async readManifest(storageDirKey: string): Promise<OpfsRecordingManifest | null> {
    try {
      const dir = await this.getTakeDir(storageDirKey);
      const fileHandle = await dir.getFileHandle("manifest.json");
      const file = await fileHandle.getFile();
      return JSON.parse(await file.text()) as OpfsRecordingManifest;
    } catch {
      return null;
    }
  }

  async listAllRecordings(): Promise<
    Array<{ dirKey: string; manifest: OpfsRecordingManifest }>
  > {
    if (!OpfsChunkStore.isSupported()) return [];
    try {
      const root = await this.getRecordingsRoot();
      const results: Array<{ dirKey: string; manifest: OpfsRecordingManifest }> = [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for await (const [name, handle] of (root as any).entries() as AsyncIterable<
        [string, FileSystemHandle]
      >) {
        if (handle.kind === "directory") {
          const manifest = await this.readManifest(name);
          if (manifest) {
            results.push({ dirKey: name, manifest });
          }
        }
      }
      return results.sort((a, b) => b.manifest.startedAtMs - a.manifest.startedAtMs);
    } catch {
      return [];
    }
  }

  async deleteRecording(storageDirKey: string): Promise<void> {
    if (!OpfsChunkStore.isSupported()) return;
    const root = await this.getRecordingsRoot();
    await root.removeEntry(storageDirKey, { recursive: true });
  }

  async assembleLocalBlob(storageDirKey: string, mimeType?: string): Promise<Blob> {
    const manifest = await this.readManifest(storageDirKey);
    if (!manifest) {
      throw new Error(`No local OPFS recording found for ${storageDirKey}`);
    }
    const dir = await this.getTakeDir(storageDirKey);
    const parts: Blob[] = [];
    for (const chunk of manifest.chunks) {
      const fh = await dir.getFileHandle(chunk.filename);
      parts.push(await fh.getFile());
    }
    return new Blob(parts, { type: mimeType ?? manifest.mimeType });
  }
}
