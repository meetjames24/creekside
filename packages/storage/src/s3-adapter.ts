import {
  S3Client,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type {
  CompleteUploadParams,
  CompleteUploadResult,
  InitUploadParams,
  InitUploadResult,
  PartUploadTarget,
  PartUploadTargetParams,
  StorageAdapter,
} from "./types";

export interface S3AdapterConfig {
  provider: "cloudflare_r2" | "backblaze_b2" | "aws_s3" | "s3_compatible";
  bucket: string;
  region: string;
  endpoint?: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
  keyPrefix?: string;
}

export class S3StorageAdapter implements StorageAdapter {
  readonly provider: string;
  readonly supportsParallelParts = true;
  /** S3 / R2 / B2 multipart requires >= 5 MiB per non-final part */
  readonly minChunkSizeBytes = 5 * 1024 * 1024;

  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly keyPrefix: string;

  constructor(config: S3AdapterConfig) {
    this.provider = config.provider;
    this.bucket = config.bucket;
    this.keyPrefix = (config.keyPrefix ?? "studio").replace(/^\/|\/$/g, "");
    this.client = new S3Client({
      region: config.region || "auto",
      endpoint: config.endpoint || undefined,
      forcePathStyle: config.forcePathStyle ?? Boolean(config.endpoint),
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  async initUpload(params: InitUploadParams): Promise<InitUploadResult> {
    const safeName = params.participantName.replace(/[^a-zA-Z0-9_-]/g, "_");
    const storageKey = [
      this.keyPrefix,
      params.episodeId,
      params.takeId,
      `${safeName}_${params.participantId}`,
      params.filename,
    ].join("/");

    const res = await this.client.send(
      new CreateMultipartUploadCommand({
        Bucket: this.bucket,
        Key: storageKey,
        ContentType: params.mimeType,
        Metadata: {
          episodeId: params.episodeId,
          takeId: params.takeId,
          participantId: params.participantId,
          trackKind: params.trackKind,
        },
      })
    );

    if (!res.UploadId) {
      throw new Error("S3 CreateMultipartUpload did not return an UploadId.");
    }

    return {
      uploadSessionId: res.UploadId,
      storageKey,
    };
  }

  async getPartUploadTarget(params: PartUploadTargetParams): Promise<PartUploadTarget> {
    const command = new UploadPartCommand({
      Bucket: this.bucket,
      Key: params.storageKey,
      UploadId: params.uploadSessionId,
      PartNumber: params.partNumber,
    });

    const url = await getSignedUrl(this.client, command, { expiresIn: 3600 });
    return {
      url,
      method: "PUT",
      headers: {},
    };
  }

  async completeUpload(params: CompleteUploadParams): Promise<CompleteUploadResult> {
    await this.client.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.bucket,
        Key: params.storageKey,
        UploadId: params.uploadSessionId,
        MultipartUpload: {
          Parts: params.parts
            .slice()
            .sort((a, b) => a.partNumber - b.partNumber)
            .map((p) => ({
              PartNumber: p.partNumber,
              ETag: p.etag,
            })),
        },
      })
    );

    return {
      storageKey: params.storageKey,
    };
  }

  async getReadUrl(storageKey: string, expiresInSec = 3600): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: storageKey,
    });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSec });
  }

  async deleteObject(storageKey: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      })
    );
  }

  async verifyConnection(): Promise<{ ok: boolean; message: string }> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      return { ok: true, message: `Connected to bucket "${this.bucket}".` };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : "Failed to verify S3 bucket access.",
      };
    }
  }
}
