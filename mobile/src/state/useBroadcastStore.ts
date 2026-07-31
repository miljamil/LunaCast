import { create } from 'zustand';
import type { BroadcastConfig, BroadcastPhase } from '../types';

interface BroadcastState {
  phase: BroadcastPhase;
  errorMessage: string | null;
  config: BroadcastConfig;
  setConfig: (patch: Partial<BroadcastConfig>) => void;
  setPhase: (p: BroadcastPhase) => void;
  setError: (msg: string | null) => void;
}

const DEFAULT_CONFIG: BroadcastConfig = {
  rtmpsUrl: 'rtmps://live-api-s.facebook.com:443/rtmp/',
  streamKey: '',
  relayUrl: 'wss://relay.your-domain.com/ingest',
  relayToken: '',
};

export const useBroadcastStore = create<BroadcastState>((set) => ({
  phase: 'idle',
  errorMessage: null,
  config: DEFAULT_CONFIG,
  setConfig: (patch) =>
    set((s) => ({ config: { ...s.config, ...patch } })),
  setPhase: (phase) =>
    set((s) => ({
      phase,
      errorMessage: phase === 'error' ? s.errorMessage : null,
    })),
  setError: (msg) => set({ phase: msg ? 'error' : 'idle', errorMessage: msg }),
}));
