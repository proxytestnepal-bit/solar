import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Film,
  Info,
  Layers,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import { STAR_SYSTEMS } from '../data/starSystems';
import { SceneDisplayOptions } from '../engine/SolarSystemScene';
import {
  CameraPace,
  CelestialBody,
  DetailOverrideMap,
  SceneDetailMode,
} from '../types/astronomy';
import { resolveBodyDetailLevels } from '../utils/astronomy';

interface BottomControlDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeSystemId: string;
  onSelectSystem: (systemId: string) => void;
  paused: boolean;
  onTogglePause: () => void;
  simSpeed: number;
  onChangeSimSpeed: (speed: number) => void;
  epochLabel: string;
  cameraPace: CameraPace;
  onChangeCameraPace: (pace: CameraPace) => void;
  displayOptions: SceneDisplayOptions;
  onChangeDisplayOptions: (next: SceneDisplayOptions) => void;
  detailMode: SceneDetailMode;
  detailOverrides: DetailOverrideMap;
  onChangeDetailMode: (mode: SceneDetailMode) => void;
  onToggleBodyDetail: (bodyId: string, nextLevel: 'full' | 'basic') => void;
  onClearDetailOverrides: () => void;
  systemBodies: CelestialBody[];
  primaryStarId: string;
  focusedBodyId: string | null;
  onSelectBody: (bodyId: string) => void;
  onResetOverview: () => void;
  selectedBodyName: string | null;
  factSheetOpen: boolean;
  onToggleFactSheet: () => void;
  onOpenVideoStudio: () => void;
  isRecording: boolean;
}

const SPEED_OPTIONS = [
  { label: '0.2x', value: 0.2 },
  { label: '1x', value: 1 },
  { label: '4x', value: 4 },
  { label: '12x', value: 12 },
];

const PACE_OPTIONS: { id: CameraPace; label: string }[] = [
  { id: 'slow', label: 'Slow' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'quick', label: 'Quick' },
];

const DETAIL_MODE_OPTIONS: {
  id: SceneDetailMode;
  label: string;
  description: string;
}[] = [
  {
    id: 'relevant',
    label: 'Relevant',
    description:
      'Full detail on the active planet, its moons, and immediate orbital neighbors; distant planets use lightweight path markers.',
  },
  {
    id: 'focus',
    label: 'Focus Only',
    description:
      'Maximum performance—only the selected planet and star render in full detail.',
  },
  {
    id: 'all',
    label: 'All Worlds',
    description:
      'Renders every planet, moon, and spacecraft in the system at full high detail.',
  },
];

const CATEGORY_TEXT: Record<CelestialBody['category'], string> = {
  star: 'Star',
  planet: 'Planet',
  dwarf: 'Dwarf Planet',
  moon: 'Moon',
  satellite: 'Spacecraft',
};

export function BottomControlDock({
  collapsed,
  onToggleCollapse,
  activeSystemId,
  onSelectSystem,
  paused,
  onTogglePause,
  simSpeed,
  onChangeSimSpeed,
  epochLabel,
  cameraPace,
  onChangeCameraPace,
  displayOptions,
  onChangeDisplayOptions,
  detailMode,
  detailOverrides,
  onChangeDetailMode,
  onToggleBodyDetail,
  onClearDetailOverrides,
  systemBodies,
  primaryStarId,
  focusedBodyId,
  onSelectBody,
  onResetOverview,
  selectedBodyName,
  factSheetOpen,
  onToggleFactSheet,
  onOpenVideoStudio,
  isRecording,
}: BottomControlDockProps) {
  const [detailPanelOpen, setDetailPanelOpen] = useState(false);

  const resolvedLevels = useMemo(
    () =>
      resolveBodyDetailLevels(
        systemBodies,
        primaryStarId,
        focusedBodyId,
        detailMode,
        detailOverrides,
        displayOptions.showMoonsAndSatellites,
      ),
    [
      systemBodies,
      primaryStarId,
      focusedBodyId,
      detailMode,
      detailOverrides,
      displayOptions.showMoonsAndSatellites,
    ],
  );

  const fullCount = useMemo(
    () => Object.values(resolvedLevels).filter((lvl) => lvl === 'full').length,
    [resolvedLevels],
  );
  const overrideCount = Object.keys(detailOverrides).length;
  const activeModeMeta =
    DETAIL_MODE_OPTIONS.find((m) => m.id === detailMode) ?? DETAIL_MODE_OPTIONS[0];

  const dockDetailLabel =
    overrideCount > 0
      ? 'Custom'
      : detailMode === 'relevant'
        ? 'Relevant'
        : detailMode === 'focus'
          ? 'Focus'
          : 'All';

  return (
    <div
      className={`fixed bottom-3 z-20 flex flex-col items-center pointer-events-none transition-all duration-200 ${
        factSheetOpen
          ? 'left-1/2 -translate-x-1/2 md:left-[calc(50%-180px)] lg:left-[calc(50%-205px)] w-[min(940px,96vw)] md:w-[calc(100vw-384px)] lg:w-auto lg:max-w-[calc(100vw-440px)]'
          : 'left-1/2 -translate-x-1/2 w-[min(1160px,96vw)] lg:w-auto lg:max-w-[96vw]'
      }`}
    >
      {/* Anchored Smart Detail & Per-Planet LOD Popover (Solid Surface, Zero Backdrop Blur) */}
      {!collapsed && detailPanelOpen && (
        <div
          role="dialog"
          aria-label="Scene detail and planet rendering options"
          className="pointer-events-auto mb-2 w-[min(430px,94vw)] bg-[#0b111e] border border-slate-700/80 rounded-lg shadow-2xl overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-100">
                Scene Detail & Focus
              </h3>
              <p className="text-[11px] font-mono-data text-slate-400 mt-0.5">
                {fullCount} of {systemBodies.length} in full detail
                {selectedBodyName ? ` · ${selectedBodyName} active` : ' · System overview'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {overrideCount > 0 && (
                <button
                  type="button"
                  onClick={onClearDetailOverrides}
                  className="px-2 py-1 text-[11px] font-medium text-amber-300 hover:text-amber-200 bg-[#121a2d] border border-slate-700/70 rounded transition-colors whitespace-nowrap cursor-pointer"
                >
                  Reset Overrides
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailPanelOpen(false)}
                aria-label="Close scene detail options"
                className="p-1 text-slate-400 hover:text-slate-100 rounded transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="px-4 py-3 space-y-3">
            {/* Mode Segmented Control */}
            <div>
              <div
                role="group"
                aria-label="Automatic scene detail mode"
                className="grid grid-cols-3 gap-1 bg-[#060911] p-1 rounded-md border border-slate-800"
              >
                {DETAIL_MODE_OPTIONS.map((opt) => {
                  const active = detailMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeDetailMode(opt.id)}
                      className={`px-2 py-1.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-amber-400 text-[#060911] font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed mt-2">
                {activeModeMeta.description}
              </p>
            </div>

            {/* Mobile-Only Quick Scene Display Toggles (< sm) */}
            <div className="sm:hidden border-t border-slate-800/80 pt-2.5">
              <div className="text-[11px] font-medium text-slate-300 mb-1.5">
                Scene Overlays
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onChangeDisplayOptions({
                      ...displayOptions,
                      showOrbits: !displayOptions.showOrbits,
                    })
                  }
                  aria-pressed={displayOptions.showOrbits}
                  className={`py-1.5 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                    displayOptions.showOrbits
                      ? 'bg-[#162036] border-amber-400/60 text-amber-300'
                      : 'bg-[#080d18] border-slate-800 text-slate-400'
                  }`}
                >
                  Orbits
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeDisplayOptions({
                      ...displayOptions,
                      showLabels: !displayOptions.showLabels,
                    })
                  }
                  aria-pressed={displayOptions.showLabels}
                  className={`py-1.5 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                    displayOptions.showLabels
                      ? 'bg-[#162036] border-amber-400/60 text-amber-300'
                      : 'bg-[#080d18] border-slate-800 text-slate-400'
                  }`}
                >
                  Labels
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeDisplayOptions({
                      ...displayOptions,
                      showMoonsAndSatellites: !displayOptions.showMoonsAndSatellites,
                    })
                  }
                  aria-pressed={displayOptions.showMoonsAndSatellites}
                  className={`py-1.5 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                    displayOptions.showMoonsAndSatellites
                      ? 'bg-[#162036] border-amber-400/60 text-amber-300'
                      : 'bg-[#080d18] border-slate-800 text-slate-400'
                  }`}
                >
                  Moons
                </button>
              </div>
            </div>

            {/* One-by-One Per-Planet Detail Toggles */}
            <div className="border-t border-slate-800/80 pt-2.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-2">
                <span className="font-medium text-slate-300">
                  Bodies in System (One by One)
                </span>
                <span>Click name to focus</span>
              </div>
              <div className="max-h-52 overflow-y-auto pr-1 space-y-1">
                {systemBodies.map((body) => {
                  const level = resolvedLevels[body.id] ?? 'basic';
                  const isFull = level === 'full';
                  const isFocused = body.id === focusedBodyId;
                  const isManual = body.id in detailOverrides;

                  return (
                    <div
                      key={body.id}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border transition-colors ${
                        isFocused
                          ? 'bg-[#152038] border-amber-400/50'
                          : 'bg-[#0d1424] border-slate-800/80'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectBody(body.id)}
                        className="flex items-center gap-2 min-w-0 text-left cursor-pointer group"
                      >
                        <span
                          aria-hidden="true"
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: body.accentColor }}
                        />
                        <span className="text-xs font-medium text-slate-200 group-hover:text-amber-300 truncate">
                          {body.name}
                        </span>
                        <span className="text-[10px] text-slate-500 whitespace-nowrap">
                          {CATEGORY_TEXT[body.category]}
                          {isManual ? ' · Custom' : ''}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onToggleBodyDetail(body.id, isFull ? 'basic' : 'full')
                        }
                        aria-pressed={isFull}
                        aria-label={`Toggle detail for ${body.name}`}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isFull
                            ? 'bg-amber-400/15 border-amber-400/60 text-amber-300 hover:bg-amber-400/25'
                            : 'bg-[#080d18] border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-500'
                        }`}
                      >
                        {isFull ? 'Detailed' : 'Basic Path'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Collapse / Expand Handle */}
      <button
        type="button"
        onClick={() => {
          if (!collapsed) setDetailPanelOpen(false);
          onToggleCollapse();
        }}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Show observatory controls' : 'Hide observatory controls'}
        className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium text-slate-300 hover:text-amber-300 bg-[#0b111e]/95 border border-b-0 border-slate-700/70 rounded-t-md transition-colors whitespace-nowrap cursor-pointer"
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      {!collapsed && (
        <section
          aria-label="Observatory simulation controls"
          className={`pointer-events-auto w-full py-2 bg-[#0b111e]/95 border border-slate-700/70 rounded-lg shadow-2xl flex flex-nowrap overflow-x-auto no-scrollbar items-center justify-start lg:justify-center ${
            factSheetOpen ? 'px-2 gap-1.5' : 'px-2.5 sm:px-3 gap-2 sm:gap-2.5'
          }`}
        >
          {/* Star System Selector + Reset View */}
          <div className="flex items-center gap-1.5 shrink-0">
            <label htmlFor="star-system-select" className="sr-only">
              Active star system
            </label>
            <div className="inline-flex items-center gap-1.5 bg-[#121a2d] border border-slate-700/70 rounded-md px-2 py-1.5">
              <Compass className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              <select
                id="star-system-select"
                value={activeSystemId}
                onChange={(e) => onSelectSystem(e.target.value)}
                className="bg-transparent text-xs font-medium text-slate-100 focus:outline-none cursor-pointer pr-1"
              >
                {STAR_SYSTEMS.map((sys) => (
                  <option key={sys.id} value={sys.id} className="bg-[#0d1321] text-slate-100">
                    {sys.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={onResetOverview}
              aria-label="Reset to system overview"
              title="System Overview"
              className="inline-flex items-center justify-center p-1.5 text-slate-300 hover:text-amber-300 bg-[#121a2d] hover:bg-slate-800 border border-slate-700/70 rounded-md transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <span aria-hidden="true" className="hidden lg:block w-px h-5 bg-slate-800 shrink-0" />

          {/* Orbital Time Playback & Speed */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onTogglePause}
              aria-label={paused ? 'Resume orbital motion' : 'Pause orbital motion'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-100 bg-[#121a2d] hover:bg-slate-800 border border-slate-700/70 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {paused ? (
                <Play className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              ) : (
                <Pause className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              )}
              <span>{paused ? 'Play' : 'Pause'}</span>
            </button>

            <div
              role="group"
              aria-label="Orbital speed multiplier"
              className="flex items-center bg-[#060911] p-0.5 rounded-md border border-slate-800"
            >
              {SPEED_OPTIONS.map((opt) => {
                const active = Math.abs(simSpeed - opt.value) < 0.05;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => onChangeSimSpeed(opt.value)}
                    className={`px-1.5 py-1 text-[11px] font-mono-data rounded transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-amber-400 text-[#060911] font-semibold'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {!factSheetOpen && (
              <span className="hidden 2xl:inline-block text-[11px] font-mono-data text-slate-400 whitespace-nowrap pl-0.5">
                {epochLabel}
              </span>
            )}
          </div>

          <span aria-hidden="true" className="hidden lg:block w-px h-5 bg-slate-800 shrink-0" />

          {/* Camera Movement Speed Profile */}
          <div className="flex items-center gap-1 shrink-0">
            <div
              role="group"
              aria-label="Camera transition pace"
              className="flex items-center bg-[#060911] p-0.5 rounded-md border border-slate-800"
            >
              {PACE_OPTIONS.map((opt) => {
                const active = cameraPace === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeCameraPace(opt.id)}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-slate-700 text-amber-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Display Toggles + Smart Detail Popover Trigger */}
          <div className="flex items-center gap-1 shrink-0">
            <Eye className="hidden sm:block w-3.5 h-3.5 text-slate-500 shrink-0 mr-0.5" aria-hidden="true" />
            <button
              type="button"
              onClick={() =>
                onChangeDisplayOptions({
                  ...displayOptions,
                  showOrbits: !displayOptions.showOrbits,
                })
              }
              aria-pressed={displayOptions.showOrbits}
              className={`hidden sm:inline-flex px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                displayOptions.showOrbits
                  ? 'bg-[#162036] border-slate-600 text-slate-100'
                  : 'bg-transparent border-slate-800 text-slate-500 hover:text-slate-300'
              }`}
            >
              Orbits
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeDisplayOptions({
                  ...displayOptions,
                  showLabels: !displayOptions.showLabels,
                })
              }
              aria-pressed={displayOptions.showLabels}
              className={`hidden sm:inline-flex px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                displayOptions.showLabels
                  ? 'bg-[#162036] border-slate-600 text-slate-100'
                  : 'bg-transparent border-slate-800 text-slate-500 hover:text-slate-300'
              }`}
            >
              Labels
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeDisplayOptions({
                  ...displayOptions,
                  showMoonsAndSatellites: !displayOptions.showMoonsAndSatellites,
                })
              }
              aria-pressed={displayOptions.showMoonsAndSatellites}
              className={`hidden sm:inline-flex px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                displayOptions.showMoonsAndSatellites
                  ? 'bg-[#162036] border-slate-600 text-slate-100'
                  : 'bg-transparent border-slate-800 text-slate-500 hover:text-slate-300'
              }`}
            >
              Moons
            </button>
            <button
              type="button"
              onClick={() => setDetailPanelOpen((o) => !o)}
              aria-expanded={detailPanelOpen}
              aria-label="Configure planet rendering detail"
              className={`inline-flex items-center gap-1 px-2 py-1.5 sm:py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                detailPanelOpen || overrideCount > 0
                  ? 'bg-amber-400/15 border-amber-400/60 text-amber-300'
                  : 'bg-[#162036] border-slate-600 text-slate-100 hover:border-amber-400/50'
              }`}
            >
              <Layers className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Detail: {dockDetailLabel}</span>
            </button>
          </div>

          {/* Fact Sheet Re-open & Video Export Studio Triggers */}
          <div className="flex items-center gap-1.5 shrink-0">
            {selectedBodyName && !factSheetOpen && (
              <button
                type="button"
                onClick={onToggleFactSheet}
                aria-expanded={factSheetOpen}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer bg-[#121a2d] border-slate-700/70 text-slate-200 hover:border-slate-500"
              >
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="max-w-[88px] truncate">{selectedBodyName}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenVideoStudio}
              aria-label="Open Video Recording and Export Studio"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                isRecording
                  ? 'bg-rose-600 border-rose-400 text-white'
                  : 'bg-[#121a2d] hover:bg-slate-800 border-amber-500/50 text-amber-300'
              }`}
            >
              <Film className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isRecording ? 'Recording...' : 'Record'}</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

