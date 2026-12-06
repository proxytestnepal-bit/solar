import * as THREE from 'three';
import { SpacecraftModelType } from '../types/astronomy';

function createSolarCellTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0f2347';
  ctx.fillRect(0, 0, 128, 64);

  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 128; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 64);
    ctx.stroke();
  }
  for (let y = 0; y <= 64; y += 8) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

let cachedSolarTex: THREE.CanvasTexture | null = null;

/**
 * Builds composite 5-12 part procedural 3D spacecraft & satellite models
 * with varied PBR roughness/metalness (gold thermal foil, brushed aluminum, photovoltaic arrays).
 */
export function buildSpacecraftModel(
  type: SpacecraftModelType,
  scaleRadius: number,
): THREE.Group {
  if (!cachedSolarTex) {
    cachedSolarTex = createSolarCellTexture();
  }

  const group = new THREE.Group();
  const s = scaleRadius;

  const goldFoil = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    metalness: 0.88,
    roughness: 0.22,
  });
  const whiteHull = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.2,
    roughness: 0.72,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.75,
    roughness: 0.38,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: cachedSolarTex,
    metalness: 0.45,
    roughness: 0.25,
    side: THREE.DoubleSide,
  });
  const kaptonPink = new THREE.MeshStandardMaterial({
    color: 0xc4b5fd,
    metalness: 0.78,
    roughness: 0.22,
    side: THREE.DoubleSide,
  });

  if (type === 'iss') {
    // 1. Central integrated backbone truss
    const truss = new THREE.Mesh(new THREE.BoxGeometry(s * 3.8, s * 0.16, s * 0.16), darkMetal);
    group.add(truss);

    // 2. Pressurized laboratory core modules (perpendicular to truss)
    const coreLab = new THREE.Mesh(
      new THREE.CylinderGeometry(s * 0.22, s * 0.22, s * 1.9, 14),
      whiteHull,
    );
    coreLab.rotation.x = Math.PI / 2;
    group.add(coreLab);

    // 3. Cross habitat node & cupola dome
    const crossModule = new THREE.Mesh(
      new THREE.CylinderGeometry(s * 0.17, s * 0.17, s * 1.1, 12),
      whiteHull,
    );
    crossModule.rotation.z = Math.PI / 2;
    crossModule.position.z = s * 0.42;
    group.add(crossModule);

    const dockingRing = new THREE.Mesh(
      new THREE.TorusGeometry(s * 0.16, s * 0.04, 8, 16),
      goldFoil,
    );
    dockingRing.position.z = s * 0.96;
    group.add(dockingRing);

    // 4. Four pairs of photovoltaic solar array wings
    const wingOffsets = [-1.55, -1.05, 1.05, 1.55];
    for (const wx of wingOffsets) {
      const upperWing = new THREE.Mesh(new THREE.BoxGeometry(s * 0.34, s * 0.02, s * 1.35), solarMat);
      upperWing.position.set(wx * s, 0, s * 0.85);
      group.add(upperWing);

      const lowerWing = new THREE.Mesh(new THREE.BoxGeometry(s * 0.34, s * 0.02, s * 1.35), solarMat);
      lowerWing.position.set(wx * s, 0, -s * 0.85);
      group.add(lowerWing);
    }

    // 5. Thermal control radiator fins
    for (const rx of [-0.48, 0.48]) {
      const rad = new THREE.Mesh(new THREE.BoxGeometry(s * 0.22, s * 0.02, s * 0.72), whiteHull);
      rad.position.set(rx * s, s * 0.24, -s * 0.4);
      rad.rotation.x = 0.25;
      group.add(rad);
    }
  } else if (type === 'jwst') {
    // 1. Five-layer diamond Kapton sunshield (3 visible stepped diamond membranes)
    const shieldShape = new THREE.Shape();
    shieldShape.moveTo(0, s * 1.9);
    shieldShape.lineTo(s * 1.15, 0);
    shieldShape.lineTo(0, -s * 1.45);
    shieldShape.lineTo(-s * 1.15, 0);
    shieldShape.closePath();

    const shieldGeo = new THREE.ShapeGeometry(shieldShape);
    for (let i = 0; i < 3; i++) {
      const layer = new THREE.Mesh(shieldGeo, i === 0 ? kaptonPink : whiteHull);
      layer.rotation.x = -Math.PI / 2;
      layer.position.y = -s * 0.18 - i * s * 0.07;
      const layerScale = 1 - i * 0.05;
      layer.scale.set(layerScale, layerScale, 1);
      group.add(layer);
    }

    // 2. Gold hexagonal primary mirror array (7 clustered hex prisms for recognizable silhouette)
    const hexGeo = new THREE.CylinderGeometry(s * 0.24, s * 0.24, s * 0.07, 6);
    const hexOffsets: [number, number][] = [
      [0, 0],
      [0.44, 0],
      [-0.44, 0],
      [0.22, 0.38],
      [-0.22, 0.38],
      [0.22, -0.38],
      [-0.22, -0.38],
    ];
    const mirrorGroup = new THREE.Group();
    mirrorGroup.position.set(0, s * 0.58, -s * 0.22);
    mirrorGroup.rotation.x = Math.PI / 2 - 0.12;
    for (const [hx, hz] of hexOffsets) {
      const seg = new THREE.Mesh(hexGeo, goldFoil);
      seg.position.set(hx * s, 0, hz * s);
      mirrorGroup.add(seg);
    }
    group.add(mirrorGroup);

    // 3. Secondary mirror tripod struts & secondary housing
    const secondary = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.14, s * 0.1, s * 0.12, 10), darkMetal);
    secondary.position.set(0, s * 0.62, s * 0.78);
    secondary.rotation.x = Math.PI / 2;
    group.add(secondary);

    const strutGeo = new THREE.CylinderGeometry(s * 0.02, s * 0.02, s * 1.12, 6);
    const topStrut = new THREE.Mesh(strutGeo, darkMetal);
    topStrut.position.set(0, s * 0.85, s * 0.3);
    topStrut.rotation.x = Math.PI / 2 + 0.38;
    group.add(topStrut);

    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(strutGeo, darkMetal);
      leg.position.set(side * s * 0.34, s * 0.36, s * 0.3);
      leg.rotation.x = Math.PI / 2 - 0.34;
      leg.rotation.z = side * 0.32;
      group.add(leg);
    }

    // 4. Spacecraft bus & solar array underneath sunshield
    const bus = new THREE.Mesh(new THREE.BoxGeometry(s * 0.52, s * 0.3, s * 0.52), darkMetal);
    bus.position.set(0, -s * 0.5, 0);
    group.add(bus);
  } else if (type === 'voyager' || type === 'cassini') {
    // Parabolic high-gain dish via LatheGeometry
    const dishPoints: THREE.Vector2[] = [];
    for (let i = 0; i <= 8; i++) {
      const r = (i / 8) * s * 1.15;
      const y = (r * r) / (s * 2.4);
      dishPoints.push(new THREE.Vector2(r, y));
    }
    const dishGeo = new THREE.LatheGeometry(dishPoints, 20);
    const dish = new THREE.Mesh(dishGeo, whiteHull);
    dish.material = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      metalness: 0.25,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });
    dish.position.y = s * 0.35;
    group.add(dish);

    // Feed horn tripod spire
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.06, s * 0.1, s * 0.45, 8), darkMetal);
    feed.position.y = s * 0.68;
    group.add(feed);

    // Decagonal / cylindrical golden-foiled bus
    const bus = new THREE.Mesh(
      new THREE.CylinderGeometry(s * 0.48, s * 0.52, s * 0.68, 10),
      type === 'cassini' ? goldFoil : darkMetal,
    );
    bus.position.y = -s * 0.1;
    group.add(bus);

    // Extended magnetometer boom
    const magBoom = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.025, s * 0.025, s * 2.5, 6), darkMetal);
    magBoom.rotation.z = Math.PI / 2;
    magBoom.position.set(s * 1.45, -s * 0.08, 0);
    group.add(magBoom);

    // RTG power boom on opposite side
    const rtgBoom = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.08, s * 0.08, s * 1.15, 8), darkMetal);
    rtgBoom.rotation.z = Math.PI / 2 - 0.35;
    rtgBoom.position.set(-s * 0.9, -s * 0.25, 0);
    group.add(rtgBoom);

    if (type === 'cassini') {
      // Huygens probe golden saucer attached to side
      const huygens = new THREE.Mesh(new THREE.ConeGeometry(s * 0.42, s * 0.22, 16), goldFoil);
      huygens.rotation.z = -Math.PI / 2;
      huygens.position.set(-s * 0.56, -s * 0.05, s * 0.36);
      group.add(huygens);
    } else {
      // Voyager Golden Record mounted on the bus side
      const record = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.18, s * 0.18, s * 0.03, 18), goldFoil);
      record.rotation.x = Math.PI / 2;
      record.position.set(0, -s * 0.08, s * 0.52);
      group.add(record);
    }
  } else if (type === 'lightsail') {
    // 1. Reflective square metamaterial sail
    const sailMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      metalness: 0.92,
      roughness: 0.12,
      side: THREE.DoubleSide,
    });
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(s * 2.8, s * 2.8), sailMat);
    group.add(sail);

    // 2. Diagonal carbon tension spars
    const sparGeo = new THREE.CylinderGeometry(s * 0.022, s * 0.022, s * 3.9, 6);
    const spar1 = new THREE.Mesh(sparGeo, darkMetal);
    spar1.rotation.z = Math.PI / 4;
    group.add(spar1);

    const spar2 = new THREE.Mesh(sparGeo, darkMetal);
    spar2.rotation.z = -Math.PI / 4;
    group.add(spar2);

    // 3. Central golden StarChip wafer payload
    const chip = new THREE.Mesh(new THREE.BoxGeometry(s * 0.36, s * 0.36, s * 0.14), goldFoil);
    chip.position.z = s * 0.08;
    group.add(chip);
  } else {
    // Observatory / Relay Telescope (Kepler / Exo-Surveyor)
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(s * 0.38, s * 0.42, s * 1.45, 16),
      whiteHull,
    );
    barrel.rotation.x = Math.PI / 2;
    group.add(barrel);

    // Angled aperture sunshade
    const hood = new THREE.Mesh(
      new THREE.CylinderGeometry(s * 0.4, s * 0.4, s * 0.38, 16, 1, true),
      goldFoil,
    );
    hood.rotation.x = Math.PI / 2;
    hood.position.z = s * 0.85;
    group.add(hood);

    // Dual solar array wings
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(s * 1.35, s * 0.03, s * 0.56), solarMat);
      wing.position.set(sx * s * 1.05, 0, -s * 0.1);
      group.add(wing);
    }

    // Aft communications dish
    const aftDish = new THREE.Mesh(new THREE.ConeGeometry(s * 0.36, s * 0.16, 14), whiteHull);
    aftDish.rotation.x = Math.PI / 2;
    aftDish.position.z = -s * 0.85;
    group.add(aftDish);
  }

  return group;
}
