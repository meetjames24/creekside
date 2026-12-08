"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Film,
  Download,
  FileCode2,
  ListOrdered,
  Copy,
  Check,
  LayoutGrid,
  RectangleVertical,
  Terminal,
  Play,
} from "lucide-react";
import {
  generateChaptersTxt,
  generateFcpxml,
  generateFfmpegCompositeCommand,
} from "@studio/shared";
import { OpfsChunkStore, type OpfsRecordingManifest } from "@studio/media-engine";

interface TakeGroup {
  key: string;
  episodeId: string;
  takeId: string;
  startedAtMs: number;
  tracks: Array<{ dirKey: string; manifest: OpfsRecordingManifest }>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function EpisodesHubContent() {
  const searchParams = useSearchParams();
  const demoMode = searchParams.get("demo") === "1";
  const [takes, setTakes] = useState<TakeGroup[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Layout composer controls
  const [aspect, setAspect] = useState<"16:9" | "9:16">("16:9");
  const [bgColor, setBgColor] = useState("#0e0f12");
  const [tileRadius, setTileRadius] = useState(16);
  const [tileGap, setTileGap] = useState(16);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [copiedCmd, setCopiedCmd] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      if (demoMode) {
        const demoTake: TakeGroup = {
          key: "Episode no.25::take_01",
          episodeId: "Episode no.25",
          takeId: "take_01",
          startedAtMs: Date.now() - 35 * 60 * 1000,
          tracks: [
            {
              dirKey: "demo_host_video",
              manifest: {
                takeId: "take_01",
                episodeId: "Episode no.25",
                participantId: "host_lara",
                participantName: "Lara (Host)",
                trackKind: "video",
                mimeType: "video/mp4",
                startedAtMs: Date.now() - 35 * 60 * 1000,
                anchorServerTs: Date.now() - 35 * 60 * 1000,
                startOffsetMs: 0,
                totalBytes: 1_240_000_000,
                completedRecording: true,
                completedUpload: true,
                chunks: [],
              },
            },
            {
              dirKey: "demo_guest_video",
              manifest: {
                takeId: "take_01",
                episodeId: "Episode no.25",
                participantId: "guest_tom",
                participantName: "Tom (Guest)",
                trackKind: "video",
                mimeType: "video/mp4",
                startedAtMs: Date.now() - 35 * 60 * 1000,
                anchorServerTs: Date.now() - 35 * 60 * 1000,
                startOffsetMs: 14,
                totalBytes: 1_180_000_000,
                completedRecording: true,
                completedUpload: true,
                chunks: [],
              },
            },
          ],
        };
        setTakes([demoTake]);
        setSelectedKey(demoTake.key);
        setLoading(false);
        return;
      }

      const store = new OpfsChunkStore();
      const all = await store.listAllRecordings();
      const map = new Map<string, TakeGroup>();

      for (const item of all) {
        const key = `${item.manifest.episodeId}::${item.manifest.takeId}`;
        const existing = map.get(key);
        if (existing) {
          existing.tracks.push(item);
        } else {
          map.set(key, {
            key,
            episodeId: item.manifest.episodeId,
            takeId: item.manifest.takeId,
            startedAtMs: item.manifest.startedAtMs,
            tracks: [item],
          });
        }
      }

      const grouped = Array.from(map.values()).sort(
        (a, b) => b.startedAtMs - a.startedAtMs
      );
      setTakes(grouped);
      if (grouped[0]) setSelectedKey(grouped[0].key);
      setLoading(false);
    }
    load();
  }, [demoMode]);

  const selectedTake = useMemo(
    () => takes.find((t) => t.key === selectedKey) ?? null,
    [takes, selectedKey]
  );

  // Clean up object URLs when switching takes
  useEffect(() => {
    return () => {
      Object.values(previewUrls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [previewUrls]);

  const handleLoadPreview = async () => {
    if (!selectedTake) return;
    const store = new OpfsChunkStore();
    const nextUrls: Record<string, string> = {};
    for (const t of selectedTake.tracks) {
      const blob = await store.assembleLocalBlob(t.dirKey, t.manifest.mimeType);
      nextUrls[t.dirKey] = URL.createObjectURL(blob);
    }
    setPreviewUrls(nextUrls);
  };

  const trackFilename = (m: OpfsRecordingManifest) => {
    const ext = m.mimeType.includes("mp4") ? "mp4" : "webm";
    return `${m.episodeId}_${m.participantName}_${m.trackKind}_${m.takeId}.${ext}`;
  };

  const handleDownloadTrack = async (
    dirKey: string,
    manifest: OpfsRecordingManifest
  ) => {
    const store = new OpfsChunkStore();
    const blob = await store.assembleLocalBlob(dirKey, manifest.mimeType);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = trackFilename(manifest);
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportFcpxml = () => {
    if (!selectedTake) return;
    const xml = generateFcpxml({
      episodeTitle: selectedTake.episodeId,
      takeId: selectedTake.takeId,
      tracks: selectedTake.tracks.map((t) => ({
        id: t.dirKey,
        name: `${t.manifest.participantName} (${t.manifest.trackKind})`,
        filename: trackFilename(t.manifest),
        kind: t.manifest.trackKind,
        durationMs: Math.max(5000, t.manifest.chunks.length * 5000),
        startOffsetMs: t.manifest.startOffsetMs,
      })),
      markers: [],
    });

    const blob = new Blob([xml], { type: "application/xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedTake.episodeId}_${selectedTake.takeId}.fcpxml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportChapters = () => {
    if (!selectedTake) return;
    const txt = generateChaptersTxt([]);
    const blob = new Blob([txt], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedTake.episodeId}_${selectedTake.takeId}_chapters.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const ffmpegCommand = useMemo(() => {
    if (!selectedTake) return "";
    return generateFfmpegCompositeCommand({
      filenames: selectedTake.tracks.map((t) => trackFilename(t.manifest)),
      aspect,
      outputName: `${selectedTake.episodeId}_${aspect.replace(":", "x")}_master.mp4`,
    });
  }, [selectedTake, aspect]);

  const handleCopyCommand = () => {
    if (!ffmpegCommand) return;
    navigator.clipboard.writeText(ffmpegCommand);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

  return (
    <main className="min-h-screen bg-[#0e0f12] text-[#f4f5f7]">
      <header className="border-b border-[#222631] bg-[#12141a]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a2e39] bg-[#191c24] px-3 py-1.5 text-xs font-medium text-[#c5cada] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Studio
            </Link>
            <h1 className="text-sm font-semibold text-white">
              Episode Hub &amp; Post-Production Exports
            </h1>
          </div>
          <Link
            href="/recover"
            className="rounded-lg border border-[#2a2e39] bg-[#191c24] px-3 py-1.5 text-xs font-medium text-[#c5cada] hover:text-white"
          >
            OPFS Storage Manager
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-6 py-8 lg:grid-cols-12">
        {/* Left: Recorded Takes List */}
        <aside className="space-y-3 lg:col-span-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8b92a5]">
            Recorded Takes ({takes.length})
          </h2>

          {loading ? (
            <div className="rounded-xl border border-[#242834] bg-[#16181d] p-6 text-center text-xs text-[#8b92a5]">
              Loading takes...
            </div>
          ) : takes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#2a2e39] bg-[#16181d] p-6 text-center">
              <Film className="mx-auto h-7 w-7 text-[#8b92a5]" />
              <p className="mt-2 text-xs font-medium text-white">
                No recorded takes yet
              </p>
              <p className="mt-1 text-[11px] text-[#8b92a5]">
                Record a session in the Studio and your synced multi-track takes will
                appear here for NLE export and layout compositing.
              </p>
              <Link
                href="/"
                className="mt-4 inline-flex items-center rounded-lg bg-red-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-600"
              >
                Start a Recording
              </Link>
            </div>
          ) : (
            takes.map((t) => {
              const active = t.key === selectedKey;
              const totalBytes = t.tracks.reduce(
                (acc, x) => acc + x.manifest.totalBytes,
                0
              );
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => {
                    setSelectedKey(t.key);
                    setPreviewUrls({});
                  }}
                  className={`w-full rounded-xl border p-4 text-left transition ${
                    active
                      ? "border-red-500/70 bg-red-500/10"
                      : "border-[#242834] bg-[#16181d] hover:border-[#343948]"
                  }`}
                >
                  <p className="text-sm font-semibold text-white">{t.episodeId}</p>
                  <p className="mt-0.5 text-[11px] text-[#9ca3b5]">
                    {t.tracks.length} track{t.tracks.length === 1 ? "" : "s"} •{" "}
                    {formatBytes(totalBytes)}
                  </p>
                  <p className="mt-1 text-[10px] text-[#8b92a5]">
                    {new Date(t.startedAtMs).toLocaleString()}
                  </p>
                </button>
              );
            })
          )}
        </aside>

        {/* Right: Multi-Track Layout Composer & Pro Exports */}
        <section className="space-y-6 lg:col-span-8">
          {selectedTake ? (
            <>
              {/* Interactive Layout Stage Preview */}
              <div className="rounded-2xl border border-[#262a35] bg-[#16181d] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Layout Composer Preview
                    </h2>
                    <p className="text-xs text-[#8b92a5]">
                      Configure 16:9 full-episode or 9:16 social clip framing.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAspect("16:9")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                        aspect === "16:9"
                          ? "bg-white text-black"
                          : "border border-[#2a2e39] bg-[#1c2029] text-[#c5cada]"
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      16:9 Episode
                    </button>
                    <button
                      type="button"
                      onClick={() => setAspect("9:16")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                        aspect === "9:16"
                          ? "bg-white text-black"
                          : "border border-[#2a2e39] bg-[#1c2029] text-[#c5cada]"
                      }`}
                    >
                      <RectangleVertical className="h-3.5 w-3.5" />
                      9:16 Social
                    </button>
                    <button
                      type="button"
                      onClick={handleLoadPreview}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-600"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Load Preview
                    </button>
                  </div>
                </div>

                {/* Live Canvas */}
                <div className="mt-4 flex justify-center rounded-xl border border-[#232732] bg-[#0a0b0e] p-4">
                  <div
                    className={`grid overflow-hidden transition-all ${
                      aspect === "16:9"
                        ? "aspect-video w-full max-w-2xl grid-cols-1 sm:grid-cols-2"
                        : "aspect-[9/16] w-64 grid-cols-1"
                    }`}
                    style={{
                      backgroundColor: bgColor,
                      gap: `${tileGap}px`,
                      padding: `${tileGap}px`,
                    }}
                  >
                    {selectedTake.tracks.map((t) => (
                      <div
                        key={t.dirKey}
                        className="relative flex items-center justify-center overflow-hidden bg-[#1a1d25]"
                        style={{ borderRadius: `${tileRadius}px` }}
                      >
                        {previewUrls[t.dirKey] ? (
                          <video
                            src={previewUrls[t.dirKey]}
                            controls
                            className="h-full w-full object-cover"
                          />
                        ) : demoMode ? (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={
                                t.dirKey.includes("host")
                                  ? "/demo/host-frame.jpg"
                                  : "/demo/guest-frame.jpg"
                              }
                              alt={t.manifest.participantName}
                              className="h-full w-full object-cover"
                            />
                            <div className="absolute bottom-2.5 left-2.5 rounded-md bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur">
                              {t.manifest.participantName} • 4K
                            </div>
                          </>
                        ) : (
                          <div className="p-4 text-center">
                            <p className="text-xs font-semibold text-white">
                              {t.manifest.participantName}
                            </p>
                            <p className="mt-0.5 text-[10px] uppercase text-[#8b92a5]">
                              {t.manifest.trackKind} • Offset{" "}
                              {t.manifest.startOffsetMs}ms
                            </p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Style Sliders */}
                <div className="mt-4 grid gap-4 border-t border-[#232732] pt-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-[#8b92a5]">
                      Background
                    </label>
                    <div className="flex gap-2">
                      {["#0e0f12", "#18181b", "#0f172a", "#1c1917"].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setBgColor(c)}
                          className={`h-6 w-6 rounded-md border ${
                            bgColor === c ? "border-white" : "border-[#33394a]"
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[#8b92a5]">
                      Corner Radius ({tileRadius}px)
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={32}
                      value={tileRadius}
                      onChange={(e) => setTileRadius(Number(e.target.value))}
                      className="w-full accent-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[#8b92a5]">
                      Frame Padding ({tileGap}px)
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={32}
                      value={tileGap}
                      onChange={(e) => setTileGap(Number(e.target.value))}
                      className="w-full accent-white"
                    />
                  </div>
                </div>
              </div>

              {/* Pro NLE Exports & Isolated Tracks */}
              <div className="rounded-2xl border border-[#262a35] bg-[#16181d] p-5">
                <h2 className="text-sm font-semibold text-white">
                  Pro NLE Timeline &amp; Raw Track Exports
                </h2>
                <p className="mt-1 text-xs text-[#8b92a5]">
                  Export synced timelines for Final Cut Pro, DaVinci Resolve, or
                  Premiere Pro — or download each isolated track directly.
                </p>

                <div className="mt-4 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={handleExportFcpxml}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
                  >
                    <FileCode2 className="h-4 w-4" />
                    Export Synced FCPXML
                  </button>
                  <button
                    type="button"
                    onClick={handleExportChapters}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#2a2e39] bg-[#1c2029] px-4 py-2 text-xs font-medium text-white hover:bg-[#252a36]"
                  >
                    <ListOrdered className="h-4 w-4" />
                    Export Chapters (.txt)
                  </button>
                </div>

                {/* Isolated Tracks */}
                <div className="mt-4 space-y-2">
                  {selectedTake.tracks.map((t) => (
                    <div
                      key={t.dirKey}
                      className="flex items-center justify-between rounded-xl border border-[#232732] bg-[#111318] px-4 py-3"
                    >
                      <div>
                        <p className="text-xs font-semibold text-white">
                          {t.manifest.participantName}{" "}
                          <span className="ml-1 rounded bg-[#232732] px-1.5 py-0.5 text-[10px] uppercase text-[#c5cada]">
                            {t.manifest.trackKind}
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#8b92a5]">
                          {formatBytes(t.manifest.totalBytes)} • Sync Offset:{" "}
                          {t.manifest.startOffsetMs}ms
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadTrack(t.dirKey, t.manifest)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a2e39] bg-[#1c2029] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#272c38]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Raw
                      </button>
                    </div>
                  ))}
                </div>

                {/* Local Zero-Cost FFmpeg Composite Command */}
                <div className="mt-5 rounded-xl border border-[#232732] bg-[#0e0f12] p-4">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                      <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                      Local FFmpeg Composite Render ({aspect} + -16 LUFS Loudness)
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCommand}
                      className="inline-flex items-center gap-1 rounded-md bg-[#222632] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#2d3242]"
                    >
                      {copiedCmd ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy Command
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="mt-2.5 overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] text-emerald-300/90">
                    {ffmpegCommand}
                  </pre>
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-[#262a35] bg-[#16181d] p-10 text-center text-xs text-[#8b92a5]">
              Select a take on the left to preview layouts and export synced NLE
              projects.
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export default function EpisodesHubPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0e0f12] text-xs text-[#8b92a5]">
          Loading Episode Hub...
        </div>
      }
    >
      <EpisodesHubContent />
    </Suspense>
  );
}
