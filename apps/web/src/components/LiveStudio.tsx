"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  MonitorUp,
  PhoneOff,
  Users,
  UserPlus,
  CloudUpload,
  Circle,
  Square,
  Flag,
  LayoutGrid,
  RectangleVertical,
  Presentation,
  Send,
  Music,
  Play,
  Download,
  Copy,
  Check,
  X,
  Radio,
  PanelRightClose,
  PanelRightOpen,
  Type,
  Settings,
  ChevronUp,
  AlertTriangle,
  CheckCircle2,
  Wifi,
} from "lucide-react";
import {
  Room,
  RoomEvent,
  Track,
  type RemoteParticipant,
  type RemoteTrack,
} from "livekit-client";
import {
  DataChannelMessageSchema,
  VIDEO_QUALITY_CONFIG,
  formatDurationMs,
  type DataChannelMessage,
  type StageLayoutMode,
  type VideoQualityPreset,
} from "@studio/shared";
import { ClockSyncClient, LocalRecorderEngine } from "@studio/media-engine";
import { useStudioStore } from "@/store/studio-store";
import type { GreenRoomConfig } from "./GreenRoom";
import { DeviceSettingsModal } from "./DeviceSettingsModal";

interface LiveStudioProps {
  roomCode: string;
  initialTitle: string;
  config: GreenRoomConfig;
  initialStream: MediaStream | null;
  demoMode?: boolean;
}

type UploadPhase = "idle" | "recording_uploading" | "finalizing_upload" | "all_uploaded";

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function SegmentedMeter({ level }: { level: number }) {
  return (
    <div className="flex flex-1 items-center gap-0.5">
      {Array.from({ length: 14 }).map((_, i) => {
        const threshold = (i + 1) / 14;
        const active = level >= threshold;
        const barColor =
          i >= 11 ? "bg-red-500" : i >= 8 ? "bg-amber-400" : "bg-emerald-400";
        return (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-xs transition-colors ${
              active ? barColor : "bg-[#2c3140]"
            }`}
          />
        );
      })}
    </div>
  );
}

function RemoteVideoTile({
  track,
  volume,
  muted,
  sinkId,
}: {
  track?: MediaStreamTrack;
  volume: number;
  muted: boolean;
  sinkId: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !track) return;
    const stream = new MediaStream([track]);
    el.srcObject = stream;
    el.volume = muted ? 0 : volume;
    if (sinkId && "setSinkId" in el) {
      (el as HTMLVideoElement & { setSinkId: (id: string) => Promise<void> })
        .setSinkId(sinkId)
        .catch(() => {});
    }
    return () => {
      el.srcObject = null;
    };
  }, [track, volume, muted, sinkId]);

  if (!track) return null;
  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      className="h-full w-full object-cover"
    />
  );
}

export function LiveStudio({
  roomCode,
  initialTitle,
  config,
  initialStream,
  demoMode = false,
}: LiveStudioProps) {
  const router = useRouter();
  const store = useStudioStore();

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(initialStream);
  const recorderRef = useRef<LocalRecorderEngine>(new LocalRecorderEngine());
  const screenRecorderRef = useRef<LocalRecorderEngine>(new LocalRecorderEngine());
  const screenStreamRef = useRef<MediaStream | null>(null);
  const clockSyncRef = useRef<ClockSyncClient>(new ClockSyncClient());
  const roomRef = useRef<Room | null>(null);
  const localIdRef = useRef<string>(`local_${Math.random().toString(36).slice(2, 8)}`);
  const [studioToast, setStudioToast] = useState<string | null>(null);

  // Media & device state
  const [camEnabled, setCamEnabled] = useState(config.camEnabled);
  const [micEnabled, setMicEnabled] = useState(config.micEnabled);
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [screenSharing, setScreenSharing] = useState(false);
  const [usingHeadphones, setUsingHeadphones] = useState(config.usingHeadphones);
  const [mirrorLocalVideo, setMirrorLocalVideo] = useState(true);

  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [speakers, setSpeakers] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState(config.cameraDeviceId);
  const [selectedMicId, setSelectedMicId] = useState(config.micDeviceId);
  const [selectedSpeakerId, setSelectedSpeakerId] = useState(config.speakerDeviceId);
  const [actualResolution, setActualResolution] = useState("Detecting...");

  // UI popovers & modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickPicker, setQuickPicker] = useState<"cam" | "mic" | "speaker" | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [leaveWarningOpen, setLeaveWarningOpen] = useState(false);
  const [copiedRole, setCopiedRole] = useState<string | null>(null);

  // Recording & upload UX state
  const [elapsedMs, setElapsedMs] = useState(0);
  const [uploadPhase, setUploadPhase] = useState<UploadPhase>("idle");
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [lastStorageDirKey, setLastStorageDirKey] = useState<string | null>(null);
  const [lastWavBlob, setLastWavBlob] = useState<Blob | null>(null);
  const [connectionMode, setConnectionMode] = useState<
    "connecting" | "livekit" | "local_preview"
  >("connecting");

  const [chatInput, setChatInput] = useState("");
  const [chatChannel, setChatChannel] = useState<"public" | "backstage">("public");
  const [remoteVideoTracks, setRemoteVideoTracks] = useState<
    Record<string, MediaStreamTrack>
  >({});

  // Enumerate connected audio & video devices
  const refreshDevices = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) {
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setCameras(devices.filter((d) => d.kind === "videoinput"));
      setMics(devices.filter((d) => d.kind === "audioinput"));
      setSpeakers(devices.filter((d) => d.kind === "audiooutput"));
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshDevices();
    navigator.mediaDevices?.addEventListener?.("devicechange", refreshDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener?.("devicechange", refreshDevices);
    };
  }, [refreshDevices]);

  // Sync initial episode title & quality
  useEffect(() => {
    store.setEpisodeTitle(initialTitle);
    store.setQuality(config.quality);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTitle, config.quality]);

  // Helper to attach live VU meter to current localStreamRef
  const startAudioMeter = useCallback((stream: MediaStream | null) => {
    if (!stream || stream.getAudioTracks().length === 0) return () => {};
    let cancelled = false;
    let rafId = 0;
    let audioCtx: AudioContext | null = null;
    try {
      audioCtx = new AudioContext();
      const src = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      let lastUpdate = 0;

      const tick = (now: number) => {
        if (cancelled) return;
        if (now - lastUpdate > 75) {
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = (buf[i]! - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / buf.length);
          store.updateParticipant(localIdRef.current, {
            audioLevel: Math.min(1, rms * 3.5),
          });
          lastUpdate = now;
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    } catch {
      // ignore autoplay block
    }
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      audioCtx?.close().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Attach initial local stream & register local participant
  useEffect(() => {
    if (demoMode) {
      setActualResolution("3840×2160 @ 30fps");
      setConnectionMode("livekit");
      setUploadPhase("recording_uploading");
      store.startRecordingState("take_demo_01", Date.now() - 18 * 60 * 1000 - 42 * 1000);
      store.upsertParticipant({
        id: localIdRef.current,
        name: config.displayName || "Lara",
        role: "host",
        isLocal: true,
        isMuted: false,
        isCamOff: false,
        audioLevel: 0.68,
        monitorVolume: 0.85,
        uploadPercent: 97,
        recordedBytes: 842 * 1024 * 1024,
        isRecordingLocal: true,
        localResolution: "4K",
      });
      store.upsertParticipant({
        id: "demo_guest_tom",
        name: "Tom",
        role: "guest",
        isLocal: false,
        isMuted: false,
        isCamOff: false,
        audioLevel: 0.54,
        monitorVolume: 0.9,
        uploadPercent: 89,
        recordedBytes: 768 * 1024 * 1024,
        isRecordingLocal: true,
        localResolution: "4K",
      });
      return;
    }

    const stream = localStreamRef.current;
    if (localVideoRef.current && stream) {
      localVideoRef.current.srcObject = stream;
    }

    const vTrack = stream?.getVideoTracks()[0];
    const settings = vTrack?.getSettings();
    const resLabel = settings?.height
      ? `${settings.width ?? "?"}×${settings.height} @ ${Math.round(
          settings.frameRate ?? 30
        )}fps`
      : config.quality.toUpperCase();
    setActualResolution(resLabel);

    store.upsertParticipant({
      id: localIdRef.current,
      name: config.displayName,
      role: config.role,
      isLocal: true,
      isMuted: !config.micEnabled,
      isCamOff: !config.camEnabled,
      audioLevel: 0,
      monitorVolume: 0.85,
      uploadPercent: 100,
      recordedBytes: 0,
      isRecordingLocal: false,
      localResolution: settings?.height ? `${settings.height}p` : "HD",
    });

    const cleanupMeter = startAudioMeter(stream);
    return cleanupMeter;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live camera / mic hot-swap
  const swapLocalMedia = useCallback(
    async (opts: {
      cameraId?: string;
      micId?: string;
      headphones?: boolean;
      qualityPreset?: VideoQualityPreset;
    }) => {
      const nextCamId = opts.cameraId ?? selectedCameraId;
      const nextMicId = opts.micId ?? selectedMicId;
      const nextHeadphones = opts.headphones ?? usingHeadphones;
      const nextQuality = opts.qualityPreset ?? store.quality;
      const preset = VIDEO_QUALITY_CONFIG[nextQuality];

      try {
        const newStream = await navigator.mediaDevices.getUserMedia({
          video: camEnabled
            ? {
                deviceId: nextCamId ? { exact: nextCamId } : undefined,
                width: { ideal: preset.width },
                height: { ideal: preset.height },
                frameRate: { ideal: preset.fps },
              }
            : false,
          audio: micEnabled
            ? {
                deviceId: nextMicId ? { exact: nextMicId } : undefined,
                sampleRate: { ideal: 48000 },
                echoCancellation: !nextHeadphones,
                noiseSuppression: !nextHeadphones,
                autoGainControl: !nextHeadphones,
              }
            : false,
        });

        localStreamRef.current?.getTracks().forEach((t) => t.stop());
        localStreamRef.current = newStream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = newStream;
        }

        const vTrack = newStream.getVideoTracks()[0];
        if (vTrack) {
          const s = vTrack.getSettings();
          setActualResolution(
            `${s.width ?? "?"}×${s.height ?? "?"} @ ${Math.round(s.frameRate ?? 30)}fps`
          );
          store.updateParticipant(localIdRef.current, {
            localResolution: s.height ? `${s.height}p` : "HD",
          });
        }

        // Also switch LiveKit active devices if connected
        const room = roomRef.current;
        if (room && room.state === "connected") {
          if (opts.cameraId !== undefined) {
            await room.switchActiveDevice("videoinput", nextCamId).catch(() => {});
          }
          if (opts.micId !== undefined) {
            await room.switchActiveDevice("audioinput", nextMicId).catch(() => {});
          }
        }

        startAudioMeter(newStream);
      } catch {
        // Keep current stream if device swap fails
      }
    },
    [camEnabled, micEnabled, selectedCameraId, selectedMicId, usingHeadphones, store, startAudioMeter]
  );

  const handleSelectCamera = async (deviceId: string) => {
    setSelectedCameraId(deviceId);
    setQuickPicker(null);
    await swapLocalMedia({ cameraId: deviceId });
  };

  const handleSelectMic = async (deviceId: string) => {
    setSelectedMicId(deviceId);
    setQuickPicker(null);
    await swapLocalMedia({ micId: deviceId });
  };

  const handleSelectSpeaker = async (deviceId: string) => {
    setSelectedSpeakerId(deviceId);
    setQuickPicker(null);
    const room = roomRef.current;
    if (room && room.state === "connected") {
      await room.switchActiveDevice("audiooutput", deviceId).catch(() => {});
    }
  };

  const handleChangeHeadphones = async (val: boolean) => {
    setUsingHeadphones(val);
    await swapLocalMedia({ headphones: val });
  };

  const handleChangeQuality = async (q: VideoQualityPreset) => {
    store.setQuality(q);
    await swapLocalMedia({ qualityPreset: q });
  };

  const publishData = useCallback((msg: DataChannelMessage) => {
    const room = roomRef.current;
    if (!room || room.state !== "connected") return;
    const payload = new TextEncoder().encode(JSON.stringify(msg));
    room.localParticipant.publishData(payload, { reliable: true }).catch(() => {});
  }, []);

  const beginLocalRecording = useCallback(
    async (takeId: string, anchorServerTs: number) => {
      const stream = localStreamRef.current;
      setBannerDismissed(false);
      setUploadPhase("recording_uploading");
      store.startRecordingState(takeId, anchorServerTs);
      store.updateParticipant(localIdRef.current, {
        isRecordingLocal: true,
        uploadPercent: 0,
        recordedBytes: 0,
      });

      if (!stream) return;

      const started = await recorderRef.current.start({
        stream,
        episodeId: roomCode,
        takeId,
        participantId: localIdRef.current,
        participantName: config.displayName,
        trackKind: "video",
        quality: store.quality,
        anchorServerTs,
        clockOffsetMs: clockSyncRef.current.getOffsetMs(),
        callbacks: {
          onUploadProgress: (snap) => {
            store.updateParticipant(localIdRef.current, {
              recordedBytes: snap.recordedBytes,
              uploadPercent: snap.percent,
            });
            publishData({
              type: "UPLOAD_PROGRESS",
              takeId,
              participantId: localIdRef.current,
              recordedBytes: snap.recordedBytes,
              uploadedBytes: snap.uploadedBytes,
              percent: snap.percent,
              isRecordingLocal: !snap.completed,
              localResolution:
                useStudioStore.getState().participants[localIdRef.current]
                  ?.localResolution,
            });
          },
        },
      });
      setLastStorageDirKey(started.storageDirKey);
      setLastWavBlob(null);
    },
    [config.displayName, publishData, roomCode, store]
  );

  const haltLocalRecording = useCallback(async () => {
    const takeId = store.activeTakeId ?? "take";
    setBannerDismissed(false);
    setUploadPhase("finalizing_upload");

    const result = await recorderRef.current.stop();
    store.stopRecordingState();

    const totalBytes = result?.totalBytes ?? 0;
    if (result?.storageDirKey) {
      setLastStorageDirKey(result.storageDirKey);
    }
    if (result?.wavBlob) {
      setLastWavBlob(result.wavBlob);
    }

    store.updateParticipant(localIdRef.current, {
      isRecordingLocal: false,
      recordedBytes: totalBytes,
      uploadPercent: 100,
    });
    publishData({
      type: "UPLOAD_PROGRESS",
      takeId,
      participantId: localIdRef.current,
      recordedBytes: totalBytes,
      uploadedBytes: totalBytes,
      percent: 100,
      isRecordingLocal: false,
      localResolution:
        useStudioStore.getState().participants[localIdRef.current]?.localResolution,
    });

    setUploadPhase("all_uploaded");
  }, [publishData, store]);

  // Connect to LiveKit Cloud if configured
  useEffect(() => {
    if (demoMode) return;
    let cancelled = false;
    let room: Room | null = null;

    async function connectLiveKit() {
      try {
        const res = await fetch("/api/livekit/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            roomName: roomCode,
            participantName: config.displayName,
            participantId: localIdRef.current,
            role: config.role,
          }),
        });
        const data = (await res.json()) as {
          mode: "livekit" | "local_preview";
          livekitUrl: string | null;
          token: string | null;
        };

        if (cancelled) return;

        if (data.mode !== "livekit" || !data.livekitUrl || !data.token) {
          setConnectionMode("local_preview");
          return;
        }

        room = new Room({ adaptiveStream: true, dynacast: true });
        roomRef.current = room;

        const addRemote = (p: RemoteParticipant) => {
          let role: GreenRoomConfig["role"] = "guest";
          try {
            const parsed = JSON.parse(p.metadata || "{}") as {
              role?: GreenRoomConfig["role"];
            };
            if (parsed.role) role = parsed.role;
          } catch {
            // fallback guest
          }
          store.upsertParticipant({
            id: p.identity,
            name: p.name || p.identity,
            role,
            isLocal: false,
            isMuted: false,
            isCamOff: false,
            audioLevel: 0,
            monitorVolume: 0.9,
            uploadPercent: 100,
            recordedBytes: 0,
            isRecordingLocal: false,
            localResolution: "1080p",
          });
        };

        room.on(RoomEvent.ParticipantConnected, addRemote);
        room.on(RoomEvent.ParticipantDisconnected, (p) => {
          store.removeParticipant(p.identity);
          setRemoteVideoTracks((prev) => {
            const next = { ...prev };
            delete next[p.identity];
            return next;
          });
        });

        room.on(
          RoomEvent.TrackSubscribed,
          (track: RemoteTrack, _pub, participant: RemoteParticipant) => {
            if (track.kind === Track.Kind.Video && track.mediaStreamTrack) {
              setRemoteVideoTracks((prev) => ({
                ...prev,
                [participant.identity]: track.mediaStreamTrack,
              }));
            }
          }
        );

        room.on(RoomEvent.DataReceived, (payload) => {
          try {
            const raw = JSON.parse(new TextDecoder().decode(payload));
            const parsed = DataChannelMessageSchema.safeParse(raw);
            if (!parsed.success) return;
            const msg = parsed.data;

            if (msg.type === "RECORD_START") {
              beginLocalRecording(msg.takeId, msg.anchorServerTs);
            } else if (msg.type === "RECORD_STOP") {
              haltLocalRecording();
            } else if (msg.type === "UPLOAD_PROGRESS") {
              store.updateParticipant(msg.participantId, {
                uploadPercent: msg.percent,
                recordedBytes: msg.recordedBytes,
                isRecordingLocal: msg.isRecordingLocal,
                localResolution: msg.localResolution ?? "1080p",
              });
            } else if (msg.type === "CLIP_MARKER") {
              store.addMarker(msg.marker);
            } else if (msg.type === "STUDIO_CHAT") {
              store.addChatMessage(msg.message);
            } else if (msg.type === "LAYOUT_CHANGE") {
              store.setLayout(msg.layout);
            } else if (msg.type === "LOWER_THIRD") {
              store.setLowerThird(msg.lowerThird);
            } else if (
              msg.type === "REMOTE_CONTROL" &&
              msg.targetParticipantId === localIdRef.current
            ) {
              if (msg.action === "mute_mic") {
                setMicEnabled(false);
                localStreamRef.current?.getAudioTracks().forEach((t) => {
                  t.enabled = false;
                });
                store.updateParticipant(localIdRef.current, { isMuted: true });
                roomRef.current?.localParticipant
                  .setMicrophoneEnabled(false)
                  .catch(() => {});
                setStudioToast("Host / Producer muted your microphone");
                setTimeout(() => setStudioToast(null), 4000);
              }
            }
          } catch {
            // ignore malformed payload
          }
        });

        await room.connect(data.livekitUrl, data.token);
        if (cancelled) {
          room.disconnect();
          return;
        }

        room.remoteParticipants.forEach(addRemote);
        if (config.role !== "producer" && config.role !== "audience") {
          await room.localParticipant.setCameraEnabled(config.camEnabled);
          await room.localParticipant.setMicrophoneEnabled(config.micEnabled);
        }

        setConnectionMode("livekit");
      } catch {
        if (!cancelled) setConnectionMode("local_preview");
      }
    }

    connectLiveKit();
    return () => {
      cancelled = true;
      room?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode]);

  const participantList = useMemo(
    () => Object.values(store.participants),
    [store.participants]
  );

  const localParticipant = store.participants[localIdRef.current];

  const avgUploadPercent = useMemo(() => {
    if (participantList.length === 0) return 100;
    const sum = participantList.reduce((acc, p) => acc + p.uploadPercent, 0);
    return Math.round(sum / participantList.length);
  }, [participantList]);

  const totalRecordedBytes = useMemo(
    () => participantList.reduce((acc, p) => acc + p.recordedBytes, 0),
    [participantList]
  );

  const mustStayOnline =
    store.isRecording ||
    uploadPhase === "finalizing_upload" ||
    avgUploadPercent < 100;

  // Native browser tab-close / refresh protection while recording or uploading
  useEffect(() => {
    if (!mustStayOnline) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue =
        "Your full-quality video recording is still uploading. Please keep this tab open until it reaches 100%.";
      return e.returnValue;
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [mustStayOnline]);

  // Recording elapsed timer
  useEffect(() => {
    if (!store.isRecording || !store.recordingStartedAt) {
      setElapsedMs(0);
      return;
    }
    const id = setInterval(() => {
      setElapsedMs(Date.now() - (store.recordingStartedAt ?? Date.now()));
    }, 250);
    return () => clearInterval(id);
  }, [store.isRecording, store.recordingStartedAt]);

  // Keyboard shortcut: `M` drops a clip marker during recording
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key.toLowerCase() === "m" && store.isRecording && store.activeTakeId) {
        handleAddMarker();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.isRecording, store.activeTakeId, elapsedMs]);

  const handleToggleRecord = async () => {
    if (store.isRecording) {
      const takeId = store.activeTakeId ?? "take";
      publishData({ type: "RECORD_STOP", takeId, stoppedAt: Date.now() });
      await haltLocalRecording();
      return;
    }

    const takeId = `take_${Date.now().toString(36)}`;
    for (let s = 3; s >= 1; s--) {
      store.setCountdown(s);
      await new Promise((r) => setTimeout(r, 1000));
    }
    store.setCountdown(null);

    const anchorServerTs = Date.now();
    publishData({
      type: "RECORD_START",
      takeId,
      anchorServerTs,
      quality: store.quality,
    });
    await beginLocalRecording(takeId, anchorServerTs);
  };

  const handleToggleCam = async () => {
    const next = !camEnabled;
    setCamEnabled(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    store.updateParticipant(localIdRef.current, { isCamOff: !next });
    await roomRef.current?.localParticipant.setCameraEnabled(next).catch(() => {});
  };

  const handleToggleMic = async () => {
    const next = !micEnabled;
    setMicEnabled(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    store.updateParticipant(localIdRef.current, { isMuted: !next });
    await roomRef.current?.localParticipant.setMicrophoneEnabled(next).catch(() => {});
  };

  const handleToggleScreenShare = async () => {
    const next = !screenSharing;
    if (!next) {
      setScreenSharing(false);
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      await screenRecorderRef.current.stop().catch(() => {});
      await roomRef.current?.localParticipant
        .setScreenShareEnabled(false)
        .catch(() => {});
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: true,
      });
      screenStreamRef.current = displayStream;
      setScreenSharing(true);

      displayStream.getVideoTracks()[0]?.addEventListener("ended", () => {
        setScreenSharing(false);
        screenRecorderRef.current.stop().catch(() => {});
      });

      // If recording is active, capture full-resolution local screen track into OPFS
      if (store.isRecording && store.activeTakeId) {
        await screenRecorderRef.current.start({
          stream: displayStream,
          episodeId: roomCode,
          takeId: store.activeTakeId,
          participantId: localIdRef.current,
          participantName: config.displayName,
          trackKind: "screen",
          quality: "1080p_30",
          anchorServerTs: store.recordingStartedAt ?? Date.now(),
          clockOffsetMs: clockSyncRef.current.getOffsetMs(),
        });
      }

      await roomRef.current?.localParticipant
        .setScreenShareEnabled(true)
        .catch(() => {});
    } catch {
      setScreenSharing(false);
    }
  };

  const handleRemoteMute = (participantId: string, name: string) => {
    publishData({
      type: "REMOTE_CONTROL",
      targetParticipantId: participantId,
      action: "mute_mic",
    });
    setStudioToast(`Sent mute command to ${name}`);
    setTimeout(() => setStudioToast(null), 3000);
  };

  const handleAddMarker = () => {
    if (!store.activeTakeId) return;
    const marker = {
      id: `m_${Date.now().toString(36)}`,
      takeId: store.activeTakeId,
      timestampMs: elapsedMs,
      label: `Highlight @ ${formatDurationMs(elapsedMs)}`,
      createdBy: config.displayName,
      createdAt: Date.now(),
    };
    store.addMarker(marker);
    publishData({ type: "CLIP_MARKER", marker });
  };

  const handleDownloadLocalBackup = async () => {
    const dirKey = lastStorageDirKey;
    const takeId = store.lastCompletedTakeId;
    if (!dirKey || !takeId) return;
    try {
      const blob = await recorderRef.current.exportLocalDownload(dirKey);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${roomCode}_${config.displayName}_${takeId}.${
        blob.type.includes("mp4") ? "mp4" : "webm"
      }`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // ignore if empty
    }
  };

  const handleDownloadWavBackup = () => {
    if (!lastWavBlob || !store.lastCompletedTakeId) return;
    const url = URL.createObjectURL(lastWavBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${roomCode}_${config.displayName}_${store.lastCompletedTakeId}_48kHz.wav`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    const message = {
      id: `chat_${Date.now().toString(36)}`,
      senderId: localIdRef.current,
      senderName: config.displayName,
      senderRole: config.role,
      channel: chatChannel,
      text,
      sentAt: Date.now(),
    };
    store.addChatMessage(message);
    publishData({ type: "STUDIO_CHAT", message });
    setChatInput("");
  };

  const handleCopyInvite = (role: "guest" | "producer" | "cohost") => {
    const url = `${window.location.origin}/studio/${encodeURIComponent(
      roomCode
    )}?title=${encodeURIComponent(store.episodeTitle)}&role=${role}`;
    navigator.clipboard.writeText(url);
    setCopiedRole(role);
    setTimeout(() => setCopiedRole(null), 2000);
  };

  const handleLayoutChange = (layout: StageLayoutMode) => {
    store.setLayout(layout);
    publishData({ type: "LAYOUT_CHANGE", layout });
  };

  const handleToggleLowerThird = () => {
    const nextVisible = !store.lowerThird.visible;
    store.setLowerThird({ visible: nextVisible });
    publishData({
      type: "LOWER_THIRD",
      lowerThird: { ...store.lowerThird, visible: nextVisible },
    });
  };

  const handleMediaFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    store.addMediaItem({
      id: `media_${Date.now().toString(36)}`,
      name: file.name,
      kind: file.type.startsWith("video") ? "video" : "audio",
      objectUrl: URL.createObjectURL(file),
      isPlaying: false,
    });
    e.target.value = "";
  };

  const performLeave = () => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    roomRef.current?.disconnect();
    router.push("/");
  };

  const handleLeaveClick = () => {
    if (mustStayOnline) {
      setLeaveWarningOpen(true);
      return;
    }
    performLeave();
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0e0f12] text-[#f4f5f7]">
      {/* Top Studio Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#1f232e] bg-[#12141a] px-4">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-black">
              <Radio className="h-4 w-4" />
            </div>
            <span className="hidden text-xs font-semibold tracking-[0.22em] uppercase sm:inline">
              Creekside
            </span>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#262a35] bg-[#191c24] px-2.5 py-1 text-xs font-medium text-[#d2d6e0]">
            <Users className="h-3.5 w-3.5 text-[#8b92a5]" />
            {participantList.length}
          </div>

          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a2e39] bg-[#1c2029] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#252a36]"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Invite People</span>
          </button>

          {connectionMode === "local_preview" && (
            <span className="hidden rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] text-amber-200 xl:inline-flex">
              Local Preview Mode
            </span>
          )}
        </div>

        {/* Right Status Pills */}
        <div className="flex items-center gap-2">
          {/* Layout Quick-Switcher */}
          <div className="hidden items-center gap-1 rounded-lg border border-[#262a35] bg-[#16181d] p-0.5 md:flex">
            {(
              [
                { id: "grid", icon: LayoutGrid, label: "Grid" },
                { id: "speaker", icon: Presentation, label: "Speaker" },
                { id: "vertical_9_16", icon: RectangleVertical, label: "9:16" },
              ] as const
            ).map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => handleLayoutChange(id)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  store.layout === id
                    ? "bg-[#2a2e39] text-white"
                    : "text-[#8b92a5] hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleToggleLowerThird}
            className={`hidden items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition md:inline-flex ${
              store.lowerThird.visible
                ? "border-red-500/50 bg-red-500/15 text-red-200"
                : "border-[#262a35] bg-[#191c24] text-[#9ca3b5] hover:text-white"
            }`}
            title="Toggle Lower Third Banner"
          >
            <Type className="h-3.5 w-3.5" />
            Banner
          </button>

          {store.isRecording && (
            <div className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-200">
              <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
              <span className="hidden sm:inline">Recording</span>{" "}
              {formatDurationMs(elapsedMs)}
            </div>
          )}

          {/* Always-visible Upload Status Pill */}
          <div
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
              uploadPhase === "finalizing_upload"
                ? "border-amber-500/50 bg-amber-500/15 text-amber-200"
                : store.isRecording
                  ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
                  : "border-[#262a35] bg-[#191c24] text-[#c7cbd6]"
            }`}
          >
            <CloudUpload className="h-3.5 w-3.5 shrink-0" />
            <span>
              {mustStayOnline ? `Uploading ${avgUploadPercent}%` : "100% Synced"}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#262a35] bg-[#191c24] text-[#9ca3b5] transition hover:text-white"
            title="Audio & Video Source Settings"
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => store.setSidebarOpen(!store.sidebarOpen)}
            className="hidden h-8 w-8 items-center justify-center rounded-lg border border-[#262a35] bg-[#191c24] text-[#9ca3b5] hover:text-white lg:flex"
            title="Toggle Studio Sidebar"
          >
            {store.sidebarOpen ? (
              <PanelRightClose className="h-4 w-4" />
            ) : (
              <PanelRightOpen className="h-4 w-4" />
            )}
          </button>

          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#2a2e39] text-xs font-semibold text-white">
            {config.displayName.slice(0, 1).toUpperCase()}
          </div>
        </div>
      </header>

      {/* Stay-Online Upload Progress Banner */}
      {!bannerDismissed && uploadPhase !== "idle" && (
        <div
          className={`shrink-0 border-b px-4 py-2.5 text-xs transition-colors ${
            uploadPhase === "finalizing_upload"
              ? "border-amber-500/40 bg-amber-500/15 text-amber-100"
              : uploadPhase === "recording_uploading"
                ? "border-sky-500/30 bg-sky-500/10 text-sky-100"
                : "border-emerald-500/35 bg-emerald-500/15 text-emerald-100"
          }`}
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {uploadPhase === "all_uploaded" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : uploadPhase === "finalizing_upload" ? (
                <AlertTriangle className="h-4 w-4 shrink-0 animate-pulse text-amber-400" />
              ) : (
                <Wifi className="h-4 w-4 shrink-0 text-sky-400" />
              )}

              <div>
                {uploadPhase === "recording_uploading" && (
                  <span className="font-medium">
                    Recording full quality locally &amp; uploading in background (
                    {avgUploadPercent}%
                    {totalRecordedBytes > 0 ? ` • ${formatBytes(totalRecordedBytes)}` : ""}
                    ).{" "}
                    <strong className="text-white">
                      Please stay online and keep this tab open.
                    </strong>
                  </span>
                )}
                {uploadPhase === "finalizing_upload" && (
                  <span className="font-medium">
                    <strong className="text-amber-200">
                      Do not close this tab yet!
                    </strong>{" "}
                    Finishing full-quality video upload ({avgUploadPercent}%
                    {totalRecordedBytes > 0 ? ` • ${formatBytes(totalRecordedBytes)}` : ""}
                    ). Stay online until all tracks reach 100%.
                  </span>
                )}
                {uploadPhase === "all_uploaded" && (
                  <span className="font-medium">
                    <strong className="text-emerald-200">
                      All recordings 100% uploaded!
                    </strong>{" "}
                    {totalRecordedBytes > 0
                      ? `${formatBytes(totalRecordedBytes)} safely saved. `
                      : ""}
                    It is now safe to close this tab or save a local backup.
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              {/* Progress Bar */}
              <div className="flex items-center gap-2">
                <div className="h-2 w-28 overflow-hidden rounded-full bg-black/40 sm:w-40">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      uploadPhase === "all_uploaded"
                        ? "bg-emerald-400"
                        : uploadPhase === "finalizing_upload"
                          ? "bg-amber-400"
                          : "bg-sky-400"
                    }`}
                    style={{ width: `${avgUploadPercent}%` }}
                  />
                </div>
                <span className="w-9 text-right font-mono text-[11px] font-semibold">
                  {avgUploadPercent}%
                </span>
              </div>

              {uploadPhase === "all_uploaded" && (
                <>
                  {store.lastCompletedTakeId && (
                    <button
                      type="button"
                      onClick={handleDownloadLocalBackup}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/35"
                    >
                      <Download className="h-3 w-3" />
                      Video Backup
                    </button>
                  )}
                  {lastWavBlob && (
                    <button
                      type="button"
                      onClick={handleDownloadWavBackup}
                      className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25"
                    >
                      <Download className="h-3 w-3" />
                      48 kHz WAV
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setBannerDismissed(true)}
                    className="text-emerald-200/70 hover:text-white"
                    title="Dismiss"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area: Stage + Collapsible Right Sidebar */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Video Stage + Bottom Dock */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Stage Canvas */}
          <div className="relative flex flex-1 items-center justify-center overflow-hidden p-4 sm:p-6">
            {/* Countdown Overlay */}
            {store.countdownSeconds !== null && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-sm">
                <div className="flex flex-col items-center">
                  <span className="text-8xl font-bold text-white drop-shadow-lg">
                    {store.countdownSeconds}
                  </span>
                  <span className="mt-2 text-xs uppercase tracking-[0.25em] text-red-300">
                    Syncing All Local Recorders
                  </span>
                </div>
              </div>
            )}

            <div
              className={`grid h-full w-full gap-4 ${
                store.layout === "vertical_9_16"
                  ? "mx-auto max-w-sm grid-cols-1"
                  : participantList.length <= 1
                    ? "max-w-4xl grid-cols-1"
                    : "grid-cols-1 md:grid-cols-2"
              }`}
            >
              {participantList.map((p) => (
                <div
                  key={p.id}
                  className="relative flex min-h-[220px] items-center justify-center overflow-hidden rounded-2xl border border-[#242834] bg-[#16181d] shadow-2xl"
                >
                  {p.isLocal ? (
                    !p.isCamOff ? (
                      demoMode ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src="/demo/host-frame.jpg"
                          alt={p.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <video
                          ref={localVideoRef}
                          autoPlay
                          playsInline
                          muted
                          className={`h-full w-full object-cover ${
                            mirrorLocalVideo ? "scale-x-[-1]" : ""
                          }`}
                        />
                      )
                    ) : (
                      <div className="flex flex-col items-center text-[#8b92a5]">
                        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#242834] text-2xl font-semibold text-white">
                          {p.name.slice(0, 1).toUpperCase()}
                        </div>
                        <span className="mt-2 text-xs">Camera Off</span>
                      </div>
                    )
                  ) : demoMode ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src="/demo/guest-frame.jpg"
                      alt={p.name}
                      className="h-full w-full object-cover"
                    />
                  ) : remoteVideoTracks[p.id] ? (
                    <RemoteVideoTile
                      track={remoteVideoTracks[p.id]}
                      volume={p.monitorVolume}
                      muted={!speakerEnabled}
                      sinkId={selectedSpeakerId}
                    />
                  ) : (
                    <div className="flex flex-col items-center text-[#8b92a5]">
                      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#242834] text-2xl font-semibold text-white">
                        {p.name.slice(0, 1).toUpperCase()}
                      </div>
                      <span className="mt-2 text-xs">Connecting video...</span>
                    </div>
                  )}

                  {/* Top-Left Red Local Recording Dot + Quality Badge */}
                  <div className="absolute left-3.5 top-3.5 flex items-center gap-2">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                        p.isRecordingLocal
                          ? "border-red-500/80 bg-red-500/20"
                          : "border-white/25 bg-black/40"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          p.isRecordingLocal
                            ? "animate-pulse bg-red-500"
                            : "bg-red-500/70"
                        }`}
                      />
                    </span>
                    <span className="rounded-md bg-black/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/90 backdrop-blur">
                      {p.localResolution} Local
                    </span>
                  </div>

                  {/* Top-Right Upload Badge on Tile when uploading */}
                  {p.uploadPercent < 100 && (
                    <div className="absolute right-3.5 top-3.5 inline-flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-medium text-sky-200 backdrop-blur">
                      <CloudUpload className="h-3 w-3 text-sky-400" />
                      {p.uploadPercent}%
                    </div>
                  )}

                  {/* Bottom-Left Name Pill */}
                  <div className="absolute bottom-3.5 left-3.5 flex items-center gap-2 rounded-lg bg-black/60 px-3 py-1 text-xs font-medium text-white backdrop-blur">
                    <span>{p.name}</span>
                    {p.isMuted && <MicOff className="h-3.5 w-3.5 text-red-400" />}
                  </div>
                </div>
              ))}
            </div>

            {/* Studio Toast Notification */}
            {studioToast && (
              <div className="absolute left-1/2 top-4 z-30 -translate-x-1/2 rounded-full border border-white/15 bg-black/85 px-4 py-1.5 text-xs font-medium text-white shadow-xl backdrop-blur">
                {studioToast}
              </div>
            )}

            {/* Live Lower Third Overlay */}
            {store.lowerThird.visible && (
              <div className="pointer-events-none absolute bottom-8 left-8 z-20 max-w-md rounded-xl border border-white/15 bg-black/80 px-5 py-3 shadow-2xl backdrop-blur">
                <div
                  className="mb-1 h-1 w-10 rounded-full"
                  style={{ backgroundColor: store.lowerThird.accentColor }}
                />
                <p className="text-base font-semibold text-white">
                  {store.lowerThird.title}
                </p>
                {store.lowerThird.subtitle && (
                  <p className="text-xs text-[#b5bccd]">{store.lowerThird.subtitle}</p>
                )}
              </div>
            )}
          </div>

          {/* Bottom Control Dock with Inline Device Quick-Pickers */}
          <footer className="relative flex shrink-0 items-center justify-between border-t border-[#1f232e] bg-[#12141a] px-4 py-3 sm:px-6">
            {/* Quick Device Picker Popover */}
            {quickPicker && (
              <div className="absolute bottom-20 left-1/2 z-40 w-72 -translate-x-1/2 rounded-xl border border-[#2a2e39] bg-[#16181d] p-2 shadow-2xl">
                <div className="flex items-center justify-between border-b border-[#232732] px-2.5 py-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9ca3b5]">
                    {quickPicker === "cam"
                      ? "Select Camera"
                      : quickPicker === "mic"
                        ? "Select Microphone"
                        : "Select Speaker"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickPicker(null);
                      setSettingsOpen(true);
                    }}
                    className="text-[11px] text-red-400 hover:underline"
                  >
                    All Settings
                  </button>
                </div>
                <div className="mt-1 max-h-48 space-y-0.5 overflow-y-auto">
                  {(quickPicker === "cam"
                    ? cameras
                    : quickPicker === "mic"
                      ? mics
                      : speakers
                  ).map((d) => {
                    const selected =
                      (quickPicker === "cam" && selectedCameraId === d.deviceId) ||
                      (quickPicker === "mic" && selectedMicId === d.deviceId) ||
                      (quickPicker === "speaker" && selectedSpeakerId === d.deviceId);
                    return (
                      <button
                        key={d.deviceId}
                        type="button"
                        onClick={() => {
                          if (quickPicker === "cam") handleSelectCamera(d.deviceId);
                          else if (quickPicker === "mic") handleSelectMic(d.deviceId);
                          else handleSelectSpeaker(d.deviceId);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition ${
                          selected
                            ? "bg-red-500/15 text-white"
                            : "text-[#c5cada] hover:bg-[#222632]"
                        }`}
                      >
                        <span className="truncate pr-2">
                          {d.label || `Device (${d.deviceId.slice(0, 6)})`}
                        </span>
                        {selected && <Check className="h-3.5 w-3.5 shrink-0 text-red-400" />}
                      </button>
                    );
                  })}
                  {(quickPicker === "cam"
                    ? cameras
                    : quickPicker === "mic"
                      ? mics
                      : speakers
                  ).length === 0 && (
                    <p className="px-2.5 py-2 text-xs text-[#8b92a5]">
                      Default system device active
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="hidden items-center gap-2 text-xs text-[#8b92a5] md:flex">
              {store.lastCompletedTakeId && !store.isRecording && (
                <button
                  type="button"
                  onClick={handleDownloadLocalBackup}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25"
                >
                  <Download className="h-3.5 w-3.5" />
                  Save Local Backup
                </button>
              )}
            </div>

            {/* Center Primary Controls */}
            <div className="mx-auto flex items-center gap-2 sm:gap-3">
              {(config.role === "host" || config.role === "cohost") && (
                <button
                  type="button"
                  onClick={handleToggleRecord}
                  className="flex flex-col items-center gap-1"
                >
                  <span
                    className={`flex h-11 w-11 items-center justify-center rounded-xl transition ${
                      store.isRecording
                        ? "bg-red-500 text-white shadow-lg shadow-red-500/30 hover:bg-red-600"
                        : "bg-white text-red-500 hover:bg-zinc-200"
                    }`}
                  >
                    {store.isRecording ? (
                      <Square className="h-4 w-4 fill-current" />
                    ) : (
                      <Circle className="h-4 w-4 fill-current" />
                    )}
                  </span>
                  <span className="text-[10px] text-[#9ca3b5]">
                    {store.isRecording ? "Stop" : "Record"}
                  </span>
                </button>
              )}

              {/* Cam + Quick Source Chevron */}
              <div className="flex flex-col items-center gap-1">
                <div className="flex items-center overflow-hidden rounded-xl border border-[#2a2e39] bg-[#1c2029]">
                  <button
                    type="button"
                    onClick={handleToggleCam}
                    className={`flex h-11 w-10 items-center justify-center transition ${
                      camEnabled
                        ? "text-white hover:bg-[#272c38]"
                        : "bg-red-500/15 text-red-300"
                    }`}
                    title="Toggle Camera"
                  >
                    {camEnabled ? (
                      <Camera className="h-4 w-4" />
                    ) : (
                      <CameraOff className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setQuickPicker((p) => (p === "cam" ? null : "cam"))
                    }
                    className="flex h-11 w-5 items-center justify-center border-l border-[#2a2e39] text-[#8b92a5] hover:bg-[#272c38] hover:text-white"
                    title="Switch Camera Source"
                  >
                    <ChevronUp className="h-3 w-3" />
                  </button>
                </div>
                <span className="text-[10px] text-[#9ca3b5]">Cam</span>
              </div>

              {/* Mic + Quick Source Chevron */}
              <div className="flex flex-col items-center gap-1">
                <div className="flex items-center overflow-hidden rounded-xl border border-[#2a2e39] bg-[#1c2029]">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    className={`flex h-11 w-10 items-center justify-center transition ${
                      micEnabled
                        ? "text-white hover:bg-[#272c38]"
                        : "bg-red-500/15 text-red-300"
                    }`}
                    title="Toggle Microphone"
                  >
                    {micEnabled ? (
                      <Mic className="h-4 w-4" />
                    ) : (
                      <MicOff className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setQuickPicker((p) => (p === "mic" ? null : "mic"))
                    }
                    className="flex h-11 w-5 items-center justify-center border-l border-[#2a2e39] text-[#8b92a5] hover:bg-[#272c38] hover:text-white"
                    title="Switch Microphone Source"
                  >
                    <ChevronUp className="h-3 w-3" />
                  </button>
                </div>
                <span className="text-[10px] text-[#9ca3b5]">Mic</span>
              </div>

              {/* Speaker + Quick Output Chevron */}
              <div className="flex flex-col items-center gap-1">
                <div className="flex items-center overflow-hidden rounded-xl border border-[#2a2e39] bg-[#1c2029]">
                  <button
                    type="button"
                    onClick={() => setSpeakerEnabled((v) => !v)}
                    className={`flex h-11 w-10 items-center justify-center transition ${
                      speakerEnabled
                        ? "text-white hover:bg-[#272c38]"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                    title="Toggle Speaker"
                  >
                    {speakerEnabled ? (
                      <Volume2 className="h-4 w-4" />
                    ) : (
                      <VolumeX className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setQuickPicker((p) => (p === "speaker" ? null : "speaker"))
                    }
                    className="flex h-11 w-5 items-center justify-center border-l border-[#2a2e39] text-[#8b92a5] hover:bg-[#272c38] hover:text-white"
                    title="Switch Speaker Output"
                  >
                    <ChevronUp className="h-3 w-3" />
                  </button>
                </div>
                <span className="text-[10px] text-[#9ca3b5]">Speaker</span>
              </div>

              <button
                type="button"
                onClick={handleToggleScreenShare}
                className="hidden flex-col items-center gap-1 sm:flex"
              >
                <span
                  className={`flex h-11 w-11 items-center justify-center rounded-xl border transition ${
                    screenSharing
                      ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                      : "border-[#2a2e39] bg-[#1c2029] text-white hover:bg-[#272c38]"
                  }`}
                >
                  <MonitorUp className="h-4 w-4" />
                </span>
                <span className="text-[10px] text-[#9ca3b5]">Share</span>
              </button>

              {store.isRecording && (
                <button
                  type="button"
                  onClick={handleAddMarker}
                  className="flex flex-col items-center gap-1"
                  title="Drop Clip Marker (Press M)"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25">
                    <Flag className="h-4 w-4" />
                  </span>
                  <span className="text-[10px] text-amber-200">Mark (M)</span>
                </button>
              )}
            </div>

            {/* Leave Button (Guarded when Uploading) */}
            <button
              type="button"
              onClick={handleLeaveClick}
              className="flex flex-col items-center gap-1"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-500/20 text-red-400 transition hover:bg-red-500 hover:text-white">
                <PhoneOff className="h-4 w-4" />
              </span>
              <span className="text-[10px] text-[#9ca3b5]">Leave</span>
            </button>
          </footer>
        </div>

        {/* Right Collapsible Sidebar: Studio | Media | Chat */}
        {store.sidebarOpen && (
          <aside className="hidden w-80 shrink-0 flex-col border-l border-[#1f232e] bg-[#14161c] lg:flex">
            {/* Tabs */}
            <div className="grid grid-cols-3 border-b border-[#1f232e] text-xs font-medium">
              {(["studio", "media", "chat"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => store.setSidebarTab(tab)}
                  className={`py-3.5 capitalize transition ${
                    store.sidebarTab === tab
                      ? "border-b-2 border-white text-white"
                      : "text-[#8b92a5] hover:text-white"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {/* STUDIO TAB */}
            {store.sidebarTab === "studio" && (
              <div className="flex-1 space-y-4 overflow-y-auto p-4">
                <div className="rounded-xl border border-[#232732] bg-[#1a1d25] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <input
                      type="text"
                      value={store.episodeTitle}
                      onChange={(e) => store.setEpisodeTitle(e.target.value)}
                      className="w-full bg-transparent text-sm font-semibold text-white outline-none focus:underline"
                    />
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(true)}
                      className="text-[#8b92a5] hover:text-white"
                      title="Audio & Video Settings"
                    >
                      <Settings className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-[#8b92a5]">
                    Audio &amp; Video — (720p live • {store.quality.toUpperCase()} local)
                  </p>
                  <div className="mt-3 flex items-center justify-between border-t border-[#262a35] pt-3">
                    <span className="text-xs text-[#8b92a5]">
                      {participantList.length === 1
                        ? "Only you in studio"
                        : `You and ${participantList.length - 1} other`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setInviteOpen(true)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#2e3342] bg-[#222632] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#2c3140]"
                    >
                      <UserPlus className="h-3 w-3" />
                      Invite
                    </button>
                  </div>
                </div>

                {/* Participant Cards with Live Upload Progress Bars */}
                <div className="space-y-3">
                  {participantList.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-[#232732] bg-[#1a1d25] p-3.5"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2a2f3d] text-xs font-semibold text-white">
                          {p.name.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-sm font-medium text-white">
                              {p.name}
                            </p>
                            <span
                              className={`text-[11px] font-semibold ${
                                p.uploadPercent >= 100
                                  ? "text-emerald-400"
                                  : "text-amber-300"
                              }`}
                            >
                              {p.uploadPercent}% uploaded
                            </span>
                          </div>
                          <p className="text-[11px] text-[#8b92a5]">
                            <span className="capitalize">{p.role}</span>
                            {p.recordedBytes > 0
                              ? ` • ${formatBytes(p.recordedBytes)}`
                              : ""}
                          </p>
                        </div>
                      </div>

                      {/* Upload Progress Track */}
                      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#262a35]">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            p.uploadPercent >= 100 ? "bg-emerald-400" : "bg-amber-400"
                          }`}
                          style={{ width: `${p.uploadPercent}%` }}
                        />
                      </div>

                      {/* Segmented Audio Level + Volume Slider + Producer Remote Mute */}
                      <div className="mt-3 flex items-center gap-3">
                        <SegmentedMeter level={p.audioLevel} />
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={p.monitorVolume}
                          onChange={(e) =>
                            store.updateParticipant(p.id, {
                              monitorVolume: Number(e.target.value),
                            })
                          }
                          className="h-1 w-16 accent-white"
                          title="Monitor Volume"
                        />
                        {!p.isLocal &&
                          (config.role === "host" ||
                            config.role === "cohost" ||
                            config.role === "producer") && (
                            <button
                              type="button"
                              onClick={() => handleRemoteMute(p.id, p.name)}
                              className="flex h-6 w-6 items-center justify-center rounded-md border border-[#2e3342] text-[#9ca3b5] hover:border-red-500/50 hover:text-red-400"
                              title={`Remote Mute ${p.name}`}
                            >
                              <MicOff className="h-3 w-3" />
                            </button>
                          )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Live Lower Third Banner Controls */}
                {(config.role === "host" ||
                  config.role === "cohost" ||
                  config.role === "producer") && (
                  <div className="rounded-xl border border-[#232732] bg-[#1a1d25] p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white">
                        Lower Third Banner
                      </span>
                      <button
                        type="button"
                        onClick={handleToggleLowerThird}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                          store.lowerThird.visible
                            ? "bg-red-500 text-white"
                            : "bg-[#262b38] text-[#c5cada] hover:text-white"
                        }`}
                      >
                        {store.lowerThird.visible ? "Live" : "Show"}
                      </button>
                    </div>
                    <input
                      type="text"
                      value={store.lowerThird.title}
                      onChange={(e) => {
                        const title = e.target.value;
                        store.setLowerThird({ title });
                        if (store.lowerThird.visible) {
                          publishData({
                            type: "LOWER_THIRD",
                            lowerThird: { ...store.lowerThird, title },
                          });
                        }
                      }}
                      placeholder="Speaker Name / Topic"
                      className="mt-2.5 w-full rounded-lg border border-[#2a2e39] bg-[#0e0f12] px-2.5 py-1.5 text-xs text-white outline-none focus:border-red-500"
                    />
                    <input
                      type="text"
                      value={store.lowerThird.subtitle ?? ""}
                      onChange={(e) => {
                        const subtitle = e.target.value;
                        store.setLowerThird({ subtitle });
                        if (store.lowerThird.visible) {
                          publishData({
                            type: "LOWER_THIRD",
                            lowerThird: { ...store.lowerThird, subtitle },
                          });
                        }
                      }}
                      placeholder="Subtitle / Role"
                      className="mt-1.5 w-full rounded-lg border border-[#2a2e39] bg-[#0e0f12] px-2.5 py-1.5 text-xs text-white outline-none focus:border-red-500"
                    />
                  </div>
                )}
              </div>
            )}

            {/* MEDIA TAB */}
            {store.sidebarTab === "media" && (
              <div className="flex-1 space-y-4 overflow-y-auto p-4">
                <div className="rounded-xl border border-dashed border-[#2f3545] bg-[#181b22] p-4 text-center">
                  <Music className="mx-auto h-6 w-6 text-[#8b92a5]" />
                  <p className="mt-2 text-xs font-medium text-white">
                    Live Soundboard &amp; Video Roll-Ins
                  </p>
                  <p className="mt-1 text-[11px] text-[#8b92a5]">
                    Add intros, stingers, or B-roll clips to trigger live during the call.
                  </p>
                  <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#252a36] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#313747]">
                    Add Audio / Video Clip
                    <input
                      type="file"
                      accept="audio/*,video/*"
                      onChange={handleMediaFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  {store.mediaItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-xl border border-[#232732] bg-[#1a1d25] p-3"
                    >
                      <div className="min-w-0 flex-1 pr-2">
                        <p className="truncate text-xs font-medium text-white">
                          {item.name}
                        </p>
                        <p className="text-[10px] uppercase text-[#8b92a5]">
                          {item.kind}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const audio = new Audio(item.objectUrl);
                          audio.play().catch(() => {});
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-500/20 text-red-300 hover:bg-red-500 hover:text-white"
                        title="Play Clip"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* CHAT & MARKERS TAB */}
            {store.sidebarTab === "chat" && (
              <div className="flex flex-1 flex-col overflow-hidden">
                <div className="flex gap-1 border-b border-[#1f232e] p-2">
                  <button
                    type="button"
                    onClick={() => setChatChannel("public")}
                    className={`flex-1 rounded-lg py-1.5 text-xs font-medium ${
                      chatChannel === "public"
                        ? "bg-[#252a36] text-white"
                        : "text-[#8b92a5]"
                    }`}
                  >
                    Room Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatChannel("backstage")}
                    className={`flex-1 rounded-lg py-1.5 text-xs font-medium ${
                      chatChannel === "backstage"
                        ? "bg-amber-500/20 text-amber-200"
                        : "text-[#8b92a5]"
                    }`}
                  >
                    Backstage
                  </button>
                </div>

                <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
                  {store.markers.length > 0 && (
                    <div className="mb-3 space-y-1.5 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                        Clip Markers ({store.markers.length})
                      </p>
                      {store.markers.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between text-xs text-amber-100"
                        >
                          <span className="truncate">{m.label}</span>
                          <span className="font-mono text-[10px] text-amber-300">
                            {formatDurationMs(m.timestampMs)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {store.chatMessages
                    .filter((m) => m.channel === chatChannel)
                    .map((m) => (
                      <div
                        key={m.id}
                        className="rounded-xl border border-[#232732] bg-[#1a1d25] p-3"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-white">
                            {m.senderName}
                          </span>
                          <span className="capitalize text-[#8b92a5]">
                            {m.senderRole}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#d2d6e0]">{m.text}</p>
                      </div>
                    ))}
                </div>

                <form
                  onSubmit={handleSendChat}
                  className="flex items-center gap-2 border-t border-[#1f232e] p-3"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={
                      chatChannel === "backstage"
                        ? "Whisper to Host/Producer..."
                        : "Message everyone..."
                    }
                    className="flex-1 rounded-lg border border-[#2a2e39] bg-[#0e0f12] px-3 py-2 text-xs text-white outline-none focus:border-red-500"
                  />
                  <button
                    type="submit"
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-500 text-white hover:bg-red-600"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Audio & Video Source Settings Modal */}
      <DeviceSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        cameras={cameras}
        mics={mics}
        speakers={speakers}
        selectedCameraId={selectedCameraId}
        selectedMicId={selectedMicId}
        selectedSpeakerId={selectedSpeakerId}
        quality={store.quality}
        usingHeadphones={usingHeadphones}
        mirrorLocalVideo={mirrorLocalVideo}
        audioLevel={localParticipant?.audioLevel ?? 0}
        actualResolution={actualResolution}
        isRecording={store.isRecording}
        onSelectCamera={handleSelectCamera}
        onSelectMic={handleSelectMic}
        onSelectSpeaker={handleSelectSpeaker}
        onChangeQuality={handleChangeQuality}
        onChangeHeadphones={handleChangeHeadphones}
        onToggleMirror={() => setMirrorLocalVideo((v) => !v)}
        onRefreshDevices={refreshDevices}
      />

      {/* Stay-Online Leave Guard Modal */}
      {leaveWarningOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-[#16181d] p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">
                  Upload Still in Progress ({avgUploadPercent}%)
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[#a8afbf]">
                  {store.isRecording
                    ? "You are currently recording locally. Please stop the recording and stay online until your full-quality video reaches 100% uploaded."
                    : "Your full-quality local recording is still finishing its upload. Leaving now will pause the upload (your chunks remain safely backed up in this browser so you can resume later)."}
                </p>
              </div>
            </div>

            <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[#242834]">
              <div
                className="h-full rounded-full bg-amber-400 transition-all"
                style={{ width: `${avgUploadPercent}%` }}
              />
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={performLeave}
                className="rounded-xl border border-[#2a2e39] px-4 py-2 text-xs font-medium text-[#9ca3b5] hover:bg-[#222632] hover:text-white"
              >
                Leave Anyway
              </button>
              <button
                type="button"
                onClick={() => setLeaveWarningOpen(false)}
                className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-black hover:bg-amber-300"
              >
                Stay &amp; Finish Upload
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Invite People Modal */}
      {inviteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#2a2e39] bg-[#16181d] p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">
                Invite People to {store.episodeTitle}
              </h2>
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="text-[#8b92a5] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-[#8b92a5]">
              Guests join instantly in their browser — no account or Google sign-in
              required.
            </p>

            <div className="mt-5 space-y-2.5">
              {(
                [
                  {
                    role: "guest",
                    title: "Guest Link",
                    desc: "Joins on-camera, records full quality locally, uploads directly.",
                  },
                  {
                    role: "producer",
                    title: "Producer Link (Backstage)",
                    desc: "Off-camera control room for layouts, markers, and upload monitoring.",
                  },
                  {
                    role: "cohost",
                    title: "Co-Host Link",
                    desc: "On-camera with full recording & studio controls.",
                  },
                ] as const
              ).map((item) => (
                <div
                  key={item.role}
                  className="flex items-center justify-between rounded-xl border border-[#242834] bg-[#111318] p-3.5"
                >
                  <div className="pr-3">
                    <p className="text-xs font-semibold text-white">{item.title}</p>
                    <p className="mt-0.5 text-[11px] text-[#8b92a5]">{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyInvite(item.role)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#252a36] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#313747]"
                  >
                    {copiedRole === item.role ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
