'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, apiPut, apiDelete } from '@/lib/api';

export type LoadStatus =
  | 'OPEN' | 'FILLING' | 'LOCKED'
  | 'THIRTY_MIN' | 'TWENTY_MIN' | 'TEN_MIN'
  | 'BOARDING' | 'AIRBORNE' | 'LANDED'
  | 'COMPLETE' | 'CANCELLED';

export interface CGCheckResult {
  id: string;
  loadId: string;
  result: 'PASS' | 'FAIL' | 'MARGINAL';
  totalWeight: number;
  weightMargin: number;
  cgPosition: number;
  forwardLimit: number;
  aftLimit: number;
  fuelWeight?: number;
  checkedAt: string;
  checkedBy?: string;
}

export interface Load {
  id: string;
  aircraftId: string;
  aircraftReg: string;
  status: LoadStatus;
  callTime: string;
  exitAltitude: number;
  slots: Slot[];
  manifest: Manifest[];
  currentSlots: number;
  totalSlots: number;
  cg: {
    position: number;
    min: number;
    max: number;
  };
  cgChecks?: CGCheckResult[];
  createdAt: string;
  updatedAt: string;
}

export interface Slot {
  id: string;
  loadId: string;
  position: number;
  type: 'REGULAR' | 'TANDEM' | 'COACH' | 'CAMERA' | 'MANIFEST';
  jumper?: {
    id: string;
    name: string;
    email: string;
    weight: number;
  };
}

export interface Manifest {
  id: string;
  loadId: string;
  slotId: string;
  jumperId: string;
  boardNumber: number;
  status: string;
}

export const useLoads = () => {
  return useQuery({
    queryKey: ['loads', 'active'],
    queryFn: () => apiGet<Load[]>('/loads?status=OPEN,FILLING,LOCKED,BOARDING,AIRBORNE'),
    refetchInterval: 5000, // Refetch every 5 seconds, WebSocket will push updates
  });
};

export const useLoad = (loadId: string) => {
  return useQuery({
    queryKey: ['loads', loadId],
    queryFn: () => apiGet<Load>(`/loads/${loadId}`),
    enabled: !!loadId,
    // Match useLoads cadence so the detail view stays live when the user
    // lingers (complements mutation-driven invalidateQueries elsewhere).
    refetchInterval: 5000,
    refetchOnWindowFocus: true,
    refetchOnMount: 'always',
  });
};

export const useCreateLoad = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: any) => apiPost<Load>('/loads', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads'] });
    },
  });
};

export const useUpdateLoad = (loadId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: any) => apiPut<Load>(`/loads/${loadId}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads', loadId] });
      queryClient.invalidateQueries({ queryKey: ['loads'] });
    },
  });
};

export const useAddJumperToSlot = (loadId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: {
      userId: string;
      weight?: number;
      slotType?: string;
      position?: number;
    }) =>
      apiPost(`/loads/${loadId}/slots`, {
        userId: data.userId,
        weight: data.weight ?? 180,
        slotType: data.slotType ?? 'FUN',
        ...(data.position != null ? { position: data.position } : {}),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads', loadId] });
      queryClient.invalidateQueries({ queryKey: ['loads'] });
    },
  });
};

export const useRemoveJumperFromSlot = (loadId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (slotId: string) =>
      apiDelete(`/loads/${loadId}/slots/${slotId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads', loadId] });
      queryClient.invalidateQueries({ queryKey: ['loads'] });
    },
  });
};

export const useUpdateLoadStatus = (loadId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (status: string) =>
      apiPut<Load>(`/loads/${loadId}/status`, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads', loadId] });
      queryClient.invalidateQueries({ queryKey: ['loads'] });
    },
  });
};

export interface TransitionPayload {
  toStatus: string;
  overrideGate?: string;
  overrideReason?: string;
}

export const useTransitionLoad = (loadId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: TransitionPayload) =>
      apiPost<Load>(`/loads/${loadId}/transition`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads', loadId] });
      queryClient.invalidateQueries({ queryKey: ['loads'] });
    },
  });
};

export const useRunCGCheck = (loadId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload?: { fuelWeight?: number }) =>
      apiPost<CGCheckResult>(`/loads/${loadId}/cg-check`, payload || {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads', loadId] });
    },
  });
};

export interface ExitOrderGroup {
  group: number;
  label: string;
  slots: Array<{
    slotId: string;
    position: number;
    jumperName: string;
    weight: number;
  }>;
}

export interface ExitOrderResult {
  groups: ExitOrderGroup[];
  totalSlots: number;
}

export const useExitOrder = (loadId: string, enabled: boolean) => {
  return useQuery({
    queryKey: ['loads', loadId, 'exit-order'],
    queryFn: () => apiGet<ExitOrderResult>(`/loads/${loadId}/exit-order`),
    enabled,
  });
};

// ---------------------------------------------------------------------------
// Load Notes
// ---------------------------------------------------------------------------

export interface LoadNote {
  id: number;
  loadId: number;
  userId: number;
  userName: string | null;
  content: string;
  createdAt: string;
}

interface LoadNotesResponse {
  success: boolean;
  data: LoadNote[];
}

interface CreateNoteResponse {
  success: boolean;
  data: LoadNote;
}

// ══════════════════════════════════════════════════════════════════
// Phase A4 (2026-04-15): Quick-action hooks — hold / release / delay
// / close / reopen / change-pilot. Each wraps the matching backend
// route and invalidates the relevant query keys on success so the
// live dashboard reflects the change immediately (augmented by the
// WebSocket broadcast path already wired in Phase A2).
// ══════════════════════════════════════════════════════════════════

export type LoadHoldReasonCode =
  | 'WEATHER_HOLD'
  | 'ATC_HOLD'
  | 'AIRCRAFT_ISSUE'
  | 'PILOT_UNAVAILABLE'
  | 'REFUEL_DELAY'
  | 'JUMPER_MISSING'
  | 'GEAR_CHECK_ISSUE'
  | 'SAFETY_REVIEW'
  | 'RUNWAY_LANDING_AREA_ISSUE'
  | 'OTHER';

export interface LoadHold {
  id: number;
  loadId: number;
  reasonCode: LoadHoldReasonCode;
  reasonDetail?: string | null;
  expectedMinutes?: number | null;
  createdByUserId: number;
  createdAt: string;
  releasedByUserId?: number | null;
  releasedAt?: string | null;
}

export const HOLD_REASON_LABELS: Record<LoadHoldReasonCode, string> = {
  WEATHER_HOLD: 'Weather hold',
  ATC_HOLD: 'ATC hold',
  AIRCRAFT_ISSUE: 'Aircraft issue',
  PILOT_UNAVAILABLE: 'Pilot unavailable',
  REFUEL_DELAY: 'Refuel delay',
  JUMPER_MISSING: 'Jumper missing',
  GEAR_CHECK_ISSUE: 'Gear check issue',
  SAFETY_REVIEW: 'Safety review',
  RUNWAY_LANDING_AREA_ISSUE: 'Runway / landing area issue',
  OTHER: 'Other',
};

export const useHoldLoad = (loadId: number | string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      reasonCode: LoadHoldReasonCode;
      reasonDetail?: string;
      expectedMinutes?: number;
    }) => apiPost<{ success: boolean; data: LoadHold }>(`/loads/${loadId}/holds`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads'] });
      queryClient.invalidateQueries({ queryKey: ['loads', String(loadId)] });
    },
  });
};

export const useReleaseHold = (loadId: number | string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (holdId: number) =>
      apiPut<{ success: boolean; data: LoadHold }>(`/loads/${loadId}/holds/${holdId}/release`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads'] });
      queryClient.invalidateQueries({ queryKey: ['loads', String(loadId)] });
    },
  });
};

export const useDelayLoad = (loadId: number | string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { minutes: number; reason?: string }) =>
      apiPost(`/loads/${loadId}/delay`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads'] });
      queryClient.invalidateQueries({ queryKey: ['loads', String(loadId)] });
    },
  });
};

export const useCloseLoad = (loadId: number | string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiPost(`/loads/${loadId}/close`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads'] });
      queryClient.invalidateQueries({ queryKey: ['loads', String(loadId)] });
    },
  });
};

export const useReopenLoad = (loadId: number | string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiPost(`/loads/${loadId}/reopen`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads'] });
      queryClient.invalidateQueries({ queryKey: ['loads', String(loadId)] });
    },
  });
};

// Phase T2.1: move a jumper slot to another load. Invalidates both
// the source and destination so both cards reflect the change
// immediately (in addition to the WS broadcast that hits every
// other tab on the same DZ).
export const useMoveSlot = (fromLoadId: number | string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { slotId: number | string; targetLoadId: number }) =>
      apiPost(`/loads/${fromLoadId}/slots/${payload.slotId}/move`, {
        targetLoadId: payload.targetLoadId,
      }),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['loads'] });
      queryClient.invalidateQueries({ queryKey: ['loads', String(fromLoadId)] });
      queryClient.invalidateQueries({ queryKey: ['loads', String(vars.targetLoadId)] });
    },
  });
};

export const useChangePilot = (loadId: number | string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { pilotId?: number; secondPilotId?: number | null }) =>
      apiPost(`/loads/${loadId}/change-pilot`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads'] });
      queryClient.invalidateQueries({ queryKey: ['loads', String(loadId)] });
    },
  });
};

// ── Load Notes ─────────────────────────────────────────────────────

export const useLoadNotes = (loadId: string) => {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['loads', loadId, 'notes'],
    queryFn: async () => {
      const res = await apiGet<LoadNotesResponse>(`/loads/${loadId}/notes`);
      return res.data;
    },
    enabled: !!loadId,
  });

  const createNote = useMutation({
    mutationFn: (payload: { content: string }) =>
      apiPost<CreateNoteResponse>(`/loads/${loadId}/notes`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads', loadId, 'notes'] });
    },
  });

  const deleteNote = useMutation({
    mutationFn: (noteId: number) =>
      apiDelete(`/loads/${loadId}/notes/${noteId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loads', loadId, 'notes'] });
    },
  });

  return { ...query, createNote, deleteNote };
};
