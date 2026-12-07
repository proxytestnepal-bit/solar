import * as THREE from 'three';
import { CelestialBody } from '../types/astronomy';
import { computeOrbitalPosition, computeSubOrbitPosition } from '../utils/astronomy';

/**
 * Creates a crisp Fresnel atmospheric rim halo matching NASA Blue Marble limb glow.
 */
export function createFresnelAtmosphere(radius: number, hexColor: string): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius * 1.065, 36, 28);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(hexColor) },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float rim = 1.0 - max(0.0, dot(vNormal, vViewDir));
        float intensity = pow(rim, 3.2) * 1.15;
        gl_FragColor = vec4(uColor, clamp(intensity, 0.0, 0.85));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Creates a 3D Planetary Interior Cutaway (Inner Core, Outer Core, Mantle, Crust wedge)
 * matching the animated planetary cross-section from viral astronomy explainers.
 */
export function createCoreCutawayGroup(radius: number): THREE.Group {
  const group = new THREE.Group();

  // Glowing turbulent molten inner core texture
  const coreCanvas = document.createElement('canvas');
  coreCanvas.width = 256;
  coreCanvas.height = 128;
  const ctx = coreCanvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 128);
  grad.addColorStop(0, '#fff7a1');
  grad.addColorStop(0.4, '#f59e0b');
  grad.addColorStop(0.75, '#ea580c');
  grad.addColorStop(1, '#fde047');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = 'rgba(255, 250, 190, 0.65)';
  ctx.lineWidth = 6;
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.moveTo(0, i * 12);
    ctx.bezierCurveTo(85, i * 12 + 12, 170, i * 12 - 12, 256, i * 12);
    ctx.stroke();
  }
  const coreTex = new THREE.CanvasTexture(coreCanvas);
  coreTex.colorSpace = THREE.SRGBColorSpace;

  // 1. Glowing Inner Core sphere
  const innerCore = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.42, 28, 20),
    new THREE.MeshBasicMaterial({ map: coreTex }),
  );
  innerCore.name = 'innerCoreSpin';
  group.add(innerCore);

  // 2. Layered cross-section face canvas (Outer Core orange, Mantle red-orange, Crust slate)
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 256;
  faceCanvas.height = 256;
  const fctx = faceCanvas.getContext('2d')!;
  const cx = 128;
  const cy = 128;

  const rings: [number, string][] = [
    [126, '#475569'], // Crust thin rim
    [120, '#c2410c'], // Upper mantle
    [98, '#ea580c'],  // Lower mantle
    [76, '#fb923c'],  // Outer liquid iron core
    [52, '#fde047'],  // Inner core rim
  ];
  for (const [rPx, color] of rings) {
    fctx.fillStyle = color;
    fctx.beginPath();
    fctx.arc(cx, cy, rPx, 0, Math.PI * 2);
    fctx.fill();
  }
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  const faceMat = new THREE.MeshBasicMaterial({
    map: faceTex,
    side: THREE.DoubleSide,
  });

  // Two perpendicular semicircle cut faces forming a clean 90-degree front wedge
  const semiGeo = new THREE.CircleGeometry(radius * 1.005, 36, -Math.PI / 2, Math.PI);
  const face1 = new THREE.Mesh(semiGeo, faceMat);
  face1.rotation.y = Math.PI / 2;
  group.add(face1);

  const face2 = new THREE.Mesh(semiGeo, faceMat);
  face2.rotation.y = 0;
  group.add(face2);

  // Dark outer rim ring framing the cutaway cleanly
  const outerRim = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.01, 32, 24, Math.PI / 2, Math.PI * 1.5),
    new THREE.MeshBasicMaterial({
      color: 0x1e293b,
      transparent: true,
      opacity: 0.25,
      side: THREE.BackSide,
    }),
  );
  group.add(outerRim);

  return group;
}

/**
 * Creates a 3D Magnetosphere dipole field shield + translucent bow shock + animated solar wind streaks.
 */
export function createMagnetosphereGroup(radius: number): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();

  // 1. Translucent outer magnetopause bubble
  const shieldGeo = new THREE.SphereGeometry(radius * 2.55, 32, 24);
  const shieldMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#38bdf8') },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float rim = 1.0 - max(0.0, dot(vNormal, vViewDir));
        float a = pow(rim, 2.1) * 0.62 + 0.04;
        gl_FragColor = vec4(uColor, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  group.add(new THREE.Mesh(shieldGeo, shieldMat));

  // 2. 12 glowing cyan 3D dipole magnetic field loops curving from north to south pole
  const fieldMat = new THREE.LineBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.72,
  });

  const loopCounts = 12;
  for (let i = 0; i < loopCounts; i++) {
    const az = (i / loopCounts) * Math.PI * 2;
    for (const shell of [1.85, 2.45]) {
      const pts: THREE.Vector3[] = [];
      const steps = 36;
      for (let s = 0; s <= steps; s++) {
        // Dipole curve r = L * sin^2(theta)
        const theta = (s / steps) * Math.PI;
        const rField = radius * shell * Math.sin(theta) * Math.sin(theta);
        const effR = Math.max(radius * 0.85, rField);
        const y = effR * Math.cos(theta);
        const horiz = effR * Math.sin(theta);
        pts.push(new THREE.Vector3(Math.cos(az) * horiz, y, Math.sin(az) * horiz));
      }
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      group.add(new THREE.Line(lineGeo, fieldMat));
    }
  }

  // 3. Solar wind golden streak particles deflecting smoothly around the magnetopause
  const streakCount = 42;
  const streakGroup = new THREE.Group();
  const streakGeo = new THREE.BoxGeometry(radius * 0.55, radius * 0.04, radius * 0.04);
  const streakMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.85,
  });

  interface WindParticle {
    mesh: THREE.Mesh;
    x: number;
    y0: number;
    z0: number;
    speed: number;
  }
  const particles: WindParticle[] = [];
  for (let i = 0; i < streakCount; i++) {
    const mesh = new THREE.Mesh(streakGeo, streakMat);
    const y0 = (Math.random() - 0.5) * radius * 5.2;
    const z0 = (Math.random() - 0.5) * radius * 4.0;
    const x = -radius * 5.5 + Math.random() * radius * 11;
    const speed = radius * (3.2 + Math.random() * 2.2);
    mesh.position.set(x, y0, z0);
    streakGroup.add(mesh);
    particles.push({ mesh, x, y0, z0, speed });
  }
  group.add(streakGroup);

  const update = (dt: number) => {
    const shieldR = radius * 2.75;
    for (const p of particles) {
      p.x += p.speed * dt;
      if (p.x > radius * 6.0) {
        p.x = -radius * 6.0;
      }
      // Deflect smoothly around the spherical bow shock
      const radialDist = Math.sqrt(p.y0 * p.y0 + p.z0 * p.z0);
      const distToCenter = Math.sqrt(p.x * p.x + radialDist * radialDist);
      let y = p.y0;
      let z = p.z0;
      if (distToCenter < shieldR && radialDist > 0.01) {
        const push = (shieldR - distToCenter) * 1.08;
        const scale = (radialDist + push) / radialDist;
        y = p.y0 * scale;
        z = p.z0 * scale;
      } else if (distToCenter < shieldR) {
        y = shieldR;
      }
      p.mesh.position.set(p.x, y, z);
    }
  };

  return { group, update };
}

/**
 * Creates a 3D Atmospheric Stripping visual (solar wind blowing blue atmospheric wisps away).
 */
export function createAtmosphericStrippingGroup(radius: number): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();
  const wisps: { mesh: THREE.Mesh; t: number; yOff: number; zOff: number; speed: number }[] = [];

  const wispGeo = new THREE.SphereGeometry(radius * 0.28, 12, 10);
  for (let i = 0; i < 24; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0x38bdf8 : 0x60a5fa,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(wispGeo, mat);
    const t = Math.random();
    const yOff = (Math.random() - 0.5) * radius * 1.4;
    const zOff = (Math.random() - 0.5) * radius * 1.4;
    group.add(mesh);
    wisps.push({ mesh, t, yOff, zOff, speed: 0.42 + Math.random() * 0.35 });
  }

  const update = (dt: number) => {
    for (const w of wisps) {
      w.t = (w.t + dt * w.speed) % 1;
      w.mesh.position.set(
        radius * 0.9 + w.t * radius * 4.8,
        w.yOff * (1 + w.t * 0.8),
        w.zOff * (1 + w.t * 0.8),
      );
      const s = 0.7 + w.t * 1.8;
      w.mesh.scale.set(s * 1.35, s * 0.85, s * 0.85);
      (w.mesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(w.t * Math.PI) * 0.55;
    }
  };

  return { group, update };
}

/**
 * Creates a bright coral-red 3D Rotational Axial Tilt Arrow & orbital stabilization ring.
 */
export function createAxialTiltIndicator(radius: number): THREE.Group {
  const group = new THREE.Group();
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0xfb7185 });

  // Central axis rod piercing north and south poles
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.032, radius * 0.032, radius * 3.1, 10),
    arrowMat,
  );
  group.add(shaft);

  // North pole arrowhead cone
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(radius * 0.14, radius * 0.36, 12),
    arrowMat,
  );
  cone.position.y = radius * 1.66;
  group.add(cone);

  // Equatorial reference ring
  const eqPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    eqPts.push(new THREE.Vector3(Math.cos(a) * radius * 1.32, 0, Math.sin(a) * radius * 1.32));
  }
  const eqRing = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(eqPts),
    new THREE.LineBasicMaterial({ color: 0xfda4af, transparent: true, opacity: 0.6 }),
  );
  group.add(eqRing);

  return group;
}

/**
 * Creates a tumbling rocky asteroid deflected away by Jupiter's gravitational slingshot.
 */
export function createAsteroidDeflectionGroup(planetRadius: number): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();
  const rockGeo = new THREE.DodecahedronGeometry(planetRadius * 0.24, 1);
  // Roughen vertices slightly for realistic cratered asteroid silhouette
  const pos = rockGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n = 0.82 + 0.34 * Math.abs(Math.sin(vx * 7 + vy * 11 + vz * 13));
    pos.setXYZ(i, vx * n, vy * n, vz * n);
  }
  rockGeo.computeVertexNormals();

  const asteroid = new THREE.Mesh(
    rockGeo,
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.9,
      metalness: 0.1,
    }),
  );
  group.add(asteroid);

  // Slingshot trajectory curve
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-planetRadius * 3.8, planetRadius * 1.8, -planetRadius * 1.6),
    new THREE.Vector3(-planetRadius * 1.2, planetRadius * 1.15, planetRadius * 1.3),
    new THREE.Vector3(planetRadius * 1.6, planetRadius * 0.3, planetRadius * 2.1),
    new THREE.Vector3(planetRadius * 4.8, -planetRadius * 1.6, planetRadius * 1.2),
  ]);
  const trailPts = curve.getPoints(48);
  const trailLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(trailPts),
    new THREE.LineDashedMaterial({
      color: 0xfbbf24,
      dashSize: 0.35,
      gapSize: 0.22,
      transparent: true,
      opacity: 0.75,
    }),
  );
  trailLine.computeLineDistances();
  group.add(trailLine);

  let t = 0;
  const update = (dt: number) => {
    t = (t + dt * 0.28) % 1;
    curve.getPoint(t, asteroid.position);
    asteroid.rotation.x += dt * 1.4;
    asteroid.rotation.y += dt * 1.9;
  };

  return { group, update };
}

/**
 * Shared crisp 64x64 circular Airy-disk star texture fading smoothly to transparent
 * well inside the sprite boundary so THREE.Points stars NEVER render as hard square boxes!
 */
export function createRoundStarSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half * 0.92);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.18, 'rgba(255, 255, 255, 0.92)');
  g.addColorStop(0.42, 'rgba(220, 238, 255, 0.36)');
  g.addColorStop(0.74, 'rgba(180, 210, 255, 0.08)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates a swirling 3D Milky Way Spiral Galaxy backdrop with Sol's location reticle.
 */
export function createSpiralGalaxyBackdrop(): THREE.Group {
  const group = new THREE.Group();
  const count = 4200;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  const coreColor = new THREE.Color('#fef3c7');
  const armColor = new THREE.Color('#93c5fd');
  const outerColor = new THREE.Color('#c4b5fd');
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const arm = i % 4;
    const radius = Math.pow(Math.random(), 0.72) * 95;
    const spin = radius * 0.085;
    const baseAngle = (arm / 4) * Math.PI * 2 + spin;
    const scatter = (Math.random() - 0.5) * (0.42 + radius * 0.012);

    const x = Math.cos(baseAngle + scatter) * radius;
    const y = (Math.random() - 0.5) * (3.2 * Math.exp(-radius / 38) + 0.8);
    const z = Math.sin(baseAngle + scatter) * radius;

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    const ratio = radius / 95;
    if (ratio < 0.25) {
      tmp.copy(coreColor).lerp(armColor, ratio * 2);
    } else {
      tmp.copy(armColor).lerp(outerColor, (ratio - 0.25) / 0.75);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const points = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      size: 2.8,
      map: createRoundStarSpriteTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      alphaTest: 0.01,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  group.add(points);

  // Sol location reticle ring in Orion Arm
  const ringPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    ringPts.push(new THREE.Vector3(Math.cos(a) * 6.5, 0, Math.sin(a) * 6.5));
  }
  const reticle = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(ringPts),
    new THREE.LineBasicMaterial({ color: 0x38bdf8 }),
  );
  reticle.position.set(34, 0.5, 18);
  group.add(reticle);

  return group;
}

/**
 * Creates a wide inverted sky dome painted with a diagonal golden-amber Milky Way
 * galactic band, dark cosmic dust lanes, rose/cyan emission nebulae, dense star clusters,
 * and faint distant spiral galaxies — recreating the dramatic motion-graphics cosmos backdrop.
 */
export function createMilkyWayBackdrop(): THREE.Mesh {
  const width = 2048;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Deep velvety cosmic void base
  ctx.fillStyle = '#03050a';
  ctx.fillRect(0, 0, width, height);

  // Subtle ambient deep-space blue/indigo nebula wash
  const bgWash = ctx.createRadialGradient(
    width * 0.52,
    height * 0.46,
    40,
    width * 0.52,
    height * 0.46,
    width * 0.55,
  );
  bgWash.addColorStop(0, 'rgba(34, 48, 86, 0.34)');
  bgWash.addColorStop(0.55, 'rgba(15, 23, 44, 0.22)');
  bgWash.addColorStop(1, 'rgba(3, 5, 10, 0)');
  ctx.fillStyle = bgWash;
  ctx.fillRect(0, 0, width, height);

  // Diagonal Milky Way galactic plane band wrapping across the sky dome
  ctx.save();
  ctx.translate(width * 0.5, height * 0.5);
  ctx.rotate(-0.34);

  // Outer cool dusty haze
  const outerBand = ctx.createLinearGradient(0, -230, 0, 230);
  outerBand.addColorStop(0, 'rgba(20, 34, 68, 0)');
  outerBand.addColorStop(0.24, 'rgba(72, 92, 145, 0.24)');
  outerBand.addColorStop(0.5, 'rgba(225, 165, 96, 0.42)');
  outerBand.addColorStop(0.76, 'rgba(78, 92, 138, 0.22)');
  outerBand.addColorStop(1, 'rgba(20, 34, 68, 0)');
  ctx.fillStyle = outerBand;
  ctx.fillRect(-width, -230, width * 2, 460);

  // Bright warm golden-cream galactic core pockets along the band
  const coreCenters = [-620, -180, 120, 560];
  for (let i = 0; i < coreCenters.length; i++) {
    const cx = coreCenters[i];
    const cy = (i % 2 === 0 ? -12 : 16);
    const rx = 280 + (i % 2) * 90;
    const coreGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, rx);
    coreGrad.addColorStop(0, 'rgba(255, 234, 190, 0.68)');
    coreGrad.addColorStop(0.32, 'rgba(245, 178, 102, 0.44)');
    coreGrad.addColorStop(0.65, 'rgba(156, 98, 72, 0.18)');
    coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.scale(1.5, 0.58);
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx / 1.5, cy / 0.58, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Subtle magenta/rose H-II emission nebulae and blue reflection pockets
  const nebulae = [
    { x: -420, y: -38, r: 110, color: 'rgba(196, 96, 134, 0.22)' },
    { x: 260, y: 24, r: 125, color: 'rgba(110, 168, 245, 0.2)' },
    { x: 640, y: -22, r: 95, color: 'rgba(214, 122, 148, 0.2)' },
    { x: -780, y: 18, r: 115, color: 'rgba(96, 165, 250, 0.18)' },
  ];
  for (const n of nebulae) {
    const ng = ctx.createRadialGradient(n.x, n.y, 6, n.x, n.y, n.r);
    ng.addColorStop(0, n.color);
    ng.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft organic dark cosmic dust rift weaving down the center of the Milky Way
  for (let i = 0; i < 34; i++) {
    const dx = -1020 + i * 62 + Math.sin(i * 1.4) * 24;
    const dy = Math.sin(i * 0.38) * 24;
    const r = 68 + (i % 4) * 26;
    const dustGrad = ctx.createRadialGradient(dx, dy, 4, dx, dy, r);
    dustGrad.addColorStop(0, 'rgba(5, 6, 11, 0.62)');
    dustGrad.addColorStop(0.55, 'rgba(5, 6, 11, 0.28)');
    dustGrad.addColorStop(1, 'rgba(5, 6, 11, 0)');
    ctx.save();
    ctx.scale(1.6, 0.45);
    ctx.fillStyle = dustGrad;
    ctx.beginPath();
    ctx.arc(dx / 1.6, dy / 0.45, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Fine photographic star dust along the Milky Way band (crisp circular micro-stars)
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 3200; i++) {
    const sx = (rand() - 0.5) * width * 1.45;
    const sy = (rand() + rand() + rand() - 1.5) * 140;
    const r = rand() < 0.06 ? 0.85 + rand() * 0.45 : 0.35 + rand() * 0.4;
    const alpha = 0.25 + rand() * 0.65;
    const tint = rand();
    ctx.fillStyle =
      tint < 0.38
        ? `rgba(255, 238, 206, ${alpha})`
        : tint < 0.72
          ? `rgba(255, 255, 255, ${alpha})`
          : `rgba(186, 224, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // Faint distant background spiral galaxies scattered in the deep sky
  const distantGalaxies = [
    { x: width * 0.18, y: height * 0.24, r: 22, tilt: 0.45 },
    { x: width * 0.79, y: height * 0.32, r: 26, tilt: -0.6 },
    { x: width * 0.34, y: height * 0.74, r: 18, tilt: 0.28 },
    { x: width * 0.67, y: height * 0.78, r: 24, tilt: -0.32 },
  ];
  for (const g of distantGalaxies) {
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.tilt);
    ctx.scale(1.8, 0.55);
    const gg = ctx.createRadialGradient(0, 0, 1, 0, 0, g.r);
    gg.addColorStop(0, 'rgba(255, 244, 220, 0.72)');
    gg.addColorStop(0.45, 'rgba(186, 206, 255, 0.28)');
    gg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.arc(0, 0, g.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const fallbackTexture = new THREE.CanvasTexture(canvas);
  fallbackTexture.colorSpace = THREE.SRGBColorSpace;
  fallbackTexture.wrapS = THREE.RepeatWrapping;
  fallbackTexture.wrapT = THREE.ClampToEdgeWrapping;

  const geo = new THREE.SphereGeometry(3400, 64, 48);
  const mat = new THREE.MeshBasicMaterial({
    map: fallbackTexture,
    color: new THREE.Color(0xdbe8ff),
    side: THREE.BackSide,
    transparent: false,
    depthWrite: false,
    fog: false,
  });

  // Load the high-resolution astrophotography Milky Way panorama far in the background
  const loader = new THREE.TextureLoader();
  loader.load(
    '/src/assets/images/milky_way_panorama_1796649708422.jpg',
    (photoTex) => {
      photoTex.colorSpace = THREE.SRGBColorSpace;
      photoTex.wrapS = THREE.RepeatWrapping;
      photoTex.wrapT = THREE.ClampToEdgeWrapping;
      photoTex.minFilter = THREE.LinearMipmapLinearFilter;
      photoTex.magFilter = THREE.LinearFilter;
      photoTex.anisotropy = 8;
      photoTex.needsUpdate = true;
      mat.map = photoTex;
      mat.color.setHex(0xffffff);
      mat.needsUpdate = true;
      fallbackTexture.dispose();
    },
    undefined,
    () => {
      // Keep procedural Milky Way canvas texture cleanly if image fails to load
    },
  );

  const dome = new THREE.Mesh(geo, mat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  // Tilt the Milky Way galactic band naturally across the deep-space sky
  dome.rotation.set(0.36, 0.72, -0.44);
  return dome;
}

/**
 * Creates animated golden-orange solar prominence magnetic loop arcs and corona aura
 * around the Sun for cinematic motion-graphics mode.
 */
export function createSolarCoronaFlares(sunRadius: number): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();

  // Radial soft-glow texture for blazing corona halo
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255, 250, 224, 0.95)');
  grad.addColorStop(0.28, 'rgba(255, 194, 72, 0.72)');
  grad.addColorStop(0.62, 'rgba(249, 115, 22, 0.26)');
  grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const haloTex = new THREE.CanvasTexture(c);
  haloTex.colorSpace = THREE.SRGBColorSpace;

  const haloSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  haloSprite.scale.set(sunRadius * 6.4, sunRadius * 6.4, 1);
  group.add(haloSprite);

  // Delicate fiery magnetic prominence loops arching out from the solar limb
  const loops: { mesh: THREE.Mesh; baseScale: number; phase: number; speed: number }[] = [];
  const loopConfigs = [
    { lat: 0.18, lon: 0.2, size: 0.44, tilt: 0.45, color: 0xf97316 },
    { lat: -0.22, lon: 1.7, size: 0.52, tilt: -0.35, color: 0xfb923c },
    { lat: 0.12, lon: 3.2, size: 0.48, tilt: 0.65, color: 0xea580c },
    { lat: -0.15, lon: 4.8, size: 0.42, tilt: -0.28, color: 0xfbbf24 },
  ];

  for (let i = 0; i < loopConfigs.length; i++) {
    const cfg = loopConfigs[i];
    const loopGeo = new THREE.TorusGeometry(
      sunRadius * cfg.size,
      sunRadius * 0.018,
      8,
      32,
      Math.PI * 1.05,
    );
    const loopMat = new THREE.MeshBasicMaterial({
      color: cfg.color,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const loopMesh = new THREE.Mesh(loopGeo, loopMat);
    const anchorR = sunRadius * 0.96;
    loopMesh.position.set(
      Math.cos(cfg.lat) * Math.cos(cfg.lon) * anchorR,
      Math.sin(cfg.lat) * anchorR,
      Math.cos(cfg.lat) * Math.sin(cfg.lon) * anchorR,
    );
    loopMesh.lookAt(
      loopMesh.position.x * 2,
      loopMesh.position.y * 2,
      loopMesh.position.z * 2,
    );
    loopMesh.rotateZ(cfg.tilt);
    group.add(loopMesh);
    loops.push({
      mesh: loopMesh,
      baseScale: 1,
      phase: i * 1.5,
      speed: 1.1 + i * 0.2,
    });
  }

  let elapsed = 0;
  const update = (dt: number) => {
    elapsed += dt;
    group.rotation.y += dt * 0.14;
    const pulse = 1 + Math.sin(elapsed * 2.1) * 0.05;
    haloSprite.scale.set(sunRadius * 6.8 * pulse, sunRadius * 6.8 * pulse, 1);

    for (const l of loops) {
      const s = l.baseScale * (0.92 + 0.16 * Math.sin(elapsed * l.speed + l.phase));
      l.mesh.scale.set(s, s * 1.04, 1);
      (l.mesh.material as THREE.MeshBasicMaterial).opacity =
        0.36 + 0.22 * Math.sin(elapsed * l.speed + l.phase);
    }
  };

  return { group, update };
}

/**
 * Creates a shimmering golden asteroid belt dust ribbon & luminous amber ring glow
 * between Mars and Jupiter, matching the wide motion-graphics reveal.
 */
export function createGoldenAsteroidRibbon(
  innerR: number,
  outerR: number,
): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();

  // Soft glowing particle sprite
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 250, 224, 1)');
  grad.addColorStop(0.35, 'rgba(251, 191, 36, 0.85)');
  grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const spriteTex = new THREE.CanvasTexture(c);
  spriteTex.colorSpace = THREE.SRGBColorSpace;

  const count = 1600;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const cGold = new THREE.Color('#fde68a');
  const cAmber = new THREE.Color('#f59e0b');
  const cWarm = new THREE.Color('#fffbeb');
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.25;
    const t = Math.random();
    const r = innerR + (outerR - innerR) * (0.15 + 0.7 * (t + Math.random()) * 0.5);
    const y = (Math.random() - 0.5) * 1.4;
    positions[i * 3] = Math.cos(angle) * r;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = Math.sin(angle) * r;

    const pick = Math.random();
    if (pick < 0.35) tmp.copy(cWarm);
    else if (pick < 0.75) tmp.copy(cGold);
    else tmp.copy(cAmber);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const points = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      size: 1.55,
      map: spriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  group.add(points);

  // Subtle translucent luminous golden band plane beneath the sparkles
  const bandGeo = new THREE.RingGeometry(innerR, outerR, 96, 1);
  const bandMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bandMesh = new THREE.Mesh(bandGeo, bandMat);
  bandMesh.rotation.x = Math.PI / 2;
  group.add(bandMesh);

  const update = (dt: number) => {
    group.rotation.y += dt * 0.045;
  };

  return { group, update };
}

/**
 * Helper: builds a luminous 3D arrow group pointing along +X with a vivid outer glow
 * and bright inner core so rays stay razor-sharp against both dark space and bright nebulae.
 */
function createRayArrowMesh(
  shaftRadius: number,
  shaftLen: number,
  headRadius: number,
  headLen: number,
  mat: THREE.Material,
  coreMat?: THREE.Material,
): THREE.Group {
  const arrow = new THREE.Group();
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(shaftRadius, shaftRadius, shaftLen, 10),
    mat,
  );
  shaft.rotation.z = -Math.PI / 2;
  shaft.position.x = -headLen * 0.5;
  shaft.renderOrder = 14;
  arrow.add(shaft);

  const head = new THREE.Mesh(new THREE.ConeGeometry(headRadius, headLen, 12), mat);
  head.rotation.z = -Math.PI / 2;
  head.position.x = shaftLen * 0.5;
  head.renderOrder = 14;
  arrow.add(head);

  if (coreMat) {
    const coreShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(shaftRadius * 0.45, shaftRadius * 0.45, shaftLen * 0.96, 8),
      coreMat,
    );
    coreShaft.rotation.z = -Math.PI / 2;
    coreShaft.position.x = -headLen * 0.5;
    coreShaft.renderOrder = 15;
    arrow.add(coreShaft);

    const coreHead = new THREE.Mesh(
      new THREE.ConeGeometry(headRadius * 0.48, headLen * 0.85, 10),
      coreMat,
    );
    coreHead.rotation.z = -Math.PI / 2;
    coreHead.position.x = shaftLen * 0.48;
    coreHead.renderOrder = 15;
    arrow.add(coreHead);
  }

  return arrow;
}

/**
 * Helper: aligns `frame`'s local +X axis toward `sunDir` (unit vector from planet toward Sun).
 */
function orientFrameTowardSun(frame: THREE.Group, sunDir: THREE.Vector3): void {
  if (sunDir.lengthSq() < 1e-6) return;
  const xAxis = sunDir.clone().normalize();
  const worldUp = Math.abs(xAxis.y) > 0.92 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3().crossVectors(xAxis, worldUp).normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  frame.quaternion.setFromRotationMatrix(m);
}

/**
 * Mercury "No Atmosphere — Solar Rays Hit & Heat Escapes" 3D motion-graphics effect:
 * 1. Vivid golden solar rays streaming directly FROM the Sun (+X) hitting Mercury's bare rock.
 * 2. Glowing subsolar impact flash where sunlight strikes the airless surface.
 * 3. Unhindered thermal escape arrows & radial tracks shooting straight off Mercury into
 *    freezing deep space, cooling visually from fiery orange to icy cyan (zero atmospheric barrier).
 */
export function createHeatEscapeGroup(
  radius: number,
  getSunVector?: () => THREE.Vector3,
): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();

  // Sun-aligned local frame: +X points directly toward the Sun, -X points into Mercury's freezing night side
  const solarFrame = new THREE.Group();
  group.add(solarFrame);

  // 1. Bright Sun-to-Mercury golden light-beam corridors + luminous incoming solar ray arrows
  const beamOffsets: [number, number][] = [
    [0, 0],
    [radius * 0.48, 0],
    [-radius * 0.48, 0],
    [0, radius * 0.52],
    [0, -radius * 0.52],
    [radius * 0.38, radius * 0.36],
    [-radius * 0.38, -radius * 0.36],
  ];

  const beamLength = radius * 12.2;
  const beamGeo = new THREE.CylinderGeometry(radius * 0.042, radius * 0.075, beamLength, 10, 1, true);
  beamGeo.rotateZ(Math.PI / 2);

  const incomingPulses: {
    obj: THREE.Group;
    mat: THREE.MeshBasicMaterial;
    coreMat: THREE.MeshBasicMaterial;
    y: number;
    z: number;
    t: number;
    speed: number;
  }[] = [];

  for (let i = 0; i < beamOffsets.length; i++) {
    const [oy, oz] = beamOffsets[i];
    const corridorMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: i === 0 ? 0.46 : 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const corridor = new THREE.Mesh(beamGeo, corridorMat);
    corridor.position.set(radius * 1.02 + beamLength * 0.5, oy, oz);
    corridor.renderOrder = 12;
    solarFrame.add(corridor);

    // 3 bright dual-layer golden solar arrows per corridor flying from Sun (+X) straight into Mercury
    for (let k = 0; k < 3; k++) {
      const pulseMat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const arrow = createRayArrowMesh(
        radius * 0.052,
        radius * 1.08,
        radius * 0.145,
        radius * 0.34,
        pulseMat,
        coreMat,
      );
      // Point toward -X (from Sun directly onto Mercury's sunlit hemisphere)
      arrow.rotation.y = Math.PI;
      solarFrame.add(arrow);
      incomingPulses.push({
        obj: arrow,
        mat: pulseMat,
        coreMat,
        y: oy,
        z: oz,
        t: (k / 3 + i * 0.13) % 1,
        speed: 0.58 + (i % 3) * 0.05,
      });
    }
  }

  // Vivid subsolar impact glow + pulsing shock ring where solar rays strike bare airless rock
  const impactCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const impactCore = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.42, 32), impactCoreMat);
  impactCore.rotation.y = Math.PI / 2;
  impactCore.position.set(radius * 1.04, 0, 0);
  impactCore.renderOrder = 13;
  solarFrame.add(impactCore);

  const impactRingMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const impactRing = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.34, radius * 0.62, 36),
    impactRingMat,
  );
  impactRing.rotation.y = Math.PI / 2;
  impactRing.position.set(radius * 1.05, 0, 0);
  impactRing.renderOrder = 13;
  solarFrame.add(impactRing);

  // 2. Expanding icy-cyan thermal-loss rings radiating freely into space (no atmosphere to hold heat)
  const waveRings: { mesh: THREE.Mesh; phase: number }[] = [];
  const ringGeo = new THREE.RingGeometry(radius * 1.08, radius * 1.15, 48);
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0x38bdf8 : 0x7dd3fc,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.rotation.x = Math.PI * 0.5 + (i % 2 === 0 ? 0.34 : -0.34);
    mesh.rotation.y = (i * Math.PI) / 4;
    mesh.renderOrder = 11;
    group.add(mesh);
    waveRings.push({ mesh, phase: i * 0.25 });
  }

  // 3. Escaping heat arrows + faint unhindered escape tracks shooting OFF Mercury straight into freezing space
  const escapeArrows: {
    obj: THREE.Group;
    dir: THREE.Vector3;
    t: number;
    speed: number;
    mat: THREE.MeshBasicMaterial;
    coreMat: THREE.MeshBasicMaterial;
  }[] = [];

  const escapeCount = 30;
  const _xPos = new THREE.Vector3(1, 0, 0);
  const _warmColor = new THREE.Color('#ff6b1a');
  const _midColor = new THREE.Color('#f472b6');
  const _coldColor = new THREE.Color('#38bdf8');
  const _tmpColor = new THREE.Color();

  // Build escape directions covering both the full 3D sphere AND crisp side-on silhouette angles
  const escapeDirs: THREE.Vector3[] = [];
  for (let i = 0; i < 12; i++) {
    // Clean XY-plane silhouette rays (highly legible from side-on sunRelativeAzimuthRad ~ 1.56 camera!)
    const angle = (i / 12) * Math.PI * 2;
    const dir = new THREE.Vector3(Math.cos(angle), Math.sin(angle), (i % 2 === 0 ? 0.14 : -0.14)).normalize();
    if (dir.x > 0.62) continue; // Keep incoming Sun beam lane uncluttered
    escapeDirs.push(dir);
  }
  while (escapeDirs.length < escapeCount) {
    const i = escapeDirs.length;
    const phi = Math.acos(1 - (2 * (i + 0.5)) / escapeCount);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const dir = new THREE.Vector3(
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi),
      Math.sin(phi) * Math.sin(theta),
    ).normalize();
    if (dir.x > 0.68) {
      dir.x = -dir.x * 0.6;
      dir.y = dir.y >= 0 ? Math.max(0.5, dir.y) : Math.min(-0.5, dir.y);
      dir.normalize();
    }
    escapeDirs.push(dir);
  }

  // Subtle dashed-feel radial guide lines showing zero barrier around Mercury
  for (let i = 0; i < Math.min(12, escapeDirs.length); i++) {
    const d = escapeDirs[i];
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      d.clone().multiplyScalar(radius * 1.15),
      d.clone().multiplyScalar(radius * 4.55),
    ]);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const track = new THREE.Line(lineGeo, lineMat);
    track.renderOrder = 11;
    solarFrame.add(track);
  }

  for (let i = 0; i < escapeDirs.length; i++) {
    const dir = escapeDirs[i];
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff6b1a,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff7ed,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const arrow = createRayArrowMesh(
      radius * 0.036,
      radius * 0.68,
      radius * 0.115,
      radius * 0.28,
      mat,
      coreMat,
    );
    arrow.quaternion.setFromUnitVectors(_xPos, dir);
    solarFrame.add(arrow);

    escapeArrows.push({
      obj: arrow,
      dir,
      t: (i / escapeDirs.length) % 1,
      speed: 0.42 + (i % 5) * 0.055,
      mat,
      coreMat,
    });
  }

  let elapsed = 0;
  const syncSunOrientation = () => {
    if (getSunVector) {
      orientFrameTowardSun(solarFrame, getSunVector());
    }
  };
  syncSunOrientation();

  const update = (dt: number) => {
    elapsed += dt;
    syncSunOrientation();

    // Animate golden solar rays arriving directly from the Sun (+12.6r) onto Mercury's surface (+1.12r)
    for (const p of incomingPulses) {
      p.t = (p.t + dt * p.speed) % 1;
      const x = radius * (12.6 - p.t * 11.48);
      p.obj.position.set(x, p.y, p.z);
      const fade = Math.sin(p.t * Math.PI);
      p.mat.opacity = 0.25 + fade * 0.75;
      p.coreMat.opacity = 0.2 + fade * 0.8;
    }

    const impactPulse = 0.86 + Math.sin(elapsed * 5.8) * 0.28;
    impactRing.scale.setScalar(impactPulse);
    impactRingMat.opacity = 0.52 + Math.sin(elapsed * 5.8) * 0.3;
    impactCoreMat.opacity = 0.58 + Math.cos(elapsed * 5.8) * 0.22;

    for (const w of waveRings) {
      w.phase = (w.phase + dt * 0.34) % 1;
      const scale = 1.0 + w.phase * 2.55;
      w.mesh.scale.setScalar(scale);
      (w.mesh.material as THREE.MeshBasicMaterial).opacity =
        Math.sin(w.phase * Math.PI) * 0.44;
    }

    for (const s of escapeArrows) {
      s.t = (s.t + dt * s.speed) % 1;
      const dist = radius * (1.14 + s.t * 3.55);
      s.obj.position.copy(s.dir).multiplyScalar(dist);
      // Cools visibly from scorching fiery orange near bare rock -> violet -> freezing ice-cyan in black space
      if (s.t < 0.45) {
        _tmpColor.copy(_warmColor).lerp(_midColor, s.t / 0.45);
      } else {
        _tmpColor.copy(_midColor).lerp(_coldColor, (s.t - 0.45) / 0.55);
      }
      s.mat.color.copy(_tmpColor);
      const alpha = Math.sin(s.t * Math.PI);
      s.mat.opacity = alpha * 0.96;
      s.coreMat.opacity = alpha * 0.72;
    }
  };

  return { group, update };
}

/**
 * Venus "Runaway CO₂ Greenhouse Blanket — Heat Unable to Escape" 3D motion-graphics effect:
 * 1. Bright golden solar beams arrive FROM the Sun (+X) and visibly pierce through Venus's CO₂ dome.
 * 2. Dense amber-orange CO₂ atmospheric shell + barrier rings form a sealed thermal ceiling at 1.58r.
 * 3. Fiery infrared arrows rise from Venus's 464 °C surface, physically SLAM into the CO₂ ceiling
 *    (triggering bright deflection flash rings right on the barrier), flip 180°, and rebound back down
 *    onto the surface—visibly unable to escape into space!
 */
export function createGreenhouseTrapGroup(
  radius: number,
  getSunVector?: () => THREE.Vector3,
): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();
  const ceilingR = radius * 1.58;

  // Sun-aligned frame for incoming golden solar rays entering Venus's CO₂ blanket
  const solarFrame = new THREE.Group();
  group.add(solarFrame);

  const beamOffsets: [number, number][] = [
    [0, 0],
    [radius * 0.44, 0],
    [-radius * 0.44, 0],
    [0, radius * 0.46],
    [0, -radius * 0.46],
  ];
  const beamLength = radius * 11.2;
  const beamGeo = new THREE.CylinderGeometry(radius * 0.038, radius * 0.068, beamLength, 10, 1, true);
  beamGeo.rotateZ(Math.PI / 2);

  const incomingRays: {
    obj: THREE.Group;
    mat: THREE.MeshBasicMaterial;
    coreMat: THREE.MeshBasicMaterial;
    y: number;
    z: number;
    t: number;
    speed: number;
  }[] = [];

  for (let i = 0; i < beamOffsets.length; i++) {
    const [oy, oz] = beamOffsets[i];
    const corridor = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: i === 0 ? 0.38 : 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    corridor.position.set(radius * 1.02 + beamLength * 0.5, oy, oz);
    corridor.renderOrder = 12;
    solarFrame.add(corridor);

    // 2 bright white-gold solar arrows per lane piercing right through the CO₂ shell onto Venus's surface
    for (let k = 0; k < 2; k++) {
      const pulseMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const arrow = createRayArrowMesh(
        radius * 0.044,
        radius * 0.92,
        radius * 0.125,
        radius * 0.28,
        pulseMat,
        coreMat,
      );
      arrow.rotation.y = Math.PI;
      solarFrame.add(arrow);
      incomingRays.push({
        obj: arrow,
        mat: pulseMat,
        coreMat,
        y: oy,
        z: oz,
        t: (k * 0.5 + i * 0.17) % 1,
        speed: 0.5 + (i % 3) * 0.04,
      });
    }
  }

  // Luminous golden entry ring where sunlight passes freely THROUGH the CO₂ dome
  const entryRingMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const entryRing = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.42, radius * 0.54, 36),
    entryRingMat,
  );
  entryRing.rotation.y = Math.PI / 2;
  entryRing.position.set(ceilingR * 0.99, 0, 0);
  entryRing.renderOrder = 13;
  solarFrame.add(entryRing);

  // 1. Thick animated CO₂ thermal blanket dome (sealed Fresnel amber/crimson greenhouse shell at 1.58r)
  const blanketMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uInnerColor: { value: new THREE.Color('#ea580c') },
      uOuterColor: { value: new THREE.Color('#facc15') },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vPos;
      void main() {
        vPos = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uInnerColor;
      uniform vec3 uOuterColor;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vPos;
      void main() {
        float rim = 1.0 - max(0.0, dot(vNormal, vViewDir));
        float band = 0.5 + 0.5 * sin(vPos.y * 5.2 + uTime * 2.4 + sin(vPos.x * 3.2 - uTime));
        vec3 col = mix(uInnerColor, uOuterColor, rim * 0.65 + band * 0.3);
        float alpha = pow(rim, 1.38) * 0.92 + 0.1 * band;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.FrontSide,
  });
  const blanketShell = new THREE.Mesh(new THREE.SphereGeometry(ceilingR, 42, 32), blanketMat);
  blanketShell.renderOrder = 11;
  group.add(blanketShell);

  // 2. Crisp glowing CO₂ trapping barrier rings marking the sealed infrared ceiling
  const ceilingMat = new THREE.LineBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  for (const [rx, rz] of [
    [0, 0],
    [Math.PI / 2, 0],
    [Math.PI / 3, Math.PI / 4],
    [-Math.PI / 3, -Math.PI / 4],
  ]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * (ceilingR * 1.006), 0, Math.sin(a) * (ceilingR * 1.006)));
    }
    const loop = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), ceilingMat);
    loop.rotation.x = rx;
    loop.rotation.z = rz;
    loop.renderOrder = 12;
    group.add(loop);
  }

  // 3. Trapped infrared heat arrows physically colliding with the CO₂ ceiling & bouncing straight back down!
  const _xPos = new THREE.Vector3(1, 0, 0);
  const _zPos = new THREE.Vector3(0, 0, 1);
  const _riseColor = new THREE.Color('#ff4d1f');
  const _reboundColor = new THREE.Color('#fde047');

  const trappedArrows: {
    obj: THREE.Group;
    mat: THREE.MeshBasicMaterial;
    coreMat: THREE.MeshBasicMaterial;
    bounceRing: THREE.Mesh;
    bounceMat: THREE.MeshBasicMaterial;
    dir: THREE.Vector3;
    qOut: THREE.Quaternion;
    qIn: THREE.Quaternion;
    phase: number;
    speed: number;
  }[] = [];

  // Place silhouette-friendly arrows in solarFrame XY-plane + full 3D Fibonacci distribution
  const trapDirs: THREE.Vector3[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.18;
    trapDirs.push(new THREE.Vector3(Math.cos(a), Math.sin(a), i % 2 === 0 ? 0.1 : -0.1).normalize());
  }
  const totalTrapped = 28;
  for (let i = trapDirs.length; i < totalTrapped; i++) {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / totalTrapped);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    trapDirs.push(
      new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta),
      ).normalize(),
    );
  }

  const bounceRingGeo = new THREE.RingGeometry(radius * 0.08, radius * 0.16, 20);

  for (let i = 0; i < trapDirs.length; i++) {
    const dir = trapDirs[i];
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff4d1f,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff7ed,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const arrow = createRayArrowMesh(
      radius * 0.032,
      radius * 0.3,
      radius * 0.098,
      radius * 0.2,
      mat,
      coreMat,
    );
    solarFrame.add(arrow);

    // Deflection flash ring mounted flush on the CO₂ barrier right where this arrow hits and rebounds!
    const bounceMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const bounceRing = new THREE.Mesh(bounceRingGeo, bounceMat);
    bounceRing.position.copy(dir).multiplyScalar(ceilingR * 0.995);
    bounceRing.quaternion.setFromUnitVectors(_zPos, dir);
    bounceRing.renderOrder = 15;
    solarFrame.add(bounceRing);

    trappedArrows.push({
      obj: arrow,
      mat,
      coreMat,
      bounceRing,
      bounceMat,
      dir,
      qOut: new THREE.Quaternion().setFromUnitVectors(_xPos, dir),
      qIn: new THREE.Quaternion().setFromUnitVectors(_xPos, dir.clone().negate()),
      phase: (i / trapDirs.length) * Math.PI * 2,
      speed: 2.55 + (i % 4) * 0.32,
    });
  }

  let elapsed = 0;
  const syncSunOrientation = () => {
    if (getSunVector) {
      orientFrameTowardSun(solarFrame, getSunVector());
    }
  };
  syncSunOrientation();

  const update = (dt: number) => {
    elapsed += dt;
    syncSunOrientation();
    blanketMat.uniforms.uTime.value = elapsed;
    blanketShell.rotation.y -= dt * 0.22;

    // Incoming solar rays pierce straight from Sun (+11.8r) THROUGH the CO₂ shell onto Venus's surface (+1.10r)
    for (const r of incomingRays) {
      r.t = (r.t + dt * r.speed) % 1;
      const x = radius * (11.8 - r.t * 10.7);
      r.obj.position.set(x, r.y, r.z);
      const fade = Math.sin(r.t * Math.PI);
      r.mat.opacity = 0.24 + fade * 0.76;
      r.coreMat.opacity = 0.2 + fade * 0.8;
    }
    entryRingMat.opacity = 0.42 + Math.sin(elapsed * 4.5) * 0.24;

    // Trapped infrared heat arrows rise to the CO₂ ceiling (1.46r), trigger a barrier deflection flash, and bounce back!
    for (const a of trappedArrows) {
      const cycle = ((elapsed * a.speed + a.phase) / Math.PI) % 2;
      const rising = cycle < 1;
      const u = rising ? cycle : 2 - cycle;
      const rDist = radius * (1.1 + u * 0.36);
      a.obj.position.copy(a.dir).multiplyScalar(rDist);
      a.obj.quaternion.copy(rising ? a.qOut : a.qIn);
      a.mat.color.copy(rising ? _riseColor : _reboundColor);

      // Flash the deflection ring right when the infrared arrow slams into the CO₂ ceiling (u near 1.0)
      const hitFactor = Math.max(0, (u - 0.72) / 0.28);
      a.bounceMat.opacity = hitFactor * hitFactor * 0.95;
      a.bounceRing.scale.setScalar(0.75 + hitFactor * 1.15);
    }
  };

  return { group, update };
}

/**
 * Venus "Sulfuric Acid Cloud Mirror — Morning & Evening Star" 3D effect:
 * High-albedo golden-white reflective cloud aura, radiant 4-point celestial star-glint,
 * and sparkling reflected sunbeams bouncing off the upper cloud deck into space.
 */
export function createCloudMirrorGroup(radius: number): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();

  // 1. Dazzling 4-point star-glint sprite (explains why Venus looks like the Morning/Evening Star)
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const cx = 128;
  const cy = 128;

  const core = ctx.createRadialGradient(cx, cy, 4, cx, cy, 120);
  core.addColorStop(0, 'rgba(255, 253, 240, 0.92)');
  core.addColorStop(0.28, 'rgba(254, 240, 178, 0.52)');
  core.addColorStop(0.65, 'rgba(251, 191, 36, 0.14)');
  core.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, 256, 256);

  // Crisp diffraction cross spikes
  const drawSpike = (angle: number, len: number, width: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    const g = ctx.createLinearGradient(-len, 0, len, 0);
    g.addColorStop(0, 'rgba(255, 250, 220, 0)');
    g.addColorStop(0.5, 'rgba(255, 252, 236, 0.95)');
    g.addColorStop(1, 'rgba(255, 250, 220, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(-len, -width / 2, len * 2, width);
    ctx.restore();
  };
  drawSpike(0, 126, 7);
  drawSpike(Math.PI / 2, 126, 7);
  drawSpike(Math.PI / 4, 82, 3.5);
  drawSpike(-Math.PI / 4, 82, 3.5);

  const glintTex = new THREE.CanvasTexture(c);
  glintTex.colorSpace = THREE.SRGBColorSpace;
  const glintSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glintTex,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }),
  );
  glintSprite.renderOrder = 20;
  glintSprite.scale.set(radius * 5.4, radius * 5.4, 1);
  group.add(glintSprite);

  // 2. Brilliant specular mirror shell hugging the sulfuric acid cloud tops
  const mirrorMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#fef9c3') },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float rim = 1.0 - max(0.0, dot(vNormal, vViewDir));
        float sheen = pow(rim, 1.8) * 0.95 + 0.08;
        gl_FragColor = vec4(uColor, clamp(sheen, 0.0, 0.9));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  group.add(new THREE.Mesh(new THREE.SphereGeometry(radius * 1.14, 32, 24), mirrorMat));

  // 3. Outward reflected light shafts illustrating 76% cloud albedo mirror reflection
  const rayGeo = new THREE.CylinderGeometry(radius * 0.018, radius * 0.042, radius * 0.85, 6);
  const rays: { mesh: THREE.Mesh; dir: THREE.Vector3; t: number; speed: number }[] = [];
  const _up = new THREE.Vector3(0, 1, 0);
  const rayMat = new THREE.MeshBasicMaterial({
    color: 0xfef9c3,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  for (let i = 0; i < 24; i++) {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / 24);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const dir = new THREE.Vector3(
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi),
      Math.sin(phi) * Math.sin(theta),
    ).normalize();
    const mesh = new THREE.Mesh(rayGeo, rayMat.clone());
    mesh.quaternion.setFromUnitVectors(_up, dir);
    group.add(mesh);
    rays.push({ mesh, dir, t: (i / 24) % 1, speed: 0.52 + (i % 3) * 0.1 });
  }
  rayMat.dispose();

  let elapsed = 0;
  const update = (dt: number) => {
    elapsed += dt;
    const pulse = 1 + Math.sin(elapsed * 2.8) * 0.1;
    glintSprite.scale.set(radius * 5.4 * pulse, radius * 5.4 * pulse, 1);

    for (const r of rays) {
      r.t = (r.t + dt * r.speed) % 1;
      const dist = radius * (1.2 + r.t * 2.15);
      r.mesh.position.copy(r.dir).multiplyScalar(dist);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity =
        Math.sin(r.t * Math.PI) * 0.88;
    }
  };

  return { group, update };
}

/**
 * Venus "Retrograde Backwards Spin" 3D motion-graphics effect:
 * Inverted 177.36° polar axis rod (arrowhead pointing south) + sweeping glowing
 * curved equatorial ribbon arrows turning clockwise (backward: Sun rises West, sets East).
 */
export function createRetrogradeSpinGroup(radius: number): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();
  // Match Venus's exact 177.36° inverted obliquity (2.64° off vertical)
  group.rotation.z = THREE.MathUtils.degToRad(180 - 177.36);

  // 1. Inverted polar axis shaft with downward-pointing south/north-flip indicator
  const axisMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.03, radius * 0.03, radius * 3.15, 10),
    axisMat,
  );
  group.add(shaft);

  // Arrowhead at the bottom pole (representing 177.36° axial inversion!)
  const southCone = new THREE.Mesh(
    new THREE.ConeGeometry(radius * 0.14, radius * 0.36, 12),
    axisMat,
  );
  southCone.position.y = -radius * 1.66;
  southCone.rotation.x = Math.PI;
  group.add(southCone);

  // Subtle top polar cap marker
  const northDot = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.075, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xfda4af }),
  );
  northDot.position.y = radius * 1.56;
  group.add(northDot);

  // 2. Rotating equatorial retrograde ribbon arcs (3 glowing amber-cyan curved arrows sweeping backwards)
  const spinnerGroup = new THREE.Group();
  const arcR = radius * 1.48;
  const arrowMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.92,
  });
  const coneGeo = new THREE.ConeGeometry(radius * 0.11, radius * 0.32, 10);

  for (let i = 0; i < 3; i++) {
    const baseAngle = (i / 3) * Math.PI * 2;
    const span = Math.PI * 0.48;
    const pts: THREE.Vector3[] = [];
    const segs = 24;
    for (let s = 0; s <= segs; s++) {
      // Sweep clockwise when viewed from above (+Y): angle increases => (cos, 0, sin) turns clockwise!
      const a = baseAngle + (s / segs) * span;
      pts.push(new THREE.Vector3(Math.cos(a) * arcR, 0, Math.sin(a) * arcR));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 24, radius * 0.032, 8, false),
      arrowMat,
    );
    spinnerGroup.add(tube);

    // Arrowhead at leading clockwise tip
    const tipAngle = baseAngle + span;
    const tipPos = new THREE.Vector3(Math.cos(tipAngle) * arcR, 0, Math.sin(tipAngle) * arcR);
    const tangent = new THREE.Vector3(-Math.sin(tipAngle), 0, Math.cos(tipAngle)).normalize();
    const head = new THREE.Mesh(coneGeo, arrowMat);
    head.position.copy(tipPos);
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    spinnerGroup.add(head);
  }
  group.add(spinnerGroup);

  // 3. Outer subtle orbital-comparison reference ring (225-day orbit vs 243-day spin)
  const refPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    refPts.push(new THREE.Vector3(Math.cos(a) * radius * 1.85, 0, Math.sin(a) * radius * 1.85));
  }
  const refRing = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(refPts),
    new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 }),
  );
  group.add(refRing);

  const update = (dt: number) => {
    // Rotate clockwise around +Y (negative rotation.y in Three.js turns clockwise from above!)
    spinnerGroup.rotation.y -= dt * 0.85;
  };

  return { group, update };
}

/**
 * Venus "Active Volcanic Plumes" particle group layered over the Magellan volcanic surface.
 */
export function createVolcanicPlumeGroup(radius: number): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();
  const emberGeo = new THREE.SphereGeometry(radius * 0.032, 6, 6);

  // Eruption vents aligned near our procedural shield volcano coordinates
  const vents = [
    new THREE.Vector3(0.45, 0.25, 0.86).normalize(),
    new THREE.Vector3(-0.84, -0.18, 0.51).normalize(),
    new THREE.Vector3(0.44, -0.34, -0.83).normalize(),
    new THREE.Vector3(0.88, -0.08, 0.45).normalize(),
  ];

  const embers: {
    mesh: THREE.Mesh;
    vent: THREE.Vector3;
    jitter: THREE.Vector3;
    t: number;
    speed: number;
    mat: THREE.MeshBasicMaterial;
  }[] = [];

  for (let v = 0; v < vents.length; v++) {
    const vent = vents[v];
    for (let k = 0; k < 8; k++) {
      const mat = new THREE.MeshBasicMaterial({
        color: k % 2 === 0 ? 0xf97316 : 0xfde047,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(emberGeo, mat);
      const jitter = new THREE.Vector3(
        (Math.random() - 0.5) * 0.22,
        (Math.random() - 0.5) * 0.22,
        (Math.random() - 0.5) * 0.22,
      );
      group.add(mesh);
      embers.push({
        mesh,
        vent,
        jitter,
        t: (k / 8 + v * 0.19) % 1,
        speed: 0.55 + Math.random() * 0.35,
        mat,
      });
    }
  }

  // Subtle low-altitude glowing volcanic haze rim
  const haze = createFresnelAtmosphere(radius * 1.03, '#f97316');
  group.add(haze);

  const update = (dt: number) => {
    for (const e of embers) {
      e.t = (e.t + dt * e.speed) % 1;
      const alt = radius * (1.01 + e.t * 0.48);
      e.mesh.position
        .copy(e.vent)
        .multiplyScalar(alt)
        .addScaledVector(e.jitter, radius * e.t);
      const scale = 0.65 + (1 - e.t) * 0.85;
      e.mesh.scale.setScalar(scale);
      e.mat.opacity = Math.sin(e.t * Math.PI) * 0.88;
    }
  };

  return { group, update };
}

/**
 * Venus "92× Earth Crushing Pressure & Sister Planet Scale" 3D motion-graphics effect:
 * Inward-pulsing compression shells + radial inward pressure needles pressing down from all sides,
 * framed inside a crisp cyan Earth-diameter ghost wireframe (1.053× Venus radius) showing
 * how nearly identical in size Earth and Venus truly are.
 */
export function createPressureCrusherGroup(radius: number): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();

  // 1. Earth-scale ghost comparison wireframe (Earth = 12,742 km vs Venus = 12,104 km => 1.053×)
  const earthScaleRatio = 12742 / 12104;
  const earthGhost = new THREE.Mesh(
    new THREE.SphereGeometry(radius * earthScaleRatio * 1.04, 24, 18),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    }),
  );
  group.add(earthGhost);

  // 2. Inward-collapsing amber-crimson pressure shells (visualizing 92 bar crushing atmosphere)
  const shells: { mesh: THREE.Mesh; phase: number; mat: THREE.MeshBasicMaterial }[] = [];
  const shellGeo = new THREE.SphereGeometry(radius, 24, 18);
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i === 0 ? 0xf59e0b : 0xf43f5e,
      wireframe: true,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(shellGeo, mat);
    group.add(mesh);
    shells.push({ mesh, phase: i / 3, mat });
  }

  // 3. Bold radial inward force arrows pressing from outer atmosphere onto the surface
  const coneGeo = new THREE.ConeGeometry(radius * 0.12, radius * 0.4, 10);
  const needles: {
    mesh: THREE.Mesh;
    dir: THREE.Vector3;
    t: number;
    speed: number;
    mat: THREE.MeshBasicMaterial;
  }[] = [];
  const _up = new THREE.Vector3(0, 1, 0);
  const _inward = new THREE.Vector3();

  for (let i = 0; i < 26; i++) {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / 26);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const dir = new THREE.Vector3(
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi),
      Math.sin(phi) * Math.sin(theta),
    ).normalize();

    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xfbbf24 : 0xf43f5e,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(coneGeo, mat);
    _inward.copy(dir).negate();
    mesh.quaternion.setFromUnitVectors(_up, _inward);
    group.add(mesh);
    needles.push({ mesh, dir, t: (i / 26) % 1, speed: 0.62 + (i % 4) * 0.08, mat });
  }

  const update = (dt: number) => {
    earthGhost.rotation.y += dt * 0.12;

    for (const s of shells) {
      s.phase = (s.phase + dt * 0.42) % 1;
      // Contracts inward from 1.95r down to 1.08r
      const scale = 1.95 - s.phase * 0.87;
      s.mesh.scale.setScalar(scale);
      s.mat.opacity = Math.sin(s.phase * Math.PI) * 0.52;
    }

    for (const n of needles) {
      n.t = (n.t + dt * n.speed) % 1;
      const dist = radius * (2.1 - n.t * 0.9);
      n.mesh.position.copy(n.dir).multiplyScalar(dist);
      n.mat.opacity = 0.25 + Math.sin(n.t * Math.PI) * 0.72;
    }
  };

  return { group, update };
}

/**
 * Mars "Iron-Oxide Rust & Global Dust Storm" 3D scientific overlay:
 * Swirling ferric dust ribbons + suspended rust-orange fine particles orbiting just above
 * the Martian limb, framed by a warm rust-amber Fresnel dust veil.
 */
export function createMarsRustDustGroup(radius: number): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();

  // Warm iron-oxide dust limb glow
  group.add(createFresnelAtmosphere(radius * 1.055, '#ea580c'));

  // Three sweeping equatorial/mid-latitude dust storm jet bands
  const dustBands: { mesh: THREE.Mesh; speed: number }[] = [];
  for (let b = 0; b < 3; b++) {
    const latOffset = (b - 1) * radius * 0.34;
    const bandR = Math.sqrt(Math.max(0.2, radius * radius - latOffset * latOffset)) * 1.13;
    const bandGeo = new THREE.TorusGeometry(bandR, radius * 0.024, 8, 64, Math.PI * 1.35);
    const bandMat = new THREE.MeshBasicMaterial({
      color: b === 1 ? 0xfb923c : 0xdc2626,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(bandGeo, bandMat);
    mesh.rotation.x = Math.PI / 2 + (b - 1) * 0.14;
    mesh.position.y = latOffset;
    mesh.rotation.z = b * 2.1;
    group.add(mesh);
    dustBands.push({ mesh, speed: 0.75 + b * 0.22 });
  }

  // Swirling fine rust-oxide dust motes
  const moteGeo = new THREE.SphereGeometry(radius * 0.024, 6, 6);
  const motes: {
    mesh: THREE.Mesh;
    angle: number;
    lat: number;
    alt: number;
    speed: number;
    mat: THREE.MeshBasicMaterial;
  }[] = [];

  for (let i = 0; i < 44; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? 0xfdba74 : i % 3 === 1 ? 0xf97316 : 0xef4444,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(moteGeo, mat);
    const angle = (i / 44) * Math.PI * 2;
    const lat = ((i % 9) - 4) * 0.16;
    const alt = radius * (1.1 + (i % 5) * 0.055);
    group.add(mesh);
    motes.push({ mesh, angle, lat, alt, speed: 0.65 + (i % 4) * 0.18, mat });
  }

  let elapsed = 0;
  const update = (dt: number) => {
    elapsed += dt;
    for (const band of dustBands) {
      band.mesh.rotation.z += dt * band.speed;
    }
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      m.angle += dt * m.speed;
      const cosLat = Math.cos(m.lat);
      m.mesh.position.set(
        Math.cos(m.angle) * cosLat * m.alt,
        Math.sin(m.lat) * m.alt + Math.sin(elapsed * 2.2 + i) * radius * 0.03,
        Math.sin(m.angle) * cosLat * m.alt,
      );
      m.mat.opacity = 0.38 + 0.45 * (0.5 + 0.5 * Math.sin(elapsed * 3.0 + i));
    }
  };

  return { group, update };
}

/**
 * Mars "Olympus Mons (21.9 km) & Valles Marineris (4,000 km)" 3D Topographic Survey Overlay:
 * Pulsing amber summit elevation rings rising from the Olympus Mons shield region plus
 * a glowing equatorial rift scanner tracing the 4,000 km Valles Marineris canyon scar.
 */
export function createMarsOlympusVallesGroup(radius: number): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();
  const _up = new THREE.Vector3(0, 1, 0);

  // 1. Olympus Mons vertical elevation spike + concentric topographic radar rings
  const olympusDir = new THREE.Vector3(0.42, 0.34, 0.84).normalize();
  const beaconGroup = new THREE.Group();
  beaconGroup.position.copy(olympusDir).multiplyScalar(radius * 1.01);
  beaconGroup.quaternion.setFromUnitVectors(_up, olympusDir);

  // Vertical summit mast (scaled dramatically to convey 3x Mt. Everest height)
  const mastHeight = radius * 0.62;
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.014, radius * 0.045, mastHeight, 12),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.92,
    }),
  );
  mast.position.y = mastHeight * 0.5;
  beaconGroup.add(mast);

  const summitCap = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.055, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xfef08a }),
  );
  summitCap.position.y = mastHeight;
  beaconGroup.add(summitCap);

  const topoRings: { mesh: THREE.Mesh; phase: number; mat: THREE.MeshBasicMaterial }[] = [];
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i === 0 ? 0xfde047 : 0xf97316,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.12, radius * 0.155, 32), mat);
    ring.rotation.x = Math.PI / 2;
    beaconGroup.add(ring);
    topoRings.push({ mesh: ring, phase: i / 3, mat });
  }
  group.add(beaconGroup);

  // 2. Valles Marineris 4,000 km equatorial canyon rift arc
  const canyonPts: THREE.Vector3[] = [];
  const canyonR = radius * 1.045;
  for (let i = 0; i <= 36; i++) {
    const frac = i / 36;
    const lon = -0.35 + frac * 1.15; // ~4,000 km span (~66° longitude)
    const lat = -0.18 + Math.sin(frac * Math.PI) * 0.05;
    canyonPts.push(
      new THREE.Vector3(
        Math.cos(lat) * Math.sin(lon) * canyonR,
        Math.sin(lat) * canyonR,
        Math.cos(lat) * Math.cos(lon) * canyonR,
      ),
    );
  }
  const canyonCurve = new THREE.CatmullRomCurve3(canyonPts);
  const canyonTube = new THREE.Mesh(
    new THREE.TubeGeometry(canyonCurve, 40, radius * 0.022, 8, false),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
    }),
  );
  group.add(canyonTube);

  // Animated canyon scan pulse traveling along Valles Marineris
  const scanDot = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.052, 10, 10),
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.95,
    }),
  );
  group.add(scanDot);

  let elapsed = 0;
  const update = (dt: number) => {
    elapsed += dt;
    for (const tr of topoRings) {
      tr.phase = (tr.phase + dt * 0.55) % 1;
      tr.mesh.position.y = tr.phase * mastHeight;
      const sc = 0.65 + tr.phase * 1.35;
      tr.mesh.scale.setScalar(sc);
      tr.mat.opacity = Math.sin(tr.phase * Math.PI) * 0.85;
    }
    const scanT = (elapsed * 0.32) % 1;
    canyonCurve.getPointAt(scanT, scanDot.position);
    summitCap.scale.setScalar(0.9 + Math.sin(elapsed * 5.0) * 0.18);
  };

  return { group, update };
}

/**
 * Mars "Lost Magnetic Field & Solar Wind Atmospheric Stripping" 3D scientific diagram:
 * Sun-aligned golden solar wind spears strike Mars directly (with only faint broken magnetic
 * stubs instead of Earth's protective magnetosphere), ripping pale cyan CO₂ atmospheric wisps
 * off the nightside tail into space.
 */
export function createMarsSolarStripGroup(
  radius: number,
  getSunDirection: () => THREE.Vector3,
): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();
  const alignedRoot = new THREE.Group();
  group.add(alignedRoot);

  // Thin fading atmospheric rim
  alignedRoot.add(createFresnelAtmosphere(radius * 1.07, '#93c5fd'));

  // Weak, fragmented crustal magnetic field stubs (showing loss of global dipole)
  const stubMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.42,
  });
  for (let i = 0; i < 6; i++) {
    const az = (i / 6) * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 12; s++) {
      const f = s / 12;
      const rLoop = radius * (1.02 + Math.sin(f * Math.PI) * 0.28);
      const lat = -0.35 + f * 0.7;
      pts.push(
        new THREE.Vector3(
          Math.cos(lat) * Math.cos(az) * rLoop,
          Math.sin(lat) * rLoop,
          Math.cos(lat) * Math.sin(az) * rLoop,
        ),
      );
    }
    alignedRoot.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), stubMat));
  }

  // Incoming solar wind streaks from +X (Sun side) toward Mars
  const windGeo = new THREE.CylinderGeometry(radius * 0.018, radius * 0.018, radius * 0.65, 6);
  windGeo.rotateZ(Math.PI / 2);
  const windParticles: {
    mesh: THREE.Mesh;
    y0: number;
    z0: number;
    t: number;
    speed: number;
    mat: THREE.MeshBasicMaterial;
  }[] = [];

  for (let i = 0; i < 24; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xfde047 : 0xfbbf24,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(windGeo, mat);
    const ang = (i / 24) * Math.PI * 2;
    const spread = radius * (0.28 + (i % 5) * 0.28);
    alignedRoot.add(mesh);
    windParticles.push({
      mesh,
      y0: Math.sin(ang) * spread,
      z0: Math.cos(ang) * spread,
      t: (i / 24) % 1,
      speed: 0.62 + (i % 4) * 0.09,
      mat,
    });
  }

  // Stripped atmospheric ions streaming away on the -X anti-solar tail
  const ionGeo = new THREE.SphereGeometry(radius * 0.055, 8, 8);
  const ions: {
    mesh: THREE.Mesh;
    y0: number;
    z0: number;
    t: number;
    speed: number;
    mat: THREE.MeshBasicMaterial;
  }[] = [];

  for (let i = 0; i < 28; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0x7dd3fc : 0xbae6fd,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ionGeo, mat);
    const ang = (i / 28) * Math.PI * 2;
    const ringR = radius * (0.45 + (i % 4) * 0.22);
    alignedRoot.add(mesh);
    ions.push({
      mesh,
      y0: Math.sin(ang) * ringR,
      z0: Math.cos(ang) * ringR,
      t: (i / 28) % 1,
      speed: 0.48 + (i % 5) * 0.08,
      mat,
    });
  }

  const _xAxis = new THREE.Vector3(1, 0, 0);
  const _quat = new THREE.Quaternion();

  const update = (dt: number) => {
    const sunDir = getSunDirection();
    _quat.setFromUnitVectors(_xAxis, sunDir);
    alignedRoot.quaternion.copy(_quat);

    for (const w of windParticles) {
      w.t = (w.t + dt * w.speed) % 1;
      // Travel from +4.4r toward +0.9r (striking the dayside atmosphere)
      const x = radius * (4.4 - w.t * 3.5);
      w.mesh.position.set(x, w.y0, w.z0);
      w.mat.opacity = Math.sin(w.t * Math.PI) * 0.92;
    }

    for (const ion of ions) {
      ion.t = (ion.t + dt * ion.speed) % 1;
      // Escaping off the limb and sweeping out to -4.6r
      const x = -radius * (0.7 + ion.t * 3.9);
      const flare = 1 + ion.t * 0.85;
      ion.mesh.position.set(x, ion.y0 * flare, ion.z0 * flare);
      ion.mesh.scale.setScalar(0.65 + ion.t * 1.15);
      ion.mat.opacity = Math.sin(ion.t * Math.PI) * 0.78;
    }
  };

  return { group, update };
}

/**
 * Mars "Ancient Liquid Water & Polar Ice Caps" 3D scientific overlay:
 * Crisp icy cyan-white rings crowning both North & South poles plus shimmering ancient-ocean
 * pulse bands over the northern lowlands (Vastitas Borealis).
 */
export function createMarsIceWaterGroup(radius: number): {
  group: THREE.Group;
  update: (dt: number) => void;
} {
  const group = new THREE.Group();

  // Translucent ancient-ocean cyan shimmer over the northern hemisphere
  const ancientOceanMat = new THREE.MeshBasicMaterial({
    color: 0x0ea5e9,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const northernSea = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.028, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.42),
    ancientOceanMat,
  );
  group.add(northernSea);

  // North and South polar water/CO2 ice cap glowing beacons
  const polarHalos: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseScale: number }[] = [];
  for (const sign of [1, -1]) {
    const capGeo = new THREE.RingGeometry(radius * 0.22, radius * 0.44, 36);
    const capMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.rotation.x = Math.PI / 2;
    cap.position.y = sign * radius * 0.98;
    group.add(cap);
    polarHalos.push({ mesh: cap, mat: capMat, baseScale: sign > 0 ? 1.05 : 0.85 });
  }

  // Rising ice-crystal & water-vapor telemetry droplets near the northern cap
  const dropGeo = new THREE.SphereGeometry(radius * 0.028, 8, 8);
  const drops: {
    mesh: THREE.Mesh;
    angle: number;
    t: number;
    speed: number;
    mat: THREE.MeshBasicMaterial;
  }[] = [];
  for (let i = 0; i < 20; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0x7dd3fc : 0xf0f9ff,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(dropGeo, mat);
    group.add(mesh);
    drops.push({
      mesh,
      angle: (i / 20) * Math.PI * 2,
      t: (i / 20) % 1,
      speed: 0.38 + (i % 4) * 0.08,
      mat,
    });
  }

  let elapsed = 0;
  const update = (dt: number) => {
    elapsed += dt;
    ancientOceanMat.opacity = 0.16 + 0.12 * (0.5 + 0.5 * Math.sin(elapsed * 2.1));

    for (let i = 0; i < polarHalos.length; i++) {
      const h = polarHalos[i];
      const pulse = 1 + Math.sin(elapsed * 2.6 + i * Math.PI) * 0.12;
      h.mesh.scale.setScalar(h.baseScale * pulse);
      h.mat.opacity = 0.58 + 0.25 * (0.5 + 0.5 * Math.sin(elapsed * 2.6 + i));
    }

    for (const d of drops) {
      d.t = (d.t + dt * d.speed) % 1;
      d.angle += dt * 0.35;
      const lat = 0.55 + d.t * 0.72;
      const rAlt = radius * (1.06 + Math.sin(d.t * Math.PI) * 0.18);
      d.mesh.position.set(
        Math.cos(lat) * Math.cos(d.angle) * rAlt,
        Math.sin(lat) * rAlt,
        Math.cos(lat) * Math.sin(d.angle) * rAlt,
      );
      d.mat.opacity = Math.sin(d.t * Math.PI) * 0.85;
    }
  };

  return { group, update };
}

interface HelicalRibbonRuntime {
  body: CelestialBody;
  parentBody?: CelestialBody;
  mesh: THREE.Mesh;
  positions: Float32Array;
  colors: Float32Array;
  spine: THREE.Line;
  spinePositions: Float32Array;
  spineColors: Float32Array;
  segments: number;
  trailSimSpan: number;
  baseHalfWidth: number;
  headColor: THREE.Color;
  midColor: THREE.Color;
  tailColor: THREE.Color;
}

/**
 * Helper: creates ONE sleek, richly-colored orbital trajectory line passing through
 * the exact center of each planetary body (zero flat white planes!):
 * 1. Ultra-slim Gaussian-falloff radial glow thread (NormalBlending + toneMapped: false)
 *    whose opacity smoothly vanishes before the strip edge -> reads as a single round laser line!
 * 2. Crisp pure-color centerline THREE.Line spine guaranteed >= 1px even from 500 units away!
 */
function createCrossedRibbonMesh(segments: number): {
  mesh: THREE.Mesh;
  positions: Float32Array;
  colors: Float32Array;
  spine: THREE.Line;
  spinePositions: Float32Array;
  spineColors: Float32Array;
} {
  // 2 orthogonal slim strips (A & B) with radial edge coordinate aCross in [-1, +1]
  const vertsPerSample = 4;
  const vertexCount = (segments + 1) * vertsPerSample;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const crossAttr = new Float32Array(vertexCount);
  const alphaAttr = new Float32Array(vertexCount);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const base = i * 4;
    crossAttr[base + 0] = -1;
    crossAttr[base + 1] = 1;
    crossAttr[base + 2] = -1;
    crossAttr[base + 3] = 1;

    const u = i / Math.max(1, segments);
    const tailFeather = u > 0.92 ? Math.max(0.04, (1 - u) / 0.08) : 1.0;
    const longitudinalAlpha = (0.38 + 0.62 * Math.pow(1 - u, 0.58)) * tailFeather;
    alphaAttr[base + 0] = longitudinalAlpha;
    alphaAttr[base + 1] = longitudinalAlpha;
    alphaAttr[base + 2] = longitudinalAlpha;
    alphaAttr[base + 3] = longitudinalAlpha;
  }

  for (let i = 0; i < segments; i++) {
    const a0 = i * 4;
    const a1 = i * 4 + 1;
    const b0 = i * 4 + 2;
    const b1 = i * 4 + 3;
    const na0 = (i + 1) * 4;
    const na1 = (i + 1) * 4 + 1;
    const nb0 = (i + 1) * 4 + 2;
    const nb1 = (i + 1) * 4 + 3;

    // Strip A
    indices.push(a0, a1, na0, a1, na1, na0);
    // Strip B
    indices.push(b0, b1, nb0, b1, nb1, nb0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aCross', new THREE.BufferAttribute(crossAttr, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphaAttr, 1));
  geo.setIndex(indices);

  // Smooth Gaussian radial falloff + NormalBlending => crisp round colored line, ZERO flat white planes!
  const mat = new THREE.ShaderMaterial({
    vertexShader: `
      attribute vec3 color;
      attribute float aCross;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vCross;
      varying float vAlpha;
      void main() {
        vColor = color;
        vCross = aCross;
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vCross;
      varying float vAlpha;
      void main() {
        float d = abs(vCross);
        // Tight luminous core right along the body centerline + soft edge-free halo
        float core = exp(-d * d * 14.0);
        float halo = exp(-d * d * 3.8) * 0.32;
        float alpha = clamp((core + halo) * vAlpha, 0.0, 0.94);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(vColor, alpha);
      }
    `,
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;

  // Paired razor-sharp pure-color centerline THREE.Line spine passing through exact body center
  const spinePositions = new Float32Array((segments + 1) * 3);
  const spineColors = new Float32Array((segments + 1) * 3);
  const spineGeo = new THREE.BufferGeometry();
  spineGeo.setAttribute('position', new THREE.BufferAttribute(spinePositions, 3));
  spineGeo.setAttribute('color', new THREE.BufferAttribute(spineColors, 3));

  const spineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.96,
    blending: THREE.NormalBlending,
    depthWrite: false,
    toneMapped: false,
  });

  const spine = new THREE.Line(spineGeo, spineMat);
  spine.frustumCulled = false;
  spine.renderOrder = 6;

  return { mesh, positions, colors, spine, spinePositions, spineColors };
}

export interface SolarHelicalController {
  group: THREE.Group;
  update: (dt: number) => void;
  getSunWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  getSunTangent: (out: THREE.Vector3) => THREE.Vector3;
  getGalacticNormal: (out: THREE.Vector3) => THREE.Vector3;
  getGalacticCorePos: (out: THREE.Vector3) => THREE.Vector3;
  getGalacticAxis: (out: THREE.Vector3) => THREE.Vector3;
  getCurrentArc: () => number;
  getPointAtArc: (arcLen: number, out: THREE.Vector3) => THREE.Vector3;
  getTangentAtArc: (arcLen: number, out: THREE.Vector3) => THREE.Vector3;
  getNormalAtArc: (arcLen: number, out: THREE.Vector3) => THREE.Vector3;
  getBloom: () => number;
}

/**
 * "How the Solar System Actually Moves" — Sagittarius A* Supermassive Black Hole
 * + Fast-Orbiting 3D Galactic Helical Solar System Engine:
 * - Places a dramatic 3D Sagittarius A* Supermassive Black Hole (pitch-black Event Horizon,
 *   incandescent Photon Ring, swirling Keplerian Relativistic Accretion Disk, Gargantua-style
 *   Gravitational Lensing Arch, Twin Relativistic Polar Jets, and a 6,000-star 4-arm Milky Way
 *   Spiral Galaxy) right at the exact center of the Sun's circular galactic orbit (R = 195).
 * - The Sun physically launches from (0,0,0) and whips VERY FAST (>1 full 360°+ revolution over 60s)
 *   around Sagittarius A* carrying the ENTIRE full-detail Solar System (all 8 planets, Pluto,
 *   moons, rings, belts, spacecraft).
 * - Every planet and key moon carves dual-layer ULTRA-VISIBLE neon 3D corkscrew trails
 *   (wide toneMapped:false volumetric glowing ribbon + razor-sharp centerline THREE.Line spine)
 *   locked in galactic world space so the spirals blaze unmistakably at every camera distance!
 */
export function createSolarHelicalMotionGroup(
  bodies: CelestialBody[],
  primaryStarId: string,
  getSimTime: () => number,
  getSimSpeed: () => number,
): SolarHelicalController {
  const group = new THREE.Group();

  // Real Solar System ecliptic tilt to galactic direction of motion (~60.2 deg)
  const T0 = new THREE.Vector3(0, 0.8660254, -0.5).normalize(); // Initial forward tangent at theta=0
  const N0 = new THREE.Vector3(-1, 0, 0); // Inward radial vector pointing straight to Sagittarius A*
  const B0 = new THREE.Vector3().crossVectors(T0, N0).normalize(); // Galactic north polar axis
  const GALACTIC_RADIUS = 205; // Mean radius around Sagittarius A* (non-circular rosette swings 176..234, clearing Pluto & accretion disk!)
  const SUN_GALACTIC_SPEED = 3.35; // Sweeps >420° fast around Sagittarius A* over 61s with ~1.8:1 planetary coils
  const RAMP_SIM_SEC = 2.6; // Snappy C2 ignition right as Shot 2 starts

  const startSimTime = getSimTime();

  const bodyMap = new Map<string, CelestialBody>();
  for (const b of bodies) bodyMap.set(b.id, b);
  const primaryStar = bodyMap.get(primaryStarId);
  const sunRadius = primaryStar ? primaryStar.radius : 5.2;

  // Smooth C2 arc-length function s(simTime): 0 before launch, snappy ramp, then blazing cruise
  const computeArcLength = (simTime: number): number => {
    const u = simTime - startSimTime;
    if (u <= 0) return 0;
    if (u < RAMP_SIM_SEC) {
      return (SUN_GALACTIC_SPEED * u * u) / (2 * RAMP_SIM_SEC);
    }
    return SUN_GALACTIC_SPEED * (u - RAMP_SIM_SEC * 0.5);
  };

  // True NON-CIRCULAR undulating 3D galactic rosette-wave orbit around Sagittarius A*:
  // 1. Radial epicyclic oscillation (swings inward to perigalacticon & outward to apogalacticon)
  // 2. Vertical carousel/dolphin bobbing weaving above & below the butterfly-flapping Milky Way plane
  // Satisfies P(0) = (0, 0, 0) for seamless launch from Shot 1!
  const _corePosMath = new THREE.Vector3(
    N0.x * GALACTIC_RADIUS,
    N0.y * GALACTIC_RADIUS,
    N0.z * GALACTIC_RADIUS,
  );
  const _ptA = new THREE.Vector3();
  const _ptB = new THREE.Vector3();
  const _tanTmp = new THREE.Vector3();

  const computePointAtArc = (arcLen: number, out: THREE.Vector3): THREE.Vector3 => {
    const theta = arcLen / GALACTIC_RADIUS;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    // Non-circular radial epicycle (±14%) + vertical sinusoidal bobbing (±34 units, 3.5 waves/rev)
    const r = GALACTIC_RADIUS * (1.0 + 0.14 * Math.sin(theta * 1.65));
    const zBob = 34.0 * Math.sin(theta * 3.5);
    out.set(
      _corePosMath.x + T0.x * (r * sinT) - N0.x * (r * cosT) + B0.x * zBob,
      _corePosMath.y + T0.y * (r * sinT) - N0.y * (r * cosT) + B0.y * zBob,
      _corePosMath.z + T0.z * (r * sinT) - N0.z * (r * cosT) + B0.z * zBob,
    );
    return out;
  };

  // Exact instantaneous 3D forward tangent along the undulating non-circular wave path
  const computeTangentAtArc = (arcLen: number, out: THREE.Vector3): THREE.Vector3 => {
    const eps = 0.6;
    computePointAtArc(arcLen - eps, _ptA);
    computePointAtArc(arcLen + eps, _ptB);
    out.subVectors(_ptB, _ptA);
    if (out.lengthSq() < 1e-8) {
      out.copy(T0);
    } else {
      out.normalize();
    }
    return out;
  };

  // Instantaneous inward normal pointing radially toward Sagittarius A* (orthogonalized to 3D tangent)
  const computeNormalAtArc = (arcLen: number, out: THREE.Vector3): THREE.Vector3 => {
    computePointAtArc(arcLen, _ptA);
    computeTangentAtArc(arcLen, _tanTmp);
    out.subVectors(_corePosMath, _ptA);
    const proj = out.dot(_tanTmp);
    out.addScaledVector(_tanTmp, -proj);
    if (out.lengthSq() < 1e-8) {
      out.copy(N0);
    } else {
      out.normalize();
    }
    return out;
  };

  const currentSunPos = new THREE.Vector3(0, 0, 0);
  const currentSunTangent = T0.clone();
  const currentGalacticNormal = N0.clone();
  let currentArcLen = 0;

  // Helper: write BOTH wide volumetric ribbon AND crisp centerline spine with zero GC churn
  const _tan = new THREE.Vector3();
  const _sideA = new THREE.Vector3();
  const _sideB = new THREE.Vector3();
  const _refUp = new THREE.Vector3(0, 1, 0);
  const _refAlt = new THREE.Vector3(1, 0, 0);
  const _cTmp = new THREE.Color();
  const _cSpine = new THREE.Color();
  const _white = new THREE.Color(0xffffff);

  const writeRibbonVertices = (
    pts: THREE.Vector3[],
    positions: Float32Array,
    colors: Float32Array,
    spinePositions: Float32Array,
    spineColors: Float32Array,
    baseHalfWidth: number,
    headColor: THREE.Color,
    midColor: THREE.Color,
    tailColor: THREE.Color,
    taperPower = 0.44,
    headBoost = 1.48,
  ) => {
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      if (i === 0) {
        _tan.subVectors(pts[1], p);
      } else if (i === n - 1) {
        _tan.subVectors(p, pts[n - 2]);
      } else {
        _tan.subVectors(pts[i + 1], pts[i - 1]);
      }
      if (_tan.lengthSq() < 1e-8) {
        _tan.copy(currentSunTangent);
      } else {
        _tan.normalize();
      }

      const ref = Math.abs(_tan.y) > 0.92 ? _refAlt : _refUp;
      _sideA.crossVectors(_tan, ref).normalize();
      _sideB.crossVectors(_tan, _sideA).normalize();

      const u = i / Math.max(1, n - 1);
      // Slim, uniform laser-thread radius (gentle taper so it reads as ONE crisp centerline!)
      const width = baseHalfWidth * (0.62 + 0.38 * Math.pow(1 - u, taperPower));

      if (u < 0.14) {
        _cTmp.copy(headColor).lerp(midColor, u / 0.14);
      } else {
        _cTmp.copy(midColor).lerp(tailColor, (u - 0.14) / 0.86);
      }
      // Rich, saturated planet color — NEVER overdriven to clipped flat white!
      const tailFeather = u > 0.92 ? Math.max(0.06, (1 - u) / 0.08) : 1.0;
      const lum = (0.58 + 0.42 * Math.pow(1 - u, 0.52)) * (u < 0.08 ? Math.min(1.12, headBoost) : 1.0);
      const r = Math.min(1.0, _cTmp.r * lum);
      const g = Math.min(1.0, _cTmp.g * lum);
      const b = Math.min(1.0, _cTmp.b * lum);

      const baseIdx = i * 12;
      positions[baseIdx + 0] = p.x - _sideA.x * width;
      positions[baseIdx + 1] = p.y - _sideA.y * width;
      positions[baseIdx + 2] = p.z - _sideA.z * width;

      positions[baseIdx + 3] = p.x + _sideA.x * width;
      positions[baseIdx + 4] = p.y + _sideA.y * width;
      positions[baseIdx + 5] = p.z + _sideA.z * width;

      positions[baseIdx + 6] = p.x - _sideB.x * width;
      positions[baseIdx + 7] = p.y - _sideB.y * width;
      positions[baseIdx + 8] = p.z - _sideB.z * width;

      positions[baseIdx + 9] = p.x + _sideB.x * width;
      positions[baseIdx + 10] = p.y + _sideB.y * width;
      positions[baseIdx + 11] = p.z + _sideB.z * width;

      for (let v = 0; v < 4; v++) {
        colors[baseIdx + v * 3 + 0] = r;
        colors[baseIdx + v * 3 + 1] = g;
        colors[baseIdx + v * 3 + 2] = b;
      }

      // Crisp pure-color centerline spine right through the exact center of the planet!
      const sIdx = i * 3;
      spinePositions[sIdx + 0] = p.x;
      spinePositions[sIdx + 1] = p.y;
      spinePositions[sIdx + 2] = p.z;

      _cSpine.copy(_cTmp).lerp(_white, u < 0.1 ? 0.14 : 0.04);
      const spineFade = (0.48 + 0.52 * Math.pow(1 - u, 0.5)) * tailFeather;
      spineColors[sIdx + 0] = Math.min(1.0, _cSpine.r * spineFade);
      spineColors[sIdx + 1] = Math.min(1.0, _cSpine.g * spineFade);
      spineColors[sIdx + 2] = Math.min(1.0, _cSpine.b * spineFade);
    }
  };

  // =========================================================================
  // 1. SAGITTARIUS A* SUPERMASSIVE BLACK HOLE + 4-ARM MILKY WAY SPIRAL GALAXY
  // =========================================================================
  const coreCenter = new THREE.Vector3(
    N0.x * GALACTIC_RADIUS,
    N0.y * GALACTIC_RADIUS,
    N0.z * GALACTIC_RADIUS,
  );

  // Align Sagittarius A* & Milky Way disk to the EXACT galactic orbital plane (X=N0, Y=B0, Z=T0)
  const sgrAGroup = new THREE.Group();
  sgrAGroup.position.copy(coreCenter);
  const galBasis = new THREE.Matrix4().makeBasis(N0, B0, T0);
  sgrAGroup.quaternion.setFromRotationMatrix(galBasis);
  group.add(sgrAGroup);

  // 1a. Pitch-black Event Horizon shadow sphere (pure gravitational void at the center)
  const eventHorizonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(15.5, 48, 36),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      toneMapped: false,
    }),
  );
  eventHorizonMesh.renderOrder = 2;
  sgrAGroup.add(eventHorizonMesh);

  // 1b. Blazing Relativistic Photon Ring Fresnel shell hugging the Event Horizon
  const photonRingMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        float ndotv = clamp(abs(dot(vNormal, vViewDir)), 0.0, 1.0);
        float rim = pow(1.0 - ndotv, 2.6);
        float innerSharp = smoothstep(0.55, 0.96, 1.0 - ndotv);
        float angle = atan(vLocalPos.z, vLocalPos.x);
        float shimmer = 0.85 + 0.15 * sin(angle * 5.0 - uTime * 3.8);
        vec3 col = mix(vec3(1.0, 0.42, 0.06), vec3(1.0, 0.96, 0.82), innerSharp);
        float alpha = clamp((rim * 1.15 + innerSharp * 0.85) * shimmer, 0.0, 1.0);
        gl_FragColor = vec4(col * (1.25 + innerSharp * 0.6), alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
    toneMapped: false,
  });
  const photonRingMesh = new THREE.Mesh(
    new THREE.SphereGeometry(18.2, 48, 36),
    photonRingMat,
  );
  photonRingMesh.renderOrder = 3;
  sgrAGroup.add(photonRingMesh);

  // 1c. Swirling Keplerian Relativistic Accretion Disk (custom animated plasma GLSL shader)
  const buildAccretionRingGeo = (innerR: number, outerR: number, segs: number) => {
    const geo = new THREE.RingGeometry(innerR, outerR, segs, 1);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const rx = pos.getX(i);
      const ry = pos.getY(i);
      const dist = Math.sqrt(rx * rx + ry * ry);
      const rNorm = (dist - innerR) / Math.max(0.001, outerR - innerR);
      const ang = (Math.atan2(ry, rx) + Math.PI) / (Math.PI * 2);
      uv.setXY(i, rNorm, ang);
    }
    return geo;
  };

  const accretionDiskMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float r = clamp(vUv.x, 0.0, 1.0);
        float a = vUv.y * 6.2831853;
        // Differential Keplerian swirl (faster closer to the Event Horizon!)
        float swirl = a + 10.5 * pow(1.0 - r, 1.35) - uTime * (2.6 + 2.8 * (1.0 - r));
        float bands = 0.55 + 0.45 * sin(swirl * 3.0 + sin(r * 22.0 - uTime * 2.4) * 1.4);
        float fine = 0.65 + 0.35 * sin(swirl * 8.0 - r * 30.0 + uTime * 3.2);
        float hotRing = exp(-pow((r - 0.08) / 0.11, 2.0));
        float body = smoothstep(0.0, 0.06, r) * pow(1.0 - r, 1.45);
        // Subtle Doppler relativistic beaming (one side slightly hotter)
        float doppler = 0.82 + 0.28 * cos(a - 0.8);

        vec3 innerCol = vec3(1.0, 0.97, 0.84);
        vec3 midCol = vec3(1.0, 0.54, 0.12);
        vec3 outerCol = vec3(0.68, 0.18, 0.58);
        vec3 col = mix(innerCol, midCol, smoothstep(0.05, 0.42, r));
        col = mix(col, outerCol, smoothstep(0.45, 0.95, r));

        float intensity = (hotRing * 1.45 + body * (0.48 + 0.72 * bands * fine)) * doppler;
        float alpha = clamp(intensity * 0.95, 0.0, 0.96);
        gl_FragColor = vec4(col * (1.05 + hotRing * 0.75), alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const mainAccretionGeo = buildAccretionRingGeo(17.2, 68, 128);
  mainAccretionGeo.rotateX(Math.PI / 2); // Lie flat in Sagittarius A*'s galactic orbital plane
  const mainAccretionMesh = new THREE.Mesh(mainAccretionGeo, accretionDiskMat);
  mainAccretionMesh.renderOrder = 3;
  sgrAGroup.add(mainAccretionMesh);

  // 1d. Gargantua-style Gravitational Lensing Upper/Lower Halo Arches (bent light over the black hole!)
  const lensingArchMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float r = clamp(vUv.x, 0.0, 1.0);
        float a = vUv.y * 6.2831853;
        float shimmer = 0.72 + 0.28 * sin(a * 4.0 - uTime * 2.8 + r * 10.0);
        float glow = smoothstep(0.0, 0.08, r) * pow(1.0 - r, 1.9);
        vec3 col = mix(vec3(1.0, 0.92, 0.68), vec3(0.96, 0.42, 0.14), smoothstep(0.08, 0.72, r));
        float alpha = clamp(glow * shimmer * 0.72, 0.0, 0.75);
        gl_FragColor = vec4(col * 1.15, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const lensingArchGeo1 = buildAccretionRingGeo(17.0, 44, 96);
  const lensingArch1 = new THREE.Mesh(lensingArchGeo1, lensingArchMat);
  lensingArch1.renderOrder = 3;
  sgrAGroup.add(lensingArch1);

  const lensingArchGeo2 = buildAccretionRingGeo(17.0, 42, 96);
  lensingArchGeo2.rotateY(Math.PI / 2);
  const lensingArch2 = new THREE.Mesh(lensingArchGeo2, lensingArchMat);
  lensingArch2.renderOrder = 3;
  sgrAGroup.add(lensingArch2);

  // 1e. Twin Relativistic Polar Jets shooting along ±Galactic North Axis (B0)
  const polarJetMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        // vUv.y goes 0 (base near black hole) to 1 (tip out in deep space)
        float h = clamp(vUv.y, 0.0, 1.0);
        float pulse = 0.65 + 0.35 * sin(h * 18.0 - uTime * 6.5);
        float fade = smoothstep(0.0, 0.12, h) * pow(1.0 - h, 1.55);
        vec3 col = mix(vec3(0.98, 0.88, 0.62), vec3(0.45, 0.72, 1.0), smoothstep(0.0, 0.45, h));
        col = mix(col, vec3(0.62, 0.36, 0.98), smoothstep(0.45, 1.0, h));
        gl_FragColor = vec4(col, fade * pulse * 0.46);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const jetHeight = 148;
  const northJetGeo = new THREE.CylinderGeometry(16, 2.6, jetHeight, 24, 1, true);
  northJetGeo.translate(0, 18 + jetHeight * 0.5, 0);
  const northJet = new THREE.Mesh(northJetGeo, polarJetMat);
  northJet.renderOrder = 3;
  sgrAGroup.add(northJet);

  const southJetGeo = new THREE.CylinderGeometry(2.6, 16, jetHeight, 24, 1, true);
  southJetGeo.translate(0, -(18 + jetHeight * 0.5), 0);
  // Flip UV.y so south jet pulses outward from the black hole too
  const southUv = southJetGeo.attributes.uv;
  for (let i = 0; i < southUv.count; i++) {
    southUv.setY(i, 1 - southUv.getY(i));
  }
  const southJet = new THREE.Mesh(southJetGeo, polarJetMat);
  southJet.renderOrder = 3;
  sgrAGroup.add(southJet);

  // Soft radiant black-hole gravitational halo sprite
  const coreCanvas = document.createElement('canvas');
  coreCanvas.width = 256;
  coreCanvas.height = 256;
  const cctx = coreCanvas.getContext('2d')!;
  const grad = cctx.createRadialGradient(128, 128, 16, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255, 245, 210, 0.0)');
  grad.addColorStop(0.18, 'rgba(255, 198, 92, 0.58)');
  grad.addColorStop(0.44, 'rgba(234, 88, 12, 0.28)');
  grad.addColorStop(0.72, 'rgba(99, 102, 241, 0.14)');
  grad.addColorStop(1, 'rgba(4, 7, 14, 0)');
  cctx.fillStyle = grad;
  cctx.fillRect(0, 0, 256, 256);
  const coreTex = new THREE.CanvasTexture(coreCanvas);
  coreTex.colorSpace = THREE.SRGBColorSpace;
  const coreSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: coreTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  coreSprite.scale.set(175, 175, 1);
  sgrAGroup.add(coreSprite);

  // 1f. GPU-ACCELERATED BUTTERFLY-FLAPPING 4-ARM MILKY WAY SPIRAL GALAXY
  //     Zero square boxes! Combines:
  //     (1) Continuous volumetric 4-arm logarithmic spiral plasma/dust GLSL disk (8,640 quads)
  //         warping & flapping like real Milky Way butterfly wings (Gaia S-warp + m=2 flap!)
  //     (2) 24,000 GPU-shader smooth circular Airy-disk stars riding the exact same butterfly wave!
  let seed = 4291337;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const milkyWaySpiralGroup = new THREE.Group();
  sgrAGroup.add(milkyWaySpiralGroup);

  // High-resolution polar ring mesh for silky continuous spiral arms + butterfly wing flexing
  const mwDiskGeo = new THREE.RingGeometry(50, 420, 180, 48);
  mwDiskGeo.rotateX(Math.PI / 2);
  const milkyWayDiskMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      uniform float uTime;
      varying float vRadius;
      varying float vAngle;
      void main() {
        vec3 pos = position;
        float r = length(pos.xz);
        float angle = atan(pos.z, pos.x);
        // Real Gaia Milky Way S-warp + animated butterfly-wing galactic flapping!
        float warpMask = smoothstep(50.0, 395.0, r);
        float butterfly = cos(2.0 * angle - uTime * 0.22) * sin(uTime * 0.88) * 44.0;
        float sWarp = sin(angle - uTime * 0.16) * 24.0;
        float ripple = sin(r * 0.036 - uTime * 1.15) * 7.5;
        pos.y += (butterfly + sWarp + ripple) * warpMask * warpMask;
        vRadius = r;
        vAngle = angle;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying float vRadius;
      varying float vAngle;
      void main() {
        float rNorm = clamp((vRadius - 50.0) / 370.0, 0.0, 1.0);
        // Smooth logarithmic 4-arm Milky Way spiral structure (Perseus, Scutum-Centaurus, Norma, Sagittarius)
        float logR = log(max(1.0, vRadius / 50.0));
        float spiralPhase = 4.0 * (vAngle - logR * 3.15);
        float majorArm = pow(0.5 + 0.5 * cos(spiralPhase), 2.1);
        float subArm = pow(0.5 + 0.5 * cos(spiralPhase * 2.0 + 1.15 + sin(vRadius * 0.045) * 1.3), 2.6) * 0.45;
        // Organic cosmic dust lanes & flocculent wispy star-cloud texture
        float wisp = 0.62 + 0.38 * sin(vAngle * 7.0 - vRadius * 0.055 + cos(vAngle * 3.0 + vRadius * 0.024) * 2.1);
        float dustRift = smoothstep(-0.35, 0.55, sin(spiralPhase + 1.55 + sin(vRadius * 0.06) * 0.9));
        float barGlow = exp(-rNorm * 4.4) * (0.65 + 0.35 * cos(2.0 * vAngle));

        float radialEnv = smoothstep(0.0, 0.11, rNorm) * pow(1.0 - rNorm, 1.32);
        float density = (barGlow * 0.85 + (majorArm + subArm) * wisp * (0.58 + 0.42 * dustRift)) * radialEnv;

        vec3 coreGold = vec3(1.0, 0.82, 0.48);
        vec3 midCyan = vec3(0.42, 0.74, 1.0);
        vec3 outerViolet = vec3(0.56, 0.42, 0.96);
        vec3 h2Rose = vec3(0.95, 0.42, 0.68);

        vec3 col = mix(coreGold, midCyan, smoothstep(0.06, 0.44, rNorm));
        col = mix(col, outerViolet, smoothstep(0.45, 0.92, rNorm));
        float knot = smoothstep(0.76, 0.98, sin(vAngle * 11.0 + vRadius * 0.09) * majorArm);
        col = mix(col, h2Rose, knot * 0.42 * (1.0 - rNorm * 0.5));

        float alpha = clamp(density * 0.42, 0.0, 0.52);
        if (alpha < 0.006) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const milkyWayDiskMesh = new THREE.Mesh(mwDiskGeo, milkyWayDiskMat);
  milkyWayDiskMesh.frustumCulled = false;
  milkyWayDiskMesh.renderOrder = 1;
  milkyWaySpiralGroup.add(milkyWayDiskMesh);

  // 24,000 silky round GPU-shader stars riding the EXACT same butterfly-wing galactic warp!
  const GALAXY_STARS = 24000;
  const galStarPos = new Float32Array(GALAXY_STARS * 3);
  const galStarCol = new Float32Array(GALAXY_STARS * 3);
  const galStarSize = new Float32Array(GALAXY_STARS);
  const galStarPhase = new Float32Array(GALAXY_STARS);
  const galArmWarm = new THREE.Color('#fde68a');
  const galArmAmber = new THREE.Color('#fb923c');
  const galArmWhite = new THREE.Color('#f8fafc');
  const galArmBlue = new THREE.Color('#7dd3fc');
  const galArmViolet = new THREE.Color('#a78bfa');
  const galArmPink = new THREE.Color('#f472b6');

  for (let i = 0; i < GALAXY_STARS; i++) {
    const arm = i % 4;
    const tR = Math.pow(nextRand(), 0.85);
    const radius = 52 + tR * 365;
    // Match exact logarithmic spiral equation of milkyWayDiskMat!
    const logR = Math.log(Math.max(1.0, radius / 50.0));
    const baseAngle = (arm / 4) * Math.PI * 2 + logR * 3.15;
    // Tighter Gaussian-like star distribution around each spiral arm
    const gauss = (nextRand() + nextRand() + nextRand() - 1.5) * 0.68;
    const spread = gauss * (0.38 + tR * 0.46);
    const theta = baseAngle + spread;
    const thickness = (nextRand() + nextRand() - 1.0) * (18 * (1 - tR * 0.62) + 5.5);

    galStarPos[i * 3 + 0] = Math.cos(theta) * radius;
    galStarPos[i * 3 + 1] = thickness;
    galStarPos[i * 3 + 2] = Math.sin(theta) * radius;

    if (tR < 0.24) {
      _cTmp.copy(galArmWarm).lerp(galArmAmber, nextRand() * 0.55);
    } else if (i % 19 === 0) {
      _cTmp.copy(galArmPink);
    } else if (i % 5 === 0) {
      _cTmp.copy(galArmWhite);
    } else {
      _cTmp.copy(galArmBlue).lerp(galArmViolet, tR * 0.62);
    }
    const bright = (0.38 + nextRand() * 0.62) * (1.0 - tR * 0.22);
    galStarCol[i * 3 + 0] = _cTmp.r * bright;
    galStarCol[i * 3 + 1] = _cTmp.g * bright;
    galStarCol[i * 3 + 2] = _cTmp.b * bright;

    // Power-law stellar sizes: mostly fine pinpoint stardust + occasional bright OB supergiants
    const big = nextRand();
    galStarSize[i] = big > 0.96 ? 4.4 + nextRand() * 2.4 : 1.3 + Math.pow(big, 2.2) * 2.6;
    galStarPhase[i] = nextRand() * Math.PI * 2;
  }

  const galStarGeo = new THREE.BufferGeometry();
  galStarGeo.setAttribute('position', new THREE.BufferAttribute(galStarPos, 3));
  galStarGeo.setAttribute('aColor', new THREE.BufferAttribute(galStarCol, 3));
  galStarGeo.setAttribute('aSize', new THREE.BufferAttribute(galStarSize, 1));
  galStarGeo.setAttribute('aPhase', new THREE.BufferAttribute(galStarPhase, 1));

  const galStarMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      uniform float uTime;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vec3 pos = position;
        float r = length(pos.xz);
        float angle = atan(pos.z, pos.x);
        // Exact synchronized Milky Way butterfly-wing flapping warp!
        float warpMask = smoothstep(50.0, 395.0, r);
        float butterfly = cos(2.0 * angle - uTime * 0.22) * sin(uTime * 0.88) * 44.0;
        float sWarp = sin(angle - uTime * 0.16) * 24.0;
        float ripple = sin(r * 0.036 - uTime * 1.15) * 7.5;
        pos.y += (butterfly + sWarp + ripple) * warpMask * warpMask;

        vColor = aColor;
        vTwinkle = 0.82 + 0.18 * sin(uTime * 2.4 + aPhase);
        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp(aSize * (340.0 / max(24.0, -mvPos.z)), 1.2, 11.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        // Pure analytic circular Airy-disk star — ZERO square edges possible!
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float d2 = dot(uv, uv);
        if (d2 > 1.0) discard;
        float core = exp(-d2 * 10.5);
        float halo = exp(-d2 * 3.0) * 0.34;
        float alpha = clamp((core + halo) * vTwinkle, 0.0, 1.0);
        gl_FragColor = vec4(vColor * (1.0 + core * 0.5), alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const galStarPoints = new THREE.Points(galStarGeo, galStarMat);
  galStarPoints.frustumCulled = false;
  galStarPoints.renderOrder = 2;
  milkyWaySpiralGroup.add(galStarPoints);

  // =========================================================================
  // 2. NON-CIRCULAR UNDULATING 3D GALACTIC WAVE HIGHWAY & MILEPOST GATES
  // =========================================================================
  const galacticRailPts: THREE.Vector3[] = [];
  const railSteps = 440;
  const fullCircumference = Math.PI * 2 * GALACTIC_RADIUS;
  const railTotalArc = fullCircumference * 1.65; // Show 1.65 non-closing rosette-wave revolutions!
  for (let i = 0; i <= railSteps; i++) {
    const arc = (i / railSteps) * railTotalArc;
    galacticRailPts.push(computePointAtArc(arc, new THREE.Vector3()));
  }
  const galacticRailCurve = new THREE.CatmullRomCurve3(galacticRailPts, false);
  const galacticRailMesh = new THREE.Mesh(
    new THREE.TubeGeometry(galacticRailCurve, 440, 0.52, 6, false),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  galacticRailMesh.frustumCulled = false;
  group.add(galacticRailMesh);

  // 44 Stationary Galactic Milepost Gate Rings riding the true undulating 3D wave path!
  const markerGeo = new THREE.RingGeometry(8.2, 9.1, 40);
  const markerMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const _mPos = new THREE.Vector3();
  const _mTan = new THREE.Vector3();
  const _zAxis = new THREE.Vector3(0, 0, 1);
  for (let k = 0; k < 44; k++) {
    const arc = (k / 44) * railTotalArc;
    computePointAtArc(arc, _mPos);
    computeTangentAtArc(arc, _mTan);
    const ring = new THREE.Mesh(markerGeo, markerMat);
    ring.position.copy(_mPos);
    ring.quaternion.setFromUnitVectors(_zAxis, _mTan);
    ring.frustumCulled = false;
    group.add(ring);
  }

  // 4,200 Smooth Circular Local 3D Interstellar Stars (analytic round ShaderMaterial — ZERO squares!)
  const LOCAL_STAR_COUNT = 4200;
  const localStarPos = new Float32Array(LOCAL_STAR_COUNT * 3);
  const localStarCol = new Float32Array(LOCAL_STAR_COUNT * 3);
  const localStarSize = new Float32Array(LOCAL_STAR_COUNT);
  const starPalette = [
    new THREE.Color('#ffffff'),
    new THREE.Color('#bae6fd'),
    new THREE.Color('#fde68a'),
    new THREE.Color('#fed7aa'),
    new THREE.Color('#c7d2fe'),
  ];
  const _sCenter = new THREE.Vector3();
  const _sTan = new THREE.Vector3();
  const _sNorm = new THREE.Vector3();
  const _sBinorm = new THREE.Vector3();

  for (let i = 0; i < LOCAL_STAR_COUNT; i++) {
    const arc = nextRand() * railTotalArc;
    computePointAtArc(arc, _sCenter);
    computeTangentAtArc(arc, _sTan);
    computeNormalAtArc(arc, _sNorm);
    _sBinorm.crossVectors(_sTan, _sNorm).normalize();

    const angle = nextRand() * Math.PI * 2;
    const rad = 16 + Math.pow(nextRand(), 0.78) * 195;
    localStarPos[i * 3 + 0] = _sCenter.x + (_sNorm.x * Math.cos(angle) + _sBinorm.x * Math.sin(angle)) * rad;
    localStarPos[i * 3 + 1] = _sCenter.y + (_sNorm.y * Math.cos(angle) + _sBinorm.y * Math.sin(angle)) * rad;
    localStarPos[i * 3 + 2] = _sCenter.z + (_sNorm.z * Math.cos(angle) + _sBinorm.z * Math.sin(angle)) * rad;

    const c = starPalette[i % starPalette.length];
    const bright = 0.56 + nextRand() * 0.44;
    localStarCol[i * 3 + 0] = c.r * bright;
    localStarCol[i * 3 + 1] = c.g * bright;
    localStarCol[i * 3 + 2] = c.b * bright;
    localStarSize[i] = 1.6 + Math.pow(nextRand(), 2.0) * 3.4;
  }

  const localStarGeo = new THREE.BufferGeometry();
  localStarGeo.setAttribute('position', new THREE.BufferAttribute(localStarPos, 3));
  localStarGeo.setAttribute('aColor', new THREE.BufferAttribute(localStarCol, 3));
  localStarGeo.setAttribute('aSize', new THREE.BufferAttribute(localStarSize, 1));
  const localStars = new THREE.Points(
    localStarGeo,
    new THREE.ShaderMaterial({
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        varying vec3 vColor;
        void main() {
          vColor = aColor;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (280.0 / max(20.0, -mvPos.z)), 1.3, 9.5);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          vec2 uv = gl_PointCoord * 2.0 - 1.0;
          float d2 = dot(uv, uv);
          if (d2 > 1.0) discard;
          float core = exp(-d2 * 11.0);
          float halo = exp(-d2 * 3.2) * 0.3;
          gl_FragColor = vec4(vColor, clamp(core + halo, 0.0, 1.0));
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  localStars.frustumCulled = false;
  group.add(localStars);

  // 640 stationary 3D speed-streaks along the entire 1.65-rev undulating corridor for blazing velocity feel
  const STREAK_COUNT = 640;
  const streakPos = new Float32Array(STREAK_COUNT * 6);
  const streakCol = new Float32Array(STREAK_COUNT * 6);
  for (let i = 0; i < STREAK_COUNT; i++) {
    const arc = nextRand() * railTotalArc;
    computePointAtArc(arc, _sCenter);
    computeTangentAtArc(arc, _sTan);
    computeNormalAtArc(arc, _sNorm);
    _sBinorm.crossVectors(_sTan, _sNorm).normalize();

    const angle = nextRand() * Math.PI * 2;
    const rad = 16 + Math.pow(nextRand(), 0.72) * 125;
    const len = 7.5 + nextRand() * 12.0;
    const bx = _sCenter.x + (_sNorm.x * Math.cos(angle) + _sBinorm.x * Math.sin(angle)) * rad;
    const by = _sCenter.y + (_sNorm.y * Math.cos(angle) + _sBinorm.y * Math.sin(angle)) * rad;
    const bz = _sCenter.z + (_sNorm.z * Math.cos(angle) + _sBinorm.z * Math.sin(angle)) * rad;

    streakPos[i * 6 + 0] = bx;
    streakPos[i * 6 + 1] = by;
    streakPos[i * 6 + 2] = bz;
    streakPos[i * 6 + 3] = bx - _sTan.x * len;
    streakPos[i * 6 + 4] = by - _sTan.y * len;
    streakPos[i * 6 + 5] = bz - _sTan.z * len;

    const c = i % 3 === 0 ? starPalette[2] : starPalette[1];
    streakCol[i * 6 + 0] = c.r * 0.82;
    streakCol[i * 6 + 1] = c.g * 0.82;
    streakCol[i * 6 + 2] = c.b * 0.82;
    streakCol[i * 6 + 3] = c.r * 0.1;
    streakCol[i * 6 + 4] = c.g * 0.1;
    streakCol[i * 6 + 5] = c.b * 0.1;
  }
  const streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
  streakGeo.setAttribute('color', new THREE.BufferAttribute(streakCol, 3));
  const speedStreaks = new THREE.LineSegments(
    streakGeo,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  speedStreaks.frustumCulled = false;
  group.add(speedStreaks);

  // =========================================================================
  // 3. SUN-ATTACHED MOVING VFX (Travels FAST with the Sun around Sagittarius A*!)
  // =========================================================================
  const sunRig = new THREE.Group();
  group.add(sunRig);

  const corona = createSolarCoronaFlares(sunRadius);
  sunRig.add(corona.group);

  // Sculpted Heliosphere Bow Shock aligned to the Sun's instantaneous velocity tangent
  const bowShockGroup = new THREE.Group();
  const bowShellGeo = new THREE.SphereGeometry(
    sunRadius * 3.55,
    36,
    22,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.58,
  );
  bowShellGeo.scale(1.0, 1.48, 1.0);
  const bowShellMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        float rim = 1.0 - abs(dot(vNormal, vViewDir));
        float wave = 0.72 + 0.28 * sin(vLocalPos.y * 0.45 - uTime * 5.4);
        float nose = smoothstep(-0.2, 1.0, normalize(vLocalPos).y);
        float alpha = (pow(rim, 1.55) * 0.82 + nose * 0.28) * wave * uOpacity;
        vec3 col = mix(vec3(0.24, 0.82, 1.0), vec3(1.0, 0.92, 0.42), nose);
        gl_FragColor = vec4(col * 1.15, clamp(alpha, 0.0, 0.88));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const bowShell = new THREE.Mesh(bowShellGeo, bowShellMat);
  bowShell.position.y = sunRadius * 0.24;
  bowShockGroup.add(bowShell);

  // 8 shimmering heliospheric slipstream arcs sweeping back around the inner planets
  const slipstreamMats: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 18; s++) {
      const f = s / 18;
      const rad = sunRadius * (0.45 + Math.sin(f * Math.PI * 0.72) * 3.55 + f * 1.75);
      const y = sunRadius * (4.2 - f * 9.2);
      pts.push(new THREE.Vector3(Math.cos(angle) * rad, y, Math.sin(angle) * rad));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xfbbf24 : 0x38bdf8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    slipstreamMats.push(mat);
    bowShockGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.16, 6, false), mat));
  }
  sunRig.add(bowShockGroup);

  // Subtle 60° tilted ecliptic reference ring traveling with the Sun
  const eclipticGuideGeo = new THREE.RingGeometry(22.3, 23.4, 96);
  eclipticGuideGeo.rotateX(Math.PI / 2);
  const eclipticGuideMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  sunRig.add(new THREE.Mesh(eclipticGuideGeo, eclipticGuideMat));

  // =========================================================================
  // 4. WORLD-SPACE BLAZING SUN WAKE, FUTURE PATH & PHOTON PULSES
  // =========================================================================
  const SUN_WAKE_SEGS = 240;
  const sunWake = createCrossedRibbonMesh(SUN_WAKE_SEGS);
  group.add(sunWake.mesh);
  group.add(sunWake.spine);
  const sunWakePts = Array.from({ length: SUN_WAKE_SEGS + 1 }, () => new THREE.Vector3());

  const SUN_FUTURE_SEGS = 90;
  const sunFuture = createCrossedRibbonMesh(SUN_FUTURE_SEGS);
  group.add(sunFuture.mesh);
  group.add(sunFuture.spine);
  const sunFuturePts = Array.from({ length: SUN_FUTURE_SEGS + 1 }, () => new THREE.Vector3());

  const futurePulses: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }[] = [];
  const pulseGeo = new THREE.ConeGeometry(1.3, 4.4, 8);
  for (let i = 0; i < 18; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xfef08a : 0x7dd3fc,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(pulseGeo, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
    futurePulses.push({ mesh, mat, phase: i / 18 });
  }

  // =========================================================================
  // 5. SLEEK SINGLE-CENTERLINE 3D HELICAL ORBIT LINES (11 BODIES)
  //    One crisp, rich-colored trajectory line passing directly through each body's center
  //    (uniform slender thickness — never wide flat white planes!)
  // =========================================================================
  const RIBBON_CONFIGS: {
    id: string;
    trailSimSpan: number;
    halfWidth: number;
    headHex: string;
    midHex: string;
    tailHex: string;
    segments: number;
  }[] = [
    { id: 'mercury', trailSimSpan: 120, halfWidth: 0.44, headHex: '#e2e8f0', midHex: '#cbd5e1', tailHex: '#64748b', segments: 240 },
    { id: 'venus', trailSimSpan: 155, halfWidth: 0.46, headHex: '#fde047', midHex: '#facc15', tailHex: '#d97706', segments: 260 },
    { id: 'earth', trailSimSpan: 195, halfWidth: 0.5, headHex: '#7dd3fc', midHex: '#38bdf8', tailHex: '#1d4ed8', segments: 280 },
    { id: 'moon', trailSimSpan: 65, halfWidth: 0.24, headHex: '#e2e8f0', midHex: '#cbd5e1', tailHex: '#64748b', segments: 220 },
    { id: 'mars', trailSimSpan: 215, halfWidth: 0.48, headHex: '#fdba74', midHex: '#f97316', tailHex: '#c2410c', segments: 260 },
    { id: 'jupiter', trailSimSpan: 260, halfWidth: 0.52, headHex: '#fcd34d', midHex: '#f59e0b', tailHex: '#b45309', segments: 260 },
    { id: 'saturn', trailSimSpan: 285, halfWidth: 0.52, headHex: '#fef08a', midHex: '#eab308', tailHex: '#a16207', segments: 260 },
    { id: 'titan', trailSimSpan: 75, halfWidth: 0.24, headHex: '#fcd34d', midHex: '#f59e0b', tailHex: '#b45309', segments: 180 },
    { id: 'uranus', trailSimSpan: 300, halfWidth: 0.5, headHex: '#67e8f9', midHex: '#22d3ee', tailHex: '#0891b2', segments: 220 },
    { id: 'neptune', trailSimSpan: 310, halfWidth: 0.5, headHex: '#93c5fd', midHex: '#3b82f6', tailHex: '#1d4ed8', segments: 220 },
    { id: 'pluto', trailSimSpan: 315, halfWidth: 0.44, headHex: '#e9d5ff', midHex: '#c084fc', tailHex: '#7e22ce', segments: 200 },
  ];

  const ribbons: HelicalRibbonRuntime[] = [];
  const ribbonPointScratch: THREE.Vector3[][] = [];

  for (const cfg of RIBBON_CONFIGS) {
    const body = bodyMap.get(cfg.id);
    if (!body) continue;
    const parentBody =
      body.parentId && body.parentId !== primaryStarId ? bodyMap.get(body.parentId) : undefined;
    const { mesh, positions, colors, spine, spinePositions, spineColors } =
      createCrossedRibbonMesh(cfg.segments);
    group.add(mesh);
    group.add(spine);
    ribbons.push({
      body,
      parentBody,
      mesh,
      positions,
      colors,
      spine,
      spinePositions,
      spineColors,
      segments: cfg.segments,
      trailSimSpan: cfg.trailSimSpan,
      baseHalfWidth: cfg.halfWidth,
      headColor: new THREE.Color(cfg.headHex),
      midColor: new THREE.Color(cfg.midHex),
      tailColor: new THREE.Color(cfg.tailHex),
    });
    ribbonPointScratch.push(
      Array.from({ length: cfg.segments + 1 }, () => new THREE.Vector3()),
    );
  }

  const sunWakeHead = new THREE.Color('#fef08a');
  const sunWakeMid = new THREE.Color('#fbbf24');
  const sunWakeTail = new THREE.Color('#ea580c');
  const sunFutureHead = new THREE.Color('#fde68a');
  const sunFutureMid = new THREE.Color('#f59e0b');
  const sunFutureTail = new THREE.Color('#38bdf8');

  const _sunPast = new THREE.Vector3();
  const _pulseNext = new THREE.Vector3();
  const _pulseDir = new THREE.Vector3();
  const _upAxis = new THREE.Vector3(0, 1, 0);

  let elapsed = 0;
  let currentBloom = 0;

  const update = (dt: number) => {
    elapsed += dt;
    corona.update(dt);

    // Animate Sagittarius A* accretion disk, photon ring, gravitational lensing & butterfly-flapping Milky Way!
    photonRingMat.uniforms.uTime.value = elapsed;
    accretionDiskMat.uniforms.uTime.value = elapsed;
    lensingArchMat.uniforms.uTime.value = elapsed;
    polarJetMat.uniforms.uTime.value = elapsed;
    milkyWayDiskMat.uniforms.uTime.value = elapsed;
    galStarMat.uniforms.uTime.value = elapsed;
    milkyWaySpiralGroup.rotation.y = elapsed * 0.085;

    const rawBloom = Math.min(1, elapsed / 1.35);
    currentBloom = rawBloom * rawBloom * (3 - 2 * rawBloom);

    const simTime = getSimTime();
    const simSpeed = Math.max(0.5, getSimSpeed());
    currentArcLen = computeArcLength(simTime);

    // Advance the Sun's TRUE world position & instantaneous galactic orientation around Sagittarius A*
    computePointAtArc(currentArcLen, currentSunPos);
    computeTangentAtArc(currentArcLen, currentSunTangent);
    computeNormalAtArc(currentArcLen, currentGalacticNormal);

    sunRig.position.copy(currentSunPos);
    bowShockGroup.quaternion.setFromUnitVectors(_upAxis, currentSunTangent);

    bowShellMat.uniforms.uTime.value = elapsed;
    bowShellMat.uniforms.uOpacity.value = currentBloom * 0.98;
    for (let i = 0; i < slipstreamMats.length; i++) {
      slipstreamMats[i].opacity =
        currentBloom * (0.42 + 0.22 * Math.sin(elapsed * 3.8 + i * 0.8));
    }

    // 1. Update Sun's sleek golden centerline wake wrapping around Sagittarius A*!
    const wakeArcSpan = Math.min(currentArcLen + 18 * currentBloom, 940);
    for (let i = 0; i <= SUN_WAKE_SEGS; i++) {
      const f = i / SUN_WAKE_SEGS;
      computePointAtArc(currentArcLen - f * wakeArcSpan, sunWakePts[i]);
    }
    writeRibbonVertices(
      sunWakePts,
      sunWake.positions,
      sunWake.colors,
      sunWake.spinePositions,
      sunWake.spineColors,
      0.85 * currentBloom,
      sunWakeHead,
      sunWakeMid,
      sunWakeTail,
      0.42,
      1.1,
    );
    (sunWake.mesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (sunWake.mesh.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (sunWake.spine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (sunWake.spine.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    // 2. Update Sun's slender curved future orbital path line ahead of the moving Sun
    const futureArcSpan = 220 * currentBloom;
    for (let i = 0; i <= SUN_FUTURE_SEGS; i++) {
      const f = i / SUN_FUTURE_SEGS;
      computePointAtArc(currentArcLen + f * futureArcSpan, sunFuturePts[i]);
    }
    writeRibbonVertices(
      sunFuturePts,
      sunFuture.positions,
      sunFuture.colors,
      sunFuture.spinePositions,
      sunFuture.spineColors,
      0.38 * currentBloom,
      sunFutureHead,
      sunFutureMid,
      sunFutureTail,
      0.48,
      1.05,
    );
    (sunFuture.mesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (sunFuture.mesh.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (sunFuture.spine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (sunFuture.spine.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    // Animate 18 glowing directional pulses racing ahead of the Sun around Sagittarius A*
    for (let i = 0; i < futurePulses.length; i++) {
      const p = futurePulses[i];
      p.phase = (p.phase + dt * 0.42 * Math.min(2.4, 0.85 + simSpeed * 0.14)) % 1;
      const aheadArc = currentArcLen + 11 + p.phase * Math.max(20, futureArcSpan - 12);
      computePointAtArc(aheadArc, p.mesh.position);
      computePointAtArc(aheadArc + 2.8, _pulseNext);
      _pulseDir.subVectors(_pulseNext, p.mesh.position);
      if (_pulseDir.lengthSq() > 1e-6) {
        _pulseDir.normalize();
        p.mesh.quaternion.setFromUnitVectors(_upAxis, _pulseDir);
      }
      const env = Math.sin(p.phase * Math.PI);
      p.mat.opacity = currentBloom * env * 0.96;
      p.mesh.scale.setScalar(0.84 + env * 0.68);
    }

    // 3. Update ALL 11 planetary + Moon + Titan dual-layer helical trails LOCKED IN GALACTIC SPACE!
    const availableSimHistory = Math.max(0.05, simTime - startSimTime);
    for (let rIdx = 0; rIdx < ribbons.length; rIdx++) {
      const r = ribbons[rIdx];
      const pts = ribbonPointScratch[rIdx];
      const def = r.body;
      const parent = r.parentBody;
      const segs = r.segments;
      const effectiveSpan = Math.min(r.trailSimSpan, availableSimHistory);

      for (let i = 0; i <= segs; i++) {
        const f = i / segs;
        const pastTime = simTime - f * effectiveSpan;
        const pastArc = computeArcLength(pastTime);
        computePointAtArc(pastArc, _sunPast);

        if (parent) {
          const parentAngle = parent.initialPhaseRad + pastTime * parent.orbitSpeed;
          const pPos = computeOrbitalPosition(
            parent.orbitRadius,
            parent.orbitEccentricity,
            parent.orbitInclinationDeg,
            parentAngle,
            parent.orbitLongitudeAscendingNodeDeg ?? 0,
            parent.orbitArgumentOfPeriapsisDeg ?? 0,
          );
          const moonAngle = def.initialPhaseRad + pastTime * def.orbitSpeed;
          const mPos = computeSubOrbitPosition(
            pPos,
            def.orbitRadius,
            def.orbitEccentricity,
            def.orbitInclinationDeg,
            moonAngle,
            def.orbitLongitudeAscendingNodeDeg ?? 0,
            def.orbitArgumentOfPeriapsisDeg ?? 0,
          );
          pts[i].set(_sunPast.x + mPos.x, _sunPast.y + mPos.y, _sunPast.z + mPos.z);
        } else {
          const angle = def.initialPhaseRad + pastTime * def.orbitSpeed;
          const pos = computeOrbitalPosition(
            def.orbitRadius,
            def.orbitEccentricity,
            def.orbitInclinationDeg,
            angle,
            def.orbitLongitudeAscendingNodeDeg ?? 0,
            def.orbitArgumentOfPeriapsisDeg ?? 0,
          );
          pts[i].set(_sunPast.x + pos.x, _sunPast.y + pos.y, _sunPast.z + pos.z);
        }
      }

      writeRibbonVertices(
        pts,
        r.positions,
        r.colors,
        r.spinePositions,
        r.spineColors,
        r.baseHalfWidth * Math.max(0.45, currentBloom),
        r.headColor,
        r.midColor,
        r.tailColor,
        0.44,
        1.5,
      );
      (r.mesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (r.mesh.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      (r.spine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (r.spine.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }
  };

  update(0.016);

  return {
    group,
    update,
    getSunWorldPos: (out) => out.copy(currentSunPos),
    getSunTangent: (out) => out.copy(currentSunTangent),
    getGalacticNormal: (out) => out.copy(currentGalacticNormal),
    getGalacticCorePos: (out) => out.copy(coreCenter),
    getGalacticAxis: (out) => out.copy(B0),
    getCurrentArc: () => currentArcLen,
    getPointAtArc: computePointAtArc,
    getTangentAtArc: computeTangentAtArc,
    getNormalAtArc: computeNormalAtArc,
    getBloom: () => currentBloom,
  };
}




