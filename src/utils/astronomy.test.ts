import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS } from '../data/chapters';
import { SOLAR_MOONS_WORD_TIMESTAMPS } from '../data/solarMoonsTimestamps';
import { getStarSystemById } from '../data/starSystems';
import {
  buildAutoSyncedChapterFromWords,
  encodePcm16MonoWav,
  getChapterTtsAssetSlug,
  parseWordTimestampsJson,
  retimeChapterToWordTimestamps,
} from '../engine/audioSync';
import {
  applyChapterNarrationLanguage,
  calculateProgressStats,
  computeApsidesPositions,
  computeLocalSpinDelta,
  computeOrbitalPosition,
  computeSubOrbitPosition,
  createDefaultProgress,
  formatDuration,
  getCameraDampingLambda,
  getCameraFovTarget,
  getViralCaptionChunk,
  getWordChunkAtTime,
  markIdUnique,
  resolveBodyDetailLevels,
  resolveChapterFromUrl,
  resolveFullRealModeFromUrl,
  resolveNarrationLanguageFromUrl,
  searchUniverse,
} from './astronomy';

test('computeOrbitalPosition places circular flat orbit accurately at cardinal angles', () => {
  const p0 = computeOrbitalPosition(10, 0, 0, 0);
  assert.ok(Math.abs(p0.x - 10) < 1e-6);
  assert.ok(Math.abs(p0.y) < 1e-6);
  assert.ok(Math.abs(p0.z) < 1e-6);

  const p90 = computeOrbitalPosition(10, 0, 0, Math.PI / 2);
  assert.ok(Math.abs(p90.x) < 1e-6);
  assert.ok(Math.abs(p90.z - 10) < 1e-6);
});

test('computeOrbitalPosition applies eccentricity and orbital inclination', () => {
  const perihelion = computeOrbitalPosition(20, 0.2, 0, 0);
  assert.ok(Math.abs(perihelion.x - 16) < 1e-5, 'Perihelion should equal a*(1-e)');

  const inclined = computeOrbitalPosition(10, 0, 30, Math.PI / 2);
  assert.ok(Math.abs(inclined.y - 5) < 1e-5, '30 deg inclination at pi/2 yields y = r * sin(30)');
});

test('computeApsidesPositions preserves exact perihelion/aphelion radii across 3D J2000 rotations', () => {
  const a = 112;
  const e = 0.2488; // Pluto's real eccentricity
  const { periapsis, apoapsis } = computeApsidesPositions(a, e, 17.16, 110.3, 113.83);
  const rPeri = Math.hypot(periapsis.x, periapsis.y, periapsis.z);
  const rApo = Math.hypot(apoapsis.x, apoapsis.y, apoapsis.z);

  assert.ok(Math.abs(rPeri - a * (1 - e)) < 1e-4, 'Periapsis distance equals a*(1-e)');
  assert.ok(Math.abs(rApo - a * (1 + e)) < 1e-4, 'Apoapsis distance equals a*(1+e)');
  assert.ok(Math.abs(periapsis.y) > 1, 'Inclined argument of perihelion lifts periapsis off ecliptic');
});

test('computeSubOrbitPosition offsets moon position from moving parent body', () => {
  const parent = { x: 25, y: 2, z: -10 };
  const moon = computeSubOrbitPosition(parent, 4, 0, 0, 0);
  assert.equal(moon.x, 29);
  assert.equal(moon.y, 2);
  assert.equal(moon.z, -10);
});

test('camera pace maps quick > cinematic > slow damping and applies quick FOV kick', () => {
  const quick = getCameraDampingLambda('quick');
  const cinematic = getCameraDampingLambda('cinematic');
  const slow = getCameraDampingLambda('slow');
  assert.ok(quick > cinematic && cinematic > slow);

  assert.ok(getCameraFovTarget('quick', true) > getCameraFovTarget('quick', false));
  assert.equal(getCameraFovTarget('cinematic', false), 45);
});

test('searchUniverse finds planets, moons, spacecraft, and distant star systems', () => {
  const saturnResults = searchUniverse('Saturn');
  assert.ok(saturnResults.length > 0);
  assert.equal(saturnResults[0].bodyId, 'saturn');

  const trappistResults = searchUniverse('TRAPPIST-1e');
  assert.ok(trappistResults.some((r) => r.bodyId === 'trappist-1e' && r.systemId === 'trappist-1'));

  const satelliteOnly = searchUniverse('Webb', 'satellite');
  assert.equal(satelliteOnly.length, 1);
  assert.equal(satelliteOnly[0].bodyId, 'jwst');

  const missionResults = searchUniverse('Apollo', 'mission');
  assert.ok(missionResults.some((r) => r.missionId === 'apollo-11'));
});

test('progress calculation and deduplication work cleanly', () => {
  let prog = createDefaultProgress();
  prog = {
    ...prog,
    exploredBodyIds: markIdUnique(markIdUnique(prog.exploredBodyIds, 'saturn'), 'saturn'),
    completedChapterIds: markIdUnique(prog.completedChapterIds, 'ch-1-solar-architecture'),
    studiedMissionIds: markIdUnique(prog.studiedMissionIds, 'apollo-11'),
  };

  assert.equal(prog.exploredBodyIds.filter((id) => id === 'saturn').length, 1);
  const stats = calculateProgressStats(prog);
  assert.equal(stats.exploredBodies, 2); // sun (default) + saturn
  assert.equal(stats.completedChapters, 1);
  assert.equal(stats.studiedMissions, 1);
  assert.ok(stats.overallPercent > 0 && stats.overallPercent <= 100);
});

test('formatDuration formats seconds as m:ss', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(65), '1:05');
  assert.equal(formatDuration(129.9), '2:09');
});

test('getViralCaptionChunk splits spoken scripts into timed 3-word viral highlight chunks', () => {
  const script = 'Earth sits right inside the Goldilocks habitable zone';
  const start = getViralCaptionChunk(script, 0.05, 3);
  assert.deepEqual(start.words, ['Earth', 'sits', 'right']);
  assert.equal(start.activeWordIndex, 0);

  const mid = getViralCaptionChunk(script, 0.5, 3);
  assert.deepEqual(mid.words, ['inside', 'the', 'Goldilocks']);
  assert.ok(mid.activeWordIndex >= 0 && mid.activeWordIndex < 3);

  const end = getViralCaptionChunk(script, 0.99, 3);
  assert.deepEqual(end.words, ['habitable', 'zone']);
  assert.equal(end.activeWordIndex, 1);
});

test('resolveBodyDetailLevels renders focused planet, its moons, and immediate orbital neighbors in full detail', () => {
  const sol = getStarSystemById('sol');

  // Focusing Earth in Relevant mode: Sun, Earth (+ Moon/ISS), and immediate orbital neighbors (Venus, Mars) are full;
  // distant worlds (Mercury, Jupiter, Saturn) stay basic and unrelated moons stay hidden
  const earthRelevant = resolveBodyDetailLevels(sol.bodies, sol.primaryStarId, 'earth', 'relevant', {}, true);
  assert.equal(earthRelevant['sun'], 'full');
  assert.equal(earthRelevant['venus'], 'full');
  assert.equal(earthRelevant['earth'], 'full');
  assert.equal(earthRelevant['moon'], 'full');
  assert.equal(earthRelevant['iss'], 'full');
  assert.equal(earthRelevant['mars'], 'full');
  assert.equal(earthRelevant['mercury'], 'basic');
  assert.equal(earthRelevant['jupiter'], 'basic');
  assert.equal(earthRelevant['saturn'], 'basic');
  assert.equal(earthRelevant['europa'], 'hidden');

  // Focusing Venus: immediate neighbors Mercury & Earth are automatically full
  const venusRelevant = resolveBodyDetailLevels(sol.bodies, sol.primaryStarId, 'venus', 'relevant', {}, true);
  assert.equal(venusRelevant['mercury'], 'full');
  assert.equal(venusRelevant['venus'], 'full');
  assert.equal(venusRelevant['earth'], 'full');
  assert.equal(venusRelevant['mars'], 'basic');

  // Focusing Saturn: immediate neighbors Jupiter & Uranus + Saturn's moons are full; Earth stays basic
  const saturnRelevant = resolveBodyDetailLevels(sol.bodies, sol.primaryStarId, 'saturn', 'relevant', {}, true);
  assert.equal(saturnRelevant['jupiter'], 'full');
  assert.equal(saturnRelevant['saturn'], 'full');
  assert.equal(saturnRelevant['titan'], 'full');
  assert.equal(saturnRelevant['uranus'], 'full');
  assert.equal(saturnRelevant['earth'], 'basic');

  // Focusing Mercury (innermost): immediate outer neighbor Venus is full; Mars stays basic
  const mercuryRelevant = resolveBodyDetailLevels(sol.bodies, sol.primaryStarId, 'mercury', 'relevant', {}, true);
  assert.equal(mercuryRelevant['sun'], 'full');
  assert.equal(mercuryRelevant['mercury'], 'full');
  assert.equal(mercuryRelevant['venus'], 'full');
  assert.equal(mercuryRelevant['earth'], 'basic');

  // One-by-one override: turn Saturn ON and Mars/Moon to Basic while still focused on Earth
  const earthWithOverrides = resolveBodyDetailLevels(
    sol.bodies,
    sol.primaryStarId,
    'earth',
    'relevant',
    { saturn: 'full', moon: 'basic', mars: 'basic' },
    true,
  );
  assert.equal(earthWithOverrides['saturn'], 'full');
  assert.equal(earthWithOverrides['moon'], 'basic');
  assert.equal(earthWithOverrides['mars'], 'basic');
  assert.equal(earthWithOverrides['venus'], 'full');

  // Focus mode: literally only Earth and Sun are full
  const earthFocusOnly = resolveBodyDetailLevels(sol.bodies, sol.primaryStarId, 'earth', 'focus', {}, true);
  assert.equal(earthFocusOnly['earth'], 'full');
  assert.equal(earthFocusOnly['sun'], 'full');
  assert.equal(earthFocusOnly['moon'], 'hidden');
  assert.equal(earthFocusOnly['mars'], 'basic');

  // All mode: every planet and moon is full
  const allDetailed = resolveBodyDetailLevels(sol.bodies, sol.primaryStarId, 'earth', 'all', {}, true);
  assert.equal(allDetailed['mars'], 'full');
  assert.equal(allDetailed['saturn'], 'full');
  assert.equal(allDetailed['europa'], 'full');
});

test('Motion Graphics Reel chapter matches 26.03s word-level timestamps with IAU-corrected science', () => {
  const mg = CHAPTERS[0];
  assert.equal(mg.id, 'ch-motion-solar-moons');
  assert.equal(mg.defaultMusicTrack, 'saved-solar-moons');
  assert.equal(mg.defaultCaptionStyle, 'motion-graphics');
  assert.equal(mg.wordTimestamps?.length, 37);

  const totalSec = mg.shots.reduce((sum, s) => sum + s.durationSec, 0);
  assert.ok(Math.abs(totalSec - 26.03) < 0.05, `Expected ~26.03s total, got ${totalSec}`);

  // Verify Deimos & realistic faint Neptune ring exist in Sol system
  const sol = getStarSystemById('sol');
  const deimos = sol.bodies.find((b) => b.id === 'deimos');
  assert.ok(deimos && deimos.parentId === 'mars', 'Deimos must orbit Mars');
  const neptune = sol.bodies.find((b) => b.id === 'neptune');
  assert.ok(neptune?.rings && neptune.rings.opacity <= 0.25, 'Neptune must have a subtle faint ring');

  // Verify corrected IAU callout labels (no AI spelling/count hallucinations)
  const labels = mg.shots.flatMap((s) => (s.calloutBodies ?? []).map((c) => c.label));
  assert.ok(labels.includes('Mercury · 0 Moons'));
  assert.ok(labels.includes('Venus · 0 Moons'));
  assert.ok(labels.includes('Earth · 1 Moon'));
  assert.ok(labels.includes('Mars · 2 Moons'));
  assert.ok(labels.includes('Phobos'));
  assert.ok(labels.includes('Deimos'));
  assert.ok(labels.includes('Jupiter · 115 Moons'));
  assert.ok(labels.includes('Europa'));
  assert.ok(labels.includes('Saturn · 293 Moons'));
  assert.ok(labels.includes('Uranus · 29 Moons'));
  assert.ok(labels.includes('Neptune · 16 Moons'));
  assert.ok(labels.includes('Triton'));
});

test('getWordChunkAtTime highlights exact spoken words and clears during instrumental silences', () => {
  const intro = getWordChunkAtTime(SOLAR_MOONS_WORD_TIMESTAMPS, 0.75, 3);
  assert.ok(intro.words.includes('journeys'));
  assert.equal(intro.words[intro.activeWordIndex], 'journeys');

  const mercury = getWordChunkAtTime(SOLAR_MOONS_WORD_TIMESTAMPS, 5.2, 3);
  assert.ok(mercury.words.includes('Mercury'));

  // During the instrumental asteroid-belt bridge (12.6s–14.8s), captions should pause cleanly
  const gap = getWordChunkAtTime(SOLAR_MOONS_WORD_TIMESTAMPS, 13.5, 3);
  assert.deepEqual(gap.words, []);
});

test('encodePcm16MonoWav creates valid 16kHz 16-bit mono RIFF/WAVE bytes', () => {
  const samples = new Float32Array(160);
  samples[0] = 0.5;
  samples[1] = -0.5;
  const wav = encodePcm16MonoWav(samples, 16000);
  assert.equal(wav.byteLength, 44 + 160 * 2);
  const riff = String.fromCharCode(wav[0], wav[1], wav[2], wav[3]);
  const wave = String.fromCharCode(wav[8], wav[9], wav[10], wav[11]);
  assert.equal(riff, 'RIFF');
  assert.equal(wave, 'WAVE');
});

test('parseWordTimestampsJson parses uploaded JSON and buildAutoSyncedChapterFromWords detects planets', () => {
  const sampleJson = JSON.stringify({
    durationSec: 26.027,
    words: SOLAR_MOONS_WORD_TIMESTAMPS,
  });
  const parsed = parseWordTimestampsJson(sampleJson);
  assert.equal(parsed.words.length, 37);
  assert.ok(Math.abs(parsed.durationSec - 26.027) < 0.01);

  const chapter = buildAutoSyncedChapterFromWords('Custom Test', parsed.durationSec, parsed.words);
  assert.equal(chapter.defaultMusicTrack, 'custom-audio');
  assert.equal(chapter.wordTimestamps?.length, 37);
  const targetIds = chapter.shots.map((s) => s.targetBodyId);
  assert.ok(targetIds.includes('mercury'));
  assert.ok(targetIds.includes('earth'));
  assert.ok(targetIds.includes('saturn'));
  assert.ok(targetIds.includes('neptune'));

  assert.throws(() => parseWordTimestampsJson('not valid json'), /valid JSON/i);
});

test('CHAPTERS are uniquely identified and sequentially numbered 1..N', () => {
  const seenIds = new Set<string>();
  CHAPTERS.forEach((chapter, idx) => {
    assert.equal(chapter.number, idx + 1, `Chapter ${chapter.id} should be numbered ${idx + 1}`);
    assert.ok(!seenIds.has(chapter.id), `Duplicate chapter id: ${chapter.id}`);
    seenIds.add(chapter.id);
  });
});

test('Venus chapter (Chapter 02) includes all 6 bespoke 3D effects, Morning/Evening Star, detailed Earth, GK exam notes, and Thank You outro', () => {
  const venusChapter = CHAPTERS.find((c) => c.id === 'ch-venus-hottest-world');
  assert.ok(venusChapter, 'Venus chapter must exist');
  assert.equal(venusChapter.number, 2);
  assert.equal(venusChapter.shots.length, 10);
  assert.ok(
    venusChapter.alwaysDetailedBodyIds?.includes('earth'),
    'Venus chapter must force Earth to stay fully detailed instead of collapsing to a basic blue circle',
  );

  // Every shot in the Venus chapter must explicitly focus on the planet being discussed (Venus or Mercury)
  assert.deepEqual(
    venusChapter.shots.map((s) => s.targetBodyId),
    ['venus', 'mercury', 'venus', 'venus', 'venus', 'venus', 'venus', 'venus', 'venus', 'venus'],
    'All 10 Venus chapter shots must focus directly on Venus or Mercury',
  );

  // Chapter 1 planetary shots must maintain zoomed-out framing (>= 5.0x radius) so moons and rings fit cleanly
  const ch1 = CHAPTERS[0];
  for (const shot of ch1.shots) {
    if (shot.targetBodyId) {
      assert.ok(
        (shot.distanceMultiplier ?? 0) >= 5.0,
        `Chapter 1 shot ${shot.id} (${shot.targetBodyId}) should have distanceMultiplier >= 5.0, got ${shot.distanceMultiplier}`,
      );
    } else {
      assert.ok(
        (shot.distanceMultiplier ?? 0) >= 90,
        `Chapter 1 wide shot ${shot.id} should have distanceMultiplier >= 90, got ${shot.distanceMultiplier}`,
      );
    }
  }

  const effects = new Set(venusChapter.shots.map((s) => s.visualEffect).filter(Boolean));
  for (const required of [
    'heat-escape',
    'greenhouse-trap',
    'cloud-mirror',
    'retrograde-spin',
    'venus-volcanic',
    'pressure-crusher',
  ] as const) {
    assert.ok(effects.has(required), `Missing required Venus/Mercury VFX mode: ${required}`);
  }

  const allText = venusChapter.shots
    .map((s) => `${s.title} ${s.subtitle} ${s.narrative} ${s.spokenScript ?? ''} ${s.keyFact}`)
    .join(' ');
  const spokenText = venusChapter.shots.map((s) => s.spokenScript ?? '').join(' ');
  assert.ok(/464\s*°C/i.test(allText), 'Must mention 464 °C surface heat');
  assert.ok(/243/i.test(allText) && /225/i.test(allText), 'Must compare 243-day spin vs 225-day orbit');
  assert.ok(/92/i.test(allText), 'Must highlight 92x Earth surface pressure');
  assert.ok(/(?:no|zero|0)\s+moons/i.test(allText), 'Must note Venus has no moons');
  assert.ok(/morning star/i.test(spokenText), 'Spoken narration must explicitly mention Morning Star');
  assert.ok(/evening star/i.test(spokenText), 'Spoken narration must explicitly mention Evening Star');
  assert.ok(/thank you for watching/i.test(spokenText), 'Spoken narration must end with Thank you for watching');
  assert.equal(venusChapter.defaultMusicTrack, 'gemini-tts');

  // Shot 9 must present word-synced GK & Competitive Exams kinetic facts
  const gkShot = venusChapter.shots[venusChapter.shots.length - 2];
  assert.ok(gkShot.gkSummaryCard, 'Shot 9 must include gkSummaryCard');
  assert.ok(
    gkShot.gkSummaryCard.items.length >= 7,
    'GK summary card should include at least 7 exam-ready facts',
  );
  assert.ok(
    gkShot.gkSummaryCard.items.every((i) => Boolean(i.cuePhrase)),
    'Every GK exam fact must include a cuePhrase for kinetic narration sync',
  );
  const gkJoined = gkShot.gkSummaryCard.items.map((i) => `${i.label} ${i.value} ${i.detail}`).join(' ');
  assert.ok(/morning/i.test(gkJoined) && /evening/i.test(gkJoined), 'GK card must cover Morning & Evening Star');
  assert.ok(/243/i.test(gkJoined) && /225/i.test(gkJoined), 'GK card must cover 243d vs 225d');
  assert.ok(/92/i.test(gkJoined) && /co₂/i.test(gkJoined), 'GK card must cover 92x pressure & CO2');

  // Final shot must be the Thank You for Watching outro
  const outroShot = venusChapter.shots[venusChapter.shots.length - 1];
  assert.equal(outroShot.isOutro, true);
  assert.match(outroShot.title, /thank you for watching/i);
});

test('resolveChapterFromUrl supports /chapter2, /chapter/2, /venus, ?chapter=2, and #chapter2 deep links', () => {
  assert.equal(resolveChapterFromUrl('/chapter2', '', '')?.id, 'ch-venus-hottest-world');
  assert.equal(resolveChapterFromUrl('/chapter/2', '', '')?.id, 'ch-venus-hottest-world');
  assert.equal(resolveChapterFromUrl('/chapter-2/', '', '')?.id, 'ch-venus-hottest-world');
  assert.equal(resolveChapterFromUrl('/chapters/2', '', '')?.id, 'ch-venus-hottest-world');
  assert.equal(resolveChapterFromUrl('/venus', '', '')?.id, 'ch-venus-hottest-world');
  assert.equal(resolveChapterFromUrl('/', '?chapter=2', '')?.id, 'ch-venus-hottest-world');
  assert.equal(resolveChapterFromUrl('/', '', '#chapter2')?.id, 'ch-venus-hottest-world');
  assert.equal(resolveChapterFromUrl('/chapter1', '', '')?.id, 'ch-motion-solar-moons');
  assert.equal(resolveChapterFromUrl('/', '', ''), null);
});

test('retimeChapterToWordTimestamps locks Venus shots and callout revealAtSec to exact spoken cues', () => {
  const venusChapter = CHAPTERS.find((c) => c.id === 'ch-venus-hottest-world');
  assert.ok(venusChapter);

  // Build synthetic realistic word-level timestamps spanning the full Venus narration script
  const fullScript = venusChapter.shots.map((s) => s.spokenScript ?? s.narrative).join(' ');
  const tokens = fullScript.split(/\s+/).filter(Boolean);
  const words = tokens.map((word, idx) => ({
    word,
    start: Number((0.2 + idx * 0.36).toFixed(2)),
    end: Number((0.2 + idx * 0.36 + 0.31).toFixed(2)),
  }));
  const totalDuration = words[words.length - 1].end + 0.8;

  const synced = retimeChapterToWordTimestamps(venusChapter, totalDuration, words);
  assert.equal(synced.defaultMusicTrack, 'gemini-tts');
  assert.equal(synced.wordTimestamps?.length, words.length);

  // Total shot durations should match totalDuration closely
  const sumDur = synced.shots.reduce((acc, s) => acc + s.durationSec, 0);
  assert.ok(Math.abs(sumDur - totalDuration) < 0.25, `Expected sum ${sumDur} ~= ${totalDuration}`);

  // Shot 1: Venus callout reveals near t=0; Mercury callout reveals ONLY when "not Mercury" is spoken
  const shot1Callouts = synced.shots[0].calloutBodies ?? [];
  const venusCallout = shot1Callouts.find((c) => c.bodyId === 'venus');
  const mercuryCallout = shot1Callouts.find((c) => c.bodyId === 'mercury');
  assert.ok(venusCallout && mercuryCallout);
  assert.ok(
    (mercuryCallout.revealAtSec ?? 0) > (venusCallout.revealAtSec ?? 0) + 1.5,
    'Mercury callout must wait until "not Mercury" is spoken rather than appearing at t=0',
  );

  // Shot 2 (Mercury heat-escape) must start right when "Mercury has no atmosphere" is spoken
  const mercuryIdx = words.findIndex(
    (w, i) =>
      w.word.toLowerCase().includes('mercury') &&
      words[i + 1]?.word.toLowerCase() === 'has' &&
      words[i + 2]?.word.toLowerCase() === 'no',
  );
  assert.ok(mercuryIdx > 0);
  const shot2Start = synced.shots[0].durationSec;
  assert.ok(
    Math.abs(shot2Start - words[mercuryIdx].start) < 0.5,
    `Shot 2 start (${shot2Start}) must lock near spoken word time (${words[mercuryIdx].start})`,
  );
});

test('computeLocalSpinDelta makes Venus, Uranus, and Pluto spin truly retrograde (opposite Earth) despite >90° axial tilts', () => {
  const sol = getStarSystemById('sol');
  const earth = sol.bodies.find((b) => b.id === 'earth');
  const venus = sol.bodies.find((b) => b.id === 'venus');
  const uranus = sol.bodies.find((b) => b.id === 'uranus');
  const pluto = sol.bodies.find((b) => b.id === 'pluto');
  assert.ok(earth && venus && uranus && pluto);

  // World ecliptic-north spin component ω_y = localSpinDelta * cos(axialTiltRad)
  // Positive ω_y = prograde (CCW from ecliptic north); Negative ω_y = retrograde (CW from ecliptic north)
  const worldSpinY = (rotationSpeed: number, axialTiltDeg: number) =>
    computeLocalSpinDelta(rotationSpeed, axialTiltDeg, 1) *
    Math.cos((axialTiltDeg * Math.PI) / 180);

  assert.ok(
    worldSpinY(earth.rotationSpeed, earth.axialTiltDeg) > 0,
    'Earth must spin prograde (CCW from ecliptic north)',
  );
  assert.ok(
    worldSpinY(venus.rotationSpeed, venus.axialTiltDeg) < 0,
    'Venus (177.36° tilt) must spin retrograde (CW from ecliptic north, opposite Earth)',
  );
  assert.ok(
    worldSpinY(uranus.rotationSpeed, uranus.axialTiltDeg) < 0,
    'Uranus (97.77° tilt) must spin retrograde',
  );
  assert.ok(
    worldSpinY(pluto.rotationSpeed, pluto.axialTiltDeg) < 0,
    'Pluto (122.53° tilt) must spin retrograde',
  );
});

test('Venus Chapter 2 supports Nepali narration with identical 3D visuals, Devanagari word alignment, and language URL deep links', () => {
  const venus = CHAPTERS.find((c) => c.id === 'ch-venus-hottest-world');
  assert.ok(venus);
  assert.deepEqual(venus.supportedLanguages, ['en-US', 'ne-NP']);

  const nepaliVenus = applyChapterNarrationLanguage(venus, 'ne-NP');
  assert.equal(nepaliVenus.activeLanguage, 'ne-NP');
  assert.equal(nepaliVenus.shots.length, venus.shots.length);

  // Exact same visuals, 3D effects, callout labels, GK exam facts, and outro flag across all 10 shots
  nepaliVenus.shots.forEach((neShot, i) => {
    const enShot = venus.shots[i];
    assert.equal(neShot.targetBodyId, enShot.targetBodyId);
    assert.equal(neShot.visualEffect, enShot.visualEffect);
    assert.equal(neShot.distanceMultiplier, enShot.distanceMultiplier);
    assert.equal(neShot.isOutro, enShot.isOutro);
    assert.ok(
      /[\u0900-\u097F]/.test(neShot.spokenScript ?? ''),
      `Shot ${neShot.id} must have Nepali Devanagari spokenScript`,
    );
    assert.deepEqual(
      (neShot.calloutBodies ?? []).map((c) => [c.bodyId, c.label, c.subLabel]),
      (enShot.calloutBodies ?? []).map((c) => [c.bodyId, c.label, c.subLabel]),
      `Shot ${neShot.id} callout visual labels must match English exactly`,
    );
    if (enShot.gkSummaryCard) {
      assert.deepEqual(
        neShot.gkSummaryCard?.items.map((it) => [it.label, it.value, it.detail]),
        enShot.gkSummaryCard.items.map((it) => [it.label, it.value, it.detail]),
      );
    }
  });

  // Verify Devanagari word-level timestamp retiming locks every shot and callout cue
  const fullNepaliScript = nepaliVenus.shots.map((s) => s.spokenScript ?? '').join(' ');
  const tokens = fullNepaliScript.split(/\s+/).filter(Boolean);
  const words = tokens.map((word, idx) => ({
    word,
    start: Number((0.2 + idx * 0.4).toFixed(2)),
    end: Number((0.2 + idx * 0.4 + 0.34).toFixed(2)),
  }));
  const totalDuration = words[words.length - 1].end + 0.8;

  const syncedNe = retimeChapterToWordTimestamps(nepaliVenus, totalDuration, words);
  assert.equal(syncedNe.wordTimestamps?.length, words.length);

  // Shot 2 (Mercury heat escape) must lock directly to "बुध ग्रहमा वायुमण्डल"
  const mercuryShot2WordIdx = words.findIndex(
    (w, i) => w.word.startsWith('बुध') && words[i + 1]?.word.startsWith('ग्रहमा'),
  );
  assert.ok(mercuryShot2WordIdx > 0);
  const shot2Start = syncedNe.shots[0].durationSec;
  assert.ok(
    Math.abs(shot2Start - words[mercuryShot2WordIdx].start) < 0.5,
    `Nepali Shot 2 start (${shot2Start}) must lock to spoken word (${words[mercuryShot2WordIdx].start})`,
  );

  // Shot 9 GK items must reveal monotonically across the Nepali GK sentence
  const gkItems = syncedNe.shots[8].gkSummaryCard?.items ?? [];
  assert.equal(gkItems.length, 7);
  for (let i = 1; i < gkItems.length; i++) {
    assert.ok(
      (gkItems[i].revealAtSec ?? 0) >= (gkItems[i - 1].revealAtSec ?? 0),
      `Nepali GK item ${i} revealAtSec must be monotonic`,
    );
  }

  // Per-language TTS asset slugs keep English unchanged and separate Nepali cleanly
  assert.equal(getChapterTtsAssetSlug('ch-venus-hottest-world', 'en-US'), 'ch-venus-hottest-world');
  assert.equal(getChapterTtsAssetSlug('ch-venus-hottest-world', 'ne-NP'), 'ch-venus-hottest-world-ne-np');

  // Deep-link URLs resolve both chapter and narration language
  assert.equal(resolveChapterFromUrl('/chapter2/ne', '', '')?.id, 'ch-venus-hottest-world');
  assert.equal(resolveChapterFromUrl('/venus/ne', '', '')?.id, 'ch-venus-hottest-world');
  assert.equal(resolveChapterFromUrl('/chapter2', '?lang=ne', '')?.id, 'ch-venus-hottest-world');
  assert.equal(resolveNarrationLanguageFromUrl('/chapter2', '?lang=ne', ''), 'ne-NP');
  assert.equal(resolveNarrationLanguageFromUrl('/chapter2/ne', '', ''), 'ne-NP');
  assert.equal(resolveNarrationLanguageFromUrl('/venus/ne', '', ''), 'ne-NP');
  assert.equal(resolveNarrationLanguageFromUrl('/', '', '#chapter2/ne'), 'ne-NP');
  assert.equal(resolveNarrationLanguageFromUrl('/chapter2', '', ''), 'en-US');
});

test('Mars Chapter 3 includes bespoke Mars 3D effects, English & Nepali narration, GK exam card, outro, and /mars deep links', () => {
  const mars = CHAPTERS.find((c) => c.id === 'ch-mars-red-planet');
  assert.ok(mars, 'Mars chapter must exist');
  assert.equal(mars.number, 3);
  assert.equal(mars.shots.length, 10);
  assert.equal(mars.defaultMusicTrack, 'gemini-tts');
  assert.equal(mars.defaultCaptionStyle, 'motion-graphics');
  assert.deepEqual(mars.supportedLanguages, ['en-US', 'ne-NP']);
  assert.ok(
    mars.alwaysDetailedBodyIds?.includes('mars') &&
      mars.alwaysDetailedBodyIds?.includes('earth') &&
      mars.alwaysDetailedBodyIds?.includes('phobos') &&
      mars.alwaysDetailedBodyIds?.includes('deimos'),
    'Mars chapter must keep Mars, Earth, Phobos, and Deimos in full detail',
  );

  // Verify all 4 bespoke Mars VFX modes + axial tilt are featured
  const effects = new Set(mars.shots.map((s) => s.visualEffect).filter(Boolean));
  for (const required of [
    'mars-rust-dust',
    'mars-olympus-valles',
    'mars-solar-strip',
    'mars-ice-water',
    'axial',
  ] as const) {
    assert.ok(effects.has(required), `Missing required Mars VFX mode: ${required}`);
  }

  // Verify key Mars science facts across English narration
  const spokenText = mars.shots.map((s) => s.spokenScript ?? '').join(' ');
  assert.ok(/iron oxide|rust/i.test(spokenText), 'Must explain iron oxide rust red color');
  assert.ok(/olympus mons/i.test(spokenText), 'Must highlight Olympus Mons');
  assert.ok(/valles marineris/i.test(spokenText), 'Must highlight Valles Marineris');
  assert.ok(/phobos/i.test(spokenText) && /deimos/i.test(spokenText), 'Must cover Phobos and Deimos');
  assert.ok(/(?:24|twenty-four)\s+hours/i.test(spokenText), 'Must compare Mars 24h 37m sol with Earth');
  assert.ok(/thank you for watching/i.test(spokenText), 'Must close with Thank you for watching');
  assert.ok(!/competitive exam/i.test(spokenText), 'Mars narration must not mention competitive exams');
  assert.ok(!/competitive exam/i.test(mars.summary), 'Mars summary must not mention competitive exams');

  // Shot 9 key facts recap card & Shot 10 outro
  const gkShot = mars.shots[mars.shots.length - 2];
  assert.ok(gkShot.gkSummaryCard, 'Mars Shot 9 must include recap summary card');
  assert.equal(gkShot.gkSummaryCard.items.length, 7);
  assert.ok(
    !/competitive exam/i.test(`${gkShot.gkSummaryCard.badge} ${gkShot.gkSummaryCard.title}`),
    'Mars recap card must not mention competitive exams',
  );
  assert.ok(
    gkShot.gkSummaryCard.items.every((item) => Boolean(item.cuePhrase)),
    'Every Mars recap item must include a cuePhrase',
  );
  const outroShot = mars.shots[mars.shots.length - 1];
  assert.equal(outroShot.isOutro, true);

  // Verify Nepali localization keeps identical visuals & 3D effects while translating narration to Devanagari
  const nepaliMars = applyChapterNarrationLanguage(mars, 'ne-NP');
  assert.equal(nepaliMars.activeLanguage, 'ne-NP');
  assert.equal(nepaliMars.shots.length, mars.shots.length);
  nepaliMars.shots.forEach((neShot, i) => {
    const enShot = mars.shots[i];
    assert.equal(neShot.targetBodyId, enShot.targetBodyId);
    assert.equal(neShot.visualEffect, enShot.visualEffect);
    assert.equal(neShot.isOutro, enShot.isOutro);
    assert.ok(
      /[\u0900-\u097F]/.test(neShot.spokenScript ?? ''),
      `Mars shot ${neShot.id} must have Nepali Devanagari spokenScript`,
    );
    assert.ok(
      !/लोकसेवा|प्रतिस्पर्धी परीक्षा/.test(neShot.spokenScript ?? ''),
      `Mars Nepali shot ${neShot.id} must not mention competitive exams`,
    );
    assert.deepEqual(
      (neShot.calloutBodies ?? []).map((c) => [c.bodyId, c.label, c.subLabel]),
      (enShot.calloutBodies ?? []).map((c) => [c.bodyId, c.label, c.subLabel]),
    );
  });

  // Verify word-timestamp retiming works cleanly for both English and Nepali scripts
  for (const localized of [mars, nepaliMars]) {
    const fullScript = localized.shots.map((s) => s.spokenScript ?? '').join(' ');
    const tokens = fullScript.split(/\s+/).filter(Boolean);
    const words = tokens.map((word, idx) => ({
      word,
      start: Number((0.2 + idx * 0.36).toFixed(2)),
      end: Number((0.2 + idx * 0.36 + 0.31).toFixed(2)),
    }));
    const totalDuration = words[words.length - 1].end + 0.8;
    const synced = retimeChapterToWordTimestamps(localized, totalDuration, words);
    assert.equal(synced.wordTimestamps?.length, words.length);
    const gkItems = synced.shots[8].gkSummaryCard?.items ?? [];
    assert.equal(gkItems.length, 7);
    for (let i = 1; i < gkItems.length; i++) {
      assert.ok(
        (gkItems[i].revealAtSec ?? 0) >= (gkItems[i - 1].revealAtSec ?? 0),
        `Mars recap item ${i} revealAtSec must be monotonic`,
      );
    }
  }

  // Verify TTS asset slugs and URL deep links for Mars Chapter 3
  assert.equal(getChapterTtsAssetSlug('ch-mars-red-planet', 'en-US'), 'ch-mars-red-planet');
  assert.equal(getChapterTtsAssetSlug('ch-mars-red-planet', 'ne-NP'), 'ch-mars-red-planet-ne-np');
  assert.equal(resolveChapterFromUrl('/chapter3', '', '')?.id, 'ch-mars-red-planet');
  assert.equal(resolveChapterFromUrl('/chapter3/ne', '', '')?.id, 'ch-mars-red-planet');
  assert.equal(resolveChapterFromUrl('/mars', '', '')?.id, 'ch-mars-red-planet');
  assert.equal(resolveChapterFromUrl('/mars/ne', '', '')?.id, 'ch-mars-red-planet');
  assert.equal(resolveChapterFromUrl('/real/mars', '', '')?.id, 'ch-mars-red-planet');
  assert.equal(resolveChapterFromUrl('/real/mars/ne', '', '')?.id, 'ch-mars-red-planet');
  assert.equal(resolveChapterFromUrl('/', '?chapter=3&mode=real', '')?.id, 'ch-mars-red-planet');
  assert.equal(resolveNarrationLanguageFromUrl('/mars/ne', '', ''), 'ne-NP');
  assert.equal(resolveNarrationLanguageFromUrl('/real/mars/ne', '', ''), 'ne-NP');
  assert.equal(resolveNarrationLanguageFromUrl('/chapter3/ne', '', ''), 'ne-NP');
  assert.equal(resolveNarrationLanguageFromUrl('/mars', '', ''), 'en-US');
});

test('resolveFullRealModeFromUrl enables full-detail non-preview mode via URL flags while keeping default preview lightweight', () => {
  assert.equal(resolveFullRealModeFromUrl('/', '', ''), false);
  assert.equal(resolveFullRealModeFromUrl('/mars', '', ''), false);
  assert.equal(resolveFullRealModeFromUrl('/', '?mode=real', ''), true);
  assert.equal(resolveFullRealModeFromUrl('/', '?mode=full', ''), true);
  assert.equal(resolveFullRealModeFromUrl('/', '?real=1', ''), true);
  assert.equal(resolveFullRealModeFromUrl('/', '?full=1', ''), true);
  assert.equal(resolveFullRealModeFromUrl('/', '?preview=0', ''), true);
  assert.equal(resolveFullRealModeFromUrl('/real', '', ''), true);
  assert.equal(resolveFullRealModeFromUrl('/full', '', ''), true);
  assert.equal(resolveFullRealModeFromUrl('/real/mars/ne', '', ''), true);
  assert.equal(resolveFullRealModeFromUrl('/', '', '#real'), true);
});

test('Chapter 4 (How the Solar System Actually Moves) is visual-only, uses solar-helical VFX, keeps every Sol body in full detail, and supports deep links', () => {
  const ch = CHAPTERS.find((c) => c.id === 'ch-solar-helical-motion');
  assert.ok(ch, 'How the Solar System Actually Moves chapter must exist');
  assert.equal(ch.number, 4);
  assert.equal(ch.title, 'How the Solar System Actually Moves');
  assert.equal(ch.defaultMusicTrack, 'none');
  assert.equal(ch.defaultCaptionStyle, 'none');
  assert.equal(ch.shots.length, 7);

  // Visual-only: no spoken narration text on any shot
  assert.ok(
    ch.shots.every((s) => !(s.spokenScript ?? '').trim()),
    'Visual-only helical chapter must have empty spokenScript across all shots',
  );

  // Must transition from flat plane into the 3D solar-helical galactic vortex with all 6 bespoke tracking cameras
  assert.ok(
    ch.shots.some((s) => s.visualEffect === 'solar-helical'),
    'Must use solar-helical 3D VFX mode',
  );
  const presets = ch.shots.map((s) => s.helicalCameraPreset).filter(Boolean);
  assert.deepEqual(presets, [
    'watch-launch',
    'bowshock-lead',
    'earth-moon-track',
    'saturn-jupiter-flyby',
    'vortex-tunnel',
    'galactic-pullback',
  ]);
  const totalSec = ch.shots.reduce((acc, s) => acc + s.durationSec, 0);
  assert.equal(totalSec, 60);

  // Every body in the Sol system must be included in alwaysDetailedBodyIds for full-detail rendering
  const sol = getStarSystemById('sol');
  for (const body of sol.bodies) {
    assert.ok(
      ch.alwaysDetailedBodyIds?.includes(body.id),
      `Sol body ${body.id} must be listed in alwaysDetailedBodyIds`,
    );
  }

  // Deep-link resolution including /real full-detail combinations
  assert.equal(resolveChapterFromUrl('/chapter4', '', '')?.id, 'ch-solar-helical-motion');
  assert.equal(resolveChapterFromUrl('/helical', '', '')?.id, 'ch-solar-helical-motion');
  assert.equal(resolveChapterFromUrl('/real/chapter4', '', '')?.id, 'ch-solar-helical-motion');
  assert.equal(resolveChapterFromUrl('/real/helical', '', '')?.id, 'ch-solar-helical-motion');
  assert.equal(resolveChapterFromUrl('/', '?chapter=4&mode=real', '')?.id, 'ch-solar-helical-motion');
});




