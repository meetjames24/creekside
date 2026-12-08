import type {
  CompleteUploadParams,
  CompleteUploadResult,
  InitUploadParams,
  InitUploadResult,
  PartUploadTarget,
  PartUploadTargetParams,
  StorageAdapter,
} from "./types";

export interface GoogleDriveAdapterConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  rootFolderId?: string;
}

/**
 * Google Drive v3 Direct Resumable Upload Adapter.
 *
 * Host connects Google Drive once via OAuth (`drive.file` scope).
 * When a take starts, the Vercel API initiates a CORS-enabled Resumable Upload
 * session on behalf of the Host (passing the Studio's `Origin` header) and
 * returns the single-file `Location` URI to the participant's browser.
 * Guests upload full-quality chunks directly to Google without signing in
 * and without any video bytes passing through Vercel.
 */
export class GoogleDriveStorageAdapter implements StorageAdapter {
  readonly provider = "google_drive";
  /** Google Drive resumable sessions require sequential byte ranges */
  readonly supportsParallelParts = false;
  /** Non-final chunks must be multiples of 256 KiB; 4 MiB is a fast, safe default */
  readonly minChunkSizeBytes = 4 * 1024 * 1024;

  private accessToken: string | null = null;
  private accessTokenExpiresAt = 0;

  constructor(private readonly config: GoogleDriveAdapterConfig) {}

  private async getAccessToken(): Promise<string> {
    if (this.accessToken && Date.now() < this.accessTokenExpiresAt - 60_000) {
      return this.accessToken;
    }

    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        refresh_token: this.config.refreshToken,
        grant_type: "refresh_token",
      }),
    });

    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`Google Drive token refresh failed (${res.status}): ${detail}`);
    }

    const data = (await res.json()) as { access_token: string; expires_in: number };
    this.accessToken = data.access_token;
    this.accessTokenExpiresAt = Date.now() + data.expires_in * 1000;
    return this.accessToken;
  }

  private async ensureFolder(name: string, parentId?: string): Promise<string> {
    const token = await this.getAccessToken();
    const safeName = name.replace(/'/g, "\\'");
    const qParts = [
      `mimeType = 'application/vnd.google-apps.folder'`,
      `name = '${safeName}'`,
      `trashed = false`,
    ];
    if (parentId) {
      qParts.push(`'${parentId}' in parents`);
    }

    const searchUrl = new URL("https://www.googleapis.com/drive/v3/files");
    searchUrl.searchParams.set("q", qParts.join(" and "));
    searchUrl.searchParams.set("fields", "files(id,name)");
    searchUrl.searchParams.set("pageSize", "1");

    const searchRes = await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (searchRes.ok) {
      const searchData = (await searchRes.json()) as { files?: Array<{ id: string }> };
      if (searchData.files?.[0]?.id) {
        return searchData.files[0].id;
      }
    }

    const createRes = await fetch("https://www.googleapis.com/drive/v3/files", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name,
        mimeType: "application/vnd.google-apps.folder",
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    });

    if (!createRes.ok) {
      throw new Error(`Failed to create Google Drive folder "${name}": ${await createRes.text()}`);
    }

    const created = (await createRes.json()) as { id: string };
    return created.id;
  }

  async initUpload(params: InitUploadParams): Promise<InitUploadResult> {
    const token = await this.getAccessToken();
    const episodeFolderId = await this.ensureFolder(
      `Episode_${params.episodeId}`,
      this.config.rootFolderId
    );
    const takeFolderId = await this.ensureFolder(`Take_${params.takeId}`, episodeFolderId);

    const fileName = `${params.participantName}_${params.trackKind}_${params.filename}`;

    const initRes = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,webViewLink",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Type": params.mimeType,
          /** Critical: grants CORS upload permission to the participant's browser origin */
          Origin: params.clientOrigin,
        },
        body: JSON.stringify({
          name: fileName,
          parents: [takeFolderId],
        }),
      }
    );

    if (!initRes.ok) {
      throw new Error(`Google Drive resumable init failed (${initRes.status}): ${await initRes.text()}`);
    }

    const sessionUri = initRes.headers.get("location");
    if (!sessionUri) {
      throw new Error("Google Drive did not return a Resumable Upload Location header.");
    }

    return {
      uploadSessionId: sessionUri,
      storageKey: `${takeFolderId}/${fileName}`,
      directSessionUrl: sessionUri,
    };
  }

  async getPartUploadTarget(params: PartUploadTargetParams): Promise<PartUploadTarget> {
    const sessionUrl = params.directSessionUrl ?? params.uploadSessionId;
    const totalSegment = params.totalBytes !== undefined ? String(params.totalBytes) : "*";

    return {
      url: sessionUrl,
      method: "PUT",
      headers: {
        "Content-Range": `bytes ${params.byteStart}-${params.byteEnd}/${totalSegment}`,
      },
    };
  }

  async completeUpload(params: CompleteUploadParams): Promise<CompleteUploadResult> {
    // Google Drive finalizes automatically on the final PUT containing `/<totalBytes>`.
    // We store the returned Drive file ID in storageKey when the client reports completion.
    return {
      storageKey: params.storageKey,
      externalUrl: params.storageKey.startsWith("gdrive:")
        ? `https://drive.google.com/file/d/${params.storageKey.replace("gdrive:", "")}/view`
        : undefined,
    };
  }

  async getReadUrl(storageKey: string): Promise<string> {
    const fileId = storageKey.replace(/^gdrive:/, "");
    return `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  }

  async deleteObject(storageKey: string): Promise<void> {
    const token = await this.getAccessToken();
    const fileId = storageKey.replace(/^gdrive:/, "");
    await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
  }

  async verifyConnection(): Promise<{ ok: boolean; message: string }> {
    try {
      const token = await this.getAccessToken();
      const res = await fetch("https://www.googleapis.com/drive/v3/about?fields=user,storageQuota", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        return { ok: false, message: `Google Drive returned HTTP ${res.status}` };
      }
      const data = (await res.json()) as { user?: { emailAddress?: string } };
      return {
        ok: true,
        message: `Connected to Google Drive (${data.user?.emailAddress ?? "authenticated"}).`,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : "Failed to verify Google Drive connection.",
      };
    }
  }
}
