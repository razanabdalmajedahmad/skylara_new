'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loader2, Printer, Lock, AlertCircle } from 'lucide-react';
import { apiGet, apiPost } from '@/lib/api';

type ReadinessState =
  | 'DRAFT'
  | 'NEEDS_RECONCILIATION'
  | 'MANIFEST_READY'
  | 'NOT_FINAL_FOR_PILOT_SIGN_OFF'
  | 'FINAL_FROZEN';

interface ColumnSetting {
  columnKey: string;
  visibleOnPrint: boolean;
  printOrder: number;
  widthPreset: 'NARROW' | 'NORMAL' | 'WIDE';
}

interface PrintProfile {
  id: string;
  name: string;
  paperSize: 'A4' | 'A3' | 'LETTER' | 'LEGAL';
  orientation: 'PORTRAIT' | 'LANDSCAPE';
  fontSizePt: number;
  rowSpacingPt: number;
  colorMode: 'FULL_COLOR' | 'GRAYSCALE' | 'BLACK_ONLY';
  includeLogo: boolean;
  includeTimestamp: boolean;
  includeLoadMetadata: boolean;
  columnSettings: ColumnSetting[];
}

interface SnapshotResponse {
  data: {
    id: number;
    loadId: number;
    dropzoneId: number;
    versionNumber: number;
    isFrozen: boolean;
    generatedAt: string;
    frozenAt: string | null;
    supersededBySnapshotId: number | null;
    printReadinessAtGen: ReadinessState;
    manifestJsonSnapshot: any;
    loadWeightSummaryJson: any;
    warningsJson: any;
    printProfile: PrintProfile | null;
  };
}

const COLUMN_LABELS: Record<string, string> = {
  EXIT_ORDER: '#',
  JUMP_TYPE: 'Jump',
  GROUP_NAMES: 'Group',
  CANOPY_SIZE: 'Canopy',
  LICENSE_LEVEL: 'License',
  RIG_NUMBER: 'Rig',
  BODY_WEIGHT: 'Body kg',
  EXIT_WEIGHT: 'Exit kg',
  NOTES: 'Notes',
  WARNINGS: '⚠',
};

const WIDTH_STYLE: Record<string, string> = {
  NARROW: 'w-16',
  NORMAL: 'w-28',
  WIDE: 'w-40',
};

export default function ManifestPrintViewPage() {
  const { snapshotId } = useParams<{ snapshotId: string }>();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<SnapshotResponse['data'] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [freezing, setFreezing] = useState(false);

  const loadSnapshot = async () => {
    try {
      setLoading(true);
      const res = await apiGet<SnapshotResponse>(`/print-snapshots/${snapshotId}`);
      setData(res.data);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load snapshot');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (snapshotId) loadSnapshot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshotId]);

  const handleFreeze = async () => {
    if (!data || data.isFrozen) return;
    setFreezing(true);
    try {
      await apiPost(`/loads/${data.loadId}/print-snapshots/${data.versionNumber}/freeze`, {});
      await loadSnapshot();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to freeze');
    } finally {
      setFreezing(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-800 max-w-md">
          <div className="flex items-center gap-2 mb-2">
            <AlertCircle className="w-4 h-4" />
            <p className="font-semibold">Unable to load snapshot</p>
          </div>
          <p className="text-sm">{error ?? 'Not found.'}</p>
        </div>
      </div>
    );
  }

  const m = data.manifestJsonSnapshot ?? {};
  const weight = data.loadWeightSummaryJson ?? {};
  const warnings: string[] = Array.isArray(data.warningsJson) ? data.warningsJson : [];
  const profile = data.printProfile;
  const visibleCols = (profile?.columnSettings ?? [])
    .filter((c) => c.visibleOnPrint)
    .sort((a, b) => a.printOrder - b.printOrder);
  const slots: any[] = Array.isArray(m?.slots) ? m.slots : [];

  const pilotsLine = [m?.pilot, m?.secondPilot]
    .filter(Boolean)
    .map((p: any) => `${p.firstName} ${p.lastName}`)
    .join(' / ');

  const orientation = profile?.orientation ?? 'PORTRAIT';
  const paperSize = profile?.paperSize ?? 'A4';
  const fontPt = profile?.fontSizePt ?? 10;
  const isBlackOnly = profile?.colorMode === 'BLACK_ONLY';

  return (
    <div className="min-h-screen bg-gray-100">
      <style jsx global>{`
        @page {
          size: ${paperSize} ${orientation === 'LANDSCAPE' ? 'landscape' : 'portrait'};
          margin: 12mm;
        }
        @media print {
          .no-print {
            display: none !important;
          }
          body {
            background: white !important;
          }
        }
      `}</style>

      {/* Print controls bar (hidden at print time) */}
      <div className="no-print sticky top-0 z-10 flex items-center justify-between gap-2 bg-white border-b border-gray-200 px-4 py-2 shadow-sm">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold">Snapshot v{data.versionNumber}</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              data.isFrozen ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
            }`}
          >
            {data.isFrozen ? 'FROZEN' : 'DRAFT'}
          </span>
          {data.supersededBySnapshotId && (
            <span className="px-2 py-0.5 rounded-full bg-gray-200 text-gray-700 text-[10px]">
              superseded
            </span>
          )}
          <span className="text-gray-500">state: {data.printReadinessAtGen}</span>
          <span className="text-gray-500">profile: {profile?.name ?? '—'}</span>
        </div>
        <div className="flex items-center gap-2">
          {!data.isFrozen && (
            <button
              onClick={handleFreeze}
              disabled={freezing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              <Lock className="w-3.5 h-3.5" /> {freezing ? 'Freezing…' : 'Freeze final'}
            </button>
          )}
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>

      {/* Paper */}
      <div
        className={`mx-auto bg-white shadow-md my-4 ${
          isBlackOnly ? 'text-black' : 'text-gray-900'
        }`}
        style={{
          width: orientation === 'LANDSCAPE' ? '297mm' : '210mm',
          minHeight: orientation === 'LANDSCAPE' ? '210mm' : '297mm',
          padding: '12mm',
          fontSize: `${fontPt}pt`,
          lineHeight: 1.3,
        }}
      >
        {/* Metadata block */}
        {(profile?.includeLoadMetadata ?? true) && (
          <header className="border-b-2 border-black pb-2 mb-3">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="text-xl font-extrabold uppercase tracking-wide">
                  Load Manifest {m?.id ? `· #${m.id}` : ''}
                </h1>
                <p className="text-xs text-gray-700">
                  Aircraft: {m?.aircraft?.registration ?? '—'} ({m?.aircraft?.type ?? m?.aircraft?.model ?? '—'})
                  {m?.aircraft?.maxCapacity ? ` · Cap ${m.aircraft.maxCapacity}` : ''}
                </p>
                <p className="text-xs text-gray-700">
                  Pilot{m?.secondPilot ? 's' : ''}: {pilotsLine || '—'}
                </p>
                {m?.scheduledAt && (
                  <p className="text-xs text-gray-700">
                    Scheduled: {new Date(m.scheduledAt).toLocaleString()}
                  </p>
                )}
              </div>
              <div className="text-right text-[10px] text-gray-600">
                {profile?.includeTimestamp !== false && (
                  <>
                    <p>Generated {new Date(data.generatedAt).toLocaleString()}</p>
                    {data.frozenAt && <p>Frozen {new Date(data.frozenAt).toLocaleString()}</p>}
                  </>
                )}
                <p>Snapshot v{data.versionNumber} · {data.isFrozen ? 'FROZEN' : 'DRAFT'}</p>
                <p>Profile: {profile?.name ?? 'default'}</p>
                <p>State: {data.printReadinessAtGen}</p>
              </div>
            </div>
          </header>
        )}

        {/* Main manifest table */}
        <section className="mb-3">
          <h2 className="text-sm font-bold mb-1">Exit order</h2>
          {slots.length === 0 ? (
            <p className="text-xs italic text-gray-500">No manifested slots.</p>
          ) : (
            <table className="w-full border-collapse" style={{ fontSize: `${fontPt}pt` }}>
              <thead>
                <tr className="border-b border-black">
                  {visibleCols.length === 0 ? (
                    <>
                      <th className="text-left font-bold">#</th>
                      <th className="text-left font-bold">Jumper</th>
                      <th className="text-left font-bold">Jump</th>
                      <th className="text-right font-bold">Exit kg</th>
                    </>
                  ) : (
                    <>
                      <th className="text-left font-bold">Jumper</th>
                      {visibleCols.map((c) => (
                        <th
                          key={c.columnKey}
                          className={`text-left font-bold ${WIDTH_STYLE[c.widthPreset] ?? ''}`}
                        >
                          {COLUMN_LABELS[c.columnKey] ?? c.columnKey}
                        </th>
                      ))}
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {slots.map((s: any, idx: number) => (
                  <tr
                    key={s.id}
                    className="border-b border-gray-300"
                    style={{ paddingTop: `${(profile?.rowSpacingPt ?? 2)}pt` }}
                  >
                    {visibleCols.length === 0 ? (
                      <>
                        <td>{s.exitOrder ?? idx + 1}</td>
                        <td>
                          {s.user ? `${s.user.firstName} ${s.user.lastName}` : 'Unassigned'}
                        </td>
                        <td>{s.jumpType ?? '—'}</td>
                        <td className="text-right">{s.weight ?? '—'}</td>
                      </>
                    ) : (
                      <>
                        <td>{s.user ? `${s.user.firstName} ${s.user.lastName}` : 'Unassigned'}</td>
                        {visibleCols.map((c) => (
                          <td key={c.columnKey}>{renderCell(c.columnKey, s)}</td>
                        ))}
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Load weight summary */}
        <section className="mb-3 border-t border-gray-400 pt-2">
          <h2 className="text-sm font-bold mb-1">Load weight</h2>
          <div className="grid grid-cols-3 gap-x-4 gap-y-0.5 text-xs">
            <Row label="Manifested" value={String(slots.length)} />
            <Row label="Equipment / skydiver" value={`${weight?.equipmentWeightKgPerSkydiver ?? 12} kg`} />
            <Row label="Pilot 1" value={weight?.pilot1WeightKg != null ? `${weight.pilot1WeightKg} kg` : 'Missing'} />
            <Row label="Pilot 2" value={weight?.pilot2WeightKg != null ? `${weight.pilot2WeightKg} kg` : m?.secondPilot ? 'Missing' : 'n/a'} />
            <Row label="Total pilot weight" value={weight?.totalPilotWeightKg != null ? `${weight.totalPilotWeightKg} kg` : '—'} />
            <Row label="Total load" value={weight?.totalLoadWeightKg != null ? `${weight.totalLoadWeightKg} kg` : '—'} />
          </div>
          {Array.isArray(weight?.missingFields) && weight.missingFields.length > 0 && (
            <p className="text-[10px] text-amber-700 mt-1">
              Missing: {weight.missingFields.join(', ')}
            </p>
          )}
        </section>

        {/* Warnings block */}
        {warnings.length > 0 && (
          <section className="mb-3 border-t border-gray-400 pt-2">
            <h2 className="text-sm font-bold mb-1">Warnings</h2>
            <ul className="list-disc pl-4 text-xs">
              {warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </section>
        )}

        {/* Safety logic footer */}
        <footer className="text-[9px] text-gray-600 border-t border-gray-300 pt-2 mt-3">
          <p>
            Safety notes: Exit order is determined by the SkyLara engine.
            Pilot-in-command retains final authority. This sheet is the
            {' '}{data.isFrozen ? 'FROZEN' : 'DRAFT'} version at{' '}
            {new Date(data.generatedAt).toLocaleString()}.
          </p>
        </footer>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-gray-600">{label}:</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}

function renderCell(columnKey: string, slot: any): string {
  switch (columnKey) {
    case 'EXIT_ORDER':
      return slot.exitOrder != null
        ? `${slot.exitGroup ?? '-'}.${slot.exitOrder}`
        : String(slot.position ?? '');
    case 'JUMP_TYPE':
      return slot.jumpType ?? '—';
    case 'GROUP_NAMES':
      return slot.exitGroup != null ? `G${slot.exitGroup}` : '—';
    case 'CANOPY_SIZE':
      return '—';
    case 'LICENSE_LEVEL':
      return slot.user?.athlete?.licenseLevel ?? slot.user?.licenseLevel ?? '—';
    case 'RIG_NUMBER':
      return slot.rigId != null ? String(slot.rigId) : '—';
    case 'BODY_WEIGHT':
      return slot.bodyWeightKg != null ? String(slot.bodyWeightKg) : '—';
    case 'EXIT_WEIGHT':
      return slot.weight != null ? String(slot.weight) : '—';
    case 'NOTES':
      return '';
    case 'WARNINGS':
      return '';
    default:
      return '';
  }
}
