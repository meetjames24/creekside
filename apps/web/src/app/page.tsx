"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Video,
  HardDrive,
  Cloud,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Radio,
} from "lucide-react";
import { STORAGE_PROVIDERS, VIDEO_QUALITY_CONFIG, type VideoQualityPreset } from "@studio/shared";

export default function HomePage() {
  const router = useRouter();
  const [episodeName, setEpisodeName] = useState("Episode no.25");
  const [quality, setQuality] = useState<VideoQualityPreset>("4k_30");
  const [selectedStorage, setSelectedStorage] = useState("cloudflare_r2");

  const handleLaunchStudio = (e: React.FormEvent) => {
    e.preventDefault();
    const slug =
      episodeName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "studio-session";
    const roomCode = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
    router.push(
      `/studio/${encodeURIComponent(roomCode)}?title=${encodeURIComponent(episodeName)}&quality=${quality}&role=host`
    );
  };

  return (
    <main className="min-h-screen bg-[#0e0f12] text-[#f4f5f7]">
      {/* Top Navbar */}
      <header className="border-b border-[#232732] bg-[#12141a]/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-black">
              <Radio className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-[0.2em] uppercase">
              Creekside
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-xs text-[#8b92a5]">
            <Link
              href="/episodes"
              className="rounded-lg border border-[#2a2e39] bg-[#191c24] px-3 py-1.5 font-medium text-[#d2d6e0] transition hover:text-white"
            >
              Episodes &amp; Exports
            </Link>
            <Link
              href="/settings/storage"
              className="rounded-lg border border-[#2a2e39] bg-[#191c24] px-3 py-1.5 font-medium text-[#d2d6e0] transition hover:text-white"
            >
              Storage Settings
            </Link>
            <Link
              href="/recover"
              className="rounded-lg border border-[#2a2e39] bg-[#191c24] px-3 py-1.5 font-medium text-[#d2d6e0] transition hover:text-white"
            >
              Local Recovery
            </Link>
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-emerald-300 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Vercel-Ready
            </span>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-6 py-12">
        <div className="grid gap-10 lg:grid-cols-12">
          {/* Left: Launch New Studio Session */}
          <section className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#2a2e39] bg-[#16181d] px-3 py-1 text-xs text-[#b4bac9]">
              <Sparkles className="h-3.5 w-3.5 text-red-400" />
              Dual-Pipeline: 720p Live Call + Full 4K Local Recording
            </div>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight text-white sm:text-5xl">
              Riverside-quality podcasts. Creek-sized bills.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-[#9ca3b5]">
              Every participant records locally in full resolution with OPFS crash
              recovery and uploads chunks directly from their browser to your
              cheapest storage backend — Cloudflare R2, Backblaze B2, Google Drive,
              or your own NAS.
            </p>

            <form
              onSubmit={handleLaunchStudio}
              className="mt-8 rounded-2xl border border-[#262a35] bg-[#16181d] p-6 shadow-2xl"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#9ca3b5]">
                    Episode Title
                  </label>
                  <input
                    type="text"
                    value={episodeName}
                    onChange={(e) => setEpisodeName(e.target.value)}
                    placeholder="Episode no.25"
                    className="w-full rounded-xl border border-[#2a2e39] bg-[#0e0f12] px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#9ca3b5]">
                    Local Master Recording Quality
                  </label>
                  <select
                    value={quality}
                    onChange={(e) => setQuality(e.target.value as VideoQualityPreset)}
                    className="w-full rounded-xl border border-[#2a2e39] bg-[#0e0f12] px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-red-500"
                  >
                    {Object.entries(VIDEO_QUALITY_CONFIG).map(([key, cfg]) => (
                      <option key={key} value={key}>
                        {cfg.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#232732] pt-5">
                <div className="flex items-center gap-4 text-xs text-[#8b92a5]">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    OPFS Crash-Safe Disk Buffer
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Video className="h-4 w-4 text-red-400" />
                    Isolated Tracks
                  </span>
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-red-500 px-5 py-2.5 text-sm font-medium text-white shadow-lg shadow-red-500/20 transition hover:bg-red-600"
                >
                  Enter Green Room
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </form>
          </section>

          {/* Right: Pluggable Storage Selector */}
          <section className="lg:col-span-5">
            <div className="rounded-2xl border border-[#262a35] bg-[#16181d] p-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <HardDrive className="h-4 w-4 text-red-400" />
                  <h2 className="text-sm font-semibold text-white">
                    Storage Destination
                  </h2>
                </div>
                <span className="text-xs text-[#8b92a5]">Direct from browser</span>
              </div>
              <p className="mt-1 text-xs text-[#8b92a5]">
                Zero video bytes touch Vercel. Pick your preferred low-cost storage:
              </p>

              <div className="mt-4 space-y-2.5">
                {STORAGE_PROVIDERS.map((provider) => {
                  const active = selectedStorage === provider.id;
                  return (
                    <button
                      key={provider.id}
                      type="button"
                      onClick={() => setSelectedStorage(provider.id)}
                      className={`w-full rounded-xl border p-3.5 text-left transition ${
                        active
                          ? "border-red-500/70 bg-red-500/10"
                          : "border-[#252934] bg-[#111318] hover:border-[#343948]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-sm font-medium text-white">
                          <Cloud className="h-3.5 w-3.5 text-[#9ca3b5]" />
                          {provider.name}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${
                            provider.status === "ready"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-[#252934] text-[#8b92a5]"
                          }`}
                        >
                          {provider.status === "ready" ? "Adapter Ready" : "Phase 4"}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#8b92a5]">{provider.tagline}</p>
                      <p className="mt-1.5 text-[11px] font-medium text-[#c5cada]">
                        {provider.approxCostPerTb}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
