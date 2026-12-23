import * as THREE from 'three';
import { PIANO_DIMENSIONS } from '../piano/keyboardSpec';
import {
  buildGrandPiano,
  GrandPianoRig,
  KeyLabelMode,
} from './GrandPianoBuilder';
import { createPianoMaterials, PianoMaterialSet } from './materials';

export type CameraPreset = 'full' | 'closeup' | 'grand' | 'overhead';

export interface PianoSceneCallbacks {
  onNoteOn: (midi: number, velocity: number) => void;
  onNoteOff: (midi: number) => void;
  onPedalChange: (pedal: 'soft' | 'sostenuto' | 'sustain', down: boolean) => void;
  onCloseupPanChange?: (panNorm: number) => void;
}

interface PointerState {
  kind: 'key' | 'pedal' | 'pan';
  midi?: number;
  pedalId?: 'soft' | 'sostenuto' | 'sustain';
  lastClientX?: number;
}

/**
 * Full-viewport photorealistic 3D Concert Grand Piano scene controller.
 * Manages WebGL2 ACES Filmic rendering, Viennese studio lighting rig matched to our
 * photographic room backdrop, smooth DSLR camera presets, and zero-latency 88-key interaction.
 */
export class PianoScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private materials: PianoMaterialSet;
  private rig: GrandPianoRig;
  private callbacks: PianoSceneCallbacks;

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private activePointers = new Map<number, PointerState>();

  // Smooth camera transition & closeup pan state
  private preset: CameraPreset = 'full';
  private closeupPanX = 0; // meters along keyboard (-0.42 .. +0.42)
  private currentCamPos = new THREE.Vector3();
  private targetCamPos = new THREE.Vector3();
  private currentLookAt = new THREE.Vector3();
  private targetLookAt = new THREE.Vector3();
  private targetFov = 32;

  // Subtle hover feedback cursor
  private hoveredMidi: number | null = null;
  private sustainVisualDown = false;

  private rafId = 0;
  private lastTime = performance.now();
  private disposed = false;

  // Extra disposable studio objects
  private studioDisposables: Array<{ dispose: () => void }> = [];

  constructor(container: HTMLElement, callbacks: PianoSceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    // High-DPI photorealistic WebGL renderer
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x110b07);
    scene.fog = new THREE.FogExp2(0x150e09, 0.032);
    this.scene = scene;

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    const camera = new THREE.PerspectiveCamera(32, aspect, 0.05, 30);
    this.camera = camera;

    // Materials & Studio HDRI
    this.materials = createPianoMaterials(renderer);
    scene.environment = this.materials.envMap;

    // Photorealistic Viennese Recital Room curved architectural backdrop wall
    this.buildStudioBackdrop();

    // Photographic Lighting Rig calibrated 1:1 with the sunlit Viennese studio backdrop
    this.buildLightingRig();

    // Millimeter-accurate 88-key Concert Grand Piano rig
    this.rig = buildGrandPiano(this.materials);
    scene.add(this.rig.root);

    // Initialize default Full 88-Key Studio Photograph framing immediately (no initial swoop)
    this.computeCameraTargets();
    this.currentCamPos.copy(this.targetCamPos);
    this.currentLookAt.copy(this.targetLookAt);
    this.camera.fov = this.targetFov;
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentLookAt);
    this.camera.updateProjectionMatrix();

    // Bind pointer, wheel, and resize listeners
    this.bindEvents();
    this.startLoop();
  }

  private buildStudioBackdrop(): void {
    const texLoader = new THREE.TextureLoader();
    const bgTex = texLoader.load('/assets/studio-backdrop.jpg');
    bgTex.colorSpace = THREE.SRGBColorSpace;
    this.studioDisposables.push(bgTex);

    // Wide gently-curved architectural studio room wall behind the piano so switching to
    // 3/4 Grand Concert angle gives authentic real-world parallax!
    const wallGeo = new THREE.CylinderGeometry(
      5.8,
      5.8,
      5.2,
      48,
      1,
      true,
      Math.PI * 0.62,
      Math.PI * 0.76
    );
    const wallMat = new THREE.MeshBasicMaterial({
      map: bgTex,
      side: THREE.BackSide,
      color: new THREE.Color(0xcab69e), // Subtle photographic exposure balance so piano stays hero
      fog: false,
    });
    const wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.set(0, 2.32, 1.4);
    this.scene.add(wall);
    this.studioDisposables.push(wallGeo, wallMat);
  }

  private buildLightingRig(): void {
    // 1. Primary Key Light: Warm golden late-afternoon window sunlight from upper-left
    // Shadow frustum tightly fitted around the 88-key keyboard (~0.8 mm shadow texel resolution!)
    const keyLight = new THREE.DirectionalLight(0xffe7c6, 2.85);
    keyLight.position.set(-1.65, 3.35, 1.65);
    keyLight.target.position.set(0, 0.74, -0.05);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1.2;
    keyLight.shadow.camera.far = 6.8;
    keyLight.shadow.camera.left = -0.95;
    keyLight.shadow.camera.right = 0.95;
    keyLight.shadow.camera.top = 0.95;
    keyLight.shadow.camera.bottom = -0.95;
    keyLight.shadow.bias = -0.0003;
    keyLight.shadow.normalBias = 0.0016;
    keyLight.shadow.radius = 2.4;
    this.scene.add(keyLight);
    this.scene.add(keyLight.target);

    // 2. Soft Cool-Neutral Fill Light from front-right (sculpts ebony black-key bevels & ivory front lips)
    const fillLight = new THREE.DirectionalLight(0xdbe4f4, 0.85);
    fillLight.position.set(2.1, 2.15, 2.45);
    fillLight.target.position.set(0, 0.74, 0);
    this.scene.add(fillLight);
    this.scene.add(fillLight.target);

    // 3. Broad gentle keybed illumination (no harsh round specular hotspot on glossy fallboard!)
    const keyboardFill = new THREE.DirectionalLight(0xfff5e8, 0.92);
    keyboardFill.position.set(0.15, 2.8, 1.45);
    keyboardFill.target.position.set(0, 0.74, 0.0);
    this.scene.add(keyboardFill);
    this.scene.add(keyboardFill.target);

    // 4. Warm Amber Wall Sconce Rim Light on the right-rear (matching the Viennese studio sconce!)
    const sconceLight = new THREE.PointLight(0xffb45c, 3.2, 7.8, 1.5);
    sconceLight.position.set(1.75, 1.75, -0.45);
    this.scene.add(sconceLight);

    // 5. Interior Golden Harp & Strings Gallery Accent Light
    const harpLight = new THREE.SpotLight(0xffe1ad, 3.4, 6.0, Math.PI / 2.8, 0.65, 1.2);
    harpLight.position.set(-0.45, 2.45, -0.52);
    harpLight.target.position.set(-0.08, 0.80, -0.78);
    this.scene.add(harpLight);
    this.scene.add(harpLight.target);

    // 6. Warm Afternoon Sunbeam Pool on the Varnished Walnut Floor & 3 Brass Pedals
    const pedalLight = new THREE.SpotLight(0xffdfb2, 2.8, 6.0, Math.PI / 2.5, 0.75, 1.2);
    pedalLight.position.set(-1.35, 1.65, 1.45);
    pedalLight.target.position.set(0.12, 0.12, -0.15);
    this.scene.add(pedalLight);
    this.scene.add(pedalLight.target);

    // 7. Hemisphere ambient bounce (warm ceiling bounce / warm walnut floor bounce)
    const hemi = new THREE.HemisphereLight(0xf6eee3, 0x452d1a, 0.74);
    this.scene.add(hemi);
  }

  public setPreset(preset: CameraPreset): void {
    this.preset = preset;
    this.computeCameraTargets();
  }

  public getPreset(): CameraPreset {
    return this.preset;
  }

  /**
   * Pan horizontally along the 88-key keyboard in Close-Up mode (-1 = bass A0, 0 = Middle C, +1 = treble C8).
   */
  public setCloseupPanNormalized(norm: number): void {
    const clamped = Math.max(-1, Math.min(1, norm));
    this.closeupPanX = clamped * 0.42;
    if (this.preset === 'closeup') {
      this.computeCameraTargets();
    }
  }

  public getCloseupPanNormalized(): number {
    return this.closeupPanX / 0.42;
  }

  public setLabelMode(mode: KeyLabelMode): void {
    this.rig.setLabelMode(mode);
  }

  /**
   * Drive visual 3D depression, hammer strike, and string shimmer for a key (from pointer, keyboard, MIDI, or demo).
   */
  public setKeyPressedVisual(midi: number, pressed: boolean, velocity = 0.82): void {
    const key = this.rig.keys.get(midi);
    if (!key) return;
    if (pressed) {
      key.targetDip = key.spec.isBlack
        ? PIANO_DIMENSIONS.BLACK_KEY_DIP_RAD
        : PIANO_DIMENSIONS.WHITE_KEY_DIP_RAD;
      // Fire physical hammer up toward the string!
      key.hammerVelocity = 14.5 + velocity * 10.5;
      key.stringGlow = Math.min(1, 0.45 + velocity * 0.55);
    } else {
      key.targetDip = 0;
    }
  }

  /**
   * Drive physical 3D brass pedal rotation.
   */
  public setPedalVisual(pedal: 'soft' | 'sostenuto' | 'sustain', down: boolean): void {
    const p = this.rig.pedals[pedal];
    if (p) {
      p.targetAngle = down ? 0.24 : 0;
    }
    if (pedal === 'sustain') {
      this.sustainVisualDown = down;
    }
  }

  /**
   * Expose screen-space pixel bounding box for any MIDI key (useful for overlays & automated testing).
   */
  public getKeyScreenPosition(midi: number): { x: number; y: number; visible: boolean } | null {
    const key = this.rig.keys.get(midi);
    if (!key) return null;
    const worldPos = new THREE.Vector3(
      key.spec.x,
      key.spec.isBlack ? PIANO_DIMENSIONS.KEYTOP_Y + 0.012 : PIANO_DIMENSIONS.KEYTOP_Y + 0.001,
      key.spec.isBlack ? -0.025 : 0.050
    );
    worldPos.project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const x = rect.left + (worldPos.x * 0.5 + 0.5) * rect.width;
    const y = rect.top + (-worldPos.y * 0.5 + 0.5) * rect.height;
    const visible =
      worldPos.z >= -1 &&
      worldPos.z <= 1 &&
      x >= rect.left &&
      x <= rect.right &&
      y >= rect.top &&
      y <= rect.bottom;
    return { x, y, visible };
  }

  private computeCameraTargets(): void {
    const aspect = Math.max(0.6, this.camera.aspect);

    if (this.preset === 'full') {
      // DEFAULT: Full 88-Key Studio Photograph View
      // Natural seated-photographer 38° eye-level portrait framing:
      // - All 88 keys + both ebony cheek blocks span ~94% viewport width cleanly (effortless to click!)
      // - Glossy ebony fallboard directly behind keys reflects all 88 keys live + gold-leaf crest!
      // - Open music desk with vintage sheet music + gilded cast-iron harp + strings + open lid
      // - Warm sunlit Viennese walnut studio wall & warm walnut floor + 3 gleaming brass pedals!
      this.targetFov = 31;
      const vHalfTan = Math.tan(THREE.MathUtils.degToRad(this.targetFov * 0.5));
      const hHalfTan = vHalfTan * aspect;
      const dist = Math.max(1.25, Math.min(2.7, 0.722 / hHalfTan));
      const elevRad = THREE.MathUtils.degToRad(37);
      const lookZ = -0.11;
      const lookY = 0.82;

      this.targetLookAt.set(0, lookY, lookZ);
      this.targetCamPos.set(
        0,
        lookY + dist * Math.sin(elevRad),
        lookZ + dist * Math.cos(elevRad)
      );
    } else if (this.preset === 'closeup') {
      // Pianist's Close-Up Playing View (~3.5 octaves visible, large tactile bevelled keys,
      // glorious close-up live reflection in the ebony fallboard!)
      this.targetFov = 29;
      const vHalfTan = Math.tan(THREE.MathUtils.degToRad(this.targetFov * 0.5));
      const hHalfTan = vHalfTan * aspect;
      const dist = Math.max(0.58, Math.min(0.95, 0.305 / hHalfTan));
      const elevRad = THREE.MathUtils.degToRad(36);

      this.targetLookAt.set(this.closeupPanX, 0.768, -0.04);
      this.targetCamPos.set(
        this.closeupPanX,
        0.768 + dist * Math.sin(elevRad),
        -0.04 + dist * Math.cos(elevRad)
      );
    } else if (this.preset === 'grand') {
      // Sweeping 3/4 Steinway Showroom Concert Photograph:
      // Shows full S-curved rim, propped open lid on gleaming brass rod, golden cast-iron harp,
      // overstrung copper strings, all 88 keys, legs, lyre, and 3 brass pedals on sunlit walnut parquet!
      this.targetFov = 33;
      const aspectScale = Math.max(1.0, 1.52 / aspect);
      this.targetLookAt.set(-0.08, 0.76, -0.46);
      this.targetCamPos.set(
        1.58 * aspectScale,
        1.30 * Math.sqrt(aspectScale),
        1.64 * aspectScale
      );
    } else {
      // Overhead Architectural Studio View: straight down onto all 88 keys, hammers & golden harp!
      this.targetFov = 34;
      const vHalfTan = Math.tan(THREE.MathUtils.degToRad(this.targetFov * 0.5));
      const hHalfTan = vHalfTan * aspect;
      const dist = Math.max(1.55, Math.min(2.6, 0.75 / hHalfTan));
      this.targetLookAt.set(0, 0.74, -0.26);
      this.targetCamPos.set(0, 0.74 + dist, 0.24);
    }
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.style.touchAction = 'none';

    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
    window.addEventListener('resize', this.handleResize);
  }

  private raycastHit(clientX: number, clientY: number): {
    keyMidi: number | null;
    velocity: number;
    pedalId: 'soft' | 'sostenuto' | 'sustain' | null;
  } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // 1. Check 88 piano keys (black & white meshes)
    const keyHits = this.raycaster.intersectObjects(this.rig.hitTargets, false);
    if (keyHits.length > 0) {
      const hit = keyHits[0];
      const midi = hit.object.userData.midi as number | undefined;
      if (typeof midi === 'number') {
        // Expressive leverage velocity: front of key = fuller (0.95), near fallboard = gentler (0.68)
        const hitZ = hit.point.z;
        const t = THREE.MathUtils.clamp(
          (hitZ - PIANO_DIMENSIONS.KEY_BACK_Z) / PIANO_DIMENSIONS.WHITE_KEY_LENGTH,
          0,
          1
        );
        const velocity = 0.68 + t * 0.28;
        return { keyMidi: midi, velocity, pedalId: null };
      }
    }

    // 2. Check the 3 clickable 3D brass pedals
    const pedalHits = this.raycaster.intersectObjects(this.rig.pedalHitTargets, false);
    if (pedalHits.length > 0) {
      const pedalId = pedalHits[0].object.userData.pedalId as
        | 'soft'
        | 'sostenuto'
        | 'sustain'
        | undefined;
      if (pedalId) {
        return { keyMidi: null, velocity: 0.8, pedalId };
      }
    }

    return { keyMidi: null, velocity: 0.8, pedalId: null };
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const hit = this.raycastHit(e.clientX, e.clientY);

    if (hit.keyMidi !== null) {
      e.preventDefault();
      this.activePointers.set(e.pointerId, { kind: 'key', midi: hit.keyMidi });
      this.callbacks.onNoteOn(hit.keyMidi, hit.velocity);
      return;
    }

    if (hit.pedalId !== null) {
      e.preventDefault();
      this.activePointers.set(e.pointerId, { kind: 'pedal', pedalId: hit.pedalId });
      this.callbacks.onPedalChange(hit.pedalId, true);
      return;
    }

    // In Close-Up mode, dragging on the fallboard/background smoothly pans along the 88 keys
    if (this.preset === 'closeup') {
      this.activePointers.set(e.pointerId, { kind: 'pan', lastClientX: e.clientX });
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const active = this.activePointers.get(e.pointerId);

    if (!active) {
      // Lightweight cursor feedback when hovering over clickable keys or brass pedals
      if (e.target === this.renderer.domElement) {
        const hover = this.raycastHit(e.clientX, e.clientY);
        this.hoveredMidi = hover.keyMidi;
        this.renderer.domElement.style.cursor =
          hover.keyMidi !== null || hover.pedalId !== null
            ? 'pointer'
            : this.preset === 'closeup'
              ? 'grab'
              : 'default';
      }
      return;
    }

    if (active.kind === 'key') {
      // Smooth glissando dragging across piano keys!
      const hit = this.raycastHit(e.clientX, e.clientY);
      if (hit.keyMidi !== active.midi) {
        if (active.midi !== undefined) {
          this.callbacks.onNoteOff(active.midi);
        }
        active.midi = hit.keyMidi ?? undefined;
        if (hit.keyMidi !== null) {
          this.callbacks.onNoteOn(hit.keyMidi, hit.velocity * 0.92);
        }
      }
    } else if (active.kind === 'pan' && active.lastClientX !== undefined) {
      const dx = e.clientX - active.lastClientX;
      active.lastClientX = e.clientX;
      this.closeupPanX = THREE.MathUtils.clamp(this.closeupPanX - dx * 0.0014, -0.42, 0.42);
      this.computeCameraTargets();
      this.callbacks.onCloseupPanChange?.(this.getCloseupPanNormalized());
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const active = this.activePointers.get(e.pointerId);
    if (!active) return;
    this.activePointers.delete(e.pointerId);

    if (active.kind === 'key' && active.midi !== undefined) {
      this.callbacks.onNoteOff(active.midi);
    } else if (active.kind === 'pedal' && active.pedalId) {
      this.callbacks.onPedalChange(active.pedalId, false);
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.preset === 'closeup') {
      e.preventDefault();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      this.closeupPanX = THREE.MathUtils.clamp(this.closeupPanX + delta * 0.00055, -0.42, 0.42);
      this.computeCameraTargets();
      this.callbacks.onCloseupPanChange?.(this.getCloseupPanNormalized());
    }
  };

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.computeCameraTargets();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private startLoop(): void {
    const tick = (now: number) => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);

      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;

      // Silky exponential camera preset interpolation
      const camLerp = 1 - Math.exp(-6.5 * dt);
      this.currentCamPos.lerp(this.targetCamPos, camLerp);
      this.currentLookAt.lerp(this.targetLookAt, camLerp);
      if (Math.abs(this.camera.fov - this.targetFov) > 0.01) {
        this.camera.fov += (this.targetFov - this.camera.fov) * camLerp;
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentLookAt);

      // Update key depressions, interior hammers, dampers, vibrating strings & brass pedals
      this.rig.updateAnimation(dt, this.sustainVisualDown);

      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    dom.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('resize', this.handleResize);

    this.rig.dispose();
    this.materials.dispose();
    for (const d of this.studioDisposables) {
      d.dispose();
    }
    this.renderer.dispose();
    dom.remove();
  }
}
