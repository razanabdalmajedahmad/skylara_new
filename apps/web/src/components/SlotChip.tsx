'use client';

import { Slot } from '@/hooks/useManifest';

interface SlotChipProps {
  slot: Slot | any;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent, slot: any) => void;
  onClick?: (slot: any) => void;
}

/**
 * SlotChip — tolerant of two incoming shapes:
 *   1. Normalized: slot.jumper = { name, weight, email } + slot.type
 *   2. API list shape: slot.userId + slot.userName + slot.weight + slot.slotType
 *
 * Previously only (1) was handled — any slot fetched via GET /loads?... rendered
 * as "Empty" because the API returns (2). This is why filled slots were showing
 * an empty-dashed card + stray hover actions.
 */
export function SlotChip({ slot, draggable = false, onDragStart, onClick }: SlotChipProps) {
  const slotType: string = slot.type ?? slot.slotType ?? 'REGULAR';
  const typeColors: Record<string, string> = {
    REGULAR: 'bg-blue-500 text-white',
    FUN: 'bg-blue-500 text-white',
    TANDEM: 'bg-purple-500 text-white',
    COACH: 'bg-green-500 text-white',
    CAMERA: 'bg-red-500 text-white',
    AFF_STUDENT: 'bg-amber-500 text-white',
    MANIFEST: 'bg-gray-500 text-white',
  };

  // Normalize jumper info from either shape.
  const jumperName: string | null =
    slot?.jumper?.name ??
    slot?.userName ??
    (slot?.user ? `${slot.user.firstName ?? ''} ${slot.user.lastName ?? ''}`.trim() : null);
  const jumperWeight: number | null = slot?.jumper?.weight ?? slot?.weight ?? null;
  const hasJumper = Boolean(slot?.userId || slot?.jumper);

  if (!hasJumper || !jumperName) {
    return (
      <div className="bg-gray-50 dark:bg-slate-800/50 border-2 border-dashed border-gray-300 dark:border-slate-600 rounded-lg p-3 text-center text-gray-400 dark:text-gray-500 text-xs font-medium min-h-[72px] flex items-center justify-center">
        Empty slot
      </div>
    );
  }

  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart ? (e) => onDragStart(e, slot) : undefined}
      onClick={() => onClick?.(slot)}
      className={`${typeColors[slotType] ?? 'bg-blue-500 text-white'} rounded-lg p-3 cursor-pointer hover:opacity-90 transition-opacity ${
        draggable ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
    >
      <p className="font-semibold text-sm truncate">{jumperName}</p>
      <p className="text-xs opacity-90">{slotType}</p>
      {jumperWeight != null && (
        <p className="text-xs opacity-75">{jumperWeight} kg</p>
      )}
    </div>
  );
}
