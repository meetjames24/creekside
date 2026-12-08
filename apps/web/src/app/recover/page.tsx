"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Download,
  HardDrive,
  Trash2,
  CheckCircle2,
  Clock,
  RefreshCw,
} from "lucide-react";
import { OpfsChunkStore, type OpfsRecordingManifest } from "@studio/media-engine";

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function RecoveryPage() {
  const [recordings, setRecordings] = useState<
    Array<{ dirKey: string; manifest: OpfsRecordingManifest }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loadRecordings = async () => {
    setLoading(true);
    const store = new OpfsChunkStore();
    const list = await store.listAllRecordings();
    setRecordings(list);
    setLoading(false);
  };

  useEffect(() => {
    loadRecordings();
  }, []);

  const handleDownload = async (dirKey: string, manifest: OpfsRecordingManifest) => {
    setBusyKey(dirKey);
    try {
      const store = new OpfsChunkStore();
      const blob = await store.assembleLocalBlob(dirKey, manifest.mimeType);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const ext = manifest.mimeType.includes("mp4") ? "mp4" : "webm";
      a.download = `${manifest.episodeId}_${manifest.participantName}_${manifest.trackKind}_${manifest.takeId}.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (dirKey: string) => {
    const store = new OpfsChunkStore();
    await store.deleteRecording(dirKey);
    await loadRecordings();
  };

  return (
    <main className="min-h-screen bg-[#0e0f12] text-[#f4f5f7]">
      <header className="border-b border-[#222631] bg-[#12141a]">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a2e39] bg-[#191c24] px-3 py-1.5 text-xs font-medium text-[#c5cada] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Studio
            </Link>
            <h1 className="text-sm font-semibold text-white">
              Local OPFS Crash Recovery &amp; Backups
            </h1>
          </div>
          <button
            type="button"
            onClick={loadRecordings}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a2e39] bg-[#191c24] px-3 py-1.5 text-xs text-[#c5cada] hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-6 py-10">
        <div className="rounded-2xl border border-[#262a35] bg-[#16181d] p-6">
          <div className="flex items-center gap-2.5">
            <HardDrive className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                Recordings Saved on This Device
              </h2>
              <p className="text-xs text-[#8b92a5]">
                Every 5 seconds during a session, your browser writes chunks straight
                to local disk (OPFS). Even if a tab crashes or Wi-Fi drops, your
                full-quality video stays safe here.
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-3">
            {loading ? (
              <p className="py-8 text-center text-xs text-[#8b92a5]">
                Scanning browser OPFS storage...
              </p>
            ) : recordings.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#2a2e39] bg-[#111318] py-10 text-center">
                <p className="text-xs font-medium text-white">
                  No local OPFS recordings stored on this browser yet.
                </p>
                <p className="mt-1 text-[11px] text-[#8b92a5]">
                  Start a recording in any studio room and it will automatically appear
                  here as a crash-safe backup.
                </p>
              </div>
            ) : (
              recordings.map(({ dirKey, manifest }) => (
                <div
                  key={dirKey}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#242834] bg-[#111318] p-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        {manifest.episodeId} — {manifest.participantName}
                      </span>
                      <span className="rounded bg-[#232732] px-1.5 py-0.5 text-[10px] uppercase text-[#c5cada]">
                        {manifest.trackKind}
                      </span>
                      {manifest.completedUpload ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Cloud Synced
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                          <Clock className="h-3 w-3" />
                          Local Backup Ready
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#8b92a5]">
                      {new Date(manifest.startedAtMs).toLocaleString()} •{" "}
                      {formatBytes(manifest.totalBytes)} • {manifest.chunks.length}{" "}
                      chunks • Offset {manifest.startOffsetMs}ms
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyKey === dirKey}
                      onClick={() => handleDownload(dirKey, manifest)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {busyKey === dirKey ? "Assembling..." : "Download File"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(dirKey)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#2a2e39] text-[#8b92a5] hover:border-red-500/50 hover:text-red-400"
                      title="Delete local OPFS cache"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
