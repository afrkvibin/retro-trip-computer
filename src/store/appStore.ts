import { create } from 'zustand';
import { TripCalculator, type Frame, type TripState } from '../trip/tripCalculator';
import type { ConnectionState } from '../obd/obdManager';
import { assembleSummary } from '../insights/assembler';
import { fetchInsights as requestInsights } from '../insights/llmClient';
import { emptyDriveProfile, noteFrame, type DriveProfile } from '../insights/offlineEngine';

export type AppMode = 'demo' | 'live';
export type Theme = 'green' | 'amber';
export type Units = 'metric' | 'imperial';
export type InsightsStatus = 'idle' | 'loading' | 'done' | 'error';

export interface InsightsSlice {
  status: InsightsStatus;
  tips: string[];
  error: string;
}

export interface AppState {
  mode: AppMode;
  connectionState: ConnectionState;
  currentFrame: Frame | null;
  tripState: TripState;
  message: string;
  theme: Theme;
  units: Units;
  insights: InsightsSlice;
  driveProfile: DriveProfile;
}

export interface AppActions {
  setMode(mode: AppMode): void;
  setConnectionState(cs: ConnectionState): void;
  processFrame(frame: Frame): void;
  resetTrip(): void;
  setMessage(msg: string): void;
  setTheme(theme: Theme): void;
  setUnits(units: Units): void;
  fetchInsights(): Promise<void>;
}

export const DEMO_MESSAGE = 'DEMO MODE - SAMPLE DRIVE PLAYING';
export const RESET_MESSAGE = 'TRIP RESET - COUNTERS CLEARED';

const calculator = new TripCalculator();

function blankInsights(): InsightsSlice {
  return { status: 'idle', tips: [], error: '' };
}

function snapshot(): Pick<AppState, 'tripState'> {
  return { tripState: calculator.getState() };
}

export const useAppStore = create<AppState & AppActions>((set, get) => ({
  mode: 'demo',
  connectionState: 'disconnected',
  currentFrame: null,
  tripState: calculator.getState(),
  message: DEMO_MESSAGE,
  theme: 'green',
  units: 'metric',
  insights: blankInsights(),
  driveProfile: emptyDriveProfile(),

  setMode: (mode) => set({ mode }),

  setConnectionState: (connectionState) => set({ connectionState }),

  processFrame: (frame) => {
    const tripState = calculator.processFrame(frame);
    const driveProfile = noteFrame(get().driveProfile, frame);
    set({ currentFrame: frame, tripState, driveProfile });
  },

  resetTrip: () => {
    calculator.reset();
    set({ ...snapshot(), driveProfile: emptyDriveProfile(), message: RESET_MESSAGE });
  },

  setMessage: (message) => set({ message }),

  setTheme: (theme) => set({ theme }),

  setUnits: (units) => set({ units }),

  fetchInsights: async () => {
    if (!import.meta.env.VITE_LLM_API_KEY) {
      set({
        insights: {
          status: 'error',
          tips: [],
          error: 'Add a VITE_LLM_API_KEY to enable insights',
        },
      });
      return;
    }

    set({ insights: { status: 'loading', tips: [], error: '' } });
    const summary = assembleSummary(get().tripState);
    const result = await requestInsights(summary);
    if (result.ok) {
      set({ insights: { status: 'done', tips: result.tips, error: '' } });
    } else {
      set({ insights: { status: 'error', tips: [], error: result.error } });
    }
  },
}));

/** Restore the module-level calculator and store. Used by tests. */
export function resetAppStore(): void {
  calculator.reset();
  useAppStore.setState({
    mode: 'demo',
    connectionState: 'disconnected',
    currentFrame: null,
    tripState: calculator.getState(),
    message: DEMO_MESSAGE,
    theme: 'green',
    units: 'metric',
    insights: blankInsights(),
    driveProfile: emptyDriveProfile(),
  });
}
