import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { KEYBOARD_KEYS, PIANO_DIMENSIONS, PianoKeySpec } from '../piano/keyboardSpec';
import { PianoMaterialSet } from './materials';

export type KeyLabelMode = 'off' | 'c-only' | 'all';

export interface InteractiveKeyMesh {
  spec: PianoKeySpec;
  pivot: THREE.Group;
  hitMeshes: THREE.Mesh[];
  labelMesh: THREE.Mesh;
  hammerPivot: THREE.Group;
  damperMesh: THREE.Mesh | null;
  stringMesh: THREE.Mesh | null;
  currentDip: number;
  targetDip: number;
  hammerAngle: number;
  hammerVelocity: number;
  stringGlow: number;
}

export interface InteractivePedal {
  id: 'soft' | 'sostenuto' | 'sustain';
  pivot: THREE.Group;
  hitMesh: THREE.Mesh;
  currentAngle: number;
  targetAngle: number;
}

export interface GrandPianoRig {
  root: THREE.Group;
  keys: Map<number, InteractiveKeyMesh>;
  hitTargets: THREE.Object3D[];
  pedals: Record<'soft' | 'sostenuto' | 'sustain', InteractivePedal>;
  pedalHitTargets: THREE.Object3D[];
  fallboardReflector: Reflector;
  setLabelMode: (mode: KeyLabelMode) => void;
  updateAnimation: (dt: number, sustainDown: boolean) => void;
  dispose: () => void;
}

/**
 * Create a tapered, sloped-front, chamfered 3D ebony sharp (black key) BufferGeometry
 * matching the physical profile of a Steinway concert grand black key.
 */
function createBlackKeyGeometry(): THREE.BufferGeometry {
  const wb = PIANO_DIMENSIONS.BLACK_KEY_WIDTH_BASE / 2; // base half-width
  const ws = PIANO_DIMENSIONS.BLACK_KEY_WIDTH_TOP / 2; // shoulder half-width
  const wt = ws - 0.00085; // chamfered crown half-width

  const zBack = -PIANO_DIMENSIONS.BLACK_KEY_LENGTH_BASE / 2;
  const zFrontBase = PIANO_DIMENSIONS.BLACK_KEY_LENGTH_BASE / 2;
  const zFrontShoulder = zFrontBase - 0.0092; // authentic angled front ramp
  const zFrontTop = zFrontShoulder - 0.0012; // chamfered top front lip

  // Relative to KEYTOP_Y (0.740): base extends 12 mm down below white key surface
  const yBase = -0.012;
  const yShoulder = PIANO_DIMENSIONS.BLACK_KEY_HEIGHT - 0.0011;
  const yTop = PIANO_DIMENSIONS.BLACK_KEY_HEIGHT;

  // 3 stacked rings (base=0..3, shoulder=4..7, chamfered top crown=8..11)
  // Ring order: 0: back-left, 1: back-right, 2: front-right, 3: front-left
  const positions = new Float32Array([
    // Base ring (0..3)
    -wb, yBase, zBack,
    +wb, yBase, zBack,
    +wb, yBase, zFrontBase,
    -wb, yBase, zFrontBase,
    // Shoulder ring (4..7)
    -ws, yShoulder, zBack,
    +ws, yShoulder, zBack,
    +ws, yShoulder, zFrontShoulder,
    -ws, yShoulder, zFrontShoulder,
    // Top chamfer crown ring (8..11)
    -wt, yTop, zBack + 0.0008,
    +wt, yTop, zBack + 0.0008,
    +wt, yTop, zFrontTop,
    -wt, yTop, zFrontTop,
  ]);

  const indices: number[] = [];
  const pushQuad = (a: number, b: number, c: number, d: number) => {
    indices.push(a, b, c, a, c, d);
  };

  // Side walls (base -> shoulder)
  pushQuad(0, 4, 5, 1); // back
  pushQuad(1, 5, 6, 2); // right cheek
  pushQuad(2, 6, 7, 3); // sloped front ramp
  pushQuad(3, 7, 4, 0); // left cheek

  // Top chamfer bevels (shoulder -> crown) — catches warm studio rim highlights!
  pushQuad(4, 8, 9, 5); // back bevel
  pushQuad(5, 9, 10, 6); // right top bevel
  pushQuad(6, 10, 11, 7); // front top bevel
  pushQuad(7, 11, 8, 4); // left top bevel

  // Top crown surface
  pushQuad(8, 11, 10, 9);

  // Bottom cap
  pushQuad(0, 1, 2, 3);

  const nonIndexedGeo = new THREE.BufferGeometry();
  nonIndexedGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  nonIndexedGeo.setIndex(indices);

  // Convert to non-indexed so every bevel facet has crisp planar shading without mushy normals,
  // while generating clean planar UVs for the fine ebony wood pore texture.
  const geo = nonIndexedGeo.toNonIndexed();
  nonIndexedGeo.dispose();
  geo.computeVertexNormals();

  const posAttr = geo.getAttribute('position');
  const uvs = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    uvs[i * 2] = (x + y * 0.5) * 42 + 0.5;
    uvs[i * 2 + 1] = (z - zBack) * 11;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Build exact notched 2D polygon for a white key in the XZ plan view (local to key center X,
 * with Z ranging from zBack (-0.075) to zFront (+0.075)).
 */
function createWhiteKeyNotchShape(
  spec: PianoKeySpec,
  inset = 0,
  frontZ: number = PIANO_DIMENSIONS.KEY_FRONT_Z
): THREE.Shape {
  const halfW = spec.width / 2 - inset;
  const tailL = spec.tailLeftLocal + inset;
  const tailR = spec.tailRightLocal - inset;
  const zBack = PIANO_DIMENSIONS.KEY_BACK_Z + inset;
  // Notch starts cleanly right where black keys begin
  const zNotch = PIANO_DIMENSIONS.KEY_BACK_Z + PIANO_DIMENSIONS.BLACK_KEY_LENGTH_BASE + 0.0022;

  // Shape coordinates: shape X = local world X, shape Y = -local world Z
  // (after rotating -PI/2 around X, shape (x, y) maps to 3D (x, extrusionY, -y))
  const s = new THREE.Shape();
  s.moveTo(-halfW, -frontZ);
  s.lineTo(+halfW, -frontZ);

  if (Math.abs(tailR - halfW) > 0.0004) {
    s.lineTo(+halfW, -zNotch);
    s.lineTo(tailR, -zNotch);
  }
  s.lineTo(tailR, -zBack);
  s.lineTo(tailL, -zBack);

  if (Math.abs(tailL - -halfW) > 0.0004) {
    s.lineTo(tailL, -zNotch);
    s.lineTo(-halfW, -zNotch);
  }
  s.closePath();
  return s;
}

/**
 * Create subtle engraved key label texture (shown only when user toggles note labels on).
 */
function createKeyLabelTexture(name: string, isBlack: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = isBlack
    ? '600 40px -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif'
    : '600 48px -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif';
  ctx.fillStyle = isBlack ? 'rgba(232, 212, 168, 0.92)' : 'rgba(62, 54, 46, 0.78)';
  ctx.fillText(name, 64, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Build the Steinway Model D S-curved grand piano rim outline in XZ coordinates
 * (shape X = world X, shape Y = -world Z).
 */
function createGrandRimOutline(expand = 0): THREE.Shape {
  const halfFront = 0.682 + expand;
  const frontY = 0.118 - expand * 0.5; // z = -0.118, cleanly behind the fallboard mirror at z = -0.082!
  const s = new THREE.Shape();

  // Start front-left behind fallboard & cheek block
  s.moveTo(-halfFront, frontY);
  // Straight bass side running deep back to tail
  s.lineTo(-halfFront, 1.56 + expand);
  // Graceful rounded concert grand tail curve
  s.bezierCurveTo(
    -halfFront,
    1.88 + expand,
    -0.14,
    1.94 + expand,
    0.14 + expand * 0.5,
    1.62 + expand
  );
  // Iconic concave bentside S-curve sweeping forward on the treble right side
  s.bezierCurveTo(
    0.34 + expand * 0.6,
    1.36 + expand * 0.4,
    0.34 + expand * 0.6,
    0.86,
    0.66 + expand,
    0.58
  );
  // Short right cheek curve to front-right
  s.bezierCurveTo(halfFront, 0.44, halfFront, 0.26, halfFront, frontY);
  s.closePath();
  return s;
}

/**
 * Load the vintage open sheet music photograph and frame it with crisp natural ivory outer page margins
 * so zero engraving touches the physical paper edge.
 */
function createFramedSheetMusicTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 960;
  const ctx = canvas.getContext('2d')!;

  // Warm archival cotton paper background
  ctx.fillStyle = '#efe8d5';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle center spine fold shadow
  const spineGrad = ctx.createLinearGradient(600, 0, 680, 0);
  spineGrad.addColorStop(0, 'rgba(92, 74, 48, 0)');
  spineGrad.addColorStop(0.5, 'rgba(66, 50, 30, 0.22)');
  spineGrad.addColorStop(1, 'rgba(92, 74, 48, 0)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(600, 0, 80, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    ctx.fillStyle = '#ede6d3';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Inset slightly so clean ivory margins surround both open pages
    const padX = 52;
    const padY = 44;
    ctx.drawImage(img, padX, padY, canvas.width - padX * 2, canvas.height - padY * 2);

    // Re-apply subtle page-edge soft shading for physical paper realism
    const leftEdge = ctx.createLinearGradient(0, 0, 28, 0);
    leftEdge.addColorStop(0, 'rgba(85, 68, 46, 0.16)');
    leftEdge.addColorStop(1, 'rgba(85, 68, 46, 0)');
    ctx.fillStyle = leftEdge;
    ctx.fillRect(0, 0, 28, canvas.height);

    const rightEdge = ctx.createLinearGradient(canvas.width - 28, 0, canvas.width, 0);
    rightEdge.addColorStop(0, 'rgba(85, 68, 46, 0)');
    rightEdge.addColorStop(1, 'rgba(85, 68, 46, 0.16)');
    ctx.fillStyle = rightEdge;
    ctx.fillRect(canvas.width - 28, 0, 28, canvas.height);

    tex.needsUpdate = true;
  };
  img.src = '/assets/sheet-music.jpg';

  return tex;
}

export function buildGrandPiano(materials: PianoMaterialSet): GrandPianoRig {
  const root = new THREE.Group();
  root.name = 'ConcertGrandPiano';

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const keys = new Map<number, InteractiveKeyMesh>();
  const hitTargets: THREE.Object3D[] = [];
  const labelMeshes: Array<{ mesh: THREE.Mesh; spec: PianoKeySpec }> = [];

  const Y_KEYTOP = PIANO_DIMENSIONS.KEYTOP_Y; // 0.740 m

  // ============================================================================
  // 1. KEYBED BASE CABINET, DARK FELT SUB-BED, KEYSLIP & CARVED CHEEK BLOCKS
  // ============================================================================
  const cabinetGroup = new THREE.Group();
  root.add(cabinetGroup);

  // Main horizontal keybed plank beneath all 88 keys
  const keybedGeo = track(new THREE.BoxGeometry(1.368, 0.068, 0.256));
  const keybedMesh = new THREE.Mesh(keybedGeo, materials.ebonyLacquer);
  keybedMesh.position.set(0, 0.678, -0.028);
  keybedMesh.castShadow = true;
  keybedMesh.receiveShadow = true;
  cabinetGroup.add(keybedMesh);

  // Deep matte dark keyframe sub-bed directly under keys so crevices between keys are rich black
  const subBedGeo = track(new THREE.PlaneGeometry(1.236, 0.162));
  const subBedMat = track(
    new THREE.MeshStandardMaterial({ color: 0x050404, roughness: 0.96, metalness: 0 })
  );
  const subBed = new THREE.Mesh(subBedGeo, subBedMat);
  subBed.rotation.x = -Math.PI / 2;
  subBed.position.set(0, 0.713, 0.0);
  subBed.receiveShadow = true;
  cabinetGroup.add(subBed);

  // Beveled front keyslip rail right in front of white key fronts (recessed below keytop)
  const keyslipShape = new THREE.Shape();
  keyslipShape.moveTo(0, 0);
  keyslipShape.lineTo(0.017, 0);
  keyslipShape.lineTo(0.017, 0.069);
  keyslipShape.quadraticCurveTo(0.017, 0.074, 0.011, 0.074);
  keyslipShape.lineTo(0.003, 0.074);
  keyslipShape.quadraticCurveTo(0, 0.074, 0, 0.070);
  keyslipShape.closePath();

  const keyslipGeo = track(
    new THREE.ExtrudeGeometry(keyslipShape, {
      depth: 1.242,
      bevelEnabled: true,
      bevelThickness: 0.0014,
      bevelSize: 0.0012,
      bevelSegments: 2,
    })
  );
  keyslipGeo.rotateY(Math.PI / 2);
  const keyslipMesh = new THREE.Mesh(keyslipGeo, materials.ebonyLacquer);
  keyslipMesh.position.set(-0.621, 0.648, 0.0955);
  keyslipMesh.castShadow = true;
  keyslipMesh.receiveShadow = true;
  cabinetGroup.add(keyslipMesh);

  // Subtle dark crimson under-key front felt strip peeking beneath the front key lips
  const frontFeltGeo = track(new THREE.BoxGeometry(1.228, 0.0035, 0.005));
  const frontFelt = new THREE.Mesh(frontFeltGeo, materials.crimsonFelt);
  frontFelt.position.set(0, 0.7165, 0.073);
  cabinetGroup.add(frontFelt);

  // Iconic rich crimson wool keybed felt strip tucked along the back behind all 88 keys
  const backFeltGeo = track(new THREE.BoxGeometry(1.232, 0.014, 0.0085));
  const backFelt = new THREE.Mesh(backFeltGeo, materials.crimsonFelt);
  backFelt.position.set(0, 0.7425, -0.0762);
  backFelt.receiveShadow = true;
  cabinetGroup.add(backFelt);

  // Sculpted S-profile glossy ebony cheek blocks (left & right framing A0 and C8)
  // Gently sloped forward nose so overhead light creates a silky curved specular roll-off instead of flat glare
  const cheekShape = new THREE.Shape();
  cheekShape.moveTo(-0.125, 0.646);
  cheekShape.lineTo(0.097, 0.646);
  cheekShape.lineTo(0.097, 0.744);
  cheekShape.bezierCurveTo(0.097, 0.764, 0.078, 0.771, 0.044, 0.779);
  cheekShape.bezierCurveTo(-0.008, 0.792, -0.046, 0.818, -0.092, 0.832);
  cheekShape.lineTo(-0.125, 0.835);
  cheekShape.closePath();

  const cheekGeo = track(
    new THREE.ExtrudeGeometry(cheekShape, {
      depth: 0.064,
      bevelEnabled: true,
      bevelThickness: 0.0055,
      bevelSize: 0.0045,
      bevelSegments: 5,
    })
  );
  // Rotate so shape X maps to +Z, shape Y stays +Y, extrude depth runs along +X
  cheekGeo.rotateY(-Math.PI / 2);

  const leftCheek = new THREE.Mesh(cheekGeo, materials.ebonyLacquer);
  leftCheek.position.set(-0.616, 0, 0);
  leftCheek.castShadow = true;
  leftCheek.receiveShadow = true;
  cabinetGroup.add(leftCheek);

  const rightCheek = new THREE.Mesh(cheekGeo, materials.ebonyLacquer);
  rightCheek.position.set(0.680, 0, 0);
  rightCheek.castShadow = true;
  rightCheek.receiveShadow = true;
  cabinetGroup.add(rightCheek);

  // Brass keyhole escutcheon centered on front of keyslip rail (classic physical detail!)
  const keyholeGeo = track(new THREE.CapsuleGeometry(0.0024, 0.007, 4, 12));
  const keyhole = new THREE.Mesh(keyholeGeo, materials.polishedBrass);
  keyhole.position.set(0, 0.695, 0.0975);
  cabinetGroup.add(keyhole);

  // ============================================================================
  // 2. MIRROR-GLOSS FALLBOARD WITH LIVE REAL-TIME PLANAR REFLECTION OF 88 KEYS
  // ============================================================================
  const fallboardGroup = new THREE.Group();
  // Positioned right behind crimson felt at z = -0.082 (cleanly IN FRONT of rim front wall at z = -0.118!)
  fallboardGroup.position.set(0, 0.816, -0.082);
  fallboardGroup.rotation.x = -0.018;
  root.add(fallboardGroup);

  // Solid lacquered fallboard backing housing
  const fallBackingGeo = track(new THREE.BoxGeometry(1.236, 0.148, 0.032));
  const fallBacking = new THREE.Mesh(fallBackingGeo, materials.ebonyLacquer);
  fallBacking.position.set(0, 0, -0.017);
  fallBacking.castShadow = true;
  fallBacking.receiveShadow = true;
  fallboardGroup.add(fallBacking);

  // Rounded top lip molding along top of open fallboard (catches graceful horizontal specular highlight!)
  const fallTopCapGeo = track(new THREE.CylinderGeometry(0.014, 0.014, 1.24, 20));
  fallTopCapGeo.rotateZ(Math.PI / 2);
  const fallTopCap = new THREE.Mesh(fallTopCapGeo, materials.ebonyLacquer);
  fallTopCap.position.set(0, 0.074, -0.014);
  fallboardGroup.add(fallTopCap);

  // LIVE PLANAR REFLECTOR with custom physically-accurate black polyester piano lacquer shader!
  // Crisp ~44% live mirror reflection of the 88 white/black keys and crimson felt near the base,
  // smoothly tapering into deep obsidian piano lacquer near the top where the gold crest gleams!
  const lacquerReflectorShader = {
    name: 'EbonyLacquerReflectorShader',
    uniforms: {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
    },
    vertexShader: /* glsl */ `
      uniform mat4 textureMatrix;
      varying vec4 vUv;
      varying vec2 vPlaneUv;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vPlaneUv = uv;
        vUv = textureMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform sampler2D tDiffuse;
      varying vec4 vUv;
      varying vec2 vPlaneUv;
      #include <common>
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        vec4 refl = texture2DProj( tDiffuse, vUv );
        // Authentic Steinway black lacquer: tasteful ~34% Fresnel reflection of keys right behind felt,
        // smoothly deepening into rich obsidian piano lacquer before reaching the gold-leaf crest!
        float verticalFade = mix(0.34, 0.06, smoothstep(0.0, 0.72, vPlaneUv.y));
        // Subtle warm studio softbox sheen band across the upper fallboard lacquer
        float sheen = exp(-pow((vPlaneUv.y - 0.82) * 6.0, 2.0)) * 0.022 * (1.0 - abs(vPlaneUv.x - 0.35) * 0.5);
        vec3 baseEbony = vec3(0.004, 0.0038, 0.0036) + vec3(sheen * 1.08, sheen * 0.98, sheen * 0.85);
        vec3 outColor = mix(baseEbony, refl.rgb * color, verticalFade);
        gl_FragColor = vec4( outColor, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  };

  const reflectorGeo = track(new THREE.PlaneGeometry(1.230, 0.142));
  const fallboardReflector = new Reflector(reflectorGeo, {
    clipBias: 0.002,
    textureWidth: 1024,
    textureHeight: 512,
    color: 0xf4eee4,
    shader: lacquerReflectorShader,
  });
  fallboardReflector.position.set(0, -0.001, 0.0005);
  fallboardGroup.add(fallboardReflector);

  // Gold-leaf embossed brand crest (`STEINBACH & SÖHNE`) subtly gleaming under clearcoat
  const logoGeo = track(new THREE.PlaneGeometry(0.28, 0.070));
  const logoMat = track(
    new THREE.MeshStandardMaterial({
      map: materials.fallboardLogoTexture,
      color: new THREE.Color(0xf8de94),
      emissive: new THREE.Color(0x6e5118),
      emissiveMap: materials.fallboardLogoTexture,
      emissiveIntensity: 0.85,
      transparent: true,
      roughness: 0.25,
      metalness: 0.45,
      envMap: materials.envMap,
      envMapIntensity: 1.4,
      depthWrite: false,
    })
  );
  const logoMesh = new THREE.Mesh(logoGeo, logoMat);
  logoMesh.position.set(0, 0.043, 0.0018);
  fallboardGroup.add(logoMesh);

  // Small brushed brass fallboard hinge pins on extreme left & right
  const pinGeo = track(new THREE.CylinderGeometry(0.0032, 0.0032, 0.016, 12));
  pinGeo.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const pin = new THREE.Mesh(pinGeo, materials.polishedBrass);
    pin.position.set(side * 0.614, -0.052, 0.004);
    fallboardGroup.add(pin);
  }

  // ============================================================================
  // 3. ALL 88 PHYSICALLY MODELED INTERACTIVE KEYS (52 WHITE + 36 BLACK)
  // ============================================================================
  const keysGroup = new THREE.Group();
  keysGroup.name = 'Keyboard88';
  root.add(keysGroup);

  const sharedBlackGeo = track(createBlackKeyGeometry());
  const sharedFrontLipGeo = track(
    new THREE.BoxGeometry(PIANO_DIMENSIONS.WHITE_KEY_WIDTH - 0.0005, 0.0195, 0.0019)
  );

  // Subtle deterministic per-key organic warmth so the 52 ivory keys look hand-crafted, not cloned
  const whiteMaterialVariants: THREE.MeshPhysicalMaterial[] = [];
  for (let v = 0; v < 4; v++) {
    const mat = track(materials.ivoryKeyTop.clone());
    const tint = [0xfcf8f0, 0xfaf5eb, 0xfdf9f2, 0xf8f3e9][v];
    mat.color.setHex(tint);
    whiteMaterialVariants.push(mat);
  }

  // Pre-build hammer & damper parent group inside the open piano harp
  const actionGroup = new THREE.Group();
  root.add(actionGroup);

  const sharedHammerShankGeo = track(new THREE.CylinderGeometry(0.0022, 0.0026, 0.088, 6));
  sharedHammerShankGeo.rotateX(Math.PI / 2);
  const sharedHammerHeadGeo = track(new THREE.CapsuleGeometry(0.0046, 0.010, 6, 10));
  sharedHammerHeadGeo.rotateZ(Math.PI / 2);
  const sharedHammerCoreGeo = track(new THREE.BoxGeometry(0.0072, 0.011, 0.006));
  const sharedDamperHeadGeo = track(new THREE.BoxGeometry(0.009, 0.010, 0.036));
  const sharedDamperFeltGeo = track(new THREE.BoxGeometry(0.0082, 0.006, 0.034));

  const labelPlaneWhiteGeo = track(new THREE.PlaneGeometry(0.016, 0.016));
  const labelPlaneBlackGeo = track(new THREE.PlaneGeometry(0.0085, 0.0085));

  for (const spec of KEYBOARD_KEYS) {
    const pivotZ = spec.isBlack
      ? PIANO_DIMENSIONS.BLACK_KEY_PIVOT_Z
      : PIANO_DIMENSIONS.WHITE_KEY_PIVOT_Z;

    const pivot = new THREE.Group();
    pivot.name = `Key_${spec.name}_${spec.midi}`;
    // Slight realistic 0.1 mm organic height tolerance like a master-regulated real piano
    const microLevel = (((spec.midi * 29) % 7) - 3) * 0.00004;
    pivot.position.set(spec.x, Y_KEYTOP + microLevel, pivotZ);
    keysGroup.add(pivot);

    const hitMeshes: THREE.Mesh[] = [];

    if (!spec.isBlack) {
      // --- WHITE KEY ---
      // 1) Spruce wooden key-lever body (recessed slightly so ivory top overhangs cleanly)
      const bodyShape = createWhiteKeyNotchShape(spec, 0.00045, PIANO_DIMENSIONS.KEY_FRONT_Z - 0.0018);
      const bodyGeo = track(
        new THREE.ExtrudeGeometry(bodyShape, {
          depth: PIANO_DIMENSIONS.WHITE_KEY_HEIGHT - PIANO_DIMENSIONS.WHITE_KEY_TOP_THICKNESS,
          bevelEnabled: false,
        })
      );
      bodyGeo.rotateX(-Math.PI / 2);
      const bodyMesh = new THREE.Mesh(bodyGeo, materials.spruceKeySide);
      bodyMesh.position.set(0, -PIANO_DIMENSIONS.WHITE_KEY_HEIGHT, -pivotZ);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      bodyMesh.userData.midi = spec.midi;
      bodyMesh.userData.isBlack = false;
      pivot.add(bodyMesh);

      // 2) Beveled warm-ivory mineral keytop wafer (overhangs front by 1.8 mm)
      const topShape = createWhiteKeyNotchShape(spec, 0.0002, PIANO_DIMENSIONS.KEY_FRONT_Z);
      const topGeo = track(
        new THREE.ExtrudeGeometry(topShape, {
          depth: PIANO_DIMENSIONS.WHITE_KEY_TOP_THICKNESS,
          bevelEnabled: true,
          bevelThickness: 0.00055,
          bevelSize: 0.00042,
          bevelSegments: 2,
        })
      );
      topGeo.rotateX(-Math.PI / 2);

      // Normalize planar UVs on keytop so ivory grain runs smoothly front-to-back
      const posAttr = topGeo.getAttribute('position');
      const uvAttr = topGeo.getAttribute('uv');
      if (posAttr && uvAttr) {
        for (let i = 0; i < posAttr.count; i++) {
          uvAttr.setXY(i, posAttr.getX(i) * 14 + spec.whiteIndex * 0.17, posAttr.getZ(i) * 5.2 + 0.5);
        }
        uvAttr.needsUpdate = true;
      }

      const ivoryMat = whiteMaterialVariants[spec.whiteIndex % whiteMaterialVariants.length];
      const topMesh = new THREE.Mesh(topGeo, ivoryMat);
      topMesh.position.set(0, -PIANO_DIMENSIONS.WHITE_KEY_TOP_THICKNESS - 0.0004, -pivotZ);
      topMesh.castShadow = true;
      topMesh.receiveShadow = true;
      topMesh.userData.midi = spec.midi;
      topMesh.userData.isBlack = false;
      pivot.add(topMesh);

      // 3) Ivory vertical front face plate beneath the overhanging top lip
      const lipMesh = new THREE.Mesh(sharedFrontLipGeo, ivoryMat);
      lipMesh.position.set(0, -0.0124, PIANO_DIMENSIONS.KEY_FRONT_Z - 0.0012 - pivotZ);
      lipMesh.castShadow = false;
      lipMesh.receiveShadow = true;
      lipMesh.userData.midi = spec.midi;
      lipMesh.userData.isBlack = false;
      pivot.add(lipMesh);

      hitMeshes.push(topMesh, lipMesh, bodyMesh);
      hitTargets.push(topMesh, lipMesh);

      // Optional subtle note label (hidden by default so view looks 100% photographic)
      const labelTex = track(createKeyLabelTexture(spec.name, false));
      const labelMat = track(
        new THREE.MeshBasicMaterial({
          map: labelTex,
          transparent: true,
          depthWrite: false,
        })
      );
      const labelMesh = new THREE.Mesh(labelPlaneWhiteGeo, labelMat);
      labelMesh.rotation.x = -Math.PI / 2;
      labelMesh.position.set(0, 0.0006, PIANO_DIMENSIONS.KEY_FRONT_Z - 0.017 - pivotZ);
      labelMesh.visible = false;
      pivot.add(labelMesh);
      labelMeshes.push({ mesh: labelMesh, spec });

      // Hammer & damper inside open grand piano harp
      const { hammerPivot, damperMesh } = createActionUnit(
        spec,
        actionGroup,
        materials,
        sharedHammerShankGeo,
        sharedHammerHeadGeo,
        sharedHammerCoreGeo,
        sharedDamperHeadGeo,
        sharedDamperFeltGeo
      );

      keys.set(spec.midi, {
        spec,
        pivot,
        hitMeshes,
        labelMesh,
        hammerPivot,
        damperMesh,
        stringMesh: null,
        currentDip: 0,
        targetDip: 0,
        hammerAngle: 0,
        hammerVelocity: 0,
        stringGlow: 0,
      });
    } else {
      // --- BLACK KEY ---
      const blackMesh = new THREE.Mesh(sharedBlackGeo, materials.ebonyMatteKey);
      const blackCenterZ = PIANO_DIMENSIONS.KEY_BACK_Z + PIANO_DIMENSIONS.BLACK_KEY_LENGTH_BASE / 2;
      blackMesh.position.set(0, 0, blackCenterZ - pivotZ);
      blackMesh.castShadow = true;
      blackMesh.receiveShadow = true;
      blackMesh.userData.midi = spec.midi;
      blackMesh.userData.isBlack = true;
      pivot.add(blackMesh);

      hitMeshes.push(blackMesh);
      hitTargets.push(blackMesh);

      // Optional subtle label on black key top
      const labelTex = track(createKeyLabelTexture(spec.name, true));
      const labelMat = track(
        new THREE.MeshBasicMaterial({
          map: labelTex,
          transparent: true,
          depthWrite: false,
        })
      );
      const labelMesh = new THREE.Mesh(labelPlaneBlackGeo, labelMat);
      labelMesh.rotation.x = -Math.PI / 2;
      labelMesh.position.set(
        0,
        PIANO_DIMENSIONS.BLACK_KEY_HEIGHT + 0.0004,
        blackCenterZ + 0.025 - pivotZ
      );
      labelMesh.visible = false;
      pivot.add(labelMesh);
      labelMeshes.push({ mesh: labelMesh, spec });

      const { hammerPivot, damperMesh } = createActionUnit(
        spec,
        actionGroup,
        materials,
        sharedHammerShankGeo,
        sharedHammerHeadGeo,
        sharedHammerCoreGeo,
        sharedDamperHeadGeo,
        sharedDamperFeltGeo
      );

      keys.set(spec.midi, {
        spec,
        pivot,
        hitMeshes,
        labelMesh,
        hammerPivot,
        damperMesh,
        stringMesh: null,
        currentDip: 0,
        targetDip: 0,
        hammerAngle: 0,
        hammerVelocity: 0,
        stringGlow: 0,
      });
    }
  }

  // ============================================================================
  // 4. CURVED CONCERT GRAND RIM, SOUNDBOARD, GILDED HARP, STRINGS & OPEN LID
  // ============================================================================
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'GrandPianoBody';
  root.add(bodyGroup);

  // Outer S-curved rim wall (hollowed using inner rim hole!)
  const outerRimShape = createGrandRimOutline(0);
  const innerRimHole = createGrandRimOutline(-0.042);
  outerRimShape.holes.push(innerRimHole);

  const rimGeo = track(
    new THREE.ExtrudeGeometry(outerRimShape, {
      depth: 0.305,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.004,
      bevelSegments: 3,
      curveSegments: 36,
    })
  );
  rimGeo.rotateX(-Math.PI / 2);
  const rimMesh = new THREE.Mesh(rimGeo, materials.ebonyLacquer);
  rimMesh.position.set(0, 0.652, 0);
  rimMesh.castShadow = true;
  rimMesh.receiveShadow = true;
  bodyGroup.add(rimMesh);

  // Solid bottom acoustic case floor & golden Sitka spruce soundboard inside the rim
  const soundboardShape = createGrandRimOutline(-0.036);
  const soundboardGeo = track(
    new THREE.ExtrudeGeometry(soundboardShape, {
      depth: 0.022,
      bevelEnabled: false,
      curveSegments: 32,
    })
  );
  soundboardGeo.rotateX(-Math.PI / 2);
  // Adjust UVs so spruce wood grain runs diagonally like a real Steinway soundboard
  const sbPos = soundboardGeo.getAttribute('position');
  const sbUv = soundboardGeo.getAttribute('uv');
  if (sbPos && sbUv) {
    for (let i = 0; i < sbPos.count; i++) {
      const x = sbPos.getX(i);
      const z = sbPos.getZ(i);
      sbUv.setXY(i, (x * 0.8 + z * 0.6) * 1.4, (z * 0.8 - x * 0.6) * 1.4);
    }
    sbUv.needsUpdate = true;
  }
  const soundboardMesh = new THREE.Mesh(soundboardGeo, materials.spruceSoundboard);
  soundboardMesh.position.set(0, 0.768, 0);
  soundboardMesh.receiveShadow = true;
  bodyGroup.add(soundboardMesh);

  // Dark underside case bottom plate closing the bottom of the grand body
  const bottomCaseGeo = track(
    new THREE.ExtrudeGeometry(soundboardShape, { depth: 0.035, bevelEnabled: false, curveSegments: 24 })
  );
  bottomCaseGeo.rotateX(-Math.PI / 2);
  const bottomCaseMesh = new THREE.Mesh(bottomCaseGeo, materials.ebonyLacquer);
  bottomCaseMesh.position.set(0, 0.652, 0);
  bottomCaseMesh.castShadow = true;
  bodyGroup.add(bottomCaseMesh);

  // Gilded Cast-Iron Harp Plate (Pinblock front flange + rear rim flange + fan struts + acoustic ports!)
  buildCastIronHarpAndStrings(bodyGroup, materials, keys, track);

  // Front ebony upper lid rail / keybed shelf framing the action bay cleanly above the fallboard
  const topHeaderGeo = track(new THREE.BoxGeometry(1.366, 0.044, 0.088));
  const topHeader = new THREE.Mesh(topHeaderGeo, materials.ebonyLacquer);
  topHeader.position.set(0, 0.922, -0.130);
  topHeader.castShadow = true;
  topHeader.receiveShadow = true;
  bodyGroup.add(topHeader);

  // Open Concert Grand Lid (propped UPWARD at +33.5° on left bass-side brass hinges!)
  // Positive Z rotation lifts the +X treble side UPWARD in Three.js right-handed coordinates!
  const lidAngle = 0.585; // ~33.5° authentic full-stick concert grand opening
  const lidPivot = new THREE.Group();
  lidPivot.position.set(-0.680, 0.964, 0);
  lidPivot.rotation.z = lidAngle;
  bodyGroup.add(lidPivot);

  const lidShape = createGrandRimOutline(0.008);
  const lidGeo = track(
    new THREE.ExtrudeGeometry(lidShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.0035,
      bevelSize: 0.003,
      bevelSegments: 3,
      curveSegments: 36,
    })
  );
  lidGeo.rotateX(-Math.PI / 2);
  const lidMesh = new THREE.Mesh(lidGeo, materials.ebonyLacquer);
  // Offset so left straight edge aligns exactly with lidPivot hinge at X = -0.680
  lidMesh.position.set(0.680, 0, 0);
  lidMesh.castShadow = true;
  lidMesh.receiveShadow = true;
  lidPivot.add(lidMesh);

  // Slender brushed brass lid prop stick precisely spanning from right rim socket into underside of open lid!
  const propZ = -0.48;
  const propBottom = new THREE.Vector3(0.585, 0.958, propZ);
  // Lid local X = -0.680 + 1.08 = +0.40 m (cleanly inside the wide treble underside of the lid at z = -0.48!)
  const lidSpan = 1.08;
  const propTop = new THREE.Vector3(
    -0.680 + lidSpan * Math.cos(lidAngle),
    0.964 + lidSpan * Math.sin(lidAngle),
    propZ
  );
  const propVec = new THREE.Vector3().subVectors(propTop, propBottom);
  const propLen = propVec.length();
  const propStickGeo = track(new THREE.CylinderGeometry(0.006, 0.0078, propLen, 14));
  const propStick = new THREE.Mesh(propStickGeo, materials.polishedBrass);
  propStick.position.copy(propBottom).addScaledVector(propVec, 0.5);
  propStick.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), propVec.clone().normalize());
  propStick.castShadow = true;
  bodyGroup.add(propStick);

  // Small brass socket cups at both ends of the lid prop stick
  const socketGeo = track(new THREE.CylinderGeometry(0.015, 0.018, 0.014, 16));
  const socketMesh = new THREE.Mesh(socketGeo, materials.polishedBrass);
  socketMesh.position.copy(propBottom);
  bodyGroup.add(socketMesh);

  const upperCupMesh = new THREE.Mesh(socketGeo, materials.polishedBrass);
  upperCupMesh.position.copy(propTop);
  upperCupMesh.rotation.z = lidAngle;
  bodyGroup.add(upperCupMesh);

  // Brass hinges along bass lid edge
  const hingeGeo = track(new THREE.BoxGeometry(0.016, 0.010, 0.055));
  for (const hz of [-0.36, -0.92, -1.42]) {
    const hinge = new THREE.Mesh(hingeGeo, materials.polishedBrass);
    hinge.position.set(-0.682, 0.962, hz);
    bodyGroup.add(hinge);
  }

  // ============================================================================
  // 5. OPENWORK EBONY MUSIC DESK & CURVED OPEN VINTAGE SHEET MUSIC BOOK
  // ============================================================================
  const musicDeskGroup = new THREE.Group();
  musicDeskGroup.position.set(0, 0.940, -0.175);
  root.add(musicDeskGroup);

  // Beveled horizontal music ledge shelf
  const ledgeGeo = track(new THREE.BoxGeometry(0.76, 0.016, 0.048));
  const ledge = new THREE.Mesh(ledgeGeo, materials.ebonyLacquer);
  ledge.position.set(0, 0.006, 0.016);
  ledge.castShadow = true;
  ledge.receiveShadow = true;
  musicDeskGroup.add(ledge);

  // Thin brass music retainer strip on front of ledge
  const ledgeLipGeo = track(new THREE.BoxGeometry(0.74, 0.009, 0.004));
  const ledgeLip = new THREE.Mesh(ledgeLipGeo, materials.polishedBrass);
  ledgeLip.position.set(0, 0.016, 0.037);
  musicDeskGroup.add(ledgeLip);

  // Tilted classical ebony openwork music stand backrest (leaves sides open to view golden harp!)
  const deskFrame = new THREE.Group();
  deskFrame.rotation.x = -0.34; // ~19.5° natural reading tilt
  deskFrame.position.set(0, 0.012, 0.0);
  musicDeskGroup.add(deskFrame);

  // Outer ebony bars of music desk
  const topRailGeo = track(new THREE.BoxGeometry(0.74, 0.018, 0.012));
  const topRail = new THREE.Mesh(topRailGeo, materials.ebonyLacquer);
  topRail.position.set(0, 0.228, 0);
  deskFrame.add(topRail);

  const sideStileGeo = track(new THREE.BoxGeometry(0.022, 0.23, 0.012));
  for (const sx of [-0.359, -0.255, 0.255, 0.359]) {
    const stile = new THREE.Mesh(sideStileGeo, materials.ebonyLacquer);
    stile.position.set(sx, 0.115, 0);
    deskFrame.add(stile);
  }
  const centerBackGeo = track(new THREE.BoxGeometry(0.51, 0.215, 0.009));
  const centerBack = new THREE.Mesh(centerBackGeo, materials.ebonyLacquer);
  centerBack.position.set(0, 0.114, -0.004);
  centerBack.castShadow = true;
  centerBack.receiveShadow = true;
  deskFrame.add(centerBack);

  // Open two-page vintage classical sheet music book with subtle real-world curved paper arch!
  const sheetTex = track(createFramedSheetMusicTexture());
  const sheetMat = track(
    new THREE.MeshStandardMaterial({
      map: sheetTex,
      roughness: 0.86,
      metalness: 0.0,
      envMap: materials.envMap,
      envMapIntensity: 0.32,
    })
  );
  const sheetGeo = track(new THREE.PlaneGeometry(0.455, 0.205, 28, 4));
  const sheetPos = sheetGeo.getAttribute('position');
  for (let i = 0; i < sheetPos.count; i++) {
    const x = sheetPos.getX(i); // -0.2275..+0.2275
    const normX = Math.abs(x) / 0.2275; // 0 at spine -> 1 at outer page edge
    // Realistic open book page curve: dips cleanly into center spine, rises gently mid-page
    const curveZ = Math.sin(normX * Math.PI) * 0.0075 + normX * 0.002;
    sheetPos.setZ(i, curveZ);
  }
  sheetGeo.computeVertexNormals();
  const sheetMesh = new THREE.Mesh(sheetGeo, sheetMat);
  sheetMesh.position.set(0, 0.114, 0.005);
  sheetMesh.castShadow = true;
  sheetMesh.receiveShadow = true;
  deskFrame.add(sheetMesh);

  // ============================================================================
  // 6. THREE CONCERT LEGS, BRASS CASTERS, PEDAL LYRE & 3 CLICKABLE BRASS PEDALS
  // ============================================================================
  const lowerGroup = new THREE.Group();
  root.add(lowerGroup);

  const legPositions: Array<[number, number]> = [
    [-0.555, -0.04],
    [0.555, -0.04],
    [-0.26, -1.52],
  ];
  const legUpperGeo = track(new THREE.BoxGeometry(0.088, 0.56, 0.088));
  const legTaperingGeo = track(new THREE.CylinderGeometry(0.044, 0.030, 0.54, 4));
  legTaperingGeo.rotateY(Math.PI / 4);
  const ferruleGeo = track(new THREE.CylinderGeometry(0.032, 0.028, 0.045, 16));
  const casterWheelGeo = track(new THREE.CylinderGeometry(0.028, 0.028, 0.018, 20));
  casterWheelGeo.rotateZ(Math.PI / 2);

  for (const [lx, lz] of legPositions) {
    const leg = new THREE.Group();
    leg.position.set(lx, 0, lz);
    lowerGroup.add(leg);

    // Top mounting capital block
    const cap = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.115, 0.06, 0.115)),
      materials.ebonyLacquer
    );
    cap.position.set(0, 0.625, 0);
    leg.add(cap);

    // Tapered square-chamfered Steinway concert leg
    const shaft = new THREE.Mesh(legTaperingGeo, materials.ebonyLacquer);
    shaft.position.set(0, 0.34, 0);
    shaft.castShadow = true;
    leg.add(shaft);

    // Brass cup ferrule & twin concert caster wheel touching floor at Y = 0
    const ferrule = new THREE.Mesh(ferruleGeo, materials.polishedBrass);
    ferrule.position.set(0, 0.068, 0);
    leg.add(ferrule);

    const wheel = new THREE.Mesh(casterWheelGeo, materials.polishedBrass);
    wheel.position.set(0, 0.028, 0);
    wheel.castShadow = true;
    leg.add(wheel);
  }
  // Dispose unused placeholder geo
  legUpperGeo.dispose();

  // Pedal Lyre & 3 Interactive Brushed-Brass Pedals
  const lyreGroup = new THREE.Group();
  lyreGroup.position.set(0, 0, -0.22);
  lowerGroup.add(lyreGroup);

  // Two vertical ebony lyre columns
  const lyreColGeo = track(new THREE.BoxGeometry(0.028, 0.49, 0.032));
  for (const side of [-1, 1]) {
    const col = new THREE.Mesh(lyreColGeo, materials.ebonyLacquer);
    col.position.set(side * 0.118, 0.40, 0);
    col.castShadow = true;
    lyreGroup.add(col);
  }

  // Three gleaming vertical brass lyre push-rods visible behind columns
  const rodGeo = track(new THREE.CylinderGeometry(0.0045, 0.0045, 0.48, 10));
  for (const rx of [-0.072, 0, 0.072]) {
    const rod = new THREE.Mesh(rodGeo, materials.polishedBrass);
    rod.position.set(rx, 0.40, -0.004);
    lyreGroup.add(rod);
  }

  // Diagonal rear lyre brace rods connecting pedal box back to bottom case
  const braceGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.64, 12));
  for (const side of [-1, 1]) {
    const brace = new THREE.Mesh(braceGeo, materials.ebonyLacquer);
    brace.position.set(side * 0.105, 0.41, -0.22);
    brace.rotation.x = 0.68;
    lyreGroup.add(brace);
  }

  // Ebony pedal box at bottom of lyre
  const pedalBoxGeo = track(new THREE.BoxGeometry(0.285, 0.095, 0.075));
  const pedalBox = new THREE.Mesh(pedalBoxGeo, materials.ebonyLacquer);
  pedalBox.position.set(0, 0.125, 0);
  pedalBox.castShadow = true;
  pedalBox.receiveShadow = true;
  lyreGroup.add(pedalBox);

  // 3 Solid Brushed-Brass Pedals (Left = Soft, Center = Sostenuto, Right = Sustain)
  const pedalGeo = track(createBrassPedalGeometry());
  const pedalDefs: Array<{ id: 'soft' | 'sostenuto' | 'sustain'; x: number }> = [
    { id: 'soft', x: -0.078 },
    { id: 'sostenuto', x: 0.0 },
    { id: 'sustain', x: 0.078 },
  ];
  const pedalHitTargets: THREE.Object3D[] = [];
  const pedals = {} as Record<'soft' | 'sostenuto' | 'sustain', InteractivePedal>;

  for (const pDef of pedalDefs) {
    const pivot = new THREE.Group();
    pivot.position.set(pDef.x, 0.118, 0.01);
    lyreGroup.add(pivot);

    const mesh = new THREE.Mesh(pedalGeo, materials.polishedBrass);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.pedalId = pDef.id;
    pivot.add(mesh);

    pedalHitTargets.push(mesh);
    pedals[pDef.id] = {
      id: pDef.id,
      pivot,
      hitMesh: mesh,
      currentAngle: 0,
      targetAngle: 0,
    };
  }

  // ============================================================================
  // 7. DARK VARNISHED WALNUT PARQUET STUDIO FLOOR (RECEIVES SOFT PIANO SHADOWS)
  // ============================================================================
  const floorGeo = track(new THREE.PlaneGeometry(16, 14));
  const floorMesh = new THREE.Mesh(floorGeo, materials.walnutFloor);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0, 0, -0.6);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  // Subtle dark contact shadow disc beneath the grand piano body on the floor
  const floorShadowCanvas = document.createElement('canvas');
  floorShadowCanvas.width = 256;
  floorShadowCanvas.height = 256;
  const fsCtx = floorShadowCanvas.getContext('2d')!;
  const radGrad = fsCtx.createRadialGradient(128, 128, 22, 128, 128, 122);
  radGrad.addColorStop(0, 'rgba(0, 0, 0, 0.68)');
  radGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0.28)');
  radGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  fsCtx.fillStyle = radGrad;
  fsCtx.fillRect(0, 0, 256, 256);
  const floorShadowTex = track(new THREE.CanvasTexture(floorShadowCanvas));
  const floorShadowMat = track(
    new THREE.MeshBasicMaterial({
      map: floorShadowTex,
      transparent: true,
      depthWrite: false,
    })
  );
  const floorShadowPlane = new THREE.Mesh(track(new THREE.PlaneGeometry(2.3, 2.7)), floorShadowMat);
  floorShadowPlane.rotation.x = -Math.PI / 2;
  floorShadowPlane.position.set(-0.04, 0.002, -0.78);
  root.add(floorShadowPlane);

  // ============================================================================
  // 8. LABEL VISIBILITY & REAL-TIME MECHANICAL ANIMATION LOOP
  // ============================================================================
  const setLabelMode = (mode: KeyLabelMode) => {
    for (const item of labelMeshes) {
      if (mode === 'off') {
        item.mesh.visible = false;
      } else if (mode === 'c-only') {
        item.mesh.visible = !item.spec.isBlack && item.spec.pitchClass === 0;
      } else {
        item.mesh.visible = true;
      }
    }
  };

  const updateAnimation = (dt: number, sustainDown: boolean) => {
    const safeDt = Math.min(dt, 0.05);
    const keyLerp = 1 - Math.exp(-36 * safeDt);
    const damperLerp = 1 - Math.exp(-22 * safeDt);
    const pedalLerp = 1 - Math.exp(-18 * safeDt);

    for (const k of keys.values()) {
      // Smooth key dip physics around balance rail pivot
      const prevDip = k.currentDip;
      k.currentDip += (k.targetDip - k.currentDip) * keyLerp;
      if (Math.abs(k.currentDip - prevDip) > 1e-5 || Math.abs(k.targetDip) > 1e-5) {
        k.pivot.rotation.x = k.currentDip;
      }

      // Live hammer throw & check rebound inside open piano harp!
      if (k.hammerVelocity !== 0 || k.hammerAngle > 0.001) {
        k.hammerAngle += k.hammerVelocity * safeDt;
        if (k.hammerAngle >= 0.62) {
          // Struck the string! Bounce cleanly back toward check position
          k.hammerAngle = 0.62;
          k.hammerVelocity = -4.8;
        }
        const checkRest = k.targetDip > 0.01 ? 0.14 : 0.0;
        if (k.hammerVelocity < 0 && k.hammerAngle <= checkRest) {
          k.hammerAngle = checkRest;
          k.hammerVelocity = 0;
        }
        // If key released from checkRest, let hammer settle smoothly back to 0
        if (k.hammerVelocity === 0 && k.hammerAngle > checkRest) {
          k.hammerAngle = Math.max(checkRest, k.hammerAngle - 3.2 * safeDt);
        }
        k.hammerPivot.rotation.x = k.hammerAngle;
      }

      // Live damper lift (lifts whenever key is held OR sustain pedal is depressed!)
      if (k.damperMesh) {
        const damperTargetY = k.targetDip > 0.01 || sustainDown ? 0.841 : 0.829;
        k.damperMesh.position.y += (damperTargetY - k.damperMesh.position.y) * damperLerp;
      }

      // Subtle struck string shimmer
      if (k.stringMesh && k.stringGlow > 0.001) {
        k.stringGlow = Math.max(0, k.stringGlow - safeDt * 1.4);
        k.stringMesh.position.y = 0.822 + Math.sin(performance.now() * 0.09 + k.spec.midi) * 0.0007 * k.stringGlow;
      }
    }

    // Smooth 3-pedal brass pivot animation
    for (const p of Object.values(pedals)) {
      p.currentAngle += (p.targetAngle - p.currentAngle) * pedalLerp;
      p.pivot.rotation.x = p.currentAngle;
    }
  };

  const dispose = () => {
    fallboardReflector.dispose();
    for (const item of disposables) {
      item.dispose();
    }
  };

  return {
    root,
    keys,
    hitTargets,
    pedals,
    pedalHitTargets,
    fallboardReflector,
    setLabelMode,
    updateAnimation,
    dispose,
  };
}

/**
 * Create an individual interior felt hammer + wooden shank + damper unit aligned with each of the 88 keys.
 */
function createActionUnit(
  spec: PianoKeySpec,
  parent: THREE.Group,
  materials: PianoMaterialSet,
  shankGeo: THREE.BufferGeometry,
  headGeo: THREE.BufferGeometry,
  coreGeo: THREE.BufferGeometry,
  damperHeadGeo: THREE.BufferGeometry,
  damperFeltGeo: THREE.BufferGeometry
): { hammerPivot: THREE.Group; damperMesh: THREE.Mesh | null } {
  const norm = spec.index / 87;
  // Slightly wider spacing scaled inside the rim
  const hx = spec.x * 0.955;
  const hammerPivot = new THREE.Group();
  hammerPivot.position.set(hx, 0.786, -0.23);
  parent.add(hammerPivot);

  const shank = new THREE.Mesh(shankGeo, materials.spruceKeySide);
  shank.position.set(0, 0, -0.044);
  hammerPivot.add(shank);

  // Hammer heads taper organically from thick bass wool to slender crisp treble hammers
  const scale = 1.15 - norm * 0.42;
  const head = new THREE.Mesh(headGeo, materials.whiteHammerFelt);
  head.scale.set(scale, scale, 1.0);
  head.position.set(0, 0.012, -0.088);
  hammerPivot.add(head);

  const core = new THREE.Mesh(coreGeo, materials.crimsonFelt);
  core.scale.set(scale, scale * 0.7, 1.0);
  core.position.set(0, 0.009, -0.088);
  hammerPivot.add(core);

  // Black-topped mahogany damper block resting on strings (only for damped keys A0..F#6!)
  let damperMesh: THREE.Mesh | null = null;
  if (spec.hasDamper) {
    damperMesh = new THREE.Mesh(damperHeadGeo, materials.darkDamperWood);
    damperMesh.position.set(hx, 0.829, -0.375 - norm * 0.035);
    const feltPad = new THREE.Mesh(damperFeltGeo, materials.whiteHammerFelt);
    feltPad.position.set(0, -0.007, 0);
    damperMesh.add(feltPad);
    parent.add(damperMesh);
  }

  return { hammerPivot, damperMesh };
}

/**
 * Construct the iconic Steinway gilded bronze cast-iron harp, tension struts, tuning pinblock,
 * red hitch-pin felt braid, gleaming steel strings, and diagonal overstrung wound copper bass strings.
 */
function buildCastIronHarpAndStrings(
  bodyGroup: THREE.Group,
  materials: PianoMaterialSet,
  keys: Map<number, InteractiveKeyMesh>,
  track: <T extends { dispose: () => void }>(item: T) => T
): void {
  const harpGroup = new THREE.Group();
  bodyGroup.add(harpGroup);

  // 1. Front pinblock gilded plate flange right behind the music desk
  const pinblockGeo = track(new THREE.BoxGeometry(1.24, 0.022, 0.14));
  const pinblock = new THREE.Mesh(pinblockGeo, materials.bronzeHarp);
  pinblock.position.set(0, 0.798, -0.205);
  pinblock.receiveShadow = true;
  harpGroup.add(pinblock);

  // 2. Curved rear gilded perimeter frame matching inner rim contour
  const harpOuter = createGrandRimOutline(-0.048);
  const harpInner = createGrandRimOutline(-0.185);
  harpOuter.holes.push(harpInner);
  const harpRingGeo = track(
    new THREE.ExtrudeGeometry(harpOuter, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
      curveSegments: 30,
    })
  );
  harpRingGeo.rotateX(-Math.PI / 2);
  const harpRing = new THREE.Mesh(harpRingGeo, materials.bronzeHarp);
  harpRing.position.set(0, 0.796, 0);
  harpRing.receiveShadow = true;
  harpGroup.add(harpRing);

  // 3. Sculpted gilded cast-iron structural tension fan struts radiating from pinblock to tail
  const strutSpecs: Array<{ x1: number; z1: number; x2: number; z2: number; w: number }> = [
    { x1: -0.45, z1: -0.24, x2: -0.52, z2: -1.62, w: 0.042 },
    { x1: -0.14, z1: -0.24, x2: -0.22, z2: -1.72, w: 0.046 },
    { x1: 0.22, z1: -0.24, x2: 0.08, z2: -1.48, w: 0.042 },
    { x1: 0.48, z1: -0.24, x2: 0.36, z2: -0.92, w: 0.036 },
  ];
  for (const st of strutSpecs) {
    const dx = st.x2 - st.x1;
    const dz = st.z2 - st.z1;
    const len = Math.hypot(dx, dz);
    const geo = track(new THREE.BoxGeometry(st.w, 0.030, len));
    const mesh = new THREE.Mesh(geo, materials.bronzeHarp);
    mesh.position.set((st.x1 + st.x2) / 2, 0.808, (st.z1 + st.z2) / 2);
    mesh.rotation.y = Math.atan2(dx, dz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    harpGroup.add(mesh);
  }

  // Decorative cast-iron sound ports (iconic circular rings along the bass rear frame!)
  const portRingGeo = track(new THREE.TorusGeometry(0.055, 0.011, 10, 24));
  portRingGeo.rotateX(Math.PI / 2);
  for (const [px, pz] of [
    [-0.44, -1.45],
    [-0.22, -1.58],
    [0.02, -1.42],
  ]) {
    const ring = new THREE.Mesh(portRingGeo, materials.bronzeHarp);
    ring.position.set(px, 0.812, pz);
    harpGroup.add(ring);
  }

  // 4. Crimson wool felt damper/hitch-pin braid accent across the rear harp curve & pinblock front
  const braidGeo = track(new THREE.BoxGeometry(1.18, 0.008, 0.012));
  const frontBraid = new THREE.Mesh(braidGeo, materials.crimsonFelt);
  frontBraid.position.set(0, 0.813, -0.268);
  harpGroup.add(frontBraid);

  // 5. Staggered gleaming steel tuning pins along the pinblock (InstancedMesh for ultra-fast GPU perf!)
  const pinCount = 176;
  const pinGeo = track(new THREE.CylinderGeometry(0.0032, 0.0032, 0.024, 8));
  const pinInst = new THREE.InstancedMesh(pinGeo, materials.steelString, pinCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < pinCount; i++) {
    const t = i / (pinCount - 1);
    const px = -0.585 + t * 1.17;
    const row = i % 3;
    const pz = -0.165 - row * 0.026;
    dummy.position.set(px, 0.816, pz);
    dummy.updateMatrix();
    pinInst.setMatrixAt(i, dummy.matrix);
  }
  pinInst.instanceMatrix.needsUpdate = true;
  harpGroup.add(pinInst);

  // 6. All 88 String Courses: Gleaming Steel Mid/Treble Strings + Overstrung Wound Copper Bass Strings!
  const steelWireGeo = track(new THREE.CylinderGeometry(0.0008, 0.0008, 1.0, 5));
  steelWireGeo.rotateX(Math.PI / 2);
  const copperWireGeo = track(new THREE.CylinderGeometry(0.0013, 0.0013, 1.0, 6));
  copperWireGeo.rotateX(Math.PI / 2);

  for (const spec of KEYBOARD_KEYS) {
    // Keep extreme left/right string origins cleanly nested inside the gilded pinblock & inner rim
    const xFront = THREE.MathUtils.clamp(spec.x * 0.90, -0.555, 0.555);
    const zFront = -0.22;
    let xBack: number;
    let zBack: number;
    let yHeight: number;
    let isCopperBass = false;

    if (spec.index < 24) {
      // OVERSTRUNG COPPER BASS STRINGS (A0–G#2): cross diagonally over tenor strings toward center-rear!
      isCopperBass = true;
      const bNorm = spec.index / 23;
      xBack = 0.00 - bNorm * 0.34;
      zBack = -1.60 + bNorm * 0.32;
      yHeight = 0.834; // elevated over the steel mid strings, true Steinway overstringing!
    } else {
      // Gleaming steel tenor/mid/treble strings following the bentside S-curve taper
      const tNorm = (spec.index - 24) / 63; // 0..1
      xBack = xFront * (0.85 - tNorm * 0.10);
      zBack = -1.62 + Math.pow(tNorm, 0.82) * 1.16;
      yHeight = 0.822;
    }

    const dx = xBack - xFront;
    const dz = zBack - zFront;
    const len = Math.hypot(dx, dz);

    const mesh = new THREE.Mesh(
      isCopperBass ? copperWireGeo : steelWireGeo,
      isCopperBass ? materials.copperString : materials.steelString
    );
    mesh.position.set((xFront + xBack) / 2, yHeight, (zFront + zBack) / 2);
    mesh.scale.set(1, 1, len);
    mesh.rotation.y = Math.atan2(dx, dz);
    harpGroup.add(mesh);

    const keyEntry = keys.get(spec.midi);
    if (keyEntry) {
      keyEntry.stringMesh = mesh;
    }
  }
}

/**
 * Create a curved, tapered solid brass concert grand piano pedal geometry.
 */
function createBrassPedalGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Plan view (X = width, Y = forward protrusion along +Z)
  shape.moveTo(-0.009, 0.0);
  shape.lineTo(0.009, 0.0);
  shape.bezierCurveTo(0.009, 0.055, 0.016, 0.095, 0.017, 0.125);
  shape.quadraticCurveTo(0.017, 0.148, 0.0, 0.150);
  shape.quadraticCurveTo(-0.017, 0.148, -0.017, 0.125);
  shape.bezierCurveTo(-0.016, 0.095, -0.009, 0.055, -0.009, 0.0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.011,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.002,
    bevelSegments: 3,
  });
  geo.rotateX(Math.PI / 2);
  // Slight organic downward-then-upward scoop along pedal length
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const lift = Math.pow(Math.max(0, z / 0.15), 2) * 0.012 - z * 0.08;
    pos.setY(i, pos.getY(i) + lift);
  }
  geo.computeVertexNormals();
  return geo;
}
