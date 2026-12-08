"use client";

import { useState } from "react";
import {
  Camera,
  Mic,
  Volume2,
  Headphones,
  X,
  RefreshCw,
  Check,
  FlipHorizontal2,
} from "lucide-react";
import { VIDEO_QUALITY_CONFIG, type VideoQualityPreset } from "@studio/shared";

interface DeviceSettingsModalProps {
  open: boolean;
  onClose: () => void;
  cameras: MediaDeviceInfo[];
  mics: MediaDeviceInfo[];
  speakers: MediaDeviceInfo[];
  selectedCameraId: string;
  selectedMicId: string;
  selectedSpeakerId: string;
  quality: VideoQualityPreset;
  usingHeadphones: boolean;
  mirrorLocalVideo: boolean;
  audioLevel: number;
  actualResolution: string;
  isRecording: boolean;
  onSelectCamera: (deviceId: string) => void;
  onSelectMic: (deviceId: string) => void;
  onSelectSpeaker: (deviceId: string) => void;
  onChangeQuality: (quality: VideoQualityPreset) => void;
  onChangeHeadphones: (usingHeadphones: boolean) => void;
  onToggleMirror: () => void;
  onRefreshDevices: () => void;
}

export function DeviceSettingsModal({
  open,
  onClose,
  cameras,
  mics,
  speakers,
  selectedCameraId,
  selectedMicId,
  selectedSpeakerId,
  quality,
  usingHeadphones,
  mirrorLocalVideo,
  audioLevel,
  actualResolution,
  isRecording,
  onSelectCamera,
  onSelectMic,
  onSelectSpeaker,
  onChangeQuality,
  onChangeHeadphones,
  onToggleMirror,
  onRefreshDevices,
}: DeviceSettingsModalProps) {
  const [tab, setTab] = useState<"video" | "audio">("audio");

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#2a2e39] bg-[#16181d] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#232732] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              Audio &amp; Video Source Settings
            </h2>
            <p className="text-xs text-[#8b92a5]">
              Switch camera, microphone, speaker, or local recording quality live.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefreshDevices}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#2a2e39] bg-[#1c2029] text-[#9ca3b5] transition hover:text-white"
              title="Refresh connected devices"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b92a5] transition hover:bg-[#232732] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 border-b border-[#232732] bg-[#12141a] text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab("audio")}
            className={`flex items-center justify-center gap-2 py-3 transition ${
              tab === "audio"
                ? "border-b-2 border-red-500 text-white"
                : "text-[#8b92a5] hover:text-white"
            }`}
          >
            <Mic className="h-3.5 w-3.5" />
            Audio Sources
          </button>
          <button
            type="button"
            onClick={() => setTab("video")}
            className={`flex items-center justify-center gap-2 py-3 transition ${
              tab === "video"
                ? "border-b-2 border-red-500 text-white"
                : "text-[#8b92a5] hover:text-white"
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            Video Source
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 p-6">
          {tab === "audio" ? (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#c5cada]">
                  Microphone Input
                </label>
                <select
                  value={selectedMicId}
                  onChange={(e) => onSelectMic(e.target.value)}
                  className="w-full rounded-xl border border-[#2a2e39] bg-[#0e0f12] px-3.5 py-2.5 text-sm text-white outline-none focus:border-red-500"
                >
                  <option value="">System Default Microphone</option>
                  {mics.map((m) => (
                    <option key={m.deviceId} value={m.deviceId}>
                      {m.label || `Microphone (${m.deviceId.slice(0, 6)})`}
                    </option>
                  ))}
                </select>

                {/* Live Input Meter */}
                <div className="mt-3 flex items-center gap-3 rounded-xl border border-[#232732] bg-[#111318] px-3.5 py-2.5">
                  <Mic className="h-3.5 w-3.5 text-[#8b92a5]" />
                  <div className="flex flex-1 gap-1">
                    {Array.from({ length: 20 }).map((_, i) => {
                      const active = audioLevel >= (i + 1) / 20;
                      const color =
                        i > 16
                          ? "bg-red-500"
                          : i > 12
                            ? "bg-amber-400"
                            : "bg-emerald-400";
                      return (
                        <span
                          key={i}
                          className={`h-2 flex-1 rounded-sm transition-colors ${
                            active ? color : "bg-[#262a35]"
                          }`}
                        />
                      );
                    })}
                  </div>
                  <span className="text-[10px] font-medium text-[#8b92a5]">
                    48 kHz
                  </span>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#c5cada]">
                  Speaker / Headphones Output
                </label>
                <select
                  value={selectedSpeakerId}
                  onChange={(e) => onSelectSpeaker(e.target.value)}
                  className="w-full rounded-xl border border-[#2a2e39] bg-[#0e0f12] px-3.5 py-2.5 text-sm text-white outline-none focus:border-red-500"
                >
                  <option value="">System Default Output</option>
                  {speakers.map((s) => (
                    <option key={s.deviceId} value={s.deviceId}>
                      {s.label || `Speaker (${s.deviceId.slice(0, 6)})`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#c5cada]">
                  Echo Cancellation &amp; Studio Mic Mode
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onChangeHeadphones(true)}
                    className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                      usingHeadphones
                        ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-200"
                        : "border-[#2a2e39] bg-[#111318] text-[#8b92a5] hover:border-[#393f4f]"
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-xs font-semibold">
                      <Headphones className="h-3.5 w-3.5" />
                      Using Headphones
                    </span>
                    <span className="mt-1 text-[11px] opacity-80">
                      Unprocessed studio mic quality (AEC off)
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onChangeHeadphones(false)}
                    className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                      !usingHeadphones
                        ? "border-amber-500/60 bg-amber-500/10 text-amber-200"
                        : "border-[#2a2e39] bg-[#111318] text-[#8b92a5] hover:border-[#393f4f]"
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-xs font-semibold">
                      <Volume2 className="h-3.5 w-3.5" />
                      No Headphones
                    </span>
                    <span className="mt-1 text-[11px] opacity-80">
                      Enables echo cancellation to stop bleed
                    </span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#c5cada]">
                  Camera Input
                </label>
                <select
                  value={selectedCameraId}
                  onChange={(e) => onSelectCamera(e.target.value)}
                  className="w-full rounded-xl border border-[#2a2e39] bg-[#0e0f12] px-3.5 py-2.5 text-sm text-white outline-none focus:border-red-500"
                >
                  <option value="">System Default Camera</option>
                  {cameras.map((c) => (
                    <option key={c.deviceId} value={c.deviceId}>
                      {c.label || `Camera (${c.deviceId.slice(0, 6)})`}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-[11px] text-[#8b92a5]">
                  Active local capture:{" "}
                  <span className="font-medium text-emerald-300">
                    {actualResolution}
                  </span>
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#c5cada]">
                  Local Master Recording Quality
                </label>
                <select
                  value={quality}
                  disabled={isRecording}
                  onChange={(e) =>
                    onChangeQuality(e.target.value as VideoQualityPreset)
                  }
                  className="w-full rounded-xl border border-[#2a2e39] bg-[#0e0f12] px-3.5 py-2.5 text-sm text-white outline-none focus:border-red-500 disabled:opacity-50"
                >
                  {Object.entries(VIDEO_QUALITY_CONFIG).map(([key, cfg]) => (
                    <option key={key} value={key}>
                      {cfg.label}
                    </option>
                  ))}
                </select>
                {isRecording && (
                  <p className="mt-1 text-[11px] text-amber-300">
                    Stop the current take before changing master resolution.
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={onToggleMirror}
                className="flex w-full items-center justify-between rounded-xl border border-[#2a2e39] bg-[#111318] px-4 py-3 text-xs font-medium text-white transition hover:border-[#393f4f]"
              >
                <span className="flex items-center gap-2">
                  <FlipHorizontal2 className="h-4 w-4 text-[#9ca3b5]" />
                  Mirror Self-View (Preview Only — Never Mirrors Recording)
                </span>
                <span
                  className={`flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                    mirrorLocalVideo ? "bg-emerald-500" : "bg-[#2a2e39]"
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full bg-white transition-transform ${
                      mirrorLocalVideo ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </span>
              </button>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-[#232732] bg-[#12141a] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black transition hover:bg-zinc-200"
          >
            <Check className="h-3.5 w-3.5" />
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
