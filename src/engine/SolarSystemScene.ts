import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getStarSystemById } from '../data/starSystems';
import {
  BodyRenderDetail,
  CameraPace,
  CelestialBody,
  DetailOverrideMap,
  HelicalCameraPreset,
  SceneDetailMode,
  StarSystem,
  VisualEffectMode,
} from '../types/astronomy';
import {
  computeApsidesPositions,
  computeLocalSpinDelta,
  computeOrbitalPosition,
  computeSubOrbitPosition,
  getCameraDampingLambda,
  getCameraFovTarget,
  resolveBodyDetailLevels,
} from '../utils/astronomy';
import {
  createClimateOverlayTextures,
  createNasaCloudTexture,
  createNasaPlanetTextures,
  createNasaRingTexture,
  createNasaSolarFlareCoronaTexture,
  createStarGlowTexture,
  createVenusVolcanicTexture,
} from './nasaTextures';
import { buildSpacecraftModel } from './spacecraftBuilder';
import {
  createAsteroidDeflectionGroup,
  createAtmosphericStrippingGroup,
  createAxialTiltIndicator,
  createCloudMirrorGroup,
  createCoreCutawayGroup,
  createFresnelAtmosphere,
  createGoldenAsteroidRibbon,
  createGreenhouseTrapGroup,
  createHeatEscapeGroup,
  createMagnetosphereGroup,
  createMarsIceWaterGroup,
  createMarsOlympusVallesGroup,
  createMarsRustDustGroup,
  createMarsSolarStripGroup,
  createMilkyWayBackdrop,
  createPressureCrusherGroup,
  createRetrogradeSpinGroup,
  createRoundStarSpriteTexture,
  createSolarCoronaFlares,
  createSolarHelicalMotionGroup,
  createSpiralGalaxyBackdrop,
  createVolcanicPlumeGroup,
  SolarHelicalController,
} from './visualEffects';

export interface ProjectedCallout {
  bodyId: string;
  label: string;
  subLabel?: string;
  nx: number;
  ny: number;
  side: 'right' | 'left';
  isPrimary: boolean;
  revealAtSec?: number;
  hideAtSec?: number;
}

export interface SceneDisplayOptions {
  showOrbits: boolean;
  showLabels: boolean;
  showMoonsAndSatellites: boolean;
}

export interface CameraFocusOptions {
  pace?: CameraPace;
  distanceMultiplier?: number;
  elevationOffsetRatio?: number;
  orbitDriftRadPerSec?: number;
  sunRelativeAzimuthRad?: number;
  helicalCameraPreset?: HelicalCameraPreset;
}

interface BodyRuntime {
  def: CelestialBody;
  group: THREE.Group;
  tiltGroup: THREE.Group;
  proxyGroup: THREE.Group;
  detailGroup: THREE.Group;
  detailHydrated: boolean;
  currentDetail: BodyRenderDetail;
  spinTarget: THREE.Object3D;
  surfaceMesh?: THREE.Mesh;
  surfaceMaterial?: THREE.MeshStandardMaterial;
  originalMap?: THREE.Texture | null;
  pendingCustomTextureUrl?: string;
  fullSphereGeo?: THREE.SphereGeometry;
  cutawaySphereGeo?: THREE.SphereGeometry;
  cloudMesh?: THREE.Mesh;
  atmosphereMesh?: THREE.Mesh;
  orbitLine?: THREE.Line;
  hitMesh: THREE.Mesh;
  worldPos: THREE.Vector3;
  labelEl: HTMLButtonElement;
}

interface ActiveVfxRuntime {
  mode: VisualEffectMode;
  bodyId: string | null;
  object: THREE.Object3D | null;
  parent: THREE.Object3D | null;
  update?: (dt: number) => void;
}

// Reusable scratch objects outside render loop (zero GC churn)
const _scratchPos = new THREE.Vector3();
const _scratchDesiredCam = new THREE.Vector3();
const _scratchDesiredLook = new THREE.Vector3();
const _scratchProj = new THREE.Vector3();
const _scratchDelta = new THREE.Vector3();
const _scratchSunPos = new THREE.Vector3();
const _scratchSunTan = new THREE.Vector3();
const _scratchGalNorm = new THREE.Vector3();
const _scratchGalBinorm = new THREE.Vector3();
const _scratchRadial = new THREE.Vector3();
const _scratchSide = new THREE.Vector3();
const _scratchAnchorPt = new THREE.Vector3();
const _scratchAnchorTan = new THREE.Vector3();
const _scratchAnchorNorm = new THREE.Vector3();
const _scratchAnchorBinorm = new THREE.Vector3();
const _scratchCorePos = new THREE.Vector3();
const _scratchGalAxis = new THREE.Vector3();
const _scratchCurvePt = new THREE.Vector3();
const _scratchColor = new THREE.Color();
const _scratchDummy = new THREE.Object3D();

export class SolarSystemScene {
  private container: HTMLElement;
  private labelLayer: HTMLDivElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;
  private maxAnisotropy: number;

  private systemRoot: THREE.Group;
  private starLight: THREE.PointLight;
  private ambientFill: THREE.HemisphereLight;
  private starfieldPoints: THREE.Points | null = null;
  private nebulaMesh: THREE.Mesh | null = null;
  private spiralGalaxyGroup: THREE.Group | null = null;
  private milkyWayBackdrop: THREE.Mesh | null = null;
  private motionGraphicsGroup: THREE.Group | null = null;
  private motionGraphicsUpdate: ((dt: number) => void) | null = null;
  private habitableTetherLine: THREE.Line | null = null;
  private apsidesGroup: THREE.Group | null = null;
  private apsidesBodyId: string | null = null;
  private periWorldPos = new THREE.Vector3();
  private apoWorldPos = new THREE.Vector3();
  private periLabelEl: HTMLDivElement | null = null;
  private apoLabelEl: HTMLDivElement | null = null;
  private asteroidBelt: THREE.InstancedMesh | null = null;
  private kuiperBelt: THREE.InstancedMesh | null = null;

  private currentSystem: StarSystem;
  private bodies = new Map<string, BodyRuntime>();
  private clickTargets: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private viewportRightInset = 0;

  private simTime = 0;
  private simSpeed = 1.0;
  private paused = false;
  private displayOptions: SceneDisplayOptions = {
    showOrbits: true,
    showLabels: true,
    showMoonsAndSatellites: true,
  };
  private detailMode: SceneDetailMode = 'relevant';
  private detailOverrides: DetailOverrideMap = {};

  // Shared ultra-lightweight geometry reused by all planets when in Basic Orbital Proxy mode
  private sharedProxyGeo = new THREE.SphereGeometry(1, 10, 8);
  private sharedProxyRingGeo = new THREE.RingGeometry(1.36, 1.56, 24);

  // Active 3D scientific visual effect (cutaway, magnetosphere, axial tilt, etc.)
  private activeVfx: ActiveVfxRuntime = {
    mode: 'normal',
    bodyId: null,
    object: null,
    parent: null,
  };

  // True moving-Sun galactic helical motion controller & fixed-space flyby camera choreography
  private helicalController: SolarHelicalController | null = null;
  private helicalCameraPreset: HelicalCameraPreset | null = null;
  private helicalShotElapsed = 0;
  private helicalShotStartArc = 0;
  private helicalNeedsCut = false;
  private helicalLaunchAnchor = new THREE.Vector3();
  private helicalTargetStartPos = new THREE.Vector3();

  // Cinematic camera choreography state
  private focusedBodyId: string | null = null;
  private cameraPace: CameraPace = 'cinematic';
  private cameraTransitionActive = false;
  private cameraFollowOffset = new THREE.Vector3(0, 6, 14);
  private targetCameraPos = new THREE.Vector3(0, 48, 84);
  private targetLookAt = new THREE.Vector3(0, 0, 0);
  private orbitDriftRadPerSec = 0;
  private previousFocusPos = new THREE.Vector3();
  private hasPreviousFocusPos = false;

  // Frame loop management
  private frameId = 0;
  private lastTickMs = 0;
  private disposed = false;
  private deterministicMode = false;
  private afterRenderCb: (() => void) | null = null;
  private gpuRendererString = 'unknown';
  private onSelectBody: (bodyId: string) => void;
  private onEmptySpaceClick?: () => void;
  private onEpochUpdate?: (simDays: number) => void;
  private lastEpochBroadcast = 0;

  constructor(options: {
    container: HTMLElement;
    labelLayer: HTMLDivElement;
    initialSystemId: string;
    onSelectBody: (bodyId: string) => void;
    onEmptySpaceClick?: () => void;
    onEpochUpdate?: (simDays: number) => void;
  }) {
    this.container = options.container;
    this.labelLayer = options.labelLayer;
    this.onSelectBody = options.onSelectBody;
    this.onEmptySpaceClick = options.onEmptySpaceClick;
    this.onEpochUpdate = options.onEpochUpdate;

    // Detect software WebGL strictly from GPU renderer string
    this.isSoftwareGl = (() => {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      this.gpuRendererString = gpu;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // Needed for clean video capture & screenshots
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = false;
    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04070e);

    // Procedural studio environment map so metallic spacecraft & specular oceans gleam
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 8000);
    this.camera.position.set(0, 48, 84);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 0.9;
    this.controls.maxDistance = 1200;
    this.controls.rotateSpeed = 0.7;
    this.controls.zoomSpeed = 0.9;

    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
      this.orbitDriftRadPerSec = 0;
      this.helicalCameraPreset = null;
    });

    // Primary star illumination + subtle cool cosmic fill so night sides stay legible
    this.starLight = new THREE.PointLight(0xfff5e4, 2.65, 560, 0.2);
    this.starLight.position.set(0, 0, 0);
    this.scene.add(this.starLight);

    this.ambientFill = new THREE.HemisphereLight(0x8bb4e8, 0x1a2436, 0.44);
    this.scene.add(this.ambientFill);

    this.systemRoot = new THREE.Group();
    this.scene.add(this.systemRoot);

    this.buildStarfield();

    // Spiral Milky Way backdrop (shown during 'galaxy' visual effect mode)
    this.spiralGalaxyGroup = createSpiralGalaxyBackdrop();
    this.spiralGalaxyGroup.visible = false;
    this.scene.add(this.spiralGalaxyGroup);

    // Floating Perihelion / Aphelion apsides labels for selected elliptical orbit
    this.periLabelEl = document.createElement('div');
    this.periLabelEl.className =
      'absolute top-0 left-0 pointer-events-none px-2 py-0.5 text-[10px] font-mono-data font-medium text-amber-300 bg-[#080d18]/90 border border-amber-500/60 rounded whitespace-nowrap';
    this.periLabelEl.style.display = 'none';
    this.labelLayer.appendChild(this.periLabelEl);

    this.apoLabelEl = document.createElement('div');
    this.apoLabelEl.className =
      'absolute top-0 left-0 pointer-events-none px-2 py-0.5 text-[10px] font-mono-data font-medium text-sky-300 bg-[#080d18]/90 border border-sky-500/60 rounded whitespace-nowrap';
    this.apoLabelEl.style.display = 'none';
    this.labelLayer.appendChild(this.apoLabelEl);

    this.currentSystem = getStarSystemById(options.initialSystemId);
    this.loadStarSystem(this.currentSystem.id, true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.lastTickMs = performance.now();
    this.tick();
  }

  public getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setSimulationSpeed(speed: number): void {
    this.simSpeed = speed;
  }

  public setCameraPace(pace: CameraPace): void {
    this.cameraPace = pace;
  }

  public setDisplayOptions(opts: SceneDisplayOptions): void {
    this.displayOptions = { ...opts };
    this.syncBodyDetailLevels();
  }

  public setDetailConfig(mode: SceneDetailMode, overrides: DetailOverrideMap): void {
    this.detailMode = mode;
    this.detailOverrides = { ...overrides };
    this.syncBodyDetailLevels();
  }

  /**
   * Synchronizes every body's 3D LOD ('full' | 'basic' | 'hidden') using the active Smart
   * Detail Mode, focused body, and per-body overrides. High-detail textures, clouds, rings,
   * and composite spacecraft are lazily hydrated ONLY when a body first enters 'full' mode.
   */
  private syncBodyDetailLevels(): void {
    const levels = resolveBodyDetailLevels(
      this.currentSystem.bodies,
      this.currentSystem.primaryStarId,
      this.focusedBodyId,
      this.detailMode,
      this.detailOverrides,
      this.displayOptions.showMoonsAndSatellites,
    );

    for (const runtime of this.bodies.values()) {
      const level = levels[runtime.def.id] ?? 'basic';
      runtime.currentDetail = level;

      if (level === 'full') {
        if (!runtime.detailHydrated) {
          this.hydrateBodyDetail(runtime);
        }
        runtime.group.visible = true;
        runtime.detailGroup.visible = true;
        runtime.proxyGroup.visible = false;
        if (runtime.orbitLine) {
          runtime.orbitLine.visible = this.displayOptions.showOrbits;
        }
      } else if (level === 'basic') {
        runtime.group.visible = true;
        runtime.detailGroup.visible = false;
        runtime.proxyGroup.visible = true;
        if (runtime.orbitLine) {
          runtime.orbitLine.visible = this.displayOptions.showOrbits;
        }
      } else {
        runtime.group.visible = false;
        runtime.detailGroup.visible = false;
        runtime.proxyGroup.visible = false;
        if (runtime.orbitLine) {
          runtime.orbitLine.visible = false;
        }
        runtime.labelEl.style.display = 'none';
      }

      if (!this.displayOptions.showLabels) {
        runtime.labelEl.style.display = 'none';
      }
    }

    this.updateOrbitHighlights();
  }

  /**
   * Allows users to drop any local NASA equirectangular map (.jpg/.png) onto a planet
   * without triggering browser CORS taint on video export.
   */
  public applyCustomBodyTexture(bodyId: string, objectUrl: string): void {
    const runtime = this.bodies.get(bodyId);
    if (!runtime) return;
    if (!runtime.detailHydrated) {
      runtime.pendingCustomTextureUrl = objectUrl;
      this.hydrateBodyDetail(runtime);
      return;
    }
    if (!runtime.surfaceMaterial) return;
    const loader = new THREE.TextureLoader();
    loader.load(objectUrl, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.anisotropy = this.maxAnisotropy;
      runtime.originalMap = tex;
      if (this.activeVfx.mode !== 'boiling' && this.activeVfx.mode !== 'frozen') {
        runtime.surfaceMaterial!.map = tex;
        runtime.surfaceMaterial!.needsUpdate = true;
      }
    });
  }

  /**
   * Activates 3D scientific visual explainers: Core Cutaway, Magnetosphere Shield,
   * Atmospheric Stripping, Axial Tilt Indicator, Goldilocks Tether, Boiling/Frozen
   * climate states, Jupiter Asteroid Deflection, or Milky Way Spiral Galaxy context.
   */
  public setVisualEffect(mode: VisualEffectMode, targetBodyId: string | null): void {
    if (this.activeVfx.mode === mode && this.activeVfx.bodyId === targetBodyId) {
      return;
    }

    // Fast path: staying in motion-graphics or solar-helical across shots keeps trails & flares seamlessly alive
    if (
      (mode === 'motion-graphics' && this.activeVfx.mode === 'motion-graphics') ||
      (mode === 'solar-helical' && this.activeVfx.mode === 'solar-helical')
    ) {
      this.activeVfx.bodyId = targetBodyId;
      this.updateOrbitHighlights();
      return;
    }

    this.clearActiveVfx();

    if (mode === 'normal') {
      return;
    }

    if (mode === 'motion-graphics') {
      this.activateMotionGraphicsMode(targetBodyId);
      return;
    }

    if (mode === 'solar-helical') {
      this.activateSolarHelicalMode(targetBodyId);
      return;
    }

    if (mode === 'galaxy') {
      if (this.spiralGalaxyGroup) {
        this.spiralGalaxyGroup.visible = true;
      }
      this.systemRoot.visible = false;
      this.activeVfx = {
        mode: 'galaxy',
        bodyId: null,
        object: null,
        parent: null,
      };
      return;
    }

    const effectiveId = targetBodyId ?? this.focusedBodyId;
    if (!effectiveId) return;
    const runtime = this.bodies.get(effectiveId);
    if (!runtime) return;

    // Guarantee target body is hydrated in full detail before attaching scientific 3D visual effects
    if (!runtime.detailHydrated) {
      this.hydrateBodyDetail(runtime);
    }

    const r = runtime.def.radius;

    if (mode === 'goldilocks') {
      const pts = [new THREE.Vector3(0, 0, 0), runtime.worldPos.clone()];
      const tetherGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const tetherMat = new THREE.LineDashedMaterial({
        color: 0x38bdf8,
        dashSize: 0.7,
        gapSize: 0.45,
        transparent: true,
        opacity: 0.85,
      });
      const tether = new THREE.Line(tetherGeo, tetherMat);
      tether.computeLineDistances();
      this.systemRoot.add(tether);
      this.habitableTetherLine = tether;
      this.activeVfx = {
        mode: 'goldilocks',
        bodyId: effectiveId,
        object: tether,
        parent: this.systemRoot,
      };
      return;
    }

    if ((mode === 'boiling' || mode === 'frozen') && runtime.surfaceMaterial) {
      const climate = createClimateOverlayTextures(this.maxAnisotropy);
      runtime.surfaceMaterial.map = mode === 'boiling' ? climate.boiling : climate.frozen;
      runtime.surfaceMaterial.roughness = mode === 'frozen' ? 0.42 : 0.72;
      runtime.surfaceMaterial.needsUpdate = true;
      if (runtime.cloudMesh) {
        runtime.cloudMesh.visible = false;
      }
      this.activeVfx = {
        mode,
        bodyId: effectiveId,
        object: null,
        parent: null,
      };
      return;
    }

    if (mode === 'cutaway' && runtime.surfaceMesh && runtime.fullSphereGeo) {
      if (!runtime.cutawaySphereGeo) {
        runtime.cutawaySphereGeo = new THREE.SphereGeometry(
          r,
          36,
          28,
          Math.PI / 2,
          Math.PI * 1.5,
        );
      }
      runtime.surfaceMesh.geometry = runtime.cutawaySphereGeo;
      if (runtime.cloudMesh) runtime.cloudMesh.visible = false;

      const cutawayGroup = createCoreCutawayGroup(r);
      runtime.tiltGroup.add(cutawayGroup);
      const innerCore = cutawayGroup.getObjectByName('innerCoreSpin');

      // Aim the 90-degree open wedge (phi 0..PI/2 => -X/+Z in Three.js SphereGeometry) directly toward the viewer
      const toCamX = this.camera.position.x - runtime.worldPos.x;
      const toCamZ = this.camera.position.z - runtime.worldPos.z;
      const camYaw = Math.atan2(toCamX, toCamZ);
      const wedgeFacingYaw = camYaw + Math.PI * 0.75;
      runtime.surfaceMesh.rotation.y = wedgeFacingYaw;
      cutawayGroup.rotation.y = wedgeFacingYaw;

      this.activeVfx = {
        mode: 'cutaway',
        bodyId: effectiveId,
        object: cutawayGroup,
        parent: runtime.tiltGroup,
        update: (dt: number) => {
          if (innerCore) innerCore.rotation.y += dt * 0.85;
        },
      };
      return;
    }

    if (mode === 'magnetosphere') {
      const mag = createMagnetosphereGroup(r);
      runtime.tiltGroup.add(mag.group);
      this.activeVfx = {
        mode: 'magnetosphere',
        bodyId: effectiveId,
        object: mag.group,
        parent: runtime.tiltGroup,
        update: mag.update,
      };
      return;
    }

    if (mode === 'stripping') {
      const strip = createAtmosphericStrippingGroup(r);
      runtime.group.add(strip.group);
      this.activeVfx = {
        mode: 'stripping',
        bodyId: effectiveId,
        object: strip.group,
        parent: runtime.group,
        update: strip.update,
      };
      return;
    }

    if (mode === 'axial') {
      const axialGroup = createAxialTiltIndicator(r);
      runtime.tiltGroup.add(axialGroup);
      this.activeVfx = {
        mode: 'axial',
        bodyId: effectiveId,
        object: axialGroup,
        parent: runtime.tiltGroup,
      };
      return;
    }

    if (mode === 'deflection') {
      const defl = createAsteroidDeflectionGroup(r);
      runtime.group.add(defl.group);
      this.activeVfx = {
        mode: 'deflection',
        bodyId: effectiveId,
        object: defl.group,
        parent: runtime.group,
        update: defl.update,
      };
      return;
    }

    // Cinematic comparative motion-graphics modes (with Milky Way sky dome)
    if (
      mode === 'heat-escape' ||
      mode === 'greenhouse-trap' ||
      mode === 'cloud-mirror' ||
      mode === 'retrograde-spin' ||
      mode === 'venus-volcanic' ||
      mode === 'pressure-crusher' ||
      mode === 'mars-rust-dust' ||
      mode === 'mars-olympus-valles' ||
      mode === 'mars-solar-strip' ||
      mode === 'mars-ice-water'
    ) {
      if (!this.milkyWayBackdrop) {
        this.milkyWayBackdrop = createMilkyWayBackdrop();
        this.scene.add(this.milkyWayBackdrop);
      }
      this.milkyWayBackdrop.visible = true;

      const getSunVector = () => {
        const v = runtime.group.position.clone().negate();
        if (v.lengthSq() < 1e-5) return new THREE.Vector3(1, 0, 0);
        return v.normalize();
      };

      if (mode === 'heat-escape') {
        const fx = createHeatEscapeGroup(r, getSunVector);
        runtime.group.add(fx.group);
        this.activeVfx = {
          mode,
          bodyId: effectiveId,
          object: fx.group,
          parent: runtime.group,
          update: fx.update,
        };
      } else if (mode === 'greenhouse-trap') {
        const fx = createGreenhouseTrapGroup(r, getSunVector);
        runtime.group.add(fx.group);
        this.activeVfx = {
          mode,
          bodyId: effectiveId,
          object: fx.group,
          parent: runtime.group,
          update: fx.update,
        };
      } else if (mode === 'cloud-mirror') {
        const fx = createCloudMirrorGroup(r);
        runtime.group.add(fx.group);
        this.activeVfx = {
          mode,
          bodyId: effectiveId,
          object: fx.group,
          parent: runtime.group,
          update: fx.update,
        };
      } else if (mode === 'retrograde-spin') {
        const fx = createRetrogradeSpinGroup(r);
        runtime.group.add(fx.group);
        this.activeVfx = {
          mode,
          bodyId: effectiveId,
          object: fx.group,
          parent: runtime.group,
          update: fx.update,
        };
      } else if (mode === 'venus-volcanic') {
        if (runtime.surfaceMaterial) {
          runtime.surfaceMaterial.map = createVenusVolcanicTexture(this.maxAnisotropy);
          runtime.surfaceMaterial.roughness = 0.72;
          runtime.surfaceMaterial.needsUpdate = true;
        }
        if (runtime.cloudMesh) {
          runtime.cloudMesh.visible = false;
        }
        const fx = createVolcanicPlumeGroup(r);
        runtime.tiltGroup.add(fx.group);
        this.activeVfx = {
          mode,
          bodyId: effectiveId,
          object: fx.group,
          parent: runtime.tiltGroup,
          update: fx.update,
        };
      } else if (mode === 'pressure-crusher') {
        const fx = createPressureCrusherGroup(r);
        runtime.group.add(fx.group);
        this.activeVfx = {
          mode,
          bodyId: effectiveId,
          object: fx.group,
          parent: runtime.group,
          update: fx.update,
        };
      } else if (mode === 'mars-rust-dust') {
        const fx = createMarsRustDustGroup(r);
        runtime.tiltGroup.add(fx.group);
        this.activeVfx = {
          mode,
          bodyId: effectiveId,
          object: fx.group,
          parent: runtime.tiltGroup,
          update: fx.update,
        };
      } else if (mode === 'mars-olympus-valles') {
        const fx = createMarsOlympusVallesGroup(r);
        runtime.tiltGroup.add(fx.group);
        this.activeVfx = {
          mode,
          bodyId: effectiveId,
          object: fx.group,
          parent: runtime.tiltGroup,
          update: fx.update,
        };
      } else if (mode === 'mars-solar-strip') {
        const fx = createMarsSolarStripGroup(r, getSunVector);
        runtime.group.add(fx.group);
        this.activeVfx = {
          mode,
          bodyId: effectiveId,
          object: fx.group,
          parent: runtime.group,
          update: fx.update,
        };
      } else if (mode === 'mars-ice-water') {
        const fx = createMarsIceWaterGroup(r);
        runtime.tiltGroup.add(fx.group);
        this.activeVfx = {
          mode,
          bodyId: effectiveId,
          object: fx.group,
          parent: runtime.tiltGroup,
          update: fx.update,
        };
      }

      this.updateOrbitHighlights();
    }
  }

  private activateMotionGraphicsMode(targetBodyId: string | null): void {
    if (!this.milkyWayBackdrop) {
      this.milkyWayBackdrop = createMilkyWayBackdrop();
      this.scene.add(this.milkyWayBackdrop);
    }
    this.milkyWayBackdrop.visible = true;

    const mgGroup = new THREE.Group();
    const updaters: ((dt: number) => void)[] = [];

    // 1. Blazing solar corona prominence loops around the primary star
    const primaryStar = this.bodies.get(this.currentSystem.primaryStarId);
    const sunRadius = primaryStar ? primaryStar.def.radius : 4.2;
    const corona = createSolarCoronaFlares(sunRadius);
    mgGroup.add(corona.group);
    updaters.push(corona.update);

    // 2. Shimmering golden asteroid belt ribbon between Mars and Jupiter
    if (this.currentSystem.hasAsteroidBelt) {
      const goldenBelt = createGoldenAsteroidRibbon(34.0, 40.5);
      mgGroup.add(goldenBelt.group);
      updaters.push(goldenBelt.update);
    }

    // 3. Electric cyan glowing elliptical orbital arc for Earth (signature motion-graphics highlight)
    const earthRuntime = this.bodies.get('earth');
    if (earthRuntime && earthRuntime.def.orbitRadius > 0) {
      const def = earthRuntime.def;
      const pts: THREE.Vector3[] = [];
      const segments = 180;
      const omegaNode = def.orbitLongitudeAscendingNodeDeg ?? 0;
      const argPeri = def.orbitArgumentOfPeriapsisDeg ?? 0;
      for (let i = 0; i <= segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        const p = computeOrbitalPosition(
          def.orbitRadius,
          def.orbitEccentricity,
          def.orbitInclinationDeg,
          angle,
          omegaNode,
          argPeri,
        );
        pts.push(new THREE.Vector3(p.x, p.y, p.z));
      }
      const curve = new THREE.CatmullRomCurve3(pts, true);
      const coreTube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 140, 0.14, 6, true),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      mgGroup.add(coreTube);

      const haloTube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 140, 0.42, 6, true),
        new THREE.MeshBasicMaterial({
          color: 0x0ea5e9,
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      mgGroup.add(haloTube);
    }

    this.systemRoot.add(mgGroup);
    this.motionGraphicsGroup = mgGroup;
    this.motionGraphicsUpdate = (dt: number) => {
      for (const fn of updaters) fn(dt);
    };

    this.activeVfx = {
      mode: 'motion-graphics',
      bodyId: targetBodyId,
      object: null,
      parent: null,
    };

    this.updateOrbitHighlights();
  }

  private activateSolarHelicalMode(targetBodyId: string | null): void {
    if (!this.milkyWayBackdrop) {
      this.milkyWayBackdrop = createMilkyWayBackdrop();
      this.scene.add(this.milkyWayBackdrop);
    }
    this.milkyWayBackdrop.visible = true;

    const helical = createSolarHelicalMotionGroup(
      this.currentSystem.bodies,
      this.currentSystem.primaryStarId,
      () => this.simTime,
      () => this.simSpeed,
    );
    this.helicalController = helical;
    this.systemRoot.add(helical.group);
    // Note: helical.update(dt) is invoked at the start of updateOrbits(dt) BEFORE body
    // positions are computed so planets and helical ribbon tips stay locked with zero frame lag.
    this.activeVfx = {
      mode: 'solar-helical',
      bodyId: targetBodyId,
      object: helical.group,
      parent: this.systemRoot,
    };

    this.updateOrbitHighlights();
  }

  private clearActiveVfx(): void {
    if (this.spiralGalaxyGroup) {
      this.spiralGalaxyGroup.visible = false;
    }
    if (this.motionGraphicsGroup) {
      this.motionGraphicsGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Sprite) {
          if ('geometry' in obj && obj.geometry) {
            obj.geometry.dispose();
          }
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m) continue;
            const withMap = m as THREE.MeshBasicMaterial;
            withMap.map?.dispose();
            m.dispose();
          }
        }
      });
      this.systemRoot.remove(this.motionGraphicsGroup);
      this.motionGraphicsGroup = null;
      this.motionGraphicsUpdate = null;
    }
    this.systemRoot.visible = true;

    if (this.habitableTetherLine) {
      this.systemRoot.remove(this.habitableTetherLine);
      this.habitableTetherLine.geometry.dispose();
      (this.habitableTetherLine.material as THREE.Material).dispose();
      this.habitableTetherLine = null;
    }

    if (this.activeVfx.object && this.activeVfx.parent) {
      this.activeVfx.parent.remove(this.activeVfx.object);
      this.activeVfx.object.traverse((obj) => {
        if (
          obj instanceof THREE.Mesh ||
          obj instanceof THREE.Line ||
          obj instanceof THREE.Points ||
          obj instanceof THREE.Sprite
        ) {
          if ('geometry' in obj && obj.geometry) {
            obj.geometry.dispose();
          }
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m) continue;
            const withMap = m as THREE.MeshBasicMaterial;
            withMap.map?.dispose();
            m.dispose();
          }
        }
      });
    }

    if (this.activeVfx.bodyId) {
      const prevRuntime = this.bodies.get(this.activeVfx.bodyId);
      if (prevRuntime) {
        if (prevRuntime.surfaceMesh && prevRuntime.fullSphereGeo) {
          prevRuntime.surfaceMesh.geometry = prevRuntime.fullSphereGeo;
        }
        if (prevRuntime.surfaceMaterial && prevRuntime.originalMap) {
          prevRuntime.surfaceMaterial.map = prevRuntime.originalMap;
          prevRuntime.surfaceMaterial.roughness = prevRuntime.surfaceMaterial.roughnessMap
            ? 1.0
            : 0.84;
          prevRuntime.surfaceMaterial.needsUpdate = true;
        }
        if (prevRuntime.cloudMesh) {
          prevRuntime.cloudMesh.visible = true;
        }
      }
    }

    this.helicalController = null;
    this.helicalCameraPreset = null;
    this.helicalShotElapsed = 0;
    this.starLight.position.set(0, 0, 0);
    if (this.asteroidBelt) this.asteroidBelt.position.set(0, 0, 0);
    if (this.kuiperBelt) this.kuiperBelt.position.set(0, 0, 0);
    if (this.starfieldPoints) this.starfieldPoints.position.set(0, 0, 0);
    if (this.nebulaMesh) this.nebulaMesh.position.set(0, 0, 0);
    if (this.milkyWayBackdrop) this.milkyWayBackdrop.position.set(0, 0, 0);
    for (const runtime of this.bodies.values()) {
      if (
        runtime.orbitLine &&
        (!runtime.def.parentId || runtime.def.parentId === this.currentSystem.primaryStarId)
      ) {
        runtime.orbitLine.position.set(0, 0, 0);
      }
    }

    this.activeVfx = {
      mode: 'normal',
      bodyId: null,
      object: null,
      parent: null,
    };

    this.updateOrbitHighlights();
  }

  /**
   * Projects a list of celestial bodies to normalized [0..1] canvas coordinates for
   * razor-sharp animated vector callout leader lines (both in live HUD and 30fps video export).
   */
  public getProjectedCallouts(
    items: {
      bodyId: string;
      label: string;
      subLabel?: string;
      side?: 'right' | 'left';
      revealAtSec?: number;
      hideAtSec?: number;
    }[],
  ): ProjectedCallout[] {
    if (!items.length) return [];
    this.camera.updateMatrixWorld();

    const results: ProjectedCallout[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const runtime = this.bodies.get(item.bodyId);
      if (!runtime || !runtime.group.visible) continue;

      // Anchor dot slightly near the planet's upper limb so leader line never cuts across center
      const isPrimary = i === 0;
      const limbOffsetY = runtime.def.radius * (isPrimary ? 0.55 : 0.72);
      _scratchProj.copy(runtime.worldPos);
      _scratchProj.y += limbOffsetY;
      _scratchProj.project(this.camera);

      if (_scratchProj.z > 1) continue;

      const nx = (_scratchProj.x + 1) * 0.5;
      const ny = (-_scratchProj.y + 1) * 0.5;
      if (nx < 0.04 || nx > 0.96 || ny < 0.06 || ny > 0.94) continue;

      const side = item.side ?? (nx > 0.58 ? 'left' : 'right');
      results.push({
        bodyId: item.bodyId,
        label: item.label,
        subLabel: item.subLabel,
        nx,
        ny,
        side,
        isPrimary,
        revealAtSec: item.revealAtSec,
        hideAtSec: item.hideAtSec,
      });
    }

    return results;
  }

  public setAfterRenderCallback(cb: (() => void) | null): void {
    this.afterRenderCb = cb;
  }

  public getRendererInfo(): { isSoftwareGl: boolean; renderer: string } {
    return {
      isSoftwareGl: this.isSoftwareGl,
      renderer: this.gpuRendererString,
    };
  }

  /**
   * Switches between live interactive RAF rendering and deterministic offline
   * frame-stepping (used for tear-free 60fps video rendering with zero dropped frames).
   */
  public setDeterministicMode(enabled: boolean): void {
    if (this.deterministicMode === enabled) return;
    this.deterministicMode = enabled;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    if (!enabled && !this.disposed) {
      this.lastTickMs = performance.now();
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  /**
   * Advances orbital physics, VFX shaders, and damped camera choreography by an exact
   * fixed timestep `dtSec` and renders one crisp WebGL frame synchronously.
   */
  public stepDeterministicFrame(dtSec: number): void {
    if (this.disposed) return;
    const safeDt = Math.max(0.0005, Math.min(0.1, dtSec));
    this.updateOrbits(safeDt);
    this.updateCamera(safeDt);
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
  }

  public switchSystem(systemId: string): void {
    if (this.currentSystem.id === systemId) return;
    this.loadStarSystem(systemId, false);
  }

  public resetOverview(pace?: CameraPace): void {
    this.clearActiveVfx();
    this.clearApsidesVisual();
    this.focusedBodyId = null;
    this.syncBodyDetailLevels();
    this.hasPreviousFocusPos = false;
    this.orbitDriftRadPerSec = 0;
    if (pace) this.cameraPace = pace;
    const ov = this.currentSystem.overviewCamera;
    this.targetCameraPos.set(ov.position[0], ov.position[1], ov.position[2]);
    this.targetLookAt.set(ov.target[0], ov.target[1], ov.target[2]);
    this.cameraTransitionActive = true;
  }

  private clearApsidesVisual(): void {
    if (this.apsidesGroup) {
      this.systemRoot.remove(this.apsidesGroup);
      this.apsidesGroup = null;
    }
    this.apsidesBodyId = null;
    if (this.periLabelEl) this.periLabelEl.style.display = 'none';
    if (this.apoLabelEl) this.apoLabelEl.style.display = 'none';
  }

  private isCinematicVfxMode(mode: VisualEffectMode): boolean {
    return (
      mode === 'motion-graphics' ||
      mode === 'heat-escape' ||
      mode === 'greenhouse-trap' ||
      mode === 'cloud-mirror' ||
      mode === 'retrograde-spin' ||
      mode === 'venus-volcanic' ||
      mode === 'pressure-crusher' ||
      mode === 'mars-rust-dust' ||
      mode === 'mars-olympus-valles' ||
      mode === 'mars-solar-strip' ||
      mode === 'mars-ice-water' ||
      mode === 'solar-helical'
    );
  }

  private updateOrbitHighlights(): void {
    const isHelical = this.activeVfx.mode === 'solar-helical';
    const isMotionGraphics = this.isCinematicVfxMode(this.activeVfx.mode);
    for (const runtime of this.bodies.values()) {
      if (!runtime.orbitLine) continue;
      const mat = runtime.orbitLine.material as THREE.LineDashedMaterial;
      const isSelected = runtime.def.id === this.focusedBodyId;
      const isSecondary =
        runtime.def.category === 'moon' || runtime.def.category === 'satellite';
      if (isHelical) {
        // Keep flat orbital rings whisper-subtle so the glowing 3D helical corkscrews dominate
        mat.opacity = isSecondary ? 0.08 : 0.14;
      } else if (isSelected) {
        mat.opacity = 0.95;
      } else if (isMotionGraphics) {
        mat.opacity = isSecondary ? 0.56 : 0.72;
      } else if (runtime.currentDetail === 'basic') {
        mat.opacity = isSecondary ? 0.2 : 0.28;
      } else {
        mat.opacity = isSecondary ? 0.34 : 0.46;
      }
    }
  }

  private showApsidesForBody(bodyId: string | null): void {
    this.clearApsidesVisual();
    if (!bodyId) return;
    const runtime = this.bodies.get(bodyId);
    if (!runtime || runtime.def.orbitRadius <= 0) return;

    const def = runtime.def;
    const { periapsis, apoapsis } = computeApsidesPositions(
      def.orbitRadius,
      def.orbitEccentricity,
      def.orbitInclinationDeg,
      def.orbitLongitudeAscendingNodeDeg ?? 0,
      def.orbitArgumentOfPeriapsisDeg ?? 0,
    );

    const group = new THREE.Group();
    const markerRadius = def.category === 'moon' || def.category === 'satellite' ? 0.14 : 0.42;

    // Perihelion / Perigee glowing amber marker (closest approach)
    const periMesh = new THREE.Mesh(
      new THREE.SphereGeometry(markerRadius, 14, 12),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    );
    periMesh.position.set(periapsis.x, periapsis.y, periapsis.z);
    group.add(periMesh);

    // Aphelion / Apogee glowing cyan marker (farthest point)
    const apoMesh = new THREE.Mesh(
      new THREE.SphereGeometry(markerRadius, 14, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    apoMesh.position.set(apoapsis.x, apoapsis.y, apoapsis.z);
    group.add(apoMesh);

    // Dashed Major Axis (Apsidal Line) passing through the off-center focus (Sun/parent)
    const axisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(periapsis.x, periapsis.y, periapsis.z),
      new THREE.Vector3(apoapsis.x, apoapsis.y, apoapsis.z),
    ]);
    const axisLine = new THREE.Line(
      axisGeo,
      new THREE.LineDashedMaterial({
        color: 0x94a3b8,
        dashSize: def.category === 'moon' ? 0.2 : 0.9,
        gapSize: def.category === 'moon' ? 0.15 : 0.65,
        transparent: true,
        opacity: 0.52,
      }),
    );
    axisLine.computeLineDistances();
    group.add(axisLine);

    group.userData = { periapsis, apoapsis };
    this.systemRoot.add(group);
    this.apsidesGroup = group;
    this.apsidesBodyId = bodyId;

    const isEarthMoon = def.parentId === 'earth';
    const periWord = isEarthMoon ? 'Perigee' : def.parentId && def.parentId !== this.currentSystem.primaryStarId ? 'Periapsis' : 'Perihelion';
    const apoWord = isEarthMoon ? 'Apogee' : def.parentId && def.parentId !== this.currentSystem.primaryStarId ? 'Apoapsis' : 'Aphelion';

    if (this.periLabelEl) {
      this.periLabelEl.textContent = def.telemetry.periapsis
        ? `${periWord} · ${def.telemetry.periapsis}`
        : `${periWord} (Closest)`;
    }
    if (this.apoLabelEl) {
      this.apoLabelEl.textContent = def.telemetry.apoapsis
        ? `${apoWord} · ${def.telemetry.apoapsis}`
        : `${apoWord} (Farthest)`;
    }
  }

  public focusBody(bodyId: string | null, opts?: CameraFocusOptions): void {
    if (opts?.pace) {
      this.cameraPace = opts.pace;
    }

    const nextPreset =
      this.helicalController && opts?.helicalCameraPreset ? opts.helicalCameraPreset : null;
    const isNewPreset = nextPreset !== this.helicalCameraPreset;
    this.helicalCameraPreset = nextPreset;
    this.helicalShotElapsed = 0;
    if (this.helicalCameraPreset && this.helicalController) {
      this.helicalShotStartArc = this.helicalController.getCurrentArc();
      this.helicalController.getSunWorldPos(this.helicalLaunchAnchor);
      const tracked = bodyId ? this.bodies.get(bodyId) : null;
      if (tracked) {
        this.helicalTargetStartPos.copy(tracked.worldPos);
      } else {
        this.helicalTargetStartPos.copy(this.helicalLaunchAnchor);
      }
      // Smooth continuous glide from Shot 1 -> Shot 2 ('watch-launch'); crisp cinema cuts for Shots 3-7
      this.helicalNeedsCut = isNewPreset && this.helicalCameraPreset !== 'watch-launch';
    } else {
      this.helicalNeedsCut = false;
    }

    if (!bodyId) {
      this.clearApsidesVisual();
      const ov = this.currentSystem.overviewCamera;
      this.focusedBodyId = null;
      this.syncBodyDetailLevels();
      this.hasPreviousFocusPos = false;
      this.orbitDriftRadPerSec = opts?.orbitDriftRadPerSec ?? 0;
      const dist = opts?.distanceMultiplier ?? 102;
      const elev = opts?.elevationOffsetRatio ?? 0.52;
      const az = opts?.sunRelativeAzimuthRad ?? Math.PI / 2;
      const horizDist = dist * 0.88;
      if (this.helicalController) {
        this.helicalController.getSunWorldPos(_scratchSunPos);
        this.targetLookAt.copy(_scratchSunPos);
        this.targetCameraPos.set(
          _scratchSunPos.x + Math.cos(az) * horizDist,
          _scratchSunPos.y + dist * elev,
          _scratchSunPos.z + Math.sin(az) * horizDist,
        );
      } else {
        this.targetLookAt.set(ov.target[0], ov.target[1], ov.target[2]);
        this.targetCameraPos.set(
          Math.cos(az) * horizDist,
          dist * elev,
          Math.sin(az) * horizDist,
        );
      }
      this.cameraTransitionActive = true;
      return;
    }

    const runtime = this.bodies.get(bodyId);
    if (!runtime) return;

    this.focusedBodyId = bodyId;
    this.syncBodyDetailLevels();
    this.showApsidesForBody(bodyId);
    this.hasPreviousFocusPos = false;
    this.orbitDriftRadPerSec = opts?.orbitDriftRadPerSec ?? 0;

    const r = Math.max(runtime.def.radius, 0.25);
    const mult =
      opts?.distanceMultiplier ??
      (runtime.def.category === 'satellite'
        ? 6.4
        : runtime.def.rings
          ? 6.2
          : 5.2);
    const dist = Math.max(2.2, r * mult);
    const elevRatio = opts?.elevationOffsetRatio ?? 0.3;

    // Angle relative to the Sun-to-planet vector (default 0.92 rad for sunlit 3/4 portrait
    // without looking straight back into the Sun's corona, or ~1.56 rad perpendicular side-on
    // to showcase Sun-to-planet solar rays!)
    const sunCenter = this.helicalController
      ? this.helicalController.getSunWorldPos(_scratchSunPos)
      : _scratchSunPos.set(0, 0, 0);
    const relX = runtime.worldPos.x - sunCenter.x;
    const relZ = runtime.worldPos.z - sunCenter.z;
    const azimuthOffset = opts?.sunRelativeAzimuthRad ?? 0.92;
    const toStarAngle =
      relX * relX + relZ * relZ > 0.01 ? Math.atan2(-relZ, -relX) + azimuthOffset : 0.92;

    this.cameraFollowOffset.set(
      Math.cos(toStarAngle) * dist,
      dist * elevRatio,
      Math.sin(toStarAngle) * dist,
    );
    this.cameraTransitionActive = true;
  }

  private buildStarfield(): void {
    const count = 3400;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    const palette = [
      new THREE.Color('#ffffff'),
      new THREE.Color('#dbeafe'),
      new THREE.Color('#fef3c7'),
      new THREE.Color('#fed7aa'),
      new THREE.Color('#bae6fd'),
    ];

    for (let i = 0; i < count; i++) {
      const r = 980 + Math.random() * 920;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const c = palette[i % palette.length];
      const bright = 0.52 + Math.random() * 0.48;
      colors[i * 3] = c.r * bright;
      colors[i * 3 + 1] = c.g * bright;
      colors[i * 3 + 2] = c.b * bright;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 4.4,
      map: createRoundStarSpriteTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      alphaTest: 0.01,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.starfieldPoints = new THREE.Points(geo, mat);
    this.scene.add(this.starfieldPoints);

    // High-resolution photographic Milky Way galaxy sky dome far in the background (R = 3400)
    // Preloaded at startup so it's always ready before frame 0 and gives true deep-space parallax!
    if (!this.milkyWayBackdrop) {
      this.milkyWayBackdrop = createMilkyWayBackdrop();
      this.milkyWayBackdrop.visible = true;
      this.scene.add(this.milkyWayBackdrop);
    }

    const domeGeo = new THREE.SphereGeometry(2600, 24, 16);
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0x091020,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    this.nebulaMesh = new THREE.Mesh(domeGeo, domeMat);
    this.scene.add(this.nebulaMesh);
  }

  private clearSystem(): void {
    this.clearActiveVfx();
    this.clearApsidesVisual();
    for (const runtime of this.bodies.values()) {
      runtime.labelEl.remove();
      runtime.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite || obj instanceof THREE.Line) {
          const geo = (obj as THREE.Mesh).geometry;
          if (geo && geo !== this.sharedProxyGeo && geo !== this.sharedProxyRingGeo) {
            geo.dispose();
          }
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (!mat) continue;
            const std = mat as THREE.MeshStandardMaterial;
            std.map?.dispose();
            std.bumpMap?.dispose();
            std.roughnessMap?.dispose();
            mat.dispose();
          }
        }
      });
      if (runtime.orbitLine) {
        runtime.orbitLine.geometry.dispose();
        (runtime.orbitLine.material as THREE.Material).dispose();
      }
    }
    this.bodies.clear();
    this.clickTargets = [];

    if (this.asteroidBelt) {
      this.asteroidBelt.geometry.dispose();
      (this.asteroidBelt.material as THREE.Material).dispose();
      this.systemRoot.remove(this.asteroidBelt);
      this.asteroidBelt = null;
    }
    if (this.kuiperBelt) {
      this.kuiperBelt.geometry.dispose();
      (this.kuiperBelt.material as THREE.Material).dispose();
      this.systemRoot.remove(this.kuiperBelt);
      this.kuiperBelt = null;
    }

    while (this.systemRoot.children.length > 0) {
      const child = this.systemRoot.children[0];
      this.systemRoot.remove(child);
    }
  }

  private loadStarSystem(systemId: string, instantCamera: boolean): void {
    this.clearSystem();
    this.currentSystem = getStarSystemById(systemId);
    this.focusedBodyId = null;
    this.hasPreviousFocusPos = false;
    this.orbitDriftRadPerSec = 0;

    this.starLight.color.set(this.currentSystem.starLightColor);
    if (this.nebulaMesh) {
      (this.nebulaMesh.material as THREE.MeshBasicMaterial).color.set(
        this.currentSystem.nebulaTint,
      );
    }

    for (const body of this.currentSystem.bodies) {
      this.createBodyNode(body);
    }

    if (this.currentSystem.hasAsteroidBelt) {
      this.asteroidBelt = this.createBeltInstances(320, 34.5, 39.2, 0.16, 0x8a8177);
      this.systemRoot.add(this.asteroidBelt);
    }
    if (this.currentSystem.hasKuiperBelt) {
      this.kuiperBelt = this.createBeltInstances(260, 100.0, 114.0, 0.22, 0x7dd3fc);
      this.systemRoot.add(this.kuiperBelt);
    }

    this.updateOrbits(0);
    this.setDisplayOptions(this.displayOptions);

    const ov = this.currentSystem.overviewCamera;
    if (instantCamera) {
      this.camera.position.set(ov.position[0], ov.position[1], ov.position[2]);
      this.controls.target.set(ov.target[0], ov.target[1], ov.target[2]);
      this.targetCameraPos.copy(this.camera.position);
      this.targetLookAt.copy(this.controls.target);
      this.cameraTransitionActive = false;
    } else {
      this.camera.position.set(
        ov.position[0] * 1.4,
        ov.position[1] * 1.7,
        ov.position[2] * 1.6,
      );
      this.controls.target.set(0, 0, 0);
      this.targetCameraPos.set(ov.position[0], ov.position[1], ov.position[2]);
      this.targetLookAt.set(ov.target[0], ov.target[1], ov.target[2]);
      this.cameraTransitionActive = true;
    }
  }

  private createBeltInstances(
    count: number,
    minR: number,
    maxR: number,
    baseScale: number,
    tintHex: number,
  ): THREE.InstancedMesh {
    const geo = new THREE.DodecahedronGeometry(baseScale, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.12,
    });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    const baseColor = new THREE.Color(tintHex);

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const radius = minR + Math.random() * (maxR - minR);
      const y = (Math.random() - 0.5) * 2.2;
      _scratchDummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      _scratchDummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      const sc = 0.65 + Math.random() * 0.9;
      _scratchDummy.scale.set(sc, sc * (0.7 + Math.random() * 0.4), sc);
      _scratchDummy.updateMatrix();
      inst.setMatrixAt(i, _scratchDummy.matrix);

      const shade = 0.72 + Math.random() * 0.42;
      _scratchColor.copy(baseColor).multiplyScalar(shade);
      inst.setColorAt(i, _scratchColor);
    }

    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    return inst;
  }

  private createBodyNode(def: CelestialBody): void {
    const group = new THREE.Group();
    const tiltGroup = new THREE.Group();
    tiltGroup.rotation.z = THREE.MathUtils.degToRad(def.axialTiltDeg);
    group.add(tiltGroup);

    // Lightweight Basic Orbital Proxy (shared 80-tri sphere + crisp orbital beacon collar)
    // Used whenever another world is in focus so GPU stays 100% focused on the active planet
    const proxyGroup = new THREE.Group();
    const proxyScale = Math.max(0.24, def.radius * 0.68);
    const proxySphere = new THREE.Mesh(
      this.sharedProxyGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(def.accentColor),
        transparent: true,
        opacity: 0.85,
      }),
    );
    proxySphere.scale.setScalar(proxyScale);
    proxyGroup.add(proxySphere);

    const proxyRing = new THREE.Mesh(
      this.sharedProxyRingGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(def.accentColor),
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    proxyRing.rotation.x = Math.PI / 2;
    proxyRing.scale.setScalar(proxyScale);
    proxyGroup.add(proxyRing);
    group.add(proxyGroup);

    // Empty high-detail container — lazily populated ONLY when this body enters 'full' detail
    const detailGroup = new THREE.Group();
    detailGroup.visible = false;
    tiltGroup.add(detailGroup);

    const isSecondaryBody = def.category === 'moon' || def.category === 'satellite';
    const hitRadius = isSecondaryBody
      ? Math.max(def.radius * 1.6, 0.85)
      : Math.max(def.radius * 1.75, 1.45);
    const hitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(hitRadius, 12, 10),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitMesh.userData.bodyId = def.id;
    group.add(hitMesh);
    this.clickTargets.push(hitMesh);

    this.systemRoot.add(group);

    // True 3D J2000 elliptical Keplerian orbital path (each planet has unique e, i, Ω, ω)
    let orbitLine: THREE.Line | undefined;
    if (def.orbitRadius > 0) {
      const segments = def.category === 'planet' || def.category === 'dwarf' ? 160 : 72;
      const pts: THREE.Vector3[] = [];
      const omegaNode = def.orbitLongitudeAscendingNodeDeg ?? 0;
      const argPeri = def.orbitArgumentOfPeriapsisDeg ?? 0;
      for (let i = 0; i <= segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        const p = computeOrbitalPosition(
          def.orbitRadius,
          def.orbitEccentricity,
          def.orbitInclinationDeg,
          angle,
          omegaNode,
          argPeri,
        );
        pts.push(new THREE.Vector3(p.x, p.y, p.z));
      }
      const orbitGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const isSecondary = def.category === 'moon' || def.category === 'satellite';
      const orbitMat = new THREE.LineDashedMaterial({
        color: new THREE.Color(def.accentColor),
        dashSize: isSecondary ? 0.22 : 0.85,
        gapSize: isSecondary ? 0.16 : 0.6,
        transparent: true,
        opacity: isSecondary ? 0.34 : 0.44,
      });
      orbitLine = new THREE.Line(orbitGeo, orbitMat);
      orbitLine.computeLineDistances();
      this.systemRoot.add(orbitLine);
    }

    const labelEl = document.createElement('button');
    labelEl.type = 'button';
    labelEl.textContent = def.name;
    labelEl.setAttribute('aria-label', `Inspect ${def.name}`);
    labelEl.className =
      'absolute top-0 left-0 pointer-events-auto px-2 py-0.5 text-[11px] font-medium tracking-wide text-slate-200 hover:text-amber-300 bg-[#080d18]/85 border border-slate-700/60 hover:border-amber-400/70 rounded transition-colors whitespace-nowrap cursor-pointer';
    labelEl.style.display = 'none';
    labelEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.onSelectBody(def.id);
    });
    this.labelLayer.appendChild(labelEl);

    this.bodies.set(def.id, {
      def,
      group,
      tiltGroup,
      proxyGroup,
      detailGroup,
      detailHydrated: false,
      currentDetail: 'basic',
      spinTarget: detailGroup,
      orbitLine,
      hitMesh,
      worldPos: new THREE.Vector3(),
      labelEl,
    });
  }

  /**
   * Lazily generates NASA procedural PBR textures, cloud layers, Fresnel atmosphere shaders,
   * planetary rings, or multi-part spacecraft assemblies ONLY when a world enters full detail.
   */
  private hydrateBodyDetail(runtime: BodyRuntime): void {
    if (runtime.detailHydrated) return;
    const def = runtime.def;
    const detailGroup = runtime.detailGroup;

    if (def.category === 'satellite' && def.spacecraftType) {
      const craft = buildSpacecraftModel(def.spacecraftType, def.radius);
      detailGroup.add(craft);
      runtime.spinTarget = craft;
    } else if (def.category === 'star') {
      const tex = createNasaPlanetTextures(def.textureStyle ?? 'sun', this.maxAnisotropy);
      const starGeo = new THREE.SphereGeometry(def.radius, 42, 32);
      const starMat = new THREE.MeshBasicMaterial({
        map: tex.map,
        color: 0xffffff,
      });
      const starMesh = new THREE.Mesh(starGeo, starMat);
      detailGroup.add(starMesh);
      runtime.spinTarget = starMesh;

      if ((def.textureStyle ?? 'sun') === 'sun') {
        // Authentic NASA SDO 304Å coronal prominence flare halo aligned tightly around the 3D Sun disk
        const nasaFlareSprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: createNasaSolarFlareCoronaTexture(),
            color: 0xffffff,
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
          }),
        );
        nasaFlareSprite.scale.set(def.radius * 3.18, def.radius * 3.18, 1);
        detailGroup.add(nasaFlareSprite);
      }

      const glowMat = new THREE.SpriteMaterial({
        map: createStarGlowTexture(),
        color: new THREE.Color((def.textureStyle ?? 'sun') === 'sun' ? '#ff6a1a' : def.accentColor),
        transparent: true,
        opacity: (def.textureStyle ?? 'sun') === 'sun' ? 0.56 : 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const glow = new THREE.Sprite(glowMat);
      glow.scale.set(def.radius * 4.6, def.radius * 4.6, 1);
      detailGroup.add(glow);
    } else {
      const tex = createNasaPlanetTextures(
        def.textureStyle ?? 'rocky-exo',
        this.maxAnisotropy,
      );
      const segs = def.category === 'moon' ? 28 : 36;
      const fullSphereGeo = new THREE.SphereGeometry(
        def.radius,
        segs,
        Math.round(segs * 0.78),
      );
      const surfaceMaterial = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex.map,
        bumpMap: tex.bumpMap,
        bumpScale: def.category === 'planet' ? 0.05 : 0.035,
        ...(tex.roughnessMap ? { roughnessMap: tex.roughnessMap } : {}),
        roughness: tex.roughnessMap ? 1.0 : 0.84,
        metalness: tex.roughnessMap ? 0.14 : 0.05,
      });
      const surfaceMesh = new THREE.Mesh(fullSphereGeo, surfaceMaterial);
      detailGroup.add(surfaceMesh);

      runtime.fullSphereGeo = fullSphereGeo;
      runtime.surfaceMaterial = surfaceMaterial;
      runtime.originalMap = tex.map;
      runtime.surfaceMesh = surfaceMesh;
      runtime.spinTarget = surfaceMesh;

      if (def.hasClouds) {
        const cloudGeo = new THREE.SphereGeometry(def.radius * 1.016, 36, 28);
        const cloudMat = new THREE.MeshStandardMaterial({
          map: createNasaCloudTexture(this.maxAnisotropy),
          transparent: true,
          opacity: 0.76,
          roughness: 0.92,
          depthWrite: false,
        });
        const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
        detailGroup.add(cloudMesh);
        runtime.cloudMesh = cloudMesh;
      }

      if (def.atmosphereColor) {
        const atmosphereMesh = createFresnelAtmosphere(def.radius, def.atmosphereColor);
        detailGroup.add(atmosphereMesh);
        runtime.atmosphereMesh = atmosphereMesh;
      }

      if (def.rings) {
        const innerR = def.radius * def.rings.innerRadiusRatio;
        const outerR = def.radius * def.rings.outerRadiusRatio;
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 72, 1);
        const posAttr = ringGeo.attributes.position;
        const uvAttr = ringGeo.attributes.uv;
        for (let i = 0; i < posAttr.count; i++) {
          const rx = posAttr.getX(i);
          const ry = posAttr.getY(i);
          const dist = Math.sqrt(rx * rx + ry * ry);
          const u = (dist - innerR) / (outerR - innerR);
          uvAttr.setXY(i, u, 0.5);
        }
        const ringTex = createNasaRingTexture(def.rings, this.maxAnisotropy);
        const ringMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: ringTex,
          transparent: true,
          opacity: def.rings.opacity,
          roughness: 0.72,
          metalness: 0.08,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.rotation.x = Math.PI / 2;
        detailGroup.add(ringMesh);
      }
    }

    runtime.detailHydrated = true;

    if (runtime.pendingCustomTextureUrl) {
      const pendingUrl = runtime.pendingCustomTextureUrl;
      runtime.pendingCustomTextureUrl = undefined;
      this.applyCustomBodyTexture(def.id, pendingUrl);
    }
  }

  private updateOrbits(dt: number): void {
    if (!this.paused) {
      this.simTime += dt * this.simSpeed;
    }

    // Update true moving-Sun galactic helical controller FIRST so Sun + planets + ribbons
    // share the exact same world coordinates on every single frame (zero 1-frame trail lag).
    if (this.helicalController) {
      if (!this.paused) {
        this.helicalController.update(dt);
      }
      this.helicalController.getSunWorldPos(_scratchSunPos);
    } else {
      _scratchSunPos.set(0, 0, 0);
    }

    this.starLight.position.copy(_scratchSunPos);
    if (this.asteroidBelt) this.asteroidBelt.position.copy(_scratchSunPos);
    if (this.kuiperBelt) this.kuiperBelt.position.copy(_scratchSunPos);
    // Keep starfieldPoints FIXED at (0,0,0) in world space for real 3D star parallax!

    for (const runtime of this.bodies.values()) {
      const def = runtime.def;
      if (!def.parentId || def.parentId === this.currentSystem.primaryStarId) {
        if (def.orbitRadius > 0) {
          const angle = def.initialPhaseRad + this.simTime * def.orbitSpeed;
          const pos = computeOrbitalPosition(
            def.orbitRadius,
            def.orbitEccentricity,
            def.orbitInclinationDeg,
            angle,
            def.orbitLongitudeAscendingNodeDeg ?? 0,
            def.orbitArgumentOfPeriapsisDeg ?? 0,
          );
          runtime.worldPos.set(
            pos.x + _scratchSunPos.x,
            pos.y + _scratchSunPos.y,
            pos.z + _scratchSunPos.z,
          );
          runtime.group.position.copy(runtime.worldPos);
          if (runtime.orbitLine) {
            runtime.orbitLine.position.copy(_scratchSunPos);
          }
        } else {
          runtime.worldPos.copy(_scratchSunPos);
          runtime.group.position.copy(_scratchSunPos);
        }
      }

      if (!this.paused && runtime.currentDetail === 'full') {
        const freezeOuterSpin =
          this.activeVfx.mode === 'cutaway' && this.activeVfx.bodyId === def.id;
        const isRetrogradeShowcase =
          this.activeVfx.mode === 'retrograde-spin' && this.activeVfx.bodyId === def.id;
        // During the retrograde-spin showcase shot, speed up Venus's clockwise backwards spin
        // so viewers unmistakably see the globe turning in sync with the retrograde arrows.
        const effectiveRotationSpeed = isRetrogradeShowcase
          ? -Math.max(Math.abs(def.rotationSpeed), 0.52)
          : def.rotationSpeed;
        const spinDt = dt * Math.min(this.simSpeed, 4);
        const localSpinDelta = computeLocalSpinDelta(
          effectiveRotationSpeed,
          def.axialTiltDeg,
          spinDt,
        );
        if (!freezeOuterSpin) {
          runtime.spinTarget.rotation.y += localSpinDelta;
        }
        if (runtime.cloudMesh && runtime.cloudMesh.visible) {
          runtime.cloudMesh.rotation.y += localSpinDelta * 1.18;
        }
      }
    }

    for (const runtime of this.bodies.values()) {
      const def = runtime.def;
      if (def.parentId && def.parentId !== this.currentSystem.primaryStarId) {
        const parent = this.bodies.get(def.parentId);
        if (parent) {
          const angle = def.initialPhaseRad + this.simTime * def.orbitSpeed;
          const pos = computeSubOrbitPosition(
            parent.worldPos,
            def.orbitRadius,
            def.orbitEccentricity,
            def.orbitInclinationDeg,
            angle,
            def.orbitLongitudeAscendingNodeDeg ?? 0,
            def.orbitArgumentOfPeriapsisDeg ?? 0,
          );
          runtime.worldPos.set(pos.x, pos.y, pos.z);
          runtime.group.position.copy(runtime.worldPos);
          if (runtime.orbitLine) {
            runtime.orbitLine.position.copy(parent.worldPos);
          }
        }
      }
    }

    // Keep Perihelion / Aphelion apsides group anchored on primary (Sun or parent planet)
    if (this.apsidesGroup && this.apsidesBodyId) {
      const target = this.bodies.get(this.apsidesBodyId);
      if (target) {
        const parent =
          target.def.parentId && target.def.parentId !== this.currentSystem.primaryStarId
            ? this.bodies.get(target.def.parentId)
            : null;
        if (parent) {
          this.apsidesGroup.position.copy(parent.worldPos);
        } else {
          this.apsidesGroup.position.copy(_scratchSunPos);
        }
        const { periapsis, apoapsis } = this.apsidesGroup.userData as {
          periapsis: { x: number; y: number; z: number };
          apoapsis: { x: number; y: number; z: number };
        };
        this.periWorldPos
          .set(periapsis.x, periapsis.y, periapsis.z)
          .add(this.apsidesGroup.position);
        this.apoWorldPos
          .set(apoapsis.x, apoapsis.y, apoapsis.z)
          .add(this.apsidesGroup.position);
        this.apsidesGroup.visible =
          this.displayOptions.showOrbits && this.activeVfx.mode !== 'galaxy';
      }
    }

    // Keep habitable zone Sun-to-body tether synced to orbital position
    if (this.habitableTetherLine && this.activeVfx.bodyId) {
      const target = this.bodies.get(this.activeVfx.bodyId);
      if (target) {
        const attr = this.habitableTetherLine.geometry.attributes
          .position as THREE.BufferAttribute;
        attr.setXYZ(0, _scratchSunPos.x, _scratchSunPos.y, _scratchSunPos.z);
        attr.setXYZ(1, target.worldPos.x, target.worldPos.y, target.worldPos.z);
        attr.needsUpdate = true;
        this.habitableTetherLine.computeLineDistances();
      }
    }

    // Animate active 3D visual effects (magnetosphere solar wind, core spin, asteroid slingshot)
    if (this.activeVfx.update && !this.paused) {
      this.activeVfx.update(dt);
    }

    if (this.motionGraphicsUpdate && !this.paused) {
      this.motionGraphicsUpdate(dt);
    }

    if (this.milkyWayBackdrop && this.milkyWayBackdrop.visible) {
      this.milkyWayBackdrop.position.copy(this.camera.position);
      if (!this.paused) {
        this.milkyWayBackdrop.rotation.y += dt * 0.0022;
      }
    }
    if (this.nebulaMesh) {
      this.nebulaMesh.position.copy(this.camera.position);
    }

    if (this.spiralGalaxyGroup && this.spiralGalaxyGroup.visible && !this.paused) {
      this.spiralGalaxyGroup.rotation.y += dt * 0.06;
    }

    if (this.asteroidBelt && !this.paused) {
      this.asteroidBelt.rotation.y += dt * 0.018 * this.simSpeed;
    }
    if (this.kuiperBelt && !this.paused) {
      this.kuiperBelt.rotation.y += dt * 0.006 * this.simSpeed;
    }
  }

  private updateCamera(dt: number): void {
    const lambda = getCameraDampingLambda(this.cameraPace);
    const alpha = 1 - Math.exp(-lambda * dt);

    // Bespoke 6-stage Sagittarius A* & fixed-space flyby camera director for
    // "How the Solar System Actually Moves":
    // Frames BOTH the swirling Sagittarius A* supermassive black hole AND the blazing
    // fast-revolving Sun carrying all 8 full-detail planets & razor-sharp glowing corkscrews!
    if (this.helicalController && this.helicalCameraPreset) {
      if (!this.paused) {
        this.helicalShotElapsed += dt;
      }
      const t = this.helicalShotElapsed;
      const sunPos = this.helicalController.getSunWorldPos(_scratchSunPos);
      const sunTan = this.helicalController.getSunTangent(_scratchSunTan);
      const galNorm = this.helicalController.getGalacticNormal(_scratchGalNorm);
      const galBinorm = _scratchGalBinorm.crossVectors(sunTan, galNorm).normalize();
      const corePos = this.helicalController.getGalacticCorePos(_scratchCorePos);
      const galAxis = this.helicalController.getGalacticAxis(_scratchGalAxis);
      const currentArc = this.helicalController.getCurrentArc();

      let dampRate = 4.5;

      if (this.helicalCameraPreset === 'watch-launch') {
        // FIXED SAGITTARIUS A* + LAUNCH OBSERVATORY: Smoothly pulls out from Shot 1 into a
        // steady high-angle galactic observatory framing BOTH Sagittarius A*'s swirling black
        // hole AND the entire Solar System whipping VERY FAST ~81° around it with blazing neon coils!
        const midArc = this.helicalShotStartArc + 120;
        this.helicalController.getTangentAtArc(midArc, _scratchAnchorTan);
        this.helicalController.getNormalAtArc(midArc, _scratchAnchorNorm);

        _scratchDesiredCam
          .copy(corePos)
          .addScaledVector(_scratchAnchorNorm, -(272 + t * 4.2))
          .addScaledVector(galAxis, 210 + t * 4.8)
          .addScaledVector(_scratchAnchorTan, -42);

        // Keep Sagittarius A* anchored while softly panning with the fast-orbiting Solar System
        _scratchDesiredLook.copy(corePos).lerp(sunPos, 0.46);
        dampRate = 2.6;
      } else if (this.helicalCameraPreset === 'bowshock-lead') {
        // STATIONARY HEAD-ON INTERCEPT WITH SAGITTARIUS A* IN BACKDROP: Camera sits FIXED ahead
        // on the curved orbit. The blazing Sun charges straight toward the lens with Sagittarius A*
        // glowing behind it, then roars HUGE past the camera followed by all 8 blazing spirals!
        const interceptArc = this.helicalShotStartArc + 102;
        this.helicalController.getPointAtArc(interceptArc, _scratchAnchorPt);
        this.helicalController.getTangentAtArc(interceptArc, _scratchAnchorTan);
        this.helicalController.getNormalAtArc(interceptArc, _scratchAnchorNorm);

        _scratchDesiredCam
          .copy(_scratchAnchorPt)
          .addScaledVector(_scratchAnchorTan, 24)
          .addScaledVector(_scratchAnchorNorm, -(34 + t * 1.6))
          .addScaledVector(galAxis, 20 + t * 0.7);

        _scratchDesiredLook
          .copy(_scratchAnchorPt)
          .lerp(sunPos, 0.64)
          .lerp(corePos, 0.14);
        dampRate = 5.2;
      } else if (this.helicalCameraPreset === 'earth-moon-track') {
        // EARTH & MOON DOUBLE-HELIX CHASE: Dynamic close pursuit behind full-detail Earth & Moon
        // racing along their ultra-bright cyan/silver spirals chasing the moving Sun, with
        // Sagittarius A* gleaming in the galactic backdrop!
        const earth = this.bodies.get('earth');
        const targetPos = earth ? earth.worldPos : sunPos;
        _scratchRadial.subVectors(targetPos, sunPos);
        if (_scratchRadial.lengthSq() < 0.01) {
          _scratchRadial.copy(galNorm).negate();
        } else {
          _scratchRadial.normalize();
        }
        _scratchSide.crossVectors(sunTan, _scratchRadial).normalize();
        const sweep = t * 0.38;
        _scratchDesiredCam
          .copy(targetPos)
          .addScaledVector(_scratchRadial, 11.4 + Math.sin(sweep) * 2.0)
          .addScaledVector(_scratchSide, 10.2 * Math.cos(sweep * 0.8))
          .addScaledVector(sunTan, -(13.5 - t * 0.45))
          .addScaledVector(galBinorm, 4.2);
        _scratchDesiredLook.copy(targetPos).lerp(sunPos, 0.34).addScaledVector(sunTan, 4.5);
        dampRate = 6.5;
      } else if (this.helicalCameraPreset === 'saturn-jupiter-flyby') {
        // DIFFERENTIAL-SPEED OUTER GIANT PASS-BY: Camera glides at ~30% of Saturn's speed so
        // full-detail Saturn (ice rings + Titan sub-helix) and Jupiter sweep across the lens on
        // gigantic glowing golden coils whipping around Sagittarius A*!
        const saturn = this.bodies.get('saturn');
        const saturnPos = saturn ? saturn.worldPos : sunPos;
        const midArc = this.helicalShotStartArc + 96;
        this.helicalController.getTangentAtArc(midArc, _scratchAnchorTan);
        this.helicalController.getNormalAtArc(midArc, _scratchAnchorNorm);

        _scratchRadial.subVectors(saturnPos, sunPos);
        if (_scratchRadial.lengthSq() < 0.01) {
          _scratchRadial.copy(_scratchAnchorNorm).negate();
        } else {
          _scratchRadial.normalize();
        }
        _scratchDelta.subVectors(saturnPos, this.helicalTargetStartPos);
        _scratchDesiredCam
          .copy(this.helicalTargetStartPos)
          .addScaledVector(_scratchDelta, 0.32)
          .addScaledVector(_scratchAnchorTan, 58)
          .addScaledVector(_scratchRadial, 24)
          .addScaledVector(galAxis, 22);
        _scratchDesiredLook.copy(saturnPos).lerp(sunPos, 0.28).lerp(corePos, 0.08);
        dampRate = 4.8;
      } else if (this.helicalCameraPreset === 'vortex-tunnel') {
        // CURVED WARP-SPEED OVERTAKE RIGHT DOWN THE GLOWING CORKSCREW TUNNEL:
        // Follows the actual curved orbit behind the Sun (from -205 to -48 arc units behind!)
        // so we fly dead-center through all 11 blazing neon spirals curving around Sagittarius A*!
        const p = Math.min(1, t / 8.5);
        const ease = p * p * (3 - 2 * p);
        const trailArc = 205 - 157 * ease;
        const camArc = Math.max(0, currentArc - trailArc);
        this.helicalController.getPointAtArc(camArc, _scratchCurvePt);
        this.helicalController.getNormalAtArc(camArc, _scratchAnchorNorm);

        _scratchDesiredCam
          .copy(_scratchCurvePt)
          .addScaledVector(_scratchAnchorNorm, -26 + 22 * Math.sin(t * 0.52))
          .addScaledVector(galAxis, 24 + 20 * Math.cos(t * 0.42));
        _scratchDesiredLook.copy(sunPos).addScaledVector(sunTan, 18);
        dampRate = 5.8;
      } else {
        // 'galactic-pullback': GRAND STATIONARY SAGITTARIUS A* OVERHEAD OBSERVATORY —
        // Hovers steady high above Sagittarius A*'s north pole while the blazing Sun & ENTIRE
        // Solar System whip ~100° VERY FAST around the supermassive black hole & 4-arm Milky Way
        // spiral galaxy trailing a huge luminous neon helical ring!
        const midArc = this.helicalShotStartArc + 145;
        this.helicalController.getNormalAtArc(midArc, _scratchAnchorNorm);

        const p = Math.min(1, t / 10.0);
        const s = p * p * (3 - 2 * p);
        _scratchDesiredCam
          .copy(corePos)
          .addScaledVector(galAxis, 405 + 75 * s)
          .addScaledVector(_scratchAnchorNorm, -(160 + 28 * s));

        _scratchDesiredLook.copy(corePos).lerp(sunPos, 0.14);
        dampRate = 3.2;
      }

      if (this.helicalNeedsCut) {
        this.camera.position.copy(_scratchDesiredCam);
        this.controls.target.copy(_scratchDesiredLook);
        this.helicalNeedsCut = false;
      } else {
        const helicalAlpha = 1 - Math.exp(-dampRate * dt);
        this.camera.position.lerp(_scratchDesiredCam, helicalAlpha);
        this.controls.target.lerp(_scratchDesiredLook, helicalAlpha);
      }

      // Keep infinite skybox domes centered on camera so moving Sun/camera never clip the sky dome
      if (this.milkyWayBackdrop) this.milkyWayBackdrop.position.copy(this.camera.position);
      if (this.nebulaMesh) this.nebulaMesh.position.copy(this.camera.position);

      const baseFov =
        this.helicalCameraPreset === 'vortex-tunnel'
          ? 56
          : this.helicalCameraPreset === 'watch-launch'
            ? 52
            : this.helicalCameraPreset === 'galactic-pullback'
              ? 52
              : this.helicalCameraPreset === 'bowshock-lead'
                ? 50
                : 46;
      const portraitFovBoost =
        this.camera.aspect < 1 ? Math.min(20, (1 - this.camera.aspect) * 32) : 0;
      const desiredFov = baseFov + portraitFovBoost;
      if (Math.abs(this.camera.fov - desiredFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, desiredFov, 4.5, dt);
        this.camera.updateProjectionMatrix();
      }

      this.controls.update();
      return;
    }

    if (this.focusedBodyId && this.activeVfx.mode !== 'galaxy') {
      const targetBody = this.bodies.get(this.focusedBodyId);
      if (targetBody) {
        const currentPos = targetBody.worldPos;

        if (!this.cameraTransitionActive) {
          if (this.hasPreviousFocusPos) {
            _scratchDelta.subVectors(currentPos, this.previousFocusPos);
            this.camera.position.add(_scratchDelta);
            this.controls.target.add(_scratchDelta);
          }
          if (Math.abs(this.orbitDriftRadPerSec) > 0.001) {
            _scratchPos.subVectors(this.camera.position, this.controls.target);
            _scratchPos.applyAxisAngle(
              THREE.Object3D.DEFAULT_UP,
              this.orbitDriftRadPerSec * dt,
            );
            this.camera.position.copy(this.controls.target).add(_scratchPos);
          }
        } else {
          if (Math.abs(this.orbitDriftRadPerSec) > 0.001) {
            this.cameraFollowOffset.applyAxisAngle(
              THREE.Object3D.DEFAULT_UP,
              this.orbitDriftRadPerSec * dt,
            );
          }
          _scratchDesiredCam.copy(currentPos).add(this.cameraFollowOffset);
          this.camera.position.lerp(_scratchDesiredCam, alpha);
          this.controls.target.lerp(currentPos, alpha);

          if (
            this.camera.position.distanceTo(_scratchDesiredCam) < 0.08 &&
            this.controls.target.distanceTo(currentPos) < 0.08
          ) {
            this.cameraTransitionActive = false;
          }
        }

        this.previousFocusPos.copy(currentPos);
        this.hasPreviousFocusPos = true;
      }
    } else if (this.cameraTransitionActive) {
      this.camera.position.lerp(this.targetCameraPos, alpha);
      this.controls.target.lerp(this.targetLookAt, alpha);

      if (
        this.camera.position.distanceTo(this.targetCameraPos) < 0.15 &&
        this.controls.target.distanceTo(this.targetLookAt) < 0.15
      ) {
        this.cameraTransitionActive = false;
      }
    } else if (Math.abs(this.orbitDriftRadPerSec) > 0.001) {
      _scratchPos.subVectors(this.camera.position, this.controls.target);
      _scratchPos.applyAxisAngle(
        THREE.Object3D.DEFAULT_UP,
        this.orbitDriftRadPerSec * dt,
      );
      this.camera.position.copy(this.controls.target).add(_scratchPos);
    }

    const baseFov = getCameraFovTarget(this.cameraPace, this.cameraTransitionActive);
    const portraitFovBoost =
      this.camera.aspect < 1 ? Math.min(20, (1 - this.camera.aspect) * 32) : 0;
    const desiredFov = baseFov + portraitFovBoost;
    if (Math.abs(this.camera.fov - desiredFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, desiredFov, 4.5, dt);
      this.camera.updateProjectionMatrix();
    }

    this.controls.update();
  }

  private updateLabels(): void {
    if (
      !this.displayOptions.showLabels ||
      this.activeVfx.mode === 'galaxy' ||
      this.isCinematicVfxMode(this.activeVfx.mode)
    ) {
      for (const runtime of this.bodies.values()) {
        runtime.labelEl.style.display = 'none';
      }
      if (this.periLabelEl) this.periLabelEl.style.display = 'none';
      if (this.apoLabelEl) this.apoLabelEl.style.display = 'none';
      return;
    }

    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;

    for (const runtime of this.bodies.values()) {
      const def = runtime.def;
      const isSecondary = def.category === 'moon' || def.category === 'satellite';
      if (!runtime.group.visible) {
        runtime.labelEl.style.display = 'none';
        continue;
      }

      const camDist = this.camera.position.distanceTo(runtime.worldPos);
      if (isSecondary) {
        const parentFocused = this.focusedBodyId === def.parentId;
        const selfFocused = this.focusedBodyId === def.id;
        if (!parentFocused && !selfFocused && camDist > 24) {
          runtime.labelEl.style.display = 'none';
          continue;
        }
      }

      _scratchProj.copy(runtime.worldPos);
      _scratchProj.y += def.radius * 1.25 + 0.35;
      _scratchProj.project(this.camera);

      if (
        _scratchProj.z > 1 ||
        _scratchProj.x < -1.05 ||
        _scratchProj.x > 1.05 ||
        _scratchProj.y < -1.05 ||
        _scratchProj.y > 1.05
      ) {
        runtime.labelEl.style.display = 'none';
        continue;
      }

      const sx = (_scratchProj.x + 1) * 0.5 * width;
      const sy = (-_scratchProj.y + 1) * 0.5 * height;
      const rightEdge = width - (width >= 1024 ? this.viewportRightInset : 0) - 48;
      if (sx < 54 || sx > rightEdge || sy < 74 || sy > height - 76) {
        runtime.labelEl.style.display = 'none';
        continue;
      }
      runtime.labelEl.style.display = 'block';
      runtime.labelEl.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;

      const isSelected = this.focusedBodyId === def.id;
      runtime.labelEl.style.borderColor = isSelected
        ? 'rgba(229, 169, 59, 0.9)'
        : 'rgba(51, 65, 85, 0.7)';
      runtime.labelEl.style.color = isSelected
        ? '#fcd34d'
        : runtime.currentDetail === 'basic'
          ? '#94a3b8'
          : '#e2e8f0';
      runtime.labelEl.style.opacity =
        runtime.currentDetail === 'basic' && !isSelected ? '0.78' : '1';
    }

    // Project Perihelion & Aphelion marker labels when visible inside frustum
    const showApsidesLabels =
      Boolean(this.apsidesGroup && this.apsidesGroup.visible) &&
      this.displayOptions.showLabels &&
      this.displayOptions.showOrbits;

    const projectBadge = (el: HTMLDivElement | null, worldPos: THREE.Vector3) => {
      if (!el) return;
      if (!showApsidesLabels) {
        el.style.display = 'none';
        return;
      }
      _scratchProj.copy(worldPos);
      _scratchProj.y += 0.7;
      _scratchProj.project(this.camera);
      if (
        _scratchProj.z > 1 ||
        _scratchProj.x < -0.96 ||
        _scratchProj.x > 0.96 ||
        _scratchProj.y < -0.96 ||
        _scratchProj.y > 0.96
      ) {
        el.style.display = 'none';
        return;
      }
      const sx = (_scratchProj.x + 1) * 0.5 * width;
      const sy = (-_scratchProj.y + 1) * 0.5 * height;
      const rightEdge = width - (width >= 1024 ? this.viewportRightInset : 0) - 54;
      if (sx < 60 || sx > rightEdge || sy < 74 || sy > height - 80) {
        el.style.display = 'none';
        return;
      }
      el.style.display = 'block';
      el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
    };

    projectBadge(this.periLabelEl, this.periWorldPos);
    projectBadge(this.apoLabelEl, this.apoWorldPos);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed || this.deterministicMode) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;

    this.updateOrbits(dt);
    this.updateCamera(dt);
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
    this.afterRenderCb?.();
    this.updateLabels();

    if (this.onEpochUpdate && now - this.lastEpochBroadcast > 250) {
      this.lastEpochBroadcast = now;
      this.onEpochUpdate(this.simTime * 18);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public setViewportRightInset(px: number): void {
    const normalized = Math.max(0, Math.round(px));
    if (this.viewportRightInset === normalized) return;
    this.viewportRightInset = normalized;
    this.applyCameraViewportOffset();
  }

  private applyCameraViewportOffset(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    if (width <= 0 || height <= 0) return;

    const effectiveInset = width >= 1024 ? Math.min(this.viewportRightInset, width * 0.42) : 0;
    if (effectiveInset > 0) {
      // Shift sub-window rightward by half the drawer width so the 3D subject centers in the left open viewport
      this.camera.setViewOffset(width, height, Math.round(effectiveInset * 0.5), 0, width, height);
    } else {
      this.camera.clearViewOffset();
    }
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private handleResize = (): void => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.applyCameraViewportOffset();
    this.renderer.setSize(width, height);
  };

  private pickBodyAtScreenPoint(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    this.pointer.x = (localX / rect.width) * 2 - 1;
    this.pointer.y = -(localY / rect.height) * 2 + 1;

    // 1. Direct 3D raycast against enlarged invisible hit spheres
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.clickTargets, false);
    if (hits.length > 0) {
      for (const hit of hits) {
        const id = hit.object.userData.bodyId as string | undefined;
        if (id && this.bodies.get(id)?.group.visible) {
          return id;
        }
      }
    }

    // 2. Screen-space proximity fallback (<= 30px) so clicking small/distant planets ALWAYS works
    let bestId: string | null = null;
    let bestDistSq = 30 * 30;
    for (const runtime of this.bodies.values()) {
      if (!runtime.group.visible) continue;
      _scratchProj.copy(runtime.worldPos).project(this.camera);
      if (_scratchProj.z > 1) continue;
      const sx = (_scratchProj.x + 1) * 0.5 * rect.width;
      const sy = (-_scratchProj.y + 1) * 0.5 * rect.height;
      const dSq = (sx - localX) ** 2 + (sy - localY) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestId = runtime.def.id;
      }
    }
    return bestId;
  }

  private handlePointerMove = (ev: PointerEvent): void => {
    if (ev.buttons !== 0) return;
    const hitId = this.pickBodyAtScreenPoint(ev.clientX, ev.clientY);
    this.renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
  };

  private handlePointerDown = (ev: PointerEvent): void => {
    this.pointerDownPos = { x: ev.clientX, y: ev.clientY };
  };

  private handlePointerUp = (ev: PointerEvent): void => {
    const dx = ev.clientX - this.pointerDownPos.x;
    const dy = ev.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 81) return; // Dragged camera (>9px), not a click

    const hitBodyId = this.pickBodyAtScreenPoint(ev.clientX, ev.clientY);
    if (hitBodyId) {
      this.onSelectBody(hitBodyId);
    } else if (this.onEmptySpaceClick) {
      this.onEmptySpaceClick();
    }
  };

  private handleContextLost = (ev: Event): void => {
    ev.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.periLabelEl?.remove();
    this.apoLabelEl?.remove();
    this.clearSystem();
    if (this.milkyWayBackdrop) {
      this.milkyWayBackdrop.geometry.dispose();
      const mat = this.milkyWayBackdrop.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
      this.scene.remove(this.milkyWayBackdrop);
      this.milkyWayBackdrop = null;
    }
    this.sharedProxyGeo.dispose();
    this.sharedProxyRingGeo.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
