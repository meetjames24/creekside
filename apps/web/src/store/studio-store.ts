"use client";

import { create } from "zustand";
import type {
  ClipMarker,
  LowerThird,
  ParticipantRole,
  StageLayoutMode,
  StudioChatMessage,
  VideoQualityPreset,
} from "@studio/shared";

export interface StudioParticipantState {
  id: string;
  name: string;
  role: ParticipantRole;
  isLocal: boolean;
  isMuted: boolean;
  isCamOff: boolean;
  audioLevel: number; // 0..1
  monitorVolume: number; // 0..1
  uploadPercent: number; // 0..100
  recordedBytes: number;
  isRecordingLocal: boolean;
  localResolution: string;
}

export interface MediaBoardItem {
  id: string;
  name: string;
  kind: "audio" | "video";
  objectUrl: string;
  isPlaying: boolean;
}

interface StudioStore {
  episodeTitle: string;
  quality: VideoQualityPreset;
  layout: StageLayoutMode;
  sidebarTab: "studio" | "media" | "chat";
  sidebarOpen: boolean;
  lowerThird: LowerThird;

  isRecording: boolean;
  countdownSeconds: number | null;
  recordingStartedAt: number | null;
  activeTakeId: string | null;
  lastCompletedTakeId: string | null;

  participants: Record<string, StudioParticipantState>;
  markers: ClipMarker[];
  chatMessages: StudioChatMessage[];
  mediaItems: MediaBoardItem[];

  setEpisodeTitle: (title: string) => void;
  setQuality: (quality: VideoQualityPreset) => void;
  setLayout: (layout: StageLayoutMode) => void;
  setSidebarTab: (tab: "studio" | "media" | "chat") => void;
  setSidebarOpen: (open: boolean) => void;
  setLowerThird: (lt: Partial<LowerThird>) => void;

  setCountdown: (seconds: number | null) => void;
  startRecordingState: (takeId: string, startedAt: number) => void;
  stopRecordingState: () => void;

  upsertParticipant: (participant: StudioParticipantState) => void;
  updateParticipant: (id: string, patch: Partial<StudioParticipantState>) => void;
  removeParticipant: (id: string) => void;

  addMarker: (marker: ClipMarker) => void;
  addChatMessage: (message: StudioChatMessage) => void;
  addMediaItem: (item: MediaBoardItem) => void;
  toggleMediaPlaying: (id: string, playing: boolean) => void;
  removeMediaItem: (id: string) => void;
}

export const useStudioStore = create<StudioStore>((set) => ({
  episodeTitle: "Episode no.25",
  quality: "4k_30",
  layout: "grid",
  sidebarTab: "studio",
  sidebarOpen: true,
  lowerThird: {
    visible: false,
    title: "Welcome to the Show",
    subtitle: "Recorded locally in 4K + 48 kHz WAV",
    accentColor: "#ef4444",
  },

  isRecording: false,
  countdownSeconds: null,
  recordingStartedAt: null,
  activeTakeId: null,
  lastCompletedTakeId: null,

  participants: {},
  markers: [],
  chatMessages: [],
  mediaItems: [],

  setEpisodeTitle: (episodeTitle) => set({ episodeTitle }),
  setQuality: (quality) => set({ quality }),
  setLayout: (layout) => set({ layout }),
  setSidebarTab: (sidebarTab) => set({ sidebarTab }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setLowerThird: (patch) =>
    set((state) => ({ lowerThird: { ...state.lowerThird, ...patch } })),

  setCountdown: (countdownSeconds) => set({ countdownSeconds }),
  startRecordingState: (activeTakeId, recordingStartedAt) =>
    set({
      isRecording: true,
      countdownSeconds: null,
      activeTakeId,
      recordingStartedAt,
    }),
  stopRecordingState: () =>
    set((state) => ({
      isRecording: false,
      countdownSeconds: null,
      recordingStartedAt: null,
      lastCompletedTakeId: state.activeTakeId ?? state.lastCompletedTakeId,
      activeTakeId: null,
    })),

  upsertParticipant: (participant) =>
    set((state) => ({
      participants: {
        ...state.participants,
        [participant.id]: participant,
      },
    })),

  updateParticipant: (id, patch) =>
    set((state) => {
      const existing = state.participants[id];
      if (!existing) return state;
      return {
        participants: {
          ...state.participants,
          [id]: { ...existing, ...patch },
        },
      };
    }),

  removeParticipant: (id) =>
    set((state) => {
      const next = { ...state.participants };
      delete next[id];
      return { participants: next };
    }),

  addMarker: (marker) =>
    set((state) => ({ markers: [...state.markers, marker] })),

  addChatMessage: (message) =>
    set((state) => ({ chatMessages: [...state.chatMessages, message] })),

  addMediaItem: (item) =>
    set((state) => ({ mediaItems: [...state.mediaItems, item] })),

  toggleMediaPlaying: (id, isPlaying) =>
    set((state) => ({
      mediaItems: state.mediaItems.map((m) =>
        m.id === id ? { ...m, isPlaying } : m
      ),
    })),

  removeMediaItem: (id) =>
    set((state) => ({
      mediaItems: state.mediaItems.filter((m) => m.id !== id),
    })),
}));
