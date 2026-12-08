export interface InitUploadParams {
  episodeId: string;
  takeId: string;
  participantId: string;
  participantName: string;
  trackKind: "video" | "audio" | "screen" | "media";
  filename: string;
  mimeType: string;
  clientOrigin: string;
}

export interface InitUploadResult {
  uploadSessionId: string;
  storageKey: string;
  /** Present for providers like Google Drive that issue a single resumable session URL */
  directSessionUrl?: string;
}

export interface PartUploadTargetParams {
  uploadSessionId: string;
  storageKey: string;
  partNumber: number;
  byteStart: number;
  byteEnd: number;
  /** Omit while recording is still live; provide on the final chunk */
  totalBytes?: number;
  directSessionUrl?: string;
}

export interface PartUploadTarget {
  url: string;
  method: "PUT" | "POST";
  headers: Record<string, string>;
}

export interface CompleteUploadParams {
  uploadSessionId: string;
  storageKey: string;
  parts: Array<{ partNumber: number; etag?: string; size: number }>;
  totalBytes: number;
}

export interface CompleteUploadResult {
  storageKey: string;
  externalUrl?: string;
}

export interface StorageAdapter {
  readonly provider: string;
  readonly supportsParallelParts: boolean;
  readonly minChunkSizeBytes: number;

  initUpload(params: InitUploadParams): Promise<InitUploadResult>;
  getPartUploadTarget(params: PartUploadTargetParams): Promise<PartUploadTarget>;
  completeUpload(params: CompleteUploadParams): Promise<CompleteUploadResult>;
  getReadUrl(storageKey: string, expiresInSec?: number): Promise<string>;
  deleteObject(storageKey: string): Promise<void>;
  verifyConnection(): Promise<{ ok: boolean; message: string }>;
}
