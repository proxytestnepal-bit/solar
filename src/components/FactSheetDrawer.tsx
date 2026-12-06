import { ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Compass,
  ImagePlus,
  Layers,
  Orbit,
  Satellite,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { HISTORICAL_MISSIONS } from '../data/missions';
import { CelestialBody, StarSystem, VisualEffectMode } from '../types/astronomy';

interface FactSheetDrawerProps {
  body: CelestialBody;
  system: StarSystem;
  isExplored: boolean;
  visualEffect: VisualEffectMode;
  onChangeVisualEffect: (mode: VisualEffectMode) => void;
  onLoadCustomTexture: (bodyId: string, objectUrl: string) => void;
  onClose: () => void;
  onSelectBody: (bodyId: string) => void;
  onResetOverview: () => void;
  onOpenMission: (missionId: string) => void;
}

const CATEGORY_LABELS: Record<CelestialBody['category'], string> = {
  star: 'Host Star',
  planet: 'Planet',
  dwarf: 'Dwarf Planet',
  moon: 'Natural Moon',
  satellite: 'Spacecraft & Satellite',
};

const DEFAULT_VISUAL_MODES: { id: VisualEffectMode; label: string }[] = [
  { id: 'normal', label: 'Surface' },
  { id: 'cutaway', label: 'Core Cutaway' },
  { id: 'magnetosphere', label: 'Magnetosphere' },
  { id: 'axial', label: 'Axial Tilt' },
];

const VENUS_VISUAL_MODES: { id: VisualEffectMode; label: string }[] = [
  { id: 'normal', label: 'Sulfuric Clouds' },
  { id: 'greenhouse-trap', label: 'CO₂ Heat Trap' },
  { id: 'cloud-mirror', label: 'Cloud Mirror' },
  { id: 'retrograde-spin', label: 'Retrograde Spin' },
  { id: 'venus-volcanic', label: 'Volcanic Crust' },
  { id: 'pressure-crusher', label: '92× Pressure' },
];

const MERCURY_VISUAL_MODES: { id: VisualEffectMode; label: string }[] = [
  { id: 'normal', label: 'Surface' },
  { id: 'heat-escape', label: 'Heat Escape' },
  { id: 'cutaway', label: 'Iron Core' },
  { id: 'axial', label: 'Axial Tilt' },
];

export function FactSheetDrawer({
  body,
  system,
  isExplored,
  visualEffect,
  onChangeVisualEffect,
  onLoadCustomTexture,
  onClose,
  onSelectBody,
  onResetOverview,
  onOpenMission,
}: FactSheetDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [customMapLabel, setCustomMapLabel] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);

  useEffect(() => {
    setCustomMapLabel(null);
    setIsSpeaking(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [body.id]);

  const handleToggleSpeakFacts = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const orbitNote =
      body.telemetry.periapsis && body.telemetry.apoapsis
        ? ` Its elliptical orbit ranges from ${body.telemetry.periapsis} at closest approach to ${body.telemetry.apoapsis} at farthest distance.`
        : '';
    const speech = new SpeechSynthesisUtterance(
      `${body.name}. ${body.subtitle}. ${body.overview}${orbitNote} ${body.highlights.join(' ')}`,
    );
    speech.rate = 1.0;
    speech.onend = () => setIsSpeaking(false);
    speech.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(speech);
  };

  const orbitingChildren = system.bodies.filter((b) => b.parentId === body.id);
  const parentBody = body.parentId
    ? system.bodies.find((b) => b.id === body.parentId) ?? null
    : null;
  const linkedMissions = HISTORICAL_MISSIONS.filter((m) =>
    body.missionIds.includes(m.id),
  );

  const idx = system.bodies.findIndex((b) => b.id === body.id);
  const nextBody = system.bodies[(idx + 1) % system.bodies.length];
  const supportsPlanetaryModes =
    body.category === 'planet' || body.category === 'dwarf' || body.category === 'moon';

  const handleFileChange = (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    onLoadCustomTexture(body.id, url);
    setCustomMapLabel(file.name);
    ev.target.value = '';
  };

  const telemetryRows: { label: string; value: string }[] = [
    { label: 'Diameter / Span', value: body.telemetry.diameterKm },
    { label: 'Mass', value: body.telemetry.mass },
    { label: 'Distance', value: body.telemetry.distanceFromPrimary },
    { label: 'Orbital Period', value: body.telemetry.orbitalPeriod },
    { label: 'Rotation Period', value: body.telemetry.rotationPeriod },
    { label: 'Surface Gravity', value: body.telemetry.surfaceGravity },
    { label: 'Mean Temp', value: body.telemetry.meanTemperature },
    { label: 'Axial Tilt', value: body.telemetry.axialTilt },
  ];

  return (
    <aside
      aria-label={`${body.name} educational fact sheet`}
      className="fixed top-14 right-0 bottom-0 z-25 w-full sm:w-[360px] lg:w-[410px] bg-[#0a101d]/96 border-l border-slate-800/90 flex flex-col shadow-2xl"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-800/80 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
            <span>{system.name}</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-300">{CATEGORY_LABELS[body.category]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-data">{body.designation}</span>
          </div>
          <h2 className="font-display text-2xl font-semibold text-slate-50 leading-tight">
            {body.name}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">{body.subtitle}</p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleToggleSpeakFacts}
            aria-label={isSpeaking ? 'Stop reading facts aloud' : 'Read facts aloud'}
            title={isSpeaking ? 'Stop reading aloud' : 'Listen to facts'}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              isSpeaking
                ? 'text-amber-300 bg-amber-500/15'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800'
            }`}
          >
            {isSpeaking ? (
              <VolumeX className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close fact sheet"
            className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto obs-scroll px-5 py-4 space-y-6">
        {/* Explored status & parent breadcrumb */}
        <div className="flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isExplored ? 'Logged in Observatory Progress' : 'Inspecting'}</span>
          </span>
          {parentBody && (
            <button
              type="button"
              onClick={() => onSelectBody(parentBody.id)}
              className="text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
            >
              Orbits {parentBody.name}
            </button>
          )}
        </div>

        {/* Interactive 3D Scientific Visualization Modes */}
        {supportsPlanetaryModes && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-medium text-slate-400 inline-flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>3D Scientific Visualization</span>
              </h3>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 text-[11px] text-sky-300 hover:text-amber-300 transition-colors cursor-pointer"
                title="Load any local NASA Blue Marble or USGS equirectangular .jpg/.png onto this world"
              >
                <ImagePlus className="w-3 h-3" aria-hidden="true" />
                <span>Load NASA Map</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="sr-only"
                aria-label={`Upload custom NASA equirectangular texture for ${body.name}`}
              />
            </div>

            <div
              role="group"
              aria-label="3D planetary visualization mode"
              className="grid grid-cols-2 gap-1.5 bg-[#060911] p-1 rounded-md border border-slate-800"
            >
              {(body.id === 'venus'
                ? VENUS_VISUAL_MODES
                : body.id === 'mercury'
                  ? MERCURY_VISUAL_MODES
                  : DEFAULT_VISUAL_MODES
              ).map((m) => {
                const active = visualEffect === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeVisualEffect(m.id)}
                    className={`px-2.5 py-1.5 text-xs rounded transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-400 text-[#060911] font-semibold'
                        : 'text-slate-300 hover:text-slate-100 hover:bg-slate-800/70'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              {customMapLabel
                ? `Custom surface map active: ${customMapLabel}`
                : 'NASA-calibrated cartographic relief & Fresnel atmospheric limb rendering. Drop any local NASA/USGS equirectangular texture via Load NASA Map.'}
            </p>
          </section>
        )}

        {/* Educational Overview */}
        <section>
          <h3 className="text-xs font-medium text-slate-400 mb-2">
            Scientific Overview
          </h3>
          <p className="text-sm leading-relaxed text-slate-200">{body.overview}</p>
        </section>

        {/* True Keplerian Elliptical Orbit & Apsides */}
        {body.orbitRadius > 0 && (
          <section className="p-3.5 bg-[#0f1729] border border-slate-800/90 rounded-md space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-medium text-amber-300 inline-flex items-center gap-1.5">
                <Orbit className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Keplerian Elliptical Orbit</span>
              </h3>
              <span className="text-[11px] font-mono-data text-slate-400">
                e = {body.orbitEccentricity.toFixed(4)}
              </span>
            </div>

            <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5">
              <div>
                <dt className="text-[11px] text-amber-300/90">
                  {body.parentId === 'earth' ? 'Perigee (Closest)' : 'Perihelion (Closest)'}
                </dt>
                <dd className="text-xs font-mono-data font-medium text-slate-100 mt-0.5">
                  {body.telemetry.periapsis ?? body.telemetry.distanceFromPrimary}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-sky-300/90">
                  {body.parentId === 'earth' ? 'Apogee (Farthest)' : 'Aphelion (Farthest)'}
                </dt>
                <dd className="text-xs font-mono-data font-medium text-slate-100 mt-0.5">
                  {body.telemetry.apoapsis ?? body.telemetry.distanceFromPrimary}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-400">Orbit Shape (Eccentricity)</dt>
                <dd className="text-xs font-mono-data text-slate-200 mt-0.5">
                  {body.telemetry.eccentricity ?? `${body.orbitEccentricity.toFixed(4)} (Elliptical)`}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-400">Orbital Inclination</dt>
                <dd className="text-xs font-mono-data text-slate-200 mt-0.5">
                  {body.telemetry.orbitalInclination ?? `${body.orbitInclinationDeg.toFixed(2)}°`}
                </dd>
              </div>
            </dl>
            <p className="text-[11px] text-slate-400 leading-snug">
              Follows Kepler’s Laws around an off-center focus—accelerating near closest approach and slowing near farthest distance.
            </p>
          </section>
        )}

        {/* Physical & Orbital Telemetry Grid */}
        <section>
          <h3 className="text-xs font-medium text-slate-400 mb-2.5">
            Physical &amp; Orbital Telemetry
          </h3>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-b border-slate-800/80 py-3">
            {telemetryRows.map((row) => (
              <div key={row.label} className="min-w-0">
                <dt className="text-[11px] text-slate-400">{row.label}</dt>
                <dd
                  className="text-xs font-mono-data font-medium text-slate-100 mt-0.5 truncate"
                  title={row.value}
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Composition Breakdown */}
        <section>
          <h3 className="text-xs font-medium text-slate-400 mb-2.5">
            Atmospheric &amp; Structural Composition
          </h3>
          <div className="h-2 w-full rounded-sm overflow-hidden flex bg-slate-900 mb-3">
            {body.composition.map((layer) => (
              <div
                key={layer.element}
                style={{
                  width: `${Math.max(layer.percentage, 1)}%`,
                  backgroundColor: layer.color,
                }}
                title={`${layer.element}: ${layer.percentage}%`}
              />
            ))}
          </div>
          <ul className="space-y-1.5">
            {body.composition.map((layer) => (
              <li
                key={layer.element}
                className="flex items-center justify-between text-xs"
              >
                <span className="flex items-center gap-2 text-slate-300">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: layer.color }}
                    aria-hidden="true"
                  />
                  <span>{layer.element}</span>
                </span>
                <span className="font-mono-data text-slate-400">
                  {layer.percentage.toFixed(1)}%
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* Key Highlights */}
        <section>
          <h3 className="text-xs font-medium text-slate-400 mb-2">
            Key Observational Highlights
          </h3>
          <ul className="space-y-2 text-sm text-slate-300 leading-relaxed">
            {body.highlights.map((item, idxItem) => (
              <li key={idxItem} className="flex items-start gap-2.5">
                <span className="font-mono-data text-[11px] text-amber-400 mt-1 shrink-0">
                  0{idxItem + 1}.
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Orbiting Moons & Spacecraft */}
        {orbitingChildren.length > 0 && (
          <section>
            <h3 className="text-xs font-medium text-slate-400 mb-2.5">
              Orbiting Moons &amp; Spacecraft ({orbitingChildren.length})
            </h3>
            <div className="divide-y divide-slate-800/80 border-t border-b border-slate-800/80">
              {orbitingChildren.map((child) => (
                <button
                  key={child.id}
                  type="button"
                  onClick={() => onSelectBody(child.id)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 px-2 -mx-2 rounded transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {child.category === 'satellite' ? (
                      <Satellite className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <Orbit className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">
                        {child.name}
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        {child.subtitle}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Linked Historical Missions */}
        {linkedMissions.length > 0 && (
          <section>
            <h3 className="text-xs font-medium text-slate-400 mb-2.5">
              Historical Exploration Missions
            </h3>
            <div className="space-y-2">
              {linkedMissions.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onOpenMission(m.id)}
                  className="w-full p-3 text-left bg-[#11192b] hover:bg-[#162138] border border-slate-800 rounded-md transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-100">
                      {m.name}
                    </span>
                    <span className="text-xs font-mono-data text-amber-300">
                      {m.launchYear}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                    {m.summary}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Footer Actions */}
      <div className="px-5 py-3 border-t border-slate-800/80 bg-[#080d18] flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onResetOverview}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-slate-100 transition-colors cursor-pointer"
        >
          <Compass className="w-3.5 h-3.5" aria-hidden="true" />
          <span>System Overview</span>
        </button>

        {nextBody && nextBody.id !== body.id && (
          <button
            type="button"
            onClick={() => onSelectBody(nextBody.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#060911] bg-amber-400 hover:bg-amber-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <span>Next: {nextBody.name}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </aside>
  );
}
