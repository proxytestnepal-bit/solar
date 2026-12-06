import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Rocket,
  X,
} from 'lucide-react';
import { HISTORICAL_MISSIONS } from '../data/missions';
import { HistoricalMission } from '../types/astronomy';

interface MissionsModalProps {
  open: boolean;
  studiedMissionIds: string[];
  highlightedMissionId: string | null;
  onClose: () => void;
  onToggleStudied: (missionId: string) => void;
  onFlyToTarget: (mission: HistoricalMission) => void;
}

type MissionStatusFilter = 'All' | HistoricalMission['status'];

export function MissionsModal({
  open,
  studiedMissionIds,
  highlightedMissionId,
  onClose,
  onToggleStudied,
  onFlyToTarget,
}: MissionsModalProps) {
  const [statusFilter, setStatusFilter] = useState<MissionStatusFilter>('All');

  const filteredMissions = useMemo(() => {
    if (statusFilter === 'All') return HISTORICAL_MISSIONS;
    return HISTORICAL_MISSIONS.filter((m) => m.status === statusFilter);
  }, [statusFilter]);

  if (!open) return null;

  return (
    <div
      className="fixed top-14 inset-x-0 bottom-0 z-40 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Historical Space Missions Archive"
        className="w-full max-w-5xl max-h-full bg-[#0b111e] border border-slate-700/80 rounded-lg shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-50">
              Historical Space Missions Archive
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Milestone robotic and crewed voyages from 1957 to interstellar space ·{' '}
              <span className="font-mono-data text-amber-300">
                {studiedMissionIds.length}/{HISTORICAL_MISSIONS.length}
              </span>{' '}
              studied
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div
              role="group"
              aria-label="Filter missions by status"
              className="flex items-center bg-[#060911] p-0.5 rounded-md border border-slate-800"
            >
              {(['All', 'Active', 'Interstellar', 'Completed'] as MissionStatusFilter[]).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                      statusFilter === st
                        ? 'bg-amber-400 text-[#060911]'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {st}
                  </button>
                ),
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close missions archive"
              className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Missions List */}
        <div className="flex-1 overflow-y-auto obs-scroll p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredMissions.map((mission) => {
            const studied = studiedMissionIds.includes(mission.id);
            const highlighted = highlightedMissionId === mission.id;

            return (
              <article
                key={mission.id}
                className={`p-5 rounded-lg border flex flex-col justify-between gap-4 transition-colors ${
                  highlighted
                    ? 'bg-[#141f35] border-amber-400/80'
                    : 'bg-[#0f1729] border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono-data text-amber-300 font-semibold">
                        {mission.launchYear}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{mission.agency}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          mission.status === 'Active' || mission.status === 'Interstellar'
                            ? 'text-emerald-400'
                            : 'text-slate-400'
                        }
                      >
                        {mission.status}
                      </span>
                    </div>
                    <Rocket className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                  </div>

                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-50">
                      {mission.name}
                    </h3>
                    <p className="text-xs text-sky-300 mt-0.5">
                      Target: {mission.targetLabel}
                    </p>
                  </div>

                  <p className="text-sm text-slate-300 leading-relaxed">
                    {mission.summary}
                  </p>

                  {/* Key Discoveries */}
                  <div>
                    <div className="text-[11px] font-medium text-slate-400 mb-1.5">
                      Key Scientific Findings
                    </div>
                    <ul className="space-y-1 text-xs text-slate-300 leading-relaxed">
                      {mission.keyDiscoveries.map((disc, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-amber-400 font-mono-data shrink-0">
                            0{i + 1}.
                          </span>
                          <span>{disc}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Milestones */}
                  <div className="pt-2 border-t border-slate-800/80 space-y-1">
                    {mission.milestones.map((ms, i) => (
                      <div key={i} className="flex items-baseline gap-2.5 text-xs">
                        <span className="font-mono-data text-slate-400 shrink-0 w-24">
                          {ms.year}
                        </span>
                        <span className="text-slate-300">{ms.event}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => onFlyToTarget(mission)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#060911] bg-amber-400 hover:bg-amber-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Fly to Target in 3D</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleStudied(mission.id)}
                    aria-pressed={studied}
                    className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                      studied
                        ? 'bg-emerald-950/60 border-emerald-600/70 text-emerald-300'
                        : 'bg-[#152038] border-slate-700 text-slate-300 hover:text-slate-100'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{studied ? 'Studied' : 'Mark Studied'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
