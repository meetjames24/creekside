"use client";

import { useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Headphones,
  Volume2,
  HardDrive,
  ArrowRight,
  Radio,
} from "lucide-react";
import {
  VIDEO_QUALITY_CONFIG,
  type ParticipantRole,
  type VideoQualityPreset,
} from "@studio/shared";
import { OpfsChunkStore, type StorageEstimateInfo } from "@studio/media-engine";

export interface GreenRoomConfig {
  displayName: string;
  role: ParticipantRole;
  usingHeadphones: boolean;
  cameraDeviceId: string;
  micDeviceId: string;
  speakerDeviceId: string;
  camEnabled: boolean;
  micEnabled: boolean;
  quality: VideoQualityPreset;
}

interface GreenRoomProps {
  episodeTitle: string;
  initialRole: ParticipantRole;
  initialQuality: VideoQualityPreset;
  demoMode?: boolean;
  onJoin: (config: GreenRoomConfig, previewStream: MediaStream | null) => void;
}

export function GreenRoom({
  episodeTitle,
  initialRole,
  initialQuality,
  demoMode = false,
  onJoin,
}: GreenRoomProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [displayName, setDisplayName] = useState(
    demoMode ? "Lara" : initialRole === "host" ? "Host" : "Guest"
  );
  const [role, setRole] = useState<ParticipantRole>(initialRole);
  const [usingHeadphones, setUsingHeadphones] = useState(true);
  const [quality, setQuality] = useState<VideoQualityPreset>(initialQuality);
  const [camEnabled, setCamEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);

  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [speakers, setSpeakers] = useState<MediaDeviceInfo[]>([]);
  const [cameraDeviceId, setCameraDeviceId] = useState("");
  const [micDeviceId, setMicDeviceId] = useState("");
  const [speakerDeviceId, setSpeakerDeviceId] = useState("");

  const [audioLevel, setAudioLevel] = useState(0);
  const [actualRes, setActualRes] = useState<string>("Detecting...");
  const [opfsInfo, setOpfsInfo] = useState<StorageEstimateInfo | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  useEffect(() => {
    OpfsChunkStore.getStorageInfo().then(setOpfsInfo).catch(() => {});
  }, []);

  useEffect(() => {
    if (demoMode) {
      setActualRes("3840×2160 @ 30fps");
      setAudioLevel(0.64);
      setMediaError(null);
      return;
    }
    let cancelled = false;
    let rafId = 0;
    let audioCtx: AudioContext | null = null;

    async function initMedia() {
      try {
        setMediaError(null);
        const preset = VIDEO_QUALITY_CONFIG[quality];
        const stream = await navigator.mediaDevices.getUserMedia({
          video: camEnabled
            ? {
                deviceId: cameraDeviceId ? { exact: cameraDeviceId } : undefined,
                width: { ideal: preset.width },
                height: { ideal: preset.height },
                frameRate: { ideal: preset.fps },
              }
            : false,
          audio: micEnabled
            ? {
                deviceId: micDeviceId ? { exact: micDeviceId } : undefined,
                sampleRate: { ideal: 48000 },
                echoCancellation: !usingHeadphones,
                noiseSuppression: !usingHeadphones,
                autoGainControl: !usingHeadphones,
              }
            : false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        // Stop previous preview tracks before swapping
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }

        const vTrack = stream.getVideoTracks()[0];
        if (vTrack) {
          const settings = vTrack.getSettings();
          setActualRes(
            `${settings.width ?? "?"}×${settings.height ?? "?"} @ ${Math.round(
              settings.frameRate ?? 30
            )}fps`
          );
        } else {
          setActualRes("Camera Off");
        }

        const devices = await navigator.mediaDevices.enumerateDevices();
        if (!cancelled) {
          setCameras(devices.filter((d) => d.kind === "videoinput"));
          setMics(devices.filter((d) => d.kind === "audioinput"));
          setSpeakers(devices.filter((d) => d.kind === "audiooutput"));
        }

        // Real-time VU meter
        if (stream.getAudioTracks().length > 0) {
          audioCtx = new AudioContext();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);

          const tick = () => {
            if (cancelled) return;
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) {
              const v = (data[i]! - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / data.length);
            setAudioLevel(Math.min(1, rms * 3.5));
            rafId = requestAnimationFrame(tick);
          };
          tick();
        } else {
          setAudioLevel(0);
        }
      } catch (err) {
        if (!cancelled) {
          setMediaError(
            err instanceof Error
              ? err.message
              : "Camera or microphone permission denied."
          );
        }
      }
    }

    initMedia();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      audioCtx?.close().catch(() => {});
    };
  }, [cameraDeviceId, micDeviceId, camEnabled, micEnabled, usingHeadphones, quality, demoMode]);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    onJoin(
      {
        displayName: displayName.trim() || "Participant",
        role,
        usingHeadphones,
        cameraDeviceId,
        micDeviceId,
        speakerDeviceId,
        camEnabled,
        micEnabled,
        quality,
      },
      streamRef.current
    );
  };

  const freeGb = demoMode
    ? "48.2"
    : opfsInfo
      ? (opfsInfo.freeBytes / (1024 * 1024 * 1024)).toFixed(1)
      : null;

  return (
    <div className="flex min-h-screen flex-col bg-[#0e0f12] text-white">
      <header className="flex items-center justify-between border-b border-[#222631] px-6 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-black">
            <Radio className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-[#8b92a5]">
              Creekside • Green Room
            </p>
            <h1 className="text-sm font-semibold text-white">{episodeTitle}</h1>
          </div>
        </div>
        {freeGb && (
          <div className="inline-flex items-center gap-2 rounded-full border border-[#2a2e39] bg-[#16181d] px-3 py-1 text-xs text-[#9ca3b5]">
            <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
            OPFS Disk Buffer Ready • {freeGb} GB free
          </div>
        )}
      </header>

      <div className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-8 px-6 py-10 lg:grid-cols-12">
        {/* Camera Preview */}
        <div className="lg:col-span-7">
          <div className="relative aspect-video overflow-hidden rounded-2xl border border-[#272b36] bg-[#16181d] shadow-2xl">
            {camEnabled ? (
              demoMode ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src="/demo/host-frame.jpg"
                  alt="Host Studio Camera Preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full scale-x-[-1] object-cover"
                />
              )
            ) : (
              <div className="flex h-full flex-col items-center justify-center text-[#8b92a5]">
                <CameraOff className="mb-2 h-10 w-10" />
                <p className="text-sm">Camera is turned off</p>
              </div>
            )}

            {/* Resolution Badge */}
            <div className="absolute left-3 top-3 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur">
              Local Capture: {actualRes}
            </div>

            {/* Quick Cam/Mic Toggles */}
            <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-3">
              <button
                type="button"
                onClick={() => setMicEnabled((v) => !v)}
                className={`flex h-11 w-11 items-center justify-center rounded-xl border transition ${
                  micEnabled
                    ? "border-white/15 bg-[#1c1f26]/90 text-white hover:bg-[#272b36]"
                    : "border-red-500/50 bg-red-500/20 text-red-300"
                }`}
                title="Toggle Microphone"
              >
                {micEnabled ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
              </button>
              <button
                type="button"
                onClick={() => setCamEnabled((v) => !v)}
                className={`flex h-11 w-11 items-center justify-center rounded-xl border transition ${
                  camEnabled
                    ? "border-white/15 bg-[#1c1f26]/90 text-white hover:bg-[#272b36]"
                    : "border-red-500/50 bg-red-500/20 text-red-300"
                }`}
                title="Toggle Camera"
              >
                {camEnabled ? (
                  <Camera className="h-5 w-5" />
                ) : (
                  <CameraOff className="h-5 w-5" />
                )}
              </button>
            </div>
          </div>

          {/* Live Mic Meter */}
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-[#242834] bg-[#16181d] px-4 py-3">
            <Mic className="h-4 w-4 text-[#9ca3b5]" />
            <div className="flex flex-1 gap-1">
              {Array.from({ length: 24 }).map((_, i) => {
                const threshold = (i + 1) / 24;
                const lit = audioLevel >= threshold;
                const color =
                  i > 19
                    ? "bg-red-500"
                    : i > 14
                      ? "bg-amber-400"
                      : "bg-emerald-400";
                return (
                  <div
                    key={i}
                    className={`h-2 flex-1 rounded-sm transition-colors ${
                      lit ? color : "bg-[#262a35]"
                    }`}
                  />
                );
              })}
            </div>
            <span className="text-[11px] text-[#8b92a5]">48 kHz</span>
          </div>

          {mediaError && (
            <p className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              {mediaError} — you can still join the studio and enable devices later.
            </p>
          )}
        </div>

        {/* Join Form & Hardware Pickers */}
        <form
          onSubmit={handleJoin}
          className="space-y-4 rounded-2xl border border-[#262a35] bg-[#16181d] p-6 lg:col-span-5"
        >
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#9ca3b5]">
              Your Name
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-[#2a2e39] bg-[#0e0f12] px-3.5 py-2.5 text-sm text-white outline-none focus:border-red-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9ca3b5]">
                Role
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as ParticipantRole)}
                className="w-full rounded-xl border border-[#2a2e39] bg-[#0e0f12] px-3 py-2 text-xs text-white outline-none"
              >
                <option value="host">Host</option>
                <option value="cohost">Co-Host</option>
                <option value="guest">Guest</option>
                <option value="producer">Producer (Backstage)</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9ca3b5]">
                Local Master Quality
              </label>
              <select
                value={quality}
                onChange={(e) => setQuality(e.target.value as VideoQualityPreset)}
                className="w-full rounded-xl border border-[#2a2e39] bg-[#0e0f12] px-3 py-2 text-xs text-white outline-none"
              >
                {Object.entries(VIDEO_QUALITY_CONFIG).map(([k, cfg]) => (
                  <option key={k} value={k}>
                    {cfg.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Headphone Toggle */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => setUsingHeadphones(true)}
              className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                usingHeadphones
                  ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                  : "border-[#2a2e39] bg-[#111318] text-[#8b92a5]"
              }`}
            >
              <Headphones className="h-3.5 w-3.5" />
              Using Headphones
            </button>
            <button
              type="button"
              onClick={() => setUsingHeadphones(false)}
              className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                !usingHeadphones
                  ? "border-amber-500/60 bg-amber-500/15 text-amber-200"
                  : "border-[#2a2e39] bg-[#111318] text-[#8b92a5]"
              }`}
            >
              <Volume2 className="h-3.5 w-3.5" />
              No Headphones (AEC)
            </button>
          </div>

          {/* Device Pickers */}
          <div className="space-y-2.5 border-t border-[#232732] pt-3">
            <div>
              <label className="mb-1 block text-[11px] text-[#8b92a5]">Camera</label>
              <select
                value={cameraDeviceId}
                onChange={(e) => setCameraDeviceId(e.target.value)}
                className="w-full rounded-lg border border-[#2a2e39] bg-[#0e0f12] px-3 py-2 text-xs text-white"
              >
                <option value="">Default Camera</option>
                {cameras.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${d.deviceId.slice(0, 6)}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#8b92a5]">Microphone</label>
              <select
                value={micDeviceId}
                onChange={(e) => setMicDeviceId(e.target.value)}
                className="w-full rounded-lg border border-[#2a2e39] bg-[#0e0f12] px-3 py-2 text-xs text-white"
              >
                <option value="">Default Microphone</option>
                {mics.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Microphone ${d.deviceId.slice(0, 6)}`}
                  </option>
                ))}
              </select>
            </div>
            {speakers.length > 0 && (
              <div>
                <label className="mb-1 block text-[11px] text-[#8b92a5]">Speaker</label>
                <select
                  value={speakerDeviceId}
                  onChange={(e) => setSpeakerDeviceId(e.target.value)}
                  className="w-full rounded-lg border border-[#2a2e39] bg-[#0e0f12] px-3 py-2 text-xs text-white"
                >
                  <option value="">Default Speaker</option>
                  {speakers.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Speaker ${d.deviceId.slice(0, 6)}`}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <button
            type="submit"
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-red-500 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-red-500/20 transition hover:bg-red-600"
          >
            Join Studio
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
