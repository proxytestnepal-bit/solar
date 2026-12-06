import * as THREE from 'three';
import { RingConfig, TextureStyle } from '../types/astronomy';

// High-precision deterministic noise for photorealistic 1024x512 planetary synthesis
function hash3(x: number, y: number, z: number, seed: number): number {
  const h =
    Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.19) * 43758.5453123;
  return h - Math.floor(h);
}

function noise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const c000 = hash3(ix, iy, iz, seed);
  const c100 = hash3(ix + 1, iy, iz, seed);
  const c010 = hash3(ix, iy + 1, iz, seed);
  const c110 = hash3(ix + 1, iy + 1, iz, seed);
  const c001 = hash3(ix, iy, iz + 1, seed);
  const c101 = hash3(ix + 1, iy, iz + 1, seed);
  const c011 = hash3(ix, iy + 1, iz + 1, seed);
  const c111 = hash3(ix + 1, iy + 1, iz + 1, seed);

  const x00 = c000 + (c100 - c000) * ux;
  const x10 = c010 + (c110 - c010) * ux;
  const x01 = c001 + (c101 - c001) * ux;
  const x11 = c011 + (c111 - c011) * ux;

  const y0 = x00 + (x10 - x00) * uy;
  const y1 = x01 + (x11 - x01) * uy;
  return y0 + (y1 - y0) * uz;
}

function fbm3(x: number, y: number, z: number, seed: number, octaves = 5): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * noise3(x * freq, y * freq, z * freq, seed + i * 17);
    freq *= 2.04;
    amp *= 0.5;
  }
  return val;
}

// Simplified authentic NASA Blue Marble continental polygons [lonDeg, latDeg]
const EARTH_CONTINENTS: [number, number][][] = [
  // North America
  [
    [-168, 66], [-152, 71], [-128, 70], [-95, 72], [-78, 63], [-54, 52],
    [-65, 44], [-75, 36], [-81, 25], [-89, 29], [-97, 26], [-96, 19],
    [-87, 21], [-83, 10], [-78, 8], [-86, 12], [-105, 20], [-115, 30],
    [-124, 41], [-130, 54], [-145, 60], [-162, 59],
  ],
  // Greenland
  [
    [-52, 60], [-42, 61], [-22, 70], [-18, 81], [-45, 83], [-68, 77], [-56, 68],
  ],
  // South America
  [
    [-79, 9], [-72, 12], [-61, 10], [-50, 1], [-35, -6], [-39, -15],
    [-42, -23], [-53, -34], [-64, -42], [-68, -55], [-74, -52], [-73, -38],
    [-71, -18], [-81, -5],
  ],
  // Africa
  [
    [-17, 15], [-6, 36], [10, 37], [25, 32], [33, 31], [43, 12], [51, 11],
    [41, -3], [40, -15], [33, -26], [20, -35], [15, -26], [12, -12],
    [9, 4], [-5, 5], [-16, 11],
  ],
  // Madagascar
  [
    [44, -25], [47, -25], [50, -13], [47, -15], [44, -20],
  ],
  // Europe & Eurasia
  [
    [-9, 37], [-9, 43], [-2, 48], [6, 53], [10, 58], [5, 62], [18, 70],
    [40, 68], [68, 73], [105, 76], [140, 73], [174, 67], [162, 56],
    [141, 53], [135, 42], [127, 36], [121, 31], [114, 22], [108, 12],
    [101, 6], [97, 17], [88, 22], [78, 8], [72, 21], [62, 25],
    [52, 25], [58, 22], [44, 13], [35, 29], [36, 37], [26, 40],
    [16, 41], [12, 45], [4, 43], [-4, 36],
  ],
  // UK & Ireland
  [
    [-6, 50], [2, 51], [-2, 58], [-6, 57],
  ],
  // Japan
  [
    [130, 31], [136, 34], [141, 38], [145, 44], [141, 43], [138, 37], [131, 34],
  ],
  // Indonesia / Borneo / Sumatra
  [
    [96, 5], [105, -5], [118, -8], [118, 4], [109, 2],
  ],
  // Australia
  [
    [114, -22], [122, -17], [131, -12], [137, -15], [143, -11], [153, -27],
    [149, -37], [138, -35], [129, -32], [115, -34], [113, -26],
  ],
  // Antarctica
  [
    [-180, -72], [-120, -73], [-60, -64], [-10, -70], [40, -68], [90, -67],
    [140, -67], [180, -72], [180, -90], [-180, -90],
  ],
];

function lonLatToCanvas(lonDeg: number, latDeg: number, w: number, h: number): [number, number] {
  const x = ((lonDeg + 180) / 360) * w;
  const y = ((90 - latDeg) / 180) * h;
  return [x, y];
}

function createEarthMaskCanvas(w: number, h: number): Uint8ClampedArray {
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = w;
  maskCanvas.height = h;
  const ctx = maskCanvas.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);

  // Softly blurred shelf + sharp inner continent silhouette
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = 7;
  for (const poly of EARTH_CONTINENTS) {
    ctx.beginPath();
    poly.forEach(([lon, lat], i) => {
      const [px, py] = lonLatToCanvas(lon, lat, w, h);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fill();
  }
  return ctx.getImageData(0, 0, w, h).data;
}

// Authentic Lunar Maria centers [u, v, radiusU, radiusV, darkness]
const LUNAR_MARIA: [number, number, number, number, number][] = [
  [0.44, 0.36, 0.085, 0.11, 0.42], // Mare Imbrium
  [0.37, 0.46, 0.095, 0.15, 0.44], // Oceanus Procellarum
  [0.54, 0.37, 0.055, 0.08, 0.4],  // Mare Serenitatis
  [0.58, 0.47, 0.06, 0.075, 0.45], // Mare Tranquillitatis
  [0.64, 0.52, 0.045, 0.07, 0.38], // Mare Fecunditatis
  [0.66, 0.41, 0.032, 0.042, 0.44], // Mare Crisium
  [0.46, 0.58, 0.055, 0.06, 0.34], // Mare Nubium
  [0.39, 0.59, 0.035, 0.045, 0.36], // Mare Humorum
  [0.53, 0.28, 0.075, 0.032, 0.35], // Mare Frigoris
];

// Bright rayed craters [u, v, radius]
const LUNAR_RAY_CRATERS: [number, number, number][] = [
  [0.47, 0.72, 0.025], // Tycho
  [0.43, 0.44, 0.022], // Copernicus
  [0.39, 0.46, 0.015], // Kepler
];

// Authentic Martian Albedo Features [u, v, rx, ry, deltaR, deltaG, deltaB]
const MARS_FEATURES: [number, number, number, number, number, number, number][] = [
  [0.35, 0.53, 0.12, 0.022, -52, -32, -18], // Valles Marineris rift canyon
  [0.24, 0.42, 0.075, 0.09, 28, 12, 4],     // Tharsis Rise & Olympus Mons
  [0.68, 0.46, 0.065, 0.11, -58, -38, -22], // Syrtis Major dark basalt
  [0.45, 0.28, 0.11, 0.09, -42, -26, -16],  // Acidalia Planitia
  [0.72, 0.68, 0.075, 0.085, 34, 18, 10],   // Hellas bright dust basin
  [0.14, 0.58, 0.09, 0.06, -34, -22, -12],  // Solis Planum
];

export interface PlanetTextureBundle {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

const textureCache = new Map<string, PlanetTextureBundle>();

export function createNasaPlanetTextures(
  style: TextureStyle,
  maxAnisotropy: number,
): PlanetTextureBundle {
  const cached = textureCache.get(style);
  if (cached) return cached;

  // Crisp 768x384 resolution for hero Solar System worlds, 384x192 for secondary worlds for fast boot
  const isHero =
    style === 'earth' ||
    style === 'jupiter' ||
    style === 'mars' ||
    style === 'moon' ||
    style === 'saturn' ||
    style === 'sun';
  const width = isHero ? 768 : 384;
  const height = isHero ? 384 : 192;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bumpCtx = bumpCanvas.getContext('2d')!;

  let roughCanvas: HTMLCanvasElement | null = null;
  let roughCtx: CanvasRenderingContext2D | null = null;
  let roughImg: ImageData | null = null;
  if (style === 'earth' || style === 'ocean-exo') {
    roughCanvas = document.createElement('canvas');
    roughCanvas.width = width;
    roughCanvas.height = height;
    roughCtx = roughCanvas.getContext('2d')!;
    roughImg = roughCtx.createImageData(width, height);
  }

  const imgData = ctx.createImageData(width, height);
  const bumpData = bumpCtx.createImageData(width, height);
  const data = imgData.data;
  const bData = bumpData.data;
  const rData = roughImg ? roughImg.data : null;

  const earthMask = style === 'earth' ? createEarthMaskCanvas(width, height) : null;

  const seedMap: Record<TextureStyle, number> = {
    sun: 11,
    'red-dwarf': 17,
    'orange-dwarf': 23,
    mercury: 31,
    venus: 41,
    earth: 53,
    mars: 67,
    jupiter: 79,
    saturn: 89,
    uranus: 97,
    neptune: 109,
    moon: 127,
    io: 139,
    europa: 149,
    titan: 163,
    'ice-moon': 173,
    'rocky-exo': 181,
    'ocean-exo': 197,
    'lava-exo': 211,
  };
  const seed = seedMap[style];

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const lat = (v - 0.5) * Math.PI;
    const latDeg = (0.5 - v) * 180;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    const absLat = Math.abs(v - 0.5) * 2;

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const lon = u * Math.PI * 2;
      const sx = cosLat * Math.cos(lon);
      const sy = sinLat;
      const sz = cosLat * Math.sin(lon);

      const idx = (y * width + x) * 4;
      let r = 128;
      let g = 128;
      let b = 128;
      let bump = 128;
      let rough = 210;

      const n1 = fbm3(sx * 3.0 + 4.0, sy * 3.0 + 4.0, sz * 3.0 + 4.0, seed, 4);
      const n2 = fbm3(sx * 7.5 + 9.0, sy * 7.5 + 9.0, sz * 7.5 + 9.0, seed + 43, 3);

      switch (style) {
        case 'sun': {
          // Authentic NASA SDO 304 Ångström deep crimson-orange-gold active plasma palette (upgraded live from /assets/nasa/solar-flare.jpg)
          const gran = fbm3(sx * 11.0 + 3, sy * 11.0 + 3, sz * 11.0 + 3, seed, 4);
          const superGran = fbm3(sx * 4.5 + 7, sy * 4.5 + 7, sz * 4.5 + 7, seed + 29, 3);
          const activeLoop = superGran > 0.64 ? (superGran - 0.64) * 3.1 : 0;
          const filament = n1 < 0.31 ? 0.38 : n1 < 0.37 ? 0.72 : 1.0;
          r = Math.min(255, (195 + gran * 68 + activeLoop * 55) * filament);
          g = Math.min(255, (48 + gran * 92 + activeLoop * 165) * filament);
          b = Math.min(255, (4 + gran * 22 + activeLoop * 110) * filament);
          bump = gran * 255;
          break;
        }
        case 'red-dwarf': {
          const gran = fbm3(sx * 9 + 2, sy * 9 + 2, sz * 9 + 2, seed, 4);
          const dark = n1 < 0.35 ? 0.5 : 1.0;
          r = Math.min(255, (220 + gran * 40) * dark);
          g = Math.min(255, (48 + gran * 88) * dark);
          b = Math.min(255, (18 + gran * 40) * dark);
          bump = gran * 255;
          break;
        }
        case 'orange-dwarf': {
          const gran = fbm3(sx * 8 + 2, sy * 8 + 2, sz * 8 + 2, seed, 4);
          r = Math.min(255, 244 + gran * 15);
          g = Math.min(255, 108 + gran * 92);
          b = Math.min(255, 34 + gran * 54);
          bump = gran * 255;
          break;
        }
        case 'earth': {
          // Real Blue Marble continent raster + high-freq coastline fractal perturbation
          const maskVal = earthMask ? earthMask[idx] / 255 : 0;
          const coastDetail = (n2 - 0.5) * 0.48 + (n1 - 0.5) * 0.25;
          const landFactor = maskVal + coastDetail;
          const polarIce = absLat > 0.87 - n2 * 0.06;

          if (polarIce) {
            r = 232 + n2 * 18;
            g = 238 + n2 * 14;
            b = 246 + n2 * 8;
            bump = 165;
            rough = 185;
          } else if (landFactor > 0.46) {
            const mtn = fbm3(sx * 9.5 + 3, sy * 9.5 + 3, sz * 9.5 + 3, seed + 55, 4);
            const coastFade = Math.min(1, (landFactor - 0.46) * 4.0);
            // Authentic NASA Blue Marble latitude biome belts: rainforest, Sahara/Arabia/Outback deserts, temperate forests, boreal tundra
            const desertBelt =
              Math.exp(-Math.pow((Math.abs(latDeg) - 24) / 11, 2)) *
              (0.55 + n1 * 0.65);
            const greenBelt = 1 - Math.min(1, desertBelt * 1.15);
            const snowPeak = mtn > 0.77 ? Math.min(1, (mtn - 0.77) * 5.0) : 0;

            const forestR = 30 + n2 * 30;
            const forestG = 86 + n2 * 44;
            const forestB = 34 + n2 * 20;

            const desertR = 194 + n2 * 32;
            const desertG = 158 + n2 * 26;
            const desertB = 104 + n2 * 22;

            r = forestR * greenBelt + desertR * (1 - greenBelt);
            g = forestG * greenBelt + desertG * (1 - greenBelt);
            b = forestB * greenBelt + desertB * (1 - greenBelt);

            // Subtle darker mountain rock shading on medium-high ridges
            if (mtn > 0.62) {
              const rock = Math.min(0.45, (mtn - 0.62) * 2.2);
              r = r * (1 - rock) + 108 * rock;
              g = g * (1 - rock) + 96 * rock;
              b = b * (1 - rock) + 84 * rock;
            }

            if (absLat > 0.68) {
              const tundra = Math.min(1, (absLat - 0.68) * 3.5);
              r = r * (1 - tundra) + 124 * tundra;
              g = g * (1 - tundra) + 132 * tundra;
              b = b * (1 - tundra) + 114 * tundra;
            }

            if (snowPeak > 0) {
              r = r * (1 - snowPeak) + 235 * snowPeak;
              g = g * (1 - snowPeak) + 238 * snowPeak;
              b = b * (1 - snowPeak) + 242 * snowPeak;
            }

            bump = Math.min(255, 134 + coastFade * 36 + mtn * 82);
            rough = 228; // Matte land
          } else {
            // Deep abyssal ocean to turquoise continental shelf
            const shelf = Math.max(0, Math.min(1, (landFactor - 0.16) / 0.3));
            r = 8 + shelf * 24 + n1 * 6;
            g = 28 + shelf * 68 + n1 * 12;
            b = 72 + shelf * 78 + n1 * 20;
            bump = 60;
            rough = 82; // Glossy ocean sunlight reflection!
          }
          break;
        }
        case 'mars': {
          const polarCap = absLat > 0.9 - n2 * 0.04;
          if (polarCap) {
            r = 236;
            g = 228;
            b = 222;
            bump = 195;
          } else {
            const fine = fbm3(sx * 16 + 2, sy * 16 + 2, sz * 16 + 2, seed + 88, 3);
            let dr = 0;
            let dg = 0;
            let db = 0;
            let canyonBump = 0;
            for (const [fu, fv, rx, ry, cr, cg, cb] of MARS_FEATURES) {
              const du = ((u - fu + 1.5) % 1) - 0.5;
              const dv = v - fv;
              const d = Math.sqrt((du / rx) ** 2 + (dv / ry) ** 2);
              if (d < 1.35) {
                const wgt = Math.max(0, 1 - d / 1.35);
                const smooth = wgt * wgt * (3 - 2 * wgt);
                dr += cr * smooth;
                dg += cg * smooth;
                db += cb * smooth;
                if (cr < -40) canyonBump -= 58 * smooth;
              }
            }
            const crater = Math.abs(n2 - 0.5) < 0.045 ? -18 : 0;
            r = 186 + dr + (n1 - 0.5) * 44 + (fine - 0.5) * 28 + crater;
            g = 96 + dg + (n1 - 0.5) * 32 + (fine - 0.5) * 20 + crater * 0.7;
            b = 58 + db + (n1 - 0.5) * 22 + (fine - 0.5) * 14 + crater * 0.5;
            bump = 132 + canyonBump + (fine - 0.5) * 78 + crater * 2.2;
          }
          break;
        }
        case 'moon':
        case 'mercury': {
          const micro = fbm3(sx * 18 + 3, sy * 18 + 3, sz * 18 + 3, seed + 91, 3);
          let val = style === 'moon' ? 164 : 134;
          val += (n1 - 0.5) * 44 + (micro - 0.5) * 34;

          if (style === 'moon') {
            for (const [mu, mv, rx, ry, dark] of LUNAR_MARIA) {
              const du = ((u - mu + 1.5) % 1) - 0.5;
              const dv = v - mv;
              const dist = Math.sqrt((du / rx) ** 2 + (dv / ry) ** 2) + (n2 - 0.5) * 0.32;
              if (dist < 1.1) {
                const f = Math.max(0, 1 - dist / 1.1);
                val *= 1 - dark * f * f;
              }
            }
            for (const [cu, cv, cr] of LUNAR_RAY_CRATERS) {
              const du = ((u - cu + 1.5) % 1) - 0.5;
              const dv = v - cv;
              const d = Math.sqrt(du * du + dv * dv);
              if (d < cr * 5.2) {
                const rayAng = Math.atan2(dv, du);
                const rays = Math.max(0, Math.sin(rayAng * 11 + seed) * Math.cos(rayAng * 7));
                const ejecta = Math.max(0, 1 - d / (cr * 5.2)) * rays * 44;
                val += ejecta;
                if (d < cr) val += d > cr * 0.72 ? 26 : -24;
              }
            }
          }

          // Multi-scale crisp spherical craters
          const cRing = Math.abs(n2 - 0.48);
          const craterVal =
            cRing < 0.036 ? -28 * (1 - cRing / 0.036) : cRing < 0.058 ? 16 : 0;
          val += craterVal;

          r = val * (style === 'mercury' ? 1.03 : 0.99);
          g = val * 0.98;
          b = val * (style === 'mercury' ? 0.93 : 1.01);
          bump = 128 + craterVal * 2.8 + (micro - 0.5) * 85;
          break;
        }
        case 'jupiter': {
          // Juno-inspired high-resolution zonal jet streams, Kelvin-Helmholtz eddies & Great Red Spot
          const warp = fbm3(sx * 5.2 + 2, sy * 9.5 + 2, sz * 5.2 + 2, seed, 4);
          const fineEd = fbm3(sx * 14 + warp * 1.4, sy * 18, sz * 14 + warp * 1.4, seed + 61, 3);
          const yLat = v + (warp - 0.5) * 0.048 + (fineEd - 0.5) * 0.015;

          // Rich alternating cream zones, ochre belts, rust equatorial bands, cool bluish polar hoods
          const z1 = Math.sin(yLat * Math.PI * 16);
          const z2 = Math.cos(yLat * Math.PI * 9 + 0.6);
          const z3 = Math.sin(yLat * Math.PI * 30 + warp * 3.0);

          const dLon = ((u - 0.36 + 1.5) % 1) - 0.5;
          const dLat = v - 0.625;
          const spotDist = Math.sqrt((dLon / 0.068) ** 2 + (dLat / 0.042) ** 2);

          if (spotDist < 1.15) {
            const ang = Math.atan2(dLat / 0.042, dLon / 0.068) + (1.15 - spotDist) * 3.8;
            const spiral = Math.sin(ang * 3 + spotDist * 10) * 0.5 + 0.5;
            const core = Math.max(0, 1 - spotDist / 1.15);
            r = 188 + core * 48 + spiral * 18;
            g = 78 + (1 - core) * 65 + spiral * 24;
            b = 46 + (1 - core) * 52 + spiral * 14;
          } else if (absLat > 0.78) {
            // Polar slate-ochre cyclonic hoods (seen by NASA Juno)
            const p = (absLat - 0.78) / 0.22;
            r = 152 - p * 38 + fineEd * 28;
            g = 142 - p * 28 + fineEd * 24;
            b = 136 - p * 12 + fineEd * 26;
          } else if (z1 > 0.25) {
            // Bright ammonia cream zone
            r = 224 + z3 * 12 + fineEd * 16;
            g = 208 + z3 * 12 + fineEd * 16;
            b = 182 + z3 * 10 + fineEd * 16;
          } else if (z2 > 0.1) {
            // Warm terracotta / rust belt
            r = 192 + z3 * 18 + fineEd * 22;
            g = 128 + z3 * 16 + fineEd * 20;
            b = 84 + z3 * 14 + fineEd * 16;
          } else {
            // Deep sienna / slate-brown shear belt
            r = 148 + z3 * 22 + fineEd * 26;
            g = 104 + z3 * 18 + fineEd * 22;
            b = 74 + z3 * 16 + fineEd * 18;
          }
          bump = 115 + fineEd * 48 + z3 * 16;
          break;
        }
        case 'saturn': {
          const warp = fbm3(sx * 3.5 + 3, sy * 8.5 + 3, sz * 3.5 + 3, seed, 3);
          const fine = fbm3(sx * 10 + 1, sy * 16 + 1, sz * 10 + 1, seed + 33, 3);
          const yLat = v + (warp - 0.5) * 0.025;
          const b1 = Math.sin(yLat * Math.PI * 20) * 0.55 + Math.cos(yLat * Math.PI * 9) * 0.45;
          const polarHex = absLat > 0.84 ? (absLat - 0.84) / 0.16 : 0;

          r = 206 + b1 * 24 + fine * 16 - polarHex * 65;
          g = 184 + b1 * 22 + fine * 14 - polarHex * 42;
          b = 136 + b1 * 18 + fine * 12 - polarHex * 12;
          bump = 122 + b1 * 24 + fine * 14;
          break;
        }
        case 'venus': {
          // JAXA Akatsuki / Mariner 10 inspired sulfuric acid cloud deck with Y-shaped planetary waves
          const chevron = Math.sin(u * Math.PI * 4 + absLat * 4.5 + n1 * 1.4);
          const swirl = fbm3(
            sx * 3.6 + chevron * 0.42 + 4,
            sy * 6.8 + 4,
            sz * 3.6 + n1 * 1.15 + 4,
            seed,
            5,
          );
          const streak = 0.5 + 0.5 * Math.sin(v * Math.PI * 16 + swirl * 3.2 + chevron * 1.1);
          const polarT = Math.max(0, Math.min(1, (absLat - 0.66) / 0.28));
          const polarHood = polarT * polarT * (3 - 2 * polarT) * 0.25;
          const tone = Math.min(1, swirl * 0.65 + streak * 0.35 + polarHood);
          r = 128 + tone * 88;
          g = 86 + tone * 86;
          b = 38 + tone * 66;
          bump = swirl * 190;
          break;
        }
        case 'uranus': {
          const band = Math.sin(v * Math.PI * 8 + n1 * 0.6);
          r = 148 + band * 14 + n2 * 14;
          g = 218 + band * 12 + n2 * 10;
          b = 232 + band * 8 + n2 * 8;
          bump = 128;
          break;
        }
        case 'neptune': {
          const turb = fbm3(sx * 4.5 + 4, sy * 7.2 + 4, sz * 4.5 + 4, seed, 4);
          const band = Math.sin(v * Math.PI * 12 + turb * 1.8);
          const cirrus = n2 > 0.76 && absLat < 0.6 ? 62 : 0;
          r = Math.min(255, 32 + band * 14 + cirrus);
          g = Math.min(255, 76 + band * 22 + turb * 24 + cirrus);
          b = Math.min(255, 192 + band * 28 + turb * 26 + cirrus * 0.4);
          bump = 120 + turb * 35;
          break;
        }
        case 'io': {
          const sulfur = fbm3(sx * 5 + 2, sy * 5 + 2, sz * 5 + 2, seed, 4);
          const caldera = n2 < 0.28 ? 0.32 : 1.0;
          r = (224 + sulfur * 32) * caldera;
          g = (184 + (sulfur - 0.3) * 68) * caldera;
          b = (52 + n2 * 44) * caldera;
          bump = caldera < 0.5 ? 55 : 138 + sulfur * 80;
          break;
        }
        case 'europa': {
          const ridge = Math.abs(Math.sin((sx * 6 + sy * 6 + sz * 5 + n1 * 3.4) * 2.1));
          const crack = ridge < 0.1 ? 1 : 0;
          r = crack ? 154 : 216 + n2 * 24;
          g = crack ? 112 : 222 + n2 * 20;
          b = crack ? 92 : 230 + n2 * 16;
          bump = crack ? 72 : 168;
          break;
        }
        case 'titan': {
          const haze = fbm3(sx * 3 + 4, sy * 5 + 4, sz * 3 + 4, seed, 3);
          const polarDark = absLat > 0.78 ? -28 : 0;
          r = 214 + haze * 28 + polarDark;
          g = 152 + haze * 24 + polarDark;
          b = 60 + haze * 18;
          bump = 124;
          break;
        }
        case 'ice-moon': {
          const groove = Math.sin(sx * 10 + sy * 8 + sz * 9 + n1 * 4);
          const val = 180 + groove * 20 + (n2 - 0.5) * 44;
          r = val * 0.94;
          g = val * 0.98;
          b = Math.min(255, val * 1.06);
          bump = 128 + groove * 48;
          break;
        }
        case 'rocky-exo': {
          const highland = n1 > 0.52 ? 32 : -18;
          r = 154 + highland + (n2 - 0.5) * 44;
          g = 104 + highland * 0.7 + (n2 - 0.5) * 32;
          b = 76 + highland * 0.5 + (n2 - 0.5) * 24;
          bump = 128 + highland * 2.2 + (n2 - 0.5) * 70;
          break;
        }
        case 'ocean-exo': {
          const land = n1 * 0.72 + n2 * 0.28;
          const iceCap = absLat > 0.78 - n2 * 0.08;
          if (iceCap) {
            r = 226;
            g = 240;
            b = 250;
            bump = 165;
            rough = 185;
          } else if (land > 0.54) {
            const elev = (land - 0.54) / 0.46;
            r = 128 + elev * 78;
            g = 90 + elev * 52;
            b = 66 + elev * 28;
            bump = 148 + elev * 100;
            rough = 225;
          } else {
            const depth = land / 0.54;
            r = 14 + depth * 28;
            g = 72 + depth * 66;
            b = 120 + depth * 74;
            bump = 65;
            rough = 85;
          }
          break;
        }
        case 'lava-exo': {
          const crack = Math.abs(n1 - 0.48);
          if (crack < 0.048) {
            r = 255;
            g = 112 + (0.048 - crack) * 2200;
            b = 22;
            bump = 70;
          } else {
            const rock = 46 + n2 * 48;
            r = rock * 1.18;
            g = rock * 0.9;
            b = rock * 0.86;
            bump = 142 + n2 * 85;
          }
          break;
        }
      }

      data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[idx + 3] = 255;

      const bVal = Math.max(0, Math.min(255, Math.round(bump)));
      bData[idx] = bVal;
      bData[idx + 1] = bVal;
      bData[idx + 2] = bVal;
      bData[idx + 3] = 255;

      if (rData) {
        rData[idx] = rough;
        rData[idx + 1] = rough;
        rData[idx + 2] = rough;
        rData[idx + 3] = 255;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  bumpCtx.putImageData(bumpData, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  let roughnessMap: THREE.CanvasTexture | undefined;
  if (roughCanvas && roughCtx && roughImg) {
    roughCtx.putImageData(roughImg, 0, 0);
    roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
    roughnessMap.anisotropy = maxAnisotropy;
  }

  const bundle: PlanetTextureBundle = { map, bumpMap, roughnessMap };
  textureCache.set(style, bundle);

  // Project authentic NASA SDO solar-flare imagery directly onto the 3D Sun sphere without black seams
  if (style === 'sun' && typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (!srcW || !srcH) return;

        const srcCanvas = document.createElement('canvas');
        srcCanvas.width = srcW;
        srcCanvas.height = srcH;
        const srcCtx = srcCanvas.getContext('2d');
        if (!srcCtx) return;
        srcCtx.drawImage(img, 0, 0, srcW, srcH);
        const srcPixels = srcCtx.getImageData(0, 0, srcW, srcH).data;

        // NASA SDO solar-flare.jpg (1200x720) centers the blazing Sun disk at (cx, cy) with radius ~0.38 * srcH
        const cx = srcW * 0.5;
        const cy = srcH * 0.5;
        const diskR = Math.min(srcW, srcH) * 0.365;

        const outImg = ctx.createImageData(width, height);
        const out = outImg.data;
        for (let y = 0; y < height; y++) {
          const v = (y + 0.5) / height;
          const lat = (v - 0.5) * Math.PI;
          const cosLat = Math.cos(lat);
          const sinLat = Math.sin(lat);
          for (let x = 0; x < width; x++) {
            const u = (x + 0.5) / width;
            const lon = u * Math.PI * 2;
            // Seamless front/back projection strictly inside the glowing NASA solar disk (zero seam, zero black border)
            const nx = Math.cos(lon) * cosLat * 0.88;
            const ny = (sinLat + Math.sin(lon) * 0.08 * cosLat) * 0.86;
            const sx = Math.max(0, Math.min(srcW - 1, Math.round(cx + nx * diskR)));
            const sy = Math.max(0, Math.min(srcH - 1, Math.round(cy + ny * diskR)));
            const sIdx = (sy * srcW + sx) * 4;
            const dIdx = (y * width + x) * 4;
            out[dIdx] = srcPixels[sIdx];
            out[dIdx + 1] = srcPixels[sIdx + 1];
            out[dIdx + 2] = srcPixels[sIdx + 2];
            out[dIdx + 3] = 255;
          }
        }
        ctx.putImageData(outImg, 0, 0);
        map.needsUpdate = true;
      } catch {
        // Keep immediate SDO procedural plasma fallback if canvas read fails
      }
    };
    img.src = '/assets/nasa/solar-flare.jpg';
  }

  return bundle;
}

let cachedCloudTexture: THREE.CanvasTexture | null = null;

export function createNasaCloudTexture(maxAnisotropy: number): THREE.CanvasTexture {
  if (cachedCloudTexture) return cachedCloudTexture;
  const width = 768;
  const height = 384;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(width, height);
  const d = imgData.data;

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const lat = (v - 0.5) * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const lon = u * Math.PI * 2;
      const sx = cosLat * Math.cos(lon);
      const sy = sinLat;
      const sz = cosLat * Math.sin(lon);

      // Swirling synoptic frontal bands + cyclonic curls
      const swirl = fbm3(sx * 3.4 + 2, sy * 3.4 + 2, sz * 3.4 + 2, 307, 4);
      const wisps = fbm3(
        sx * 7.2 + swirl * 1.4,
        sy * 8.2,
        sz * 7.2 - swirl * 1.4,
        359,
        4,
      );
      const density = swirl * 0.58 + wisps * 0.42;
      const alpha = density > 0.53 ? Math.min(242, Math.round((density - 0.53) * 690)) : 0;

      const idx = (y * width + x) * 4;
      d[idx] = 248;
      d[idx + 1] = 251;
      d[idx + 2] = 255;
      d[idx + 3] = alpha;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  cachedCloudTexture = tex;
  return tex;
}

export function createNasaRingTexture(config: RingConfig, maxAnisotropy: number): THREE.CanvasTexture {
  const width = 1024;
  const height = 16;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const c1 = new THREE.Color(config.primaryColor);
  const c2 = new THREE.Color(config.secondaryColor);
  const imgData = ctx.createImageData(width, height);
  const d = imgData.data;

  for (let x = 0; x < width; x++) {
    const t = x / (width - 1);
    const isCassini = t > 0.61 && t < 0.682;
    const isEncke = t > 0.865 && t < 0.88;
    const fineBands =
      0.55 +
      0.24 * Math.sin(t * 170) +
      0.16 * Math.sin(t * 420) +
      0.1 * Math.cos(t * 68);

    const edgeFade = Math.min(1, t * 18) * Math.min(1, (1 - t) * 18);
    let alpha = fineBands * edgeFade * config.opacity;
    if (t < 0.19) alpha *= 0.36;
    if (isCassini) alpha *= 0.05;
    if (isEncke) alpha *= 0.1;

    const mix = 0.5 + 0.5 * Math.sin(t * 48);
    const r = Math.round((c1.r * mix + c2.r * (1 - mix)) * 255);
    const g = Math.round((c1.g * mix + c2.g * (1 - mix)) * 255);
    const b = Math.round((c1.b * mix + c2.b * (1 - mix)) * 255);
    const a = Math.max(0, Math.min(255, Math.round(alpha * 255)));

    for (let y = 0; y < height; y++) {
      const idx = (y * width + x) * 4;
      d[idx] = r;
      d[idx + 1] = g;
      d[idx + 2] = b;
      d[idx + 3] = a;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

let cachedGlowSprite: THREE.CanvasTexture | null = null;

export function createStarGlowTexture(): THREE.CanvasTexture {
  if (cachedGlowSprite) return cachedGlowSprite;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.24, 'rgba(255, 240, 195, 0.85)');
  grad.addColorStop(0.55, 'rgba(255, 175, 72, 0.25)');
  grad.addColorStop(1, 'rgba(255, 140, 40, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedGlowSprite = tex;
  return tex;
}

let cachedNasaSolarFlareCorona: THREE.CanvasTexture | null = null;

/**
 * Loads NASA's SDO Solar Flare image (/assets/nasa/solar-flare.jpg) into a soft-edged
 * additive corona sprite so the Sun showcases authentic coronal prominences & flares.
 */
export function createNasaSolarFlareCoronaTexture(): THREE.CanvasTexture {
  if (cachedNasaSolarFlareCorona) return cachedNasaSolarFlareCorona;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Immediate warm SDO glow fallback until the local NASA JPEG finishes decoding (~10ms)
  const fallbackGrad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.14,
    size / 2,
    size / 2,
    size * 0.5,
  );
  fallbackGrad.addColorStop(0, 'rgba(255, 196, 82, 0.92)');
  fallbackGrad.addColorStop(0.42, 'rgba(234, 88, 12, 0.45)');
  fallbackGrad.addColorStop(0.75, 'rgba(185, 28, 28, 0.14)');
  fallbackGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = fallbackGrad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedNasaSolarFlareCorona = tex;

  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (!srcW || !srcH) return;

        // Crop a generous square around the NASA solar disk + bottom-left coronal flare
        const cropSize = Math.min(srcW, Math.round(srcH * 1.18));
        const sx = Math.max(0, Math.round((srcW - cropSize) * 0.5));
        const sy = Math.max(0, Math.round((srcH - cropSize) * 0.5));
        const drawH = Math.min(cropSize, srcH - sy);
        const drawW = Math.min(cropSize, srcW - sx);

        ctx.clearRect(0, 0, size, size);
        // Center cropped NASA image cleanly inside the 512x512 sprite canvas
        const padX = Math.round(((cropSize - drawW) / cropSize) * size * 0.5);
        const padY = Math.round(((cropSize - drawH) / cropSize) * size * 0.5);
        ctx.drawImage(img, sx, sy, drawW, drawH, padX, padY, size - padX * 2, size - padY * 2);

        // Apply smooth circular radial edge mask so zero rectangular boundary is ever visible
        ctx.globalCompositeOperation = 'destination-in';
        const mask = ctx.createRadialGradient(
          size / 2,
          size / 2,
          size * 0.24,
          size / 2,
          size / 2,
          size * 0.49,
        );
        mask.addColorStop(0, 'rgba(255,255,255,1)');
        mask.addColorStop(0.72, 'rgba(255,255,255,0.85)');
        mask.addColorStop(0.92, 'rgba(255,255,255,0.22)');
        mask.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = mask;
        ctx.fillRect(0, 0, size, size);
        ctx.globalCompositeOperation = 'source-over';
        tex.needsUpdate = true;
      } catch {
        // Keep glow fallback
      }
    };
    img.src = '/assets/nasa/solar-flare.jpg';
  }

  return tex;
}

let cachedBoilingTex: THREE.CanvasTexture | null = null;
let cachedFrozenTex: THREE.CanvasTexture | null = null;

export function createClimateOverlayTextures(maxAnisotropy: number): {
  boiling: THREE.CanvasTexture;
  frozen: THREE.CanvasTexture;
} {
  if (!cachedBoilingTex) {
    const w = 512;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      const lat = (v - 0.5) * Math.PI;
      const cosL = Math.cos(lat);
      const sinL = Math.sin(lat);
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w;
        const lon = u * Math.PI * 2;
        const sx = cosL * Math.cos(lon);
        const sy = sinL;
        const sz = cosL * Math.sin(lon);
        const n = fbm3(sx * 5 + 2, sy * 5 + 2, sz * 5 + 2, 701, 4);
        const fissure = Math.abs(n - 0.5) < 0.075;
        const idx = (y * w + x) * 4;
        d[idx] = fissure ? 255 : Math.round(135 + n * 75);
        d[idx + 1] = fissure ? 128 : Math.round(38 + n * 48);
        d[idx + 2] = fissure ? 48 : Math.round(52 + n * 48);
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    cachedBoilingTex = new THREE.CanvasTexture(c);
    cachedBoilingTex.colorSpace = THREE.SRGBColorSpace;
    cachedBoilingTex.anisotropy = maxAnisotropy;
  }

  if (!cachedFrozenTex) {
    const w = 512;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      const lat = (v - 0.5) * Math.PI;
      const absLat = Math.abs(v - 0.5) * 2;
      const cosL = Math.cos(lat);
      const sinL = Math.sin(lat);
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w;
        const lon = u * Math.PI * 2;
        const sx = cosL * Math.cos(lon);
        const sy = sinL;
        const sz = cosL * Math.sin(lon);
        const n = fbm3(sx * 6 + 3, sy * 6 + 3, sz * 6 + 3, 733, 4);
        const eqCrack = absLat < 0.14 + (n - 0.5) * 0.08;
        const idx = (y * w + x) * 4;
        if (eqCrack) {
          d[idx] = 48;
          d[idx + 1] = 84;
          d[idx + 2] = 128;
        } else {
          const frost = 216 + n * 34;
          d[idx] = Math.min(255, Math.round(frost * 0.94));
          d[idx + 1] = Math.min(255, Math.round(frost * 0.98));
          d[idx + 2] = Math.min(255, Math.round(frost * 1.03));
        }
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    cachedFrozenTex = new THREE.CanvasTexture(c);
    cachedFrozenTex.colorSpace = THREE.SRGBColorSpace;
    cachedFrozenTex.anisotropy = maxAnisotropy;
  }

  return { boiling: cachedBoilingTex, frozen: cachedFrozenTex };
}

let cachedVenusVolcanicTex: THREE.CanvasTexture | null = null;

/**
 * Generates a Magellan radar-inspired sub-cloud Venus surface texture featuring
 * dark basaltic volcanic plains, golden highland plateaus (Ishtar/Aphrodite Terra),
 * impact craters, and glowing active lava rift fissures.
 */
export function createVenusVolcanicTexture(maxAnisotropy: number): THREE.CanvasTexture {
  if (cachedVenusVolcanicTex) return cachedVenusVolcanicTex;

  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const d = img.data;

  // Deterministic volcanic calderas & impact craters
  const craters = [
    { lat: 0.25, lon: 1.1, r: 0.14, active: true },
    { lat: -0.18, lon: 2.6, r: 0.17, active: true },
    { lat: 0.42, lon: 4.1, r: 0.13, active: false },
    { lat: -0.35, lon: 5.2, r: 0.15, active: true },
    { lat: 0.05, lon: 3.4, r: 0.11, active: false },
    { lat: -0.08, lon: 0.45, r: 0.12, active: true },
  ];

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    const lat = (v - 0.5) * Math.PI;
    const cosL = Math.cos(lat);
    const sinL = Math.sin(lat);

    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const lon = u * Math.PI * 2;
      const sx = cosL * Math.cos(lon);
      const sy = sinL;
      const sz = cosL * Math.sin(lon);

      const macro = fbm3(sx * 3.1 + 1.4, sy * 3.1 + 1.4, sz * 3.1 + 1.4, 811, 5);
      const ridge = fbm3(sx * 7.5 + 4.2, sy * 7.5 + 4.2, sz * 7.5 + 4.2, 853, 4);
      const riftVal = Math.abs(ridge - 0.5);

      // Base Magellan amber-bronze highlands over charred volcanic basalt plains
      const highland = Math.max(0, (macro - 0.48) * 2.1);
      let r = 68 + highland * 135 + ridge * 26;
      let g = 34 + highland * 72 + ridge * 14;
      let b = 18 + highland * 22 + ridge * 6;

      // Glowing magma tectonic rift fissures along highland boundaries
      if (riftVal < 0.032 && macro > 0.42) {
        const glow = 1 - riftVal / 0.032;
        r = r + (255 - r) * glow;
        g = g + (142 - g) * glow;
        b = b + (36 - b) * glow;
      }

      // Impact craters & active shield volcanoes (Maat Mons / Sapas Mons inspired)
      for (const cr of craters) {
        const dLat = lat - cr.lat;
        let dLon = Math.abs(lon - cr.lon);
        if (dLon > Math.PI) dLon = Math.PI * 2 - dLon;
        const dist = Math.hypot(dLat, dLon * cosL);
        if (dist < cr.r) {
          const t = dist / cr.r;
          if (cr.active && t < 0.28) {
            const core = 1 - t / 0.28;
            r = Math.min(255, r + 190 * core);
            g = Math.min(255, g + 135 * core);
            b = Math.min(255, b + 40 * core);
          } else if (t > 0.78 && t < 0.96) {
            // Bright radar-reflective crater rim
            r = Math.min(255, r + 52);
            g = Math.min(255, g + 34);
            b = Math.min(255, b + 16);
          } else {
            // Darkened basaltic caldera floor
            r *= 0.78;
            g *= 0.74;
            b *= 0.72;
          }
        }
      }

      const idx = (y * w + x) * 4;
      d[idx] = Math.max(0, Math.min(255, Math.round(r)));
      d[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      d[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  cachedVenusVolcanicTex = new THREE.CanvasTexture(c);
  cachedVenusVolcanicTex.colorSpace = THREE.SRGBColorSpace;
  cachedVenusVolcanicTex.anisotropy = maxAnisotropy;
  return cachedVenusVolcanicTex;
}

