export * from "./types";
export * from "./s3-adapter";
export * from "./google-drive-adapter";

import { S3StorageAdapter, type S3AdapterConfig } from "./s3-adapter";
import {
  GoogleDriveStorageAdapter,
  type GoogleDriveAdapterConfig,
} from "./google-drive-adapter";
import type { StorageAdapter } from "./types";

export type StorageFactoryConfig =
  | ({ type: "s3" } & S3AdapterConfig)
  | ({ type: "google_drive" } & GoogleDriveAdapterConfig);

export function createStorageAdapter(config: StorageFactoryConfig): StorageAdapter {
  if (config.type === "google_drive") {
    return new GoogleDriveStorageAdapter(config);
  }
  return new S3StorageAdapter(config);
}
