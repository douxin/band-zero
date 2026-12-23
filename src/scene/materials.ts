import * as THREE from 'three';

export interface PianoMaterialSet {
  envMap: THREE.Texture;
  ebonyLacquer: THREE.MeshPhysicalMaterial;
  ebonyMatteKey: THREE.MeshPhysicalMaterial;
  ivoryKeyTop: THREE.MeshPhysicalMaterial;
  spruceKeySide: THREE.MeshStandardMaterial;
  spruceSoundboard: THREE.MeshStandardMaterial;
  crimsonFelt: THREE.MeshStandardMaterial;
  whiteHammerFelt: THREE.MeshStandardMaterial;
  darkDamperWood: THREE.MeshStandardMaterial;
  bronzeHarp: THREE.MeshStandardMaterial;
  steelString: THREE.MeshStandardMaterial;
  copperString: THREE.MeshStandardMaterial;
  polishedBrass: THREE.MeshStandardMaterial;
  walnutFloor: THREE.MeshStandardMaterial;
  fallboardLogoTexture: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Deterministic PRNG so procedural wood/ivory/felt textures look crisp and consistent.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Build a custom Studio Photography Environment Map tailored to match our Viennese
 * walnut recital room photograph (upper-left warm window light, soft overhead studio
 * diffuser, right warm amber sconce accent, deep negative fill for sculptural ebony gloss).
 */
function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b0806);

  // Subtle dark warm studio enclosure sphere
  const roomGeo = new THREE.SphereGeometry(20, 32, 16);
  const roomMat = new THREE.MeshBasicMaterial({
    color: 0x18110c,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(roomGeo, roomMat));

  // Helper to place emissive photographic softbox light panels
  const addSoftbox = (
    w: number,
    h: number,
    pos: [number, number, number],
    lookAt: [number, number, number],
    colorHex: number,
    intensity: number
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const col = new THREE.Color(colorHex).multiplyScalar(intensity);
    const mat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    envScene.add(mesh);
  };

  // 1. Primary left-upper Viennese tall window sunlight (golden late afternoon)
  addSoftbox(4.6, 5.8, [-8.2, 5.2, 3.0], [0, 0.8, 0], 0xffe4be, 3.2);
  // Subtle window mullion frame shadow bar across the window reflection for real-world detail!
  addSoftbox(0.28, 6.0, [-8.0, 5.2, 3.0], [0, 0.8, 0], 0x160f0a, 1.0);
  addSoftbox(4.6, 0.25, [-8.0, 5.2, 3.0], [0, 0.8, 0], 0x160f0a, 1.0);

  // 2. Overhead broad soft studio ceiling bounce (softer so horizontal cheek blocks stay rich ebony)
  addSoftbox(8.0, 3.4, [-0.8, 9.6, 1.4], [0, 0.7, 0], 0xf6ead6, 0.78);

  // 3. Soft front-top fill strip (catches front bevel of every black & white key gently)
  addSoftbox(7.2, 1.1, [0.0, 3.2, 8.2], [0, 0.74, 0], 0xece4d8, 0.82);

  // 4. Right warm amber sconce accent (matches wall sconce in Viennese studio photo)
  addSoftbox(1.6, 2.2, [7.8, 3.6, 2.5], [0, 0.8, 0], 0xffb664, 2.4);

  // 5. Warm subtle architectural rear fill (never cold gray-blue on glossy ebony lid!)
  addSoftbox(5.0, 2.4, [1.5, 5.8, -8.8], [0, 0.8, 0], 0xd9c7b2, 0.65);

  // 6. Warm wood floor bounce below
  addSoftbox(12.0, 12.0, [0, -3.5, 0], [0, 0, 0], 0x5c3c22, 0.85);

  const envRT = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  roomGeo.dispose();
  roomMat.dispose();

  return envRT.texture;
}

/**
 * Subtle organic mineral/ivory keytop albedo & roughness map.
 */
function createIvoryTextures(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 512;
  const rng = mulberry32(101);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const cctx = colorCanvas.getContext('2d')!;

  // Warm natural Steinway ivory/mineral keytop tone (never sterile #FFFFFF)
  const baseGrad = cctx.createLinearGradient(0, 0, 0, h);
  baseGrad.addColorStop(0, '#f3efe5');
  baseGrad.addColorStop(0.55, '#f6f2e9');
  baseGrad.addColorStop(1, '#ede7d9');
  cctx.fillStyle = baseGrad;
  cctx.fillRect(0, 0, w, h);

  // Ultra-subtle longitudinal ivory growth grain
  for (let i = 0; i < 420; i++) {
    const x = rng() * w;
    const alpha = 0.012 + rng() * 0.018;
    cctx.strokeStyle = rng() > 0.5 ? `rgba(218, 206, 184, ${alpha})` : `rgba(255, 253, 248, ${alpha})`;
    cctx.lineWidth = 0.8 + rng() * 2.2;
    cctx.beginPath();
    cctx.moveTo(x, 0);
    cctx.bezierCurveTo(x + (rng() - 0.5) * 6, h * 0.33, x + (rng() - 0.5) * 6, h * 0.66, x, h);
    cctx.stroke();
  }

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = 'rgb(44, 44, 44)'; // ~0.17 base roughness (satin-gloss ivory polish)
  rctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 600; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 6 + rng() * 24;
    const v = 34 + Math.floor(rng() * 22);
    rctx.fillStyle = `rgba(${v},${v},${v},0.16)`;
    rctx.beginPath();
    rctx.arc(x, y, r, 0, Math.PI * 2);
    rctx.fill();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap };
}

/**
 * Fine-pored satin ebony wood grain for the 36 black keys.
 */
function createEbonyWoodTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 512;
  const rng = mulberry32(202);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const cctx = colorCanvas.getContext('2d')!;
  cctx.fillStyle = '#141417';
  cctx.fillRect(0, 0, w, h);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = 'rgb(88, 88, 88)'; // ~0.34 satin wood finish
  rctx.fillRect(0, 0, w, h);

  // Fine ebony longitudinal wood fibers & pores
  for (let i = 0; i < 650; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const len = 18 + rng() * 90;
    const shade = 14 + Math.floor(rng() * 14);
    cctx.strokeStyle = `rgba(${shade}, ${shade}, ${shade + 2}, 0.35)`;
    cctx.lineWidth = 0.6 + rng() * 1.1;
    cctx.beginPath();
    cctx.moveTo(x, y);
    cctx.lineTo(x + (rng() - 0.5) * 1.5, y + len);
    cctx.stroke();

    const bv = 104 + Math.floor(rng() * 44);
    bctx.strokeStyle = `rgba(${bv},${bv},${bv},0.28)`;
    bctx.lineWidth = 0.8;
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(x, y + len * 0.7);
    bctx.stroke();

    const rv = 72 + Math.floor(rng() * 34);
    rctx.strokeStyle = `rgba(${rv},${rv},${rv},0.24)`;
    rctx.lineWidth = 1.4;
    rctx.beginPath();
    rctx.moveTo(x, y);
    rctx.lineTo(x, y + len);
    rctx.stroke();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap, roughnessMap };
}

/**
 * Warm Sitka spruce wood texture for the soundboard & exposed wooden sides of white keys.
 */
function createSpruceWoodTexture(warmTone = false): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const rng = mulberry32(warmTone ? 309 : 303);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = warmTone ? '#c99b5b' : '#dfcaa4';
  ctx.fillRect(0, 0, w, h);

  // Tight straight Sitka spruce annual growth lines
  for (let x = 0; x < w; x += 2.2) {
    const jitter = rng() * 1.4;
    const dark = rng() > 0.45;
    ctx.strokeStyle = dark
      ? warmTone
        ? `rgba(135, 86, 36, ${0.14 + rng() * 0.14})`
        : `rgba(165, 132, 82, ${0.12 + rng() * 0.14})`
      : `rgba(245, 224, 185, ${0.1 + rng() * 0.1})`;
    ctx.lineWidth = 0.7 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x + jitter, 0);
    ctx.lineTo(x + jitter + (rng() - 0.5) * 3, h);
    ctx.stroke();
  }

  // Subtle horizontal medullary spruce silk rays
  for (let i = 0; i < 160; i++) {
    const y = rng() * h;
    ctx.strokeStyle = `rgba(255, 236, 200, ${0.04 + rng() * 0.05})`;
    ctx.lineWidth = 1 + rng() * 3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Rich crimson woven wool felt for the keybed bushing strip & interior hitch-pin braid.
 */
function createFeltTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 256;
  const h = 256;
  const rng = mulberry32(404);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const cctx = colorCanvas.getContext('2d')!;
  cctx.fillStyle = '#6f0f19';
  cctx.fillRect(0, 0, w, h);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);

  // Felted wool fibers
  for (let i = 0; i < 4800; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const ang = rng() * Math.PI * 2;
    const len = 3 + rng() * 8;
    const r = 90 + Math.floor(rng() * 58);
    const g = 10 + Math.floor(rng() * 14);
    const b = 18 + Math.floor(rng() * 18);
    cctx.strokeStyle = `rgba(${r},${g},${b},0.48)`;
    cctx.lineWidth = 0.8 + rng() * 0.9;
    cctx.beginPath();
    cctx.moveTo(x, y);
    cctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    cctx.stroke();

    const bv = 70 + Math.floor(rng() * 115);
    bctx.strokeStyle = `rgba(${bv},${bv},${bv},0.45)`;
    bctx.lineWidth = 1;
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bctx.stroke();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(8, 1);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(8, 1);

  return { map, bumpMap };
}

/**
 * Sand-cast gilded bronze texture for the interior cast-iron harp plate.
 */
function createBronzeHarpBump(): THREE.CanvasTexture {
  const size = 256;
  const rng = mulberry32(505);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 112 + Math.floor(rng() * 32);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

/**
 * Dark varnished Viennese walnut parquet floor texture.
 */
function createWalnutFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const rng = mulberry32(606);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#472d1b';
  ctx.fillRect(0, 0, size, size);

  const plankH = 64;
  for (let row = 0; row < size / plankH; row++) {
    const y = row * plankH;
    const shadeShift = Math.floor((rng() - 0.5) * 20);
    ctx.fillStyle = `rgb(${78 + shadeShift}, ${50 + Math.floor(shadeShift * 0.65)}, ${30 + Math.floor(shadeShift * 0.45)})`;
    ctx.fillRect(0, y + 1, size, plankH - 2);

    // Fine wood grain per plank
    for (let g = 0; g < 44; g++) {
      const gy = y + 2 + rng() * (plankH - 4);
      ctx.strokeStyle = `rgba(32, 18, 9, ${0.16 + rng() * 0.22})`;
      ctx.lineWidth = 0.8 + rng() * 1.6;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(size, gy + (rng() - 0.5) * 4);
      ctx.stroke();
    }

    // Cross-board end joint
    const jointX = Math.floor(((row * 173 + 90) % size));
    ctx.fillStyle = 'rgba(20, 11, 5, 0.55)';
    ctx.fillRect(jointX, y, 1.5, plankH);

    // Plank seam
    ctx.fillStyle = 'rgba(16, 9, 4, 0.68)';
    ctx.fillRect(0, y, size, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 7);
  return tex;
}

/**
 * Authentic gold-leaf embossed brand insignia decal for the center of the polished ebony fallboard.
 */
function createFallboardLogoTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Subtle brushed gold-leaf linear gradient
  const goldGrad = ctx.createLinearGradient(220, 70, 804, 185);
  goldGrad.addColorStop(0, '#c69d4b');
  goldGrad.addColorStop(0.32, '#f2d98b');
  goldGrad.addColorStop(0.55, '#d5ac57');
  goldGrad.addColorStop(0.8, '#f5de97');
  goldGrad.addColorStop(1, '#b88d3c');

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Delicate classical lyre ornament above lettering
  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(494, 86);
  ctx.bezierCurveTo(486, 68, 492, 54, 504, 52);
  ctx.moveTo(530, 86);
  ctx.bezierCurveTo(538, 68, 532, 54, 520, 52);
  ctx.moveTo(498, 86);
  ctx.lineTo(526, 86);
  ctx.moveTo(506, 56);
  ctx.lineTo(506, 85);
  ctx.moveTo(512, 54);
  ctx.lineTo(512, 85);
  ctx.moveTo(518, 56);
  ctx.lineTo(518, 85);
  ctx.stroke();

  // Classic refined serif lettering (spaced wide like a historic Viennese grand piano)
  ctx.fillStyle = goldGrad;
  ctx.font = '500 44px "Didot", "Bodoni MT", "Cormorant Garamond", "Georgia", serif';
  const title = 'S T E I N B A C H   &   S Ö H N E';
  ctx.fillText(title, 512, 138);

  // Subtle fine sub-inscription
  ctx.font = '400 18px "Didot", "Georgia", serif';
  ctx.fillStyle = 'rgba(224, 191, 114, 0.78)';
  ctx.fillText('W I E N   ·   C O N C E R T   G R A N D', 512, 184);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createPianoMaterials(renderer: THREE.WebGLRenderer): PianoMaterialSet {
  const envMap = createStudioEnvironment(renderer);
  const ivory = createIvoryTextures();
  const ebony = createEbonyWoodTextures();
  const spruceSide = createSpruceWoodTexture(false);
  const spruceBoard = createSpruceWoodTexture(true);
  const felt = createFeltTextures();
  const bronzeBump = createBronzeHarpBump();
  const floorTex = createWalnutFloorTexture();
  const fallboardLogoTexture = createFallboardLogoTexture();

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  for (const t of [
    ivory.map,
    ivory.roughnessMap,
    ebony.map,
    ebony.bumpMap,
    ebony.roughnessMap,
    spruceSide,
    spruceBoard,
    felt.map,
    felt.bumpMap,
    bronzeBump,
    floorTex,
  ]) {
    t.anisotropy = maxAniso;
  }

  // Deep mirror-polished Steinway black polyester ebony lacquer
  const ebonyLacquer = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x050507),
    roughness: 0.055,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    reflectivity: 1.0,
    envMap,
    envMapIntensity: 1.12,
  });

  // Authentic satin-matte real ebony sharps (black keys) — catches warm studio rim highlights
  const ebonyMatteKey = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x1b1b1f),
    map: ebony.map,
    bumpMap: ebony.bumpMap,
    bumpScale: 0.00035,
    roughnessMap: ebony.roughnessMap,
    roughness: 0.36,
    metalness: 0.04,
    clearcoat: 0.22,
    clearcoatRoughness: 0.28,
    envMap,
    envMapIntensity: 1.15,
  });

  // Natural warm ivory/mineral white keytops with subtle clear polish
  const ivoryKeyTop = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xfaf6ee),
    map: ivory.map,
    roughnessMap: ivory.roughnessMap,
    roughness: 0.16,
    metalness: 0.0,
    clearcoat: 0.55,
    clearcoatRoughness: 0.12,
    envMap,
    envMapIntensity: 0.85,
  });

  // Unfinished Sitka spruce wooden key-lever body (visible between depressed keys)
  const spruceKeySide = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xdcc296),
    map: spruceSide,
    roughness: 0.72,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.45,
  });

  // Lacquered golden Sitka spruce acoustic soundboard inside the grand rim
  const spruceSoundboard = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xc5924d),
    map: spruceBoard,
    roughness: 0.32,
    metalness: 0.02,
    envMap,
    envMapIntensity: 0.75,
  });

  // Woven crimson wool keybed felt
  const crimsonFelt = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x88101c),
    map: felt.map,
    bumpMap: felt.bumpMap,
    bumpScale: 0.0012,
    roughness: 0.94,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.25,
  });

  // Compressed cream-white merino wool piano hammer felt
  const whiteHammerFelt = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xeae3d4),
    roughness: 0.9,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.35,
  });

  // Matte black-painted mahogany damper heads
  const darkDamperWood = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x161414),
    roughness: 0.52,
    metalness: 0.05,
    envMap,
    envMapIntensity: 0.65,
  });

  // Gilded sand-cast bronze cast-iron harp frame
  const bronzeHarp = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xc59d4a),
    bumpMap: bronzeBump,
    bumpScale: 0.0005,
    roughness: 0.31,
    metalness: 0.84,
    envMap,
    envMapIntensity: 1.25,
  });

  // Gleaming high-carbon steel piano wire
  const steelString = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xd7dce2),
    roughness: 0.18,
    metalness: 0.94,
    envMap,
    envMapIntensity: 1.4,
  });

  // Overstrung wound copper bass strings (authentic rich burnished copper)
  const copperString = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xa66234),
    roughness: 0.26,
    metalness: 0.9,
    envMap,
    envMapIntensity: 1.35,
  });

  // Brushed solid concert brass (pedals, hinges, lid prop, ferrules)
  const polishedBrass = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xdcb75d),
    roughness: 0.2,
    metalness: 0.94,
    envMap,
    envMapIntensity: 1.45,
  });

  // Warm varnished Viennese walnut parquet recital room floor
  const walnutFloor = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x6d4a2f),
    map: floorTex,
    roughness: 0.30,
    metalness: 0.06,
    envMap,
    envMapIntensity: 1.0,
  });

  const dispose = () => {
    envMap.dispose();
    ivory.map.dispose();
    ivory.roughnessMap.dispose();
    ebony.map.dispose();
    ebony.bumpMap.dispose();
    ebony.roughnessMap.dispose();
    spruceSide.dispose();
    spruceBoard.dispose();
    felt.map.dispose();
    felt.bumpMap.dispose();
    bronzeBump.dispose();
    floorTex.dispose();
    fallboardLogoTexture.dispose();

    ebonyLacquer.dispose();
    ebonyMatteKey.dispose();
    ivoryKeyTop.dispose();
    spruceKeySide.dispose();
    spruceSoundboard.dispose();
    crimsonFelt.dispose();
    whiteHammerFelt.dispose();
    darkDamperWood.dispose();
    bronzeHarp.dispose();
    steelString.dispose();
    copperString.dispose();
    polishedBrass.dispose();
    walnutFloor.dispose();
  };

  return {
    envMap,
    ebonyLacquer,
    ebonyMatteKey,
    ivoryKeyTop,
    spruceKeySide,
    spruceSoundboard,
    crimsonFelt,
    whiteHammerFelt,
    darkDamperWood,
    bronzeHarp,
    steelString,
    copperString,
    polishedBrass,
    walnutFloor,
    fallboardLogoTexture,
    dispose,
  };
}
