import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ArrowLeft, ArrowRight, RefreshCw, CornerUpLeft } from 'lucide-react';
import {
  getRecommendedPixelRatio,
  isSoftwareGlRenderer,
  observeElementActivity,
  prefersReducedMotion,
} from '../lib/webglSupport';

export interface ImpactCardItem {
  id: string;
  shortTitle: string;
  title: string;
  beforeTitle: string;
  beforeText: string;
  afterTitle: string;
  afterText: string;
  icon: 'phone' | 'chart' | 'clock' | 'users';
  statAfter: string;
}

const IMPACT_CARDS: ImpactCardItem[] = [
  {
    id: 'rush-hour',
    shortTitle: 'Rush Hour',
    title: 'Price enquiries during rush hour',
    beforeTitle: 'Without Sabi AI',
    beforeText:
      'Attendants call the owner repeatedly, shout across aisles, or guess prices from memory.',
    afterTitle: 'With Sabi AI',
    afterText:
      'Staff ask on WhatsApp in English or Pidgin and get your exact recorded price in seconds.',
    icon: 'phone',
    statAfter: '< 3 sec reply',
  },
  {
    id: 'cost-jumps',
    shortTitle: 'Cost Jumps',
    title: 'Supplier cost increases',
    beforeTitle: 'Without Sabi AI',
    beforeText:
      'Shelf prices stay outdated for days after restocking, quietly erasing your profit margin.',
    afterTitle: 'With Sabi AI',
    afterText:
      'Sabi AI flags items when restock costs jump and notifies staff the moment you approve.',
    icon: 'chart',
    statAfter: 'Margin guarded',
  },
  {
    id: 'expiry',
    shortTitle: 'Expiry & Loss',
    title: 'Expired, damaged, or missing stock',
    beforeTitle: 'Without Sabi AI',
    beforeText:
      'Spoilage and shelf variances go unnoticed until cash is missing at the end of the month.',
    afterTitle: 'With Sabi AI',
    afterText:
      '30-day expiry warnings, structured loss logs, and stock audits show where every Naira goes.',
    icon: 'clock',
    statAfter: '30-day alerts',
  },
  {
    id: 'staff-sync',
    shortTitle: 'Staff Sync',
    title: 'Morning price updates & privacy',
    beforeTitle: 'Without Sabi AI',
    beforeText:
      'New prices miss the afternoon shift and attendants accidentally see wholesale cost notes.',
    afterTitle: 'With Sabi AI',
    afterText:
      'Update a price once to sync every phone while keeping supplier costs owner-only.',
    icon: 'users',
    statAfter: 'Role-protected',
  },
];

const _pointer = new THREE.Vector2();

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  lineH: number,
  maxLines = 4
) {
  const words = text.split(' ');
  let line = '';
  let count = 0;
  let cy = y;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxW && line) {
      count += 1;
      if (count >= maxLines) {
        ctx.fillText(`${line.trim()}…`, x, cy);
        return;
      }
      ctx.fillText(line, x, cy);
      line = words[i];
      cy += lineH;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, cy);
}

function createRoundedShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function createVelvetTextures(baseHex: string, stitchHex: string): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const cCtx = colCanvas.getContext('2d')!;
  cCtx.fillStyle = baseHex;
  cCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    cCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.038)';
    cCtx.fillRect(x, y, 2, 2);
  }

  cCtx.strokeStyle = stitchHex;
  cCtx.lineWidth = 2;
  cCtx.globalAlpha = 0.25;
  for (let step = 64; step < size; step += 64) {
    cCtx.beginPath();
    cCtx.moveTo(step, 0);
    cCtx.lineTo(step, size);
    cCtx.stroke();
    cCtx.beginPath();
    cCtx.moveTo(0, step);
    cCtx.lineTo(size, step);
    cCtx.stroke();
  }
  cCtx.globalAlpha = 1;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#999999';
  bCtx.fillRect(0, 0, size, size);

  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      const cx = gx * 64 + 32;
      const cy = gy * 64 + 32;
      const g = bCtx.createRadialGradient(cx, cy, 4, cx, cy, 42);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(1, '#555555');
      bCtx.fillStyle = g;
      bCtx.fillRect(gx * 64, gy * 64, 64, 64);
    }
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.2, 1.2);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1.2, 1.2);

  return { map, bumpMap };
}

function createWovenRugTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  ctx.fillStyle = '#E5DEC9';
  ctx.fillRect(0, 0, size, size);

  const rings = [
    { r: 245, color: '#C2D5C2', w: 18 },
    { r: 215, color: '#D6CEB8', w: 22 },
    { r: 178, color: '#B5DF68', w: 12 },
    { r: 145, color: '#EBE4D4', w: 30 },
    { r: 95, color: '#BCD5C8', w: 16 },
    { r: 52, color: '#E2D8C0', w: 26 },
  ];

  for (const ring of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = ring.w;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawCardIllustration(
  ctx: CanvasRenderingContext2D,
  icon: ImpactCardItem['icon'],
  cx: number,
  cy: number,
  isAfter: boolean
) {
  ctx.save();
  ctx.translate(cx, cy);

  const bgGrad = ctx.createRadialGradient(-16, -20, 8, 0, 0, 70);
  if (isAfter) {
    bgGrad.addColorStop(0, '#D4F58C');
    bgGrad.addColorStop(1, '#9CCB4E');
  } else {
    bgGrad.addColorStop(0, '#F5C4B1');
    bgGrad.addColorStop(1, '#DE9479');
  }
  ctx.fillStyle = bgGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 64, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.32)';
  ctx.beginPath();
  ctx.ellipse(-20, -30, 24, 11, -0.55, 0, Math.PI * 2);
  ctx.fill();

  if (icon === 'phone') {
    roundRectPath(ctx, -21, -32, 42, 64, 10);
    ctx.fillStyle = isAfter ? '#0A2923' : '#6A2E25';
    ctx.fill();
    roundRectPath(ctx, -15, -22, 30, 44, 6);
    ctx.fillStyle = isAfter ? '#A8F0C2' : '#F4E7DB';
    ctx.fill();
    if (isAfter) {
      ctx.strokeStyle = '#0A2923';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-7, -1);
      ctx.lineTo(-2, 5);
      ctx.lineTo(9, -7);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#A84231';
      ctx.font = '800 28px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', 0, 10);
    }
  } else if (icon === 'chart') {
    roundRectPath(ctx, -32, -26, 64, 52, 11);
    ctx.fillStyle = isAfter ? '#0A2923' : '#6A2E25';
    ctx.fill();
    ctx.strokeStyle = isAfter ? '#A8F0C2' : '#F2C7B5';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (isAfter) {
      ctx.moveTo(-18, 11);
      ctx.lineTo(-4, -2);
      ctx.lineTo(7, 4);
      ctx.lineTo(20, -11);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(10, -11);
      ctx.lineTo(20, -11);
      ctx.lineTo(20, -1);
      ctx.stroke();
    } else {
      ctx.moveTo(-18, -11);
      ctx.lineTo(-5, 0);
      ctx.lineTo(5, -6);
      ctx.lineTo(18, 12);
      ctx.stroke();
    }
  } else if (icon === 'clock') {
    ctx.fillStyle = isAfter ? '#0A2923' : '#6A2E25';
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isAfter ? '#EBF7DC' : '#F4E7DB';
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isAfter ? '#0E5945' : '#AE4433';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -15);
    ctx.moveTo(0, 0);
    ctx.lineTo(isAfter ? 11 : -10, isAfter ? 6 : 8);
    ctx.stroke();
  } else {
    ctx.fillStyle = isAfter ? '#0A2923' : '#6A2E25';
    ctx.beginPath();
    ctx.arc(-13, -10, 13, 0, Math.PI * 2);
    ctx.arc(15, -6, 10, 0, Math.PI * 2);
    ctx.fill();
    roundRectPath(ctx, -32, 7, 38, 22, 11);
    ctx.fill();
    roundRectPath(ctx, 2, 9, 28, 20, 10);
    ctx.fill();
    if (isAfter) {
      ctx.fillStyle = '#A8F0C2';
      ctx.beginPath();
      ctx.arc(19, -22, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

// Calmer, matte paper tones (zero washout or blinding glare!)
function createImpactCardTexture(
  card: ImpactCardItem,
  side: 'before' | 'after',
  maxAnisotropy: number
): THREE.CanvasTexture {
  const isAfter = side === 'after';
  const W = 512;
  const H = 680;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  if (isAfter) {
    bg.addColorStop(0, '#123F36');
    bg.addColorStop(1, '#0B2B25');
  } else {
    bg.addColorStop(0, '#EFE5D6');
    bg.addColorStop(1, '#E2D4C0');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = isAfter ? 'rgba(182,226,104,0.14)' : 'rgba(214,132,102,0.18)';
  roundRectPath(ctx, 26, 26, W - 52, 240, 34);
  ctx.fill();

  // Top grommet ring
  ctx.fillStyle = isAfter ? '#B6E268' : '#A67C52';
  ctx.beginPath();
  ctx.arc(W / 2, 46, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2B3532';
  ctx.beginPath();
  ctx.arc(W / 2, 46, 6, 0, Math.PI * 2);
  ctx.fill();

  drawCardIllustration(ctx, card.icon, W / 2, 162, isAfter);

  ctx.textAlign = 'center';
  ctx.fillStyle = isAfter ? '#C6F474' : '#963A2B';
  ctx.font = '700 23px "DM Sans", system-ui, sans-serif';
  ctx.fillText(isAfter ? 'WITH SABI AI' : 'WITHOUT SABI AI', W / 2, 326);

  ctx.fillStyle = isAfter ? '#F3F7F4' : '#132420';
  ctx.font = '700 33px "Plus Jakarta Sans", system-ui, sans-serif';
  drawWrappedText(ctx, card.title, W / 2, 382, W - 78, 41, 2);

  ctx.fillStyle = isAfter ? '#D5E5DE' : '#3C4A46';
  ctx.font = '500 24px "DM Sans", system-ui, sans-serif';
  drawWrappedText(
    ctx,
    isAfter ? card.afterText : card.beforeText,
    W / 2,
    486,
    W - 84,
    33,
    4
  );

  ctx.strokeStyle = isAfter ? 'rgba(198,244,116,0.28)' : 'rgba(19,36,32,0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(46, H - 76);
  ctx.lineTo(W - 46, H - 76);
  ctx.stroke();

  ctx.fillStyle = isAfter ? '#9AEFB8' : '#7A4738';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(isAfter ? card.statAfter : 'Click to inspect', W / 2, H - 36);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function getWirePoint(u: number, out: THREE.Vector3): THREE.Vector3 {
  const x = THREE.MathUtils.lerp(-4.2, 4.2, u);
  const norm = u * 2 - 1;
  const sag = -0.32 * (1 - norm * norm);
  const y = 3.5 + sag;
  out.set(x, y, -0.15);
  return out;
}

interface CardRig {
  index: number;
  u: number;
  pegPos: THREE.Vector3;
  pegMesh: THREE.Mesh;
  pegBaseMat: THREE.MeshStandardMaterial;
  cardRoot: THREE.Group;
  hitMesh: THREE.Mesh;
  sideFace: 'before' | 'after';
  flipCurrent: number;
  flipTarget: number;
  hoverAmount: number;
  posCurrent: THREE.Vector3;
  posTarget: THREE.Vector3;
  rotXCurrent: number;
  rotXTarget: number;
  scaleCurrent: number;
  scaleTarget: number;
  swingPhase: number;
}

export function ShopImpactCarousel3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [showingFace, setShowingFace] = useState<'before' | 'after'>('before');
  const [webglFailed, setWebglFailed] = useState(false);

  const apiRef = useRef<{
    pickCard: (idx: number) => void;
    flipActive: () => void;
    hangBack: () => void;
    stepNext: () => void;
    stepPrev: () => void;
  } | null>(null);

  const activeCard = IMPACT_CARDS[selectedIndex ?? 0];

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = isSoftwareGlRenderer();
    const reduceMotion = prefersReducedMotion();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Calmer, balanced Pixar studio exposure so cards & cream tones never wash out
    renderer.toneMappingExposure = 0.9;
    renderer.setPixelRatio(getRecommendedPixelRatio(isSoftwareGl));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Manual shadow updates prevent re-rendering the shadow map 60x/s when idle
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = !isSoftwareGl;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mount.appendChild(renderer.domElement);

    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#DDE6DC');
    scene.fog = new THREE.Fog('#DDE6DC', 17, 34);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmrem.dispose();

    const width = Math.max(mount.clientWidth, 1);
    const height = Math.max(mount.clientHeight, 1);
    renderer.setSize(width, height, false);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 60);
    camera.position.set(0, 2.15, 11.1);
    camera.lookAt(0, 1.58, 0);

    // Warm, balanced softbox lighting (zero glare)
    const hemi = new THREE.HemisphereLight(0xf6f2e8, 0xa8beaf, 0.78);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffeacc, 1.38);
    keyLight.position.set(5.2, 8.8, 7.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xd2e9f5, 0.58);
    fillLight.position.set(-6.0, 3.8, 5.0);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xc6f474, 0.72);
    rimLight.position.set(0, 5.5, -6.5);
    scene.add(rimLight);

    // Materials
    const velvetChairTex = createVelvetTextures('#166253', '#0D4036');
    const chairFabricMat = new THREE.MeshPhysicalMaterial({
      map: velvetChairTex.map,
      bumpMap: velvetChairTex.bumpMap,
      bumpScale: 0.025,
      roughness: 0.82,
      metalness: 0.0,
      sheen: 0.85,
      sheenRoughness: 0.58,
      sheenColor: new THREE.Color('#6CC9AC'),
    });

    const cushionLimeMat = new THREE.MeshStandardMaterial({
      color: 0xc2e67e,
      roughness: 0.84,
      metalness: 0.0,
    });

    const pillowCoralMat = new THREE.MeshStandardMaterial({
      color: 0xdf9579,
      roughness: 0.86,
      metalness: 0.0,
    });

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4b572,
      metalness: 0.85,
      roughness: 0.28,
    });

    const pineMatteMat = new THREE.MeshStandardMaterial({
      color: 0x0b2a25,
      metalness: 0.1,
      roughness: 0.5,
    });

    const woodLightMat = new THREE.MeshStandardMaterial({
      color: 0xb98c5c,
      metalness: 0.0,
      roughness: 0.72,
    });

    const terracottaMat = new THREE.MeshStandardMaterial({
      color: 0xc97356,
      metalness: 0.0,
      roughness: 0.76,
    });

    const leafMat = new THREE.MeshPhysicalMaterial({
      color: 0x358c62,
      roughness: 0.42,
      metalness: 0.0,
      clearcoat: 0.35,
      clearcoatRoughness: 0.32,
    });

    // Retailer character materials (warm Disney/Pixar soft vinyl & cotton PBR)
    const skinMat = new THREE.MeshPhysicalMaterial({
      color: 0x9b5f3f,
      roughness: 0.62,
      metalness: 0.0,
      sheen: 0.35,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color('#E3A882'),
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: 0x201714,
      roughness: 0.86,
      metalness: 0.0,
    });
    const poloMat = new THREE.MeshPhysicalMaterial({
      color: 0x104c40,
      roughness: 0.8,
      sheen: 0.65,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color('#57B89B'),
    });
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0xe6d7be,
      roughness: 0.86,
      metalness: 0.0,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: 0x21313c,
      roughness: 0.84,
    });
    const shoeMat = new THREE.MeshStandardMaterial({
      color: 0x142622,
      roughness: 0.58,
    });
    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ee, roughness: 0.25 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x161210, roughness: 0.12 });
    const catchlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const cheekMat = new THREE.MeshStandardMaterial({
      color: 0xc97b62,
      roughness: 0.78,
      transparent: true,
      opacity: 0.55,
    });

    // Studio floor & woven rug
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(20, 40),
      new THREE.MeshStandardMaterial({ color: 0xd4dfd3, roughness: 0.94, metalness: 0.0 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.matrixAutoUpdate = false;
    floor.updateMatrix();
    scene.add(floor);

    const rugTex = createWovenRugTexture();
    const rug = new THREE.Mesh(
      new THREE.CylinderGeometry(2.85, 2.9, 0.036, 36),
      new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 })
    );
    rug.position.set(-0.2, 0.018, -0.1);
    rug.receiveShadow = true;
    rug.matrixAutoUpdate = false;
    rug.updateMatrix();
    scene.add(rug);

    // =========================================================================
    // 1. PLUSH OFFICE CHAIR (left-center beside the retailer)
    // =========================================================================
    const chairGroup = new THREE.Group();
    chairGroup.position.set(-1.75, 0.036, -0.3);
    chairGroup.rotation.y = 0.44;
    scene.add(chairGroup);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, 0.14, 20), brassMat);
    hub.position.y = 0.23;
    hub.castShadow = true;
    chairGroup.add(hub);

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const legCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.22, 0),
        new THREE.Vector3(Math.sin(a) * 0.42, 0.2, Math.cos(a) * 0.42),
        new THREE.Vector3(Math.sin(a) * 0.78, 0.11, Math.cos(a) * 0.78),
      ]);
      const leg = new THREE.Mesh(new THREE.TubeGeometry(legCurve, 12, 0.048, 10, false), brassMat);
      leg.castShadow = true;
      chairGroup.add(leg);

      const wx = Math.sin(a) * 0.78;
      const wz = Math.cos(a) * 0.78;
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.072, 16), pineMatteMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.rotation.y = a + 0.4;
      wheel.position.set(wx, 0.062, wz);
      wheel.castShadow = true;
      chairGroup.add(wheel);
    }

    const liftMesh = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.085, 0.22),
          new THREE.Vector2(0.085, 0.54),
          new THREE.Vector2(0.064, 0.56),
          new THREE.Vector2(0.064, 0.86),
          new THREE.Vector2(0.13, 0.92),
        ],
        20
      ),
      brassMat
    );
    liftMesh.castShadow = true;
    chairGroup.add(liftMesh);

    const seatGeo = new THREE.ExtrudeGeometry(createRoundedShape(1.18, 1.1, 0.32), {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.085,
      bevelSegments: 6,
    });
    seatGeo.center();
    const seatMesh = new THREE.Mesh(seatGeo, chairFabricMat);
    seatMesh.rotation.x = Math.PI / 2;
    seatMesh.position.set(0, 1.04, 0.03);
    seatMesh.castShadow = true;
    seatMesh.receiveShadow = true;
    chairGroup.add(seatMesh);

    const seatPipe = new THREE.Mesh(
      new THREE.TorusGeometry(0.6, 0.02, 10, 40),
      cushionLimeMat
    );
    seatPipe.rotation.x = Math.PI / 2;
    seatPipe.scale.set(1.02, 0.96, 1);
    seatPipe.position.set(0, 1.06, 0.03);
    chairGroup.add(seatPipe);

    const spineMesh = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.9, -0.24),
          new THREE.Vector3(0, 1.0, -0.58),
          new THREE.Vector3(0, 1.44, -0.62),
          new THREE.Vector3(0, 1.66, -0.6),
        ]),
        16,
        0.05,
        10,
        false
      ),
      brassMat
    );
    spineMesh.castShadow = true;
    chairGroup.add(spineMesh);

    const backGeo = new THREE.ExtrudeGeometry(createRoundedShape(1.1, 1.1, 0.34), {
      depth: 0.15,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 6,
    });
    backGeo.center();
    const backMesh = new THREE.Mesh(backGeo, chairFabricMat);
    backMesh.position.set(0, 1.72, -0.52);
    backMesh.rotation.x = -0.14;
    backMesh.castShadow = true;
    chairGroup.add(backMesh);

    const headrest = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.44, 8, 16), cushionLimeMat);
    headrest.rotation.z = Math.PI / 2;
    headrest.position.set(0, 2.24, -0.56);
    headrest.castShadow = true;
    chairGroup.add(headrest);

    const pillowGeo = new THREE.ExtrudeGeometry(createRoundedShape(0.62, 0.38, 0.16), {
      depth: 0.1,
      bevelEnabled: true,
      bevelThickness: 0.075,
      bevelSize: 0.075,
      bevelSegments: 5,
    });
    pillowGeo.center();
    const pillowMesh = new THREE.Mesh(pillowGeo, pillowCoralMat);
    pillowMesh.position.set(0, 1.3, -0.24);
    pillowMesh.rotation.x = -0.3;
    pillowMesh.rotation.z = 0.06;
    pillowMesh.castShadow = true;
    chairGroup.add(pillowMesh);

    // Armrests
    for (const sideSign of [-1, 1]) {
      const arm = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([
            new THREE.Vector3(sideSign * 0.52, 0.94, 0.04),
            new THREE.Vector3(sideSign * 0.68, 1.0, 0.04),
            new THREE.Vector3(sideSign * 0.7, 1.4, 0.05),
          ]),
          10,
          0.038,
          10,
          false
        ),
        brassMat
      );
      arm.castShadow = true;
      chairGroup.add(arm);

      const armPad = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.42, 8, 14), pineMatteMat);
      armPad.rotation.x = Math.PI / 2;
      armPad.position.set(sideSign * 0.7, 1.42, 0.12);
      armPad.castShadow = true;
      chairGroup.add(armPad);
    }

    // Small potted plant & wooden side stool
    const plantGroup = new THREE.Group();
    plantGroup.position.set(-3.35, 0, -0.6);
    scene.add(plantGroup);
    const pot = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0, 0),
          new THREE.Vector2(0.26, 0),
          new THREE.Vector2(0.35, 0.48),
          new THREE.Vector2(0.38, 0.54),
          new THREE.Vector2(0.32, 0.54),
        ],
        20
      ),
      terracottaMat
    );
    pot.castShadow = true;
    plantGroup.add(pot);
    for (let l = 0; l < 6; l++) {
      const a = (l / 6) * Math.PI * 2 + 0.2;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), leafMat);
      leaf.scale.set(0.6, 1.25, 0.22);
      leaf.position.set(Math.sin(a) * 0.2, 0.8 + (l % 2) * 0.12, Math.cos(a) * 0.2);
      leaf.rotation.y = a;
      leaf.rotation.x = 0.45;
      leaf.castShadow = true;
      plantGroup.add(leaf);
    }

    const stoolGroup = new THREE.Group();
    stoolGroup.position.set(3.05, 0, -0.55);
    scene.add(stoolGroup);
    const stoolTop = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.4, 0.08, 24), woodLightMat);
    stoolTop.position.y = 0.68;
    stoolTop.castShadow = true;
    stoolGroup.add(stoolTop);
    for (let s = 0; s < 3; s++) {
      const a = (s / 3) * Math.PI * 2 + 0.5;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.024, 0.72, 10), woodLightMat);
      leg.position.set(Math.sin(a) * 0.25, 0.34, Math.cos(a) * 0.25);
      leg.rotation.z = -Math.sin(a) * 0.14;
      leg.rotation.x = Math.cos(a) * 0.14;
      leg.castShadow = true;
      stoolGroup.add(leg);
    }
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.2, 18), cushionLimeMat);
    mug.position.set(0.06, 0.82, 0.05);
    mug.castShadow = true;
    stoolGroup.add(mug);

    // =========================================================================
    // 2. EXPRESSIVE 3D DISNEY/PIXAR-STYLE RETAILER CHARACTER
    // =========================================================================
    const charRoot = new THREE.Group();
    charRoot.position.set(0.35, 0.036, 0.05);
    scene.add(charRoot);

    const bodyGroup = new THREE.Group();
    charRoot.add(bodyGroup);

    // Legs & sneakers flush on rug
    for (const sideSign of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.48, 8, 14), pantsMat);
      leg.position.set(sideSign * 0.15, 0.42, 0);
      leg.castShadow = true;
      bodyGroup.add(leg);

      const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.16, 8, 12), shoeMat);
      shoe.rotation.x = Math.PI / 2;
      shoe.position.set(sideSign * 0.15, 0.09, 0.06);
      shoe.castShadow = true;
      bodyGroup.add(shoe);

      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.32), apronMat);
      sole.position.set(sideSign * 0.15, 0.02, 0.06);
      bodyGroup.add(sole);
    }

    // Torso (deep pine shop polo)
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.29, 0.5, 10, 20), poloMat);
    torso.scale.set(1.06, 1.0, 0.78);
    torso.position.set(0, 1.12, 0);
    torso.castShadow = true;
    bodyGroup.add(torso);

    // Shopkeeper Apron (warm oat front + lime pocket accent)
    const apronFront = new THREE.Mesh(
      new THREE.ExtrudeGeometry(createRoundedShape(0.46, 0.62, 0.08), {
        depth: 0.06,
        bevelEnabled: true,
        bevelSize: 0.02,
        bevelThickness: 0.02,
        bevelSegments: 3,
      }),
      apronMat
    );
    apronFront.position.set(0, 0.78, 0.18);
    apronFront.castShadow = true;
    bodyGroup.add(apronFront);

    const pocket = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.14, 0.03),
      cushionLimeMat
    );
    pocket.position.set(0, 0.96, 0.255);
    bodyGroup.add(pocket);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.16, 16), skinMat);
    neck.position.set(0, 1.56, 0);
    bodyGroup.add(neck);

    // Head Group (friendly rounded proportions)
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.84, 0.02);
    bodyGroup.add(headGroup);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.295, 24, 24), skinMat);
    head.scale.set(0.98, 1.05, 0.96);
    head.castShadow = true;
    headGroup.add(head);

    // Cute sculpted ears
    for (const sideSign of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 12), skinMat);
      ear.position.set(sideSign * 0.285, -0.01, -0.02);
      headGroup.add(ear);
    }

    // Playful curly hair crown
    const hairMain = new THREE.Mesh(new THREE.SphereGeometry(0.295, 20, 16), hairMat);
    hairMain.scale.set(1.03, 0.68, 1.04);
    hairMain.position.set(0, 0.14, -0.03);
    hairMain.castShadow = true;
    headGroup.add(hairMain);

    for (let h = 0; h < 5; h++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), hairMat);
      const angle = (h / 4 - 0.5) * 1.4;
      puff.position.set(Math.sin(angle) * 0.18, 0.26 + (h % 2) * 0.03, Math.cos(angle) * 0.12 - 0.04);
      headGroup.add(puff);
    }

    // Expressive eyes with glossy catchlight + blinking scale
    const eyeGroups: THREE.Group[] = [];
    for (const sideSign of [-1, 1]) {
      const eg = new THREE.Group();
      eg.position.set(sideSign * 0.105, 0.03, 0.255);
      headGroup.add(eg);

      const white = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 14), eyeWhiteMat);
      white.scale.set(1, 1.12, 0.6);
      eg.add(white);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 12), pupilMat);
      pupil.position.set(0, 0, 0.028);
      eg.add(pupil);

      const catchDot = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), catchlightMat);
      catchDot.position.set(0.012, 0.014, 0.055);
      eg.add(catchDot);

      eyeGroups.push(eg);

      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.075, 4, 8), hairMat);
      brow.rotation.z = Math.PI / 2 - sideSign * 0.12;
      brow.position.set(sideSign * 0.105, 0.115, 0.245);
      headGroup.add(brow);

      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), cheekMat);
      cheek.scale.set(1.2, 0.65, 0.45);
      cheek.position.set(sideSign * 0.16, -0.045, 0.22);
      headGroup.add(cheek);
    }

    // Cute rounded nose & warm smile
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), skinMat);
    nose.position.set(0, -0.02, 0.285);
    headGroup.add(nose);

    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.072, 0.014, 8, 16, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0xf9efe6, roughness: 0.4 })
    );
    smile.rotation.z = Math.PI;
    smile.position.set(0, -0.085, 0.258);
    headGroup.add(smile);

    // Articulated Left & Right Arms (shoulder pivot → sleeve → forearm → hand)
    const makeArm = (sideSign: number) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(sideSign * 0.34, 1.38, 0.02);
      bodyGroup.add(shoulder);

      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.22, 8, 12), poloMat);
      sleeve.position.set(0, -0.14, 0);
      sleeve.castShadow = true;
      shoulder.add(sleeve);

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.26, 8, 12), skinMat);
      forearm.position.set(0, -0.36, 0.04);
      forearm.rotation.x = -0.22;
      forearm.castShadow = true;
      shoulder.add(forearm);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 12), skinMat);
      hand.position.set(0, -0.52, 0.08);
      hand.castShadow = true;
      shoulder.add(hand);

      return shoulder;
    };

    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);

    // =========================================================================
    // 3. OVERHEAD ARCH POLES + HANGING LINE + FIXED PEGS
    // =========================================================================
    for (const sideSign of [-1, 1]) {
      const poleBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.28, 0.1, 20),
        pineMatteMat
      );
      poleBase.position.set(sideSign * 4.45, 0.05, -0.15);
      poleBase.castShadow = true;
      scene.add(poleBase);

      const poleMesh = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([
            new THREE.Vector3(sideSign * 4.45, 0.08, -0.15),
            new THREE.Vector3(sideSign * 4.45, 3.05, -0.15),
            new THREE.Vector3(sideSign * 4.2, 3.5, -0.15),
          ]),
          18,
          0.052,
          12,
          false
        ),
        pineMatteMat
      );
      poleMesh.castShadow = true;
      scene.add(poleMesh);

      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 14), brassMat);
      finial.position.set(sideSign * 4.2, 3.51, -0.15);
      scene.add(finial);
    }

    const wirePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      wirePts.push(getWirePoint(i / 24, new THREE.Vector3()));
    }
    const wireMesh = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePts), 48, 0.022, 10, false),
      brassMat
    );
    wireMesh.castShadow = true;
    scene.add(wireMesh);

    // =========================================================================
    // 4. HANGING CARDS (stay calmly on pegs; clicked card gets unclipped & shown!)
    // =========================================================================
    const cardW = 1.24;
    const cardH = 1.62;
    const cardFrameGeo = new THREE.ExtrudeGeometry(createRoundedShape(cardW, cardH, 0.12), {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.014,
      bevelSegments: 2,
      curveSegments: 8,
    });
    cardFrameGeo.center();

    const faceGeo = new THREE.ShapeGeometry(
      createRoundedShape(cardW - 0.05, cardH - 0.05, 0.1),
      10
    );
    const fPos = faceGeo.attributes.position;
    const fUv = new Float32Array(fPos.count * 2);
    for (let i = 0; i < fPos.count; i++) {
      fUv[i * 2] = (fPos.getX(i) + (cardW - 0.05) / 2) / (cardW - 0.05);
      fUv[i * 2 + 1] = (fPos.getY(i) + (cardH - 0.05) / 2) / (cardH - 0.05);
    }
    faceGeo.setAttribute('uv', new THREE.BufferAttribute(fUv, 2));

    const pegGeo = new THREE.BoxGeometry(0.11, 0.24, 0.09);
    const hitGeo = new THREE.BoxGeometry(cardW + 0.15, cardH + 0.22, 0.28);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const cardEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xdccfb9,
      roughness: 0.72,
      metalness: 0.0,
    });

    const cardUs = [0.16, 0.39, 0.61, 0.84];
    const disposables: THREE.Texture[] = [velvetChairTex.map, velvetChairTex.bumpMap, rugTex];
    const cardRigs: CardRig[] = [];
    const hitTargets: THREE.Object3D[] = [];

    IMPACT_CARDS.forEach((item, idx) => {
      const u = cardUs[idx];
      const pegPos = getWirePoint(u, new THREE.Vector3());

      // Clothespin peg stays clipped on the wire when card is removed!
      const pegBaseMat = new THREE.MeshStandardMaterial({
        color: idx % 2 === 0 ? 0xc09562 : 0xb5da6f,
        roughness: 0.62,
        metalness: 0.0,
      });
      const pegMesh = new THREE.Mesh(pegGeo, pegBaseMat);
      pegMesh.position.set(pegPos.x, pegPos.y - 0.03, pegPos.z + 0.01);
      pegMesh.castShadow = true;
      scene.add(pegMesh);

      const restPos = new THREE.Vector3(pegPos.x, pegPos.y - 0.16 - cardH / 2, pegPos.z);

      const cardRoot = new THREE.Group();
      cardRoot.position.copy(restPos);
      scene.add(cardRoot);

      const frame = new THREE.Mesh(cardFrameGeo, cardEdgeMat);
      frame.castShadow = true;
      frame.receiveShadow = true;
      cardRoot.add(frame);

      const beforeTex = createImpactCardTexture(item, 'before', maxAniso);
      const afterTex = createImpactCardTexture(item, 'after', maxAniso);
      disposables.push(beforeTex, afterTex);

      // Matte paper material so colors never wash out under studio lights
      const frontFace = new THREE.Mesh(
        faceGeo,
        new THREE.MeshStandardMaterial({
          map: beforeTex,
          roughness: 0.88,
          metalness: 0.0,
          envMapIntensity: 0.16,
        })
      );
      frontFace.position.z = 0.044;
      cardRoot.add(frontFace);

      const backFace = new THREE.Mesh(
        faceGeo,
        new THREE.MeshStandardMaterial({
          map: afterTex,
          roughness: 0.84,
          metalness: 0.0,
          envMapIntensity: 0.18,
        })
      );
      backFace.rotation.y = Math.PI;
      backFace.position.z = -0.044;
      cardRoot.add(backFace);

      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData.cardIndex = idx;
      hitMesh.layers.set(1);
      cardRoot.add(hitMesh);
      hitTargets.push(hitMesh);

      cardRigs.push({
        index: idx,
        u,
        pegPos,
        pegMesh,
        pegBaseMat,
        cardRoot,
        hitMesh,
        sideFace: 'before',
        flipCurrent: 0,
        flipTarget: 0,
        hoverAmount: 0,
        posCurrent: restPos.clone(),
        posTarget: restPos.clone(),
        rotXCurrent: 0,
        rotXTarget: 0,
        scaleCurrent: 1,
        scaleTarget: 1,
        swingPhase: idx * 1.3,
      });
    });

    // Freeze static scenery world matrices once so Three.js skips redundant math every frame
    const freezeSubtree = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        obj.matrixAutoUpdate = false;
        obj.updateMatrix();
      });
    };
    freezeSubtree(chairGroup);
    freezeSubtree(plantGroup);
    freezeSubtree(stoolGroup);
    wireMesh.matrixAutoUpdate = false;
    wireMesh.updateMatrix();

    // Character & Presentation State Machine
    let activeCardIdx: number | null = null;
    let hoveredIdx: number | null = null;
    let actionPhase: 'idle' | 'reaching' | 'presenting' = 'idle';
    let phaseTimer = 0;

    let charTargetX = 0.35;
    let charCurrentX = 0.35;
    let charFacingTarget = 0;
    let charFacingCurrent = 0;
    // Track how many frames need a fresh shadow map pass (avoids 60fps shadow re-renders when idle)
    let shadowUpdateBudget = isSoftwareGl ? 0 : 2;
    let lastShadowRefreshAt = 0;

    const requestShadowUpdate = (frames = 45) => {
      if (isSoftwareGl) return;
      shadowUpdateBudget = Math.max(shadowUpdateBudget, frames);
    };

    const sendCardToPeg = (rig: CardRig) => {
      rig.posTarget.set(rig.pegPos.x, rig.pegPos.y - 0.16 - cardH / 2, rig.pegPos.z);
      rig.rotXTarget = 0;
      rig.scaleTarget = 1;
      rig.sideFace = 'before';
      rig.flipTarget = 0;
    };

    const pickCard = (idx: number) => {
      if (activeCardIdx === idx && actionPhase === 'presenting') {
        const rig = cardRigs[idx];
        rig.sideFace = rig.sideFace === 'before' ? 'after' : 'before';
        rig.flipTarget = rig.sideFace === 'after' ? Math.PI : 0;
        setShowingFace(rig.sideFace);
        requestShadowUpdate(50);
        return;
      }

      if (activeCardIdx !== null && activeCardIdx !== idx) {
        sendCardToPeg(cardRigs[activeCardIdx]);
      }

      activeCardIdx = idx;
      const rig = cardRigs[idx];
      rig.sideFace = 'before';
      rig.flipTarget = 0;
      setSelectedIndex(idx);
      setShowingFace('before');

      actionPhase = 'reaching';
      phaseTimer = 0.48;
      charTargetX = THREE.MathUtils.clamp(rig.pegPos.x, -2.5, 2.5);
      charFacingTarget = (rig.pegPos.x - charTargetX) * 0.15;
      requestShadowUpdate(90);
    };

    const flipActive = () => {
      if (activeCardIdx === null) {
        pickCard(0);
        return;
      }
      const rig = cardRigs[activeCardIdx];
      rig.sideFace = rig.sideFace === 'before' ? 'after' : 'before';
      rig.flipTarget = rig.sideFace === 'after' ? Math.PI : 0;
      setShowingFace(rig.sideFace);
      requestShadowUpdate(50);
    };

    const hangBack = () => {
      if (activeCardIdx !== null) {
        sendCardToPeg(cardRigs[activeCardIdx]);
      }
      activeCardIdx = null;
      actionPhase = 'idle';
      charTargetX = 0.35;
      charFacingTarget = 0;
      setSelectedIndex(null);
      setShowingFace('before');
      requestShadowUpdate(80);
    };

    apiRef.current = {
      pickCard,
      flipActive,
      hangBack,
      stepNext: () => {
        const next = activeCardIdx === null ? 0 : (activeCardIdx + 1) % IMPACT_CARDS.length;
        pickCard(next);
      },
      stepPrev: () => {
        const prev =
          activeCardIdx === null
            ? IMPACT_CARDS.length - 1
            : (activeCardIdx - 1 + IMPACT_CARDS.length) % IMPACT_CARDS.length;
        pickCard(prev);
      },
    };

    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);

    let cachedRect: DOMRect | null = null;
    let lastRaycastTime = 0;

    const getHitIndex = (clientX: number, clientY: number): number | null => {
      const rect = cachedRect || renderer.domElement.getBoundingClientRect();
      cachedRect = rect;
      if (!rect.width || !rect.height) return null;
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_pointer, camera);
      const hits = raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0 && typeof hits[0].object.userData.cardIndex === 'number') {
        return hits[0].object.userData.cardIndex as number;
      }
      return null;
    };

    const handlePointerEnter = () => {
      cachedRect = renderer.domElement.getBoundingClientRect();
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastRaycastTime < 32) return; // throttle raycasting to ~30Hz
      lastRaycastTime = now;
      const idx = getHitIndex(e.clientX, e.clientY);
      if (idx !== hoveredIdx) {
        hoveredIdx = idx;
        renderer.domElement.style.cursor = idx !== null ? 'pointer' : 'default';
      }
    };

    const handlePointerLeave = () => {
      cachedRect = null;
      hoveredIdx = null;
      renderer.domElement.style.cursor = 'default';
    };

    const handleClick = (e: MouseEvent) => {
      cachedRect = renderer.domElement.getBoundingClientRect();
      const idx = getHitIndex(e.clientX, e.clientY);
      if (idx !== null) {
        pickCard(idx);
      }
    };

    let isActive = true;
    let contextLost = false;
    let loopRunning = false;
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 120);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed || !isActive || contextLost) {
          if (sync) gl.deleteSync(sync);
          loopRunning = false;
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    };

    const ensureLoop = () => {
      if (disposed || !isActive || contextLost || loopRunning) return;
      loopRunning = true;
      clock.getDelta();
      frameId = requestAnimationFrame(tick);
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      loopRunning = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
    };

    const handleContextRestored = () => {
      contextLost = false;
      requestShadowUpdate(2);
      ensureLoop();
    };

    renderer.domElement.addEventListener('pointerenter', handlePointerEnter, { passive: true });
    renderer.domElement.addEventListener('pointermove', handlePointerMove, { passive: true });
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);
    renderer.domElement.addEventListener('click', handleClick);
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      cachedRect = null;
      for (const entry of entries) {
        const w = Math.max(Math.round(entry.contentRect.width), 1);
        const h = Math.max(Math.round(entry.contentRect.height), 1);
        camera.aspect = w / h;
        camera.position.z = w < 640 ? 14.0 : 11.1;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        requestShadowUpdate(1);
        if (!loopRunning && isActive && !contextLost) {
          ensureLoop();
        }
      }
    });
    resizeObserver.observe(mount);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const tick = () => {
      if (disposed || !isActive || contextLost) {
        loopRunning = false;
        return;
      }

      const dt = Math.min(clock.getDelta(), 0.05);
      const t = reduceMotion ? 0 : clock.elapsedTime;

      if (actionPhase === 'reaching' && activeCardIdx !== null) {
        phaseTimer -= dt;
        const rig = cardRigs[activeCardIdx];
        rig.posTarget.set(rig.pegPos.x, rig.pegPos.y - 0.14 - cardH / 2, rig.pegPos.z + 0.35);
        if (phaseTimer <= 0) {
          actionPhase = 'presenting';
          charTargetX = -0.46;
          charFacingTarget = 0.24;
          requestShadowUpdate(70);
        }
      }

      if (actionPhase === 'presenting' && activeCardIdx !== null) {
        const rig = cardRigs[activeCardIdx];
        rig.posTarget.set(0.86, 1.66, 2.25);
        rig.rotXTarget = -0.04;
        rig.scaleTarget = 1.38;
      }

      charCurrentX = THREE.MathUtils.damp(charCurrentX, charTargetX, 5.0, dt);
      charFacingCurrent = THREE.MathUtils.damp(charFacingCurrent, charFacingTarget, 6.0, dt);
      charRoot.position.x = charCurrentX;
      bodyGroup.rotation.y = charFacingCurrent;
      bodyGroup.position.y = reduceMotion ? 0 : Math.sin(t * 2.1) * 0.025;

      const blinkWave = Math.sin(t * 0.85 + 0.4);
      const isBlinking = !reduceMotion && blinkWave > 0.985;
      for (const eg of eyeGroups) {
        eg.scale.y = THREE.MathUtils.damp(eg.scale.y, isBlinking ? 0.12 : 1.0, 22.0, dt);
      }
      headGroup.rotation.x = THREE.MathUtils.damp(
        headGroup.rotation.x,
        actionPhase === 'reaching' ? -0.35 : 0.02,
        6.0,
        dt
      );
      headGroup.rotation.z = reduceMotion ? 0 : Math.sin(t * 1.4) * 0.03;

      let targetLeftArmX = -0.15;
      let targetLeftArmZ = -0.18;
      let targetRightArmX = -0.15 + (reduceMotion ? 0 : Math.sin(t * 1.6) * 0.08);
      let targetRightArmZ = 0.2;

      if (actionPhase === 'reaching') {
        targetRightArmX = -2.35;
        targetRightArmZ = 0.16;
        targetLeftArmX = -0.35;
        targetLeftArmZ = -0.24;
      } else if (actionPhase === 'presenting') {
        targetLeftArmX = -0.68;
        targetLeftArmZ = -0.18;
        targetRightArmX = -1.18;
        targetRightArmZ = 0.44;
      } else {
        targetRightArmZ = 0.26 + (reduceMotion ? 0 : Math.sin(t * 1.8) * 0.1);
      }

      leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, targetLeftArmX, 7.0, dt);
      leftArm.rotation.z = THREE.MathUtils.damp(leftArm.rotation.z, targetLeftArmZ, 7.0, dt);
      rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, targetRightArmX, 7.0, dt);
      rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, targetRightArmZ, 7.0, dt);

      for (let i = 0; i < cardRigs.length; i++) {
        const rig = cardRigs[i];
        const isHovered = hoveredIdx === i && activeCardIdx !== i;
        const isPresented = activeCardIdx === i && actionPhase === 'presenting';

        rig.hoverAmount = THREE.MathUtils.damp(rig.hoverAmount, isHovered ? 1 : 0, 8.0, dt);

        rig.pegBaseMat.emissive.setHex(isHovered ? 0x6ea828 : 0x000000);
        rig.pegBaseMat.emissiveIntensity = rig.hoverAmount * 0.45;
        rig.pegMesh.rotation.z = rig.hoverAmount * 0.12;

        rig.posCurrent.x = THREE.MathUtils.damp(rig.posCurrent.x, rig.posTarget.x, 6.0, dt);
        rig.posCurrent.y = THREE.MathUtils.damp(rig.posCurrent.y, rig.posTarget.y, 6.0, dt);
        rig.posCurrent.z = THREE.MathUtils.damp(rig.posCurrent.z, rig.posTarget.z, 6.0, dt);

        rig.rotXCurrent = THREE.MathUtils.damp(rig.rotXCurrent, rig.rotXTarget, 6.0, dt);
        rig.flipCurrent = THREE.MathUtils.damp(rig.flipCurrent, rig.flipTarget, 6.5, dt);
        rig.scaleCurrent = THREE.MathUtils.damp(rig.scaleCurrent, rig.scaleTarget, 6.0, dt);

        rig.cardRoot.position.copy(rig.posCurrent);
        if (!isPresented) {
          rig.cardRoot.position.y += rig.hoverAmount * 0.08;
          rig.cardRoot.rotation.z = reduceMotion ? 0 : Math.sin(t * 1.1 + rig.swingPhase) * 0.025;
        } else {
          rig.cardRoot.rotation.z = reduceMotion ? 0 : Math.sin(t * 1.4) * 0.012;
        }
        rig.cardRoot.rotation.x = rig.rotXCurrent;
        rig.cardRoot.rotation.y = rig.flipCurrent;
        rig.cardRoot.scale.setScalar(rig.scaleCurrent);
      }

      // Smart shadow updates: full refresh during active motion, relaxed otherwise
      if (!isSoftwareGl) {
        const now = performance.now();
        if (shadowUpdateBudget > 0) {
          renderer.shadowMap.needsUpdate = true;
          shadowUpdateBudget -= 1;
          lastShadowRefreshAt = now;
        } else if (!reduceMotion && now - lastShadowRefreshAt > 120) {
          renderer.shadowMap.needsUpdate = true;
          lastShadowRefreshAt = now;
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const stopObserving = observeElementActivity(
      mount,
      (active) => {
        isActive = active;
        if (active) {
          ensureLoop();
        } else {
          loopRunning = false;
          cancelAnimationFrame(frameId);
          clearTimeout(frameId);
        }
      },
      { rootMargin: '180px 0px' }
    );

    // Paint first frame cleanly and begin loop when in viewport
    renderer.render(scene, camera);
    ensureLoop();

    return () => {
      disposed = true;
      loopRunning = false;
      stopObserving();
      apiRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerenter', handlePointerEnter);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      renderer.domElement.removeEventListener('click', handleClick);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          geos.add(obj.geometry);
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => mats.add(m));
          } else {
            mats.add(obj.material);
          }
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      disposables.forEach((t) => t.dispose());
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="space-y-5">
      {/* Unobstructed 3D Studio Viewport */}
      <div className="relative rounded-3xl overflow-hidden border border-pine-900/12 bg-[#DDE6DC]">
        {webglFailed ? (
          <div className="h-[420px] flex items-center justify-center p-8 text-center">
            <div className="max-w-md space-y-2">
              <p className="text-sm font-bold text-pine-900">{activeCard.title}</p>
              <p className="text-xs text-slate-600">{activeCard.afterText}</p>
            </div>
          </div>
        ) : (
          <div
            ref={mountRef}
            role="region"
            aria-label="Interactive 3D scene with a friendly shopkeeper, plush office chair, and hanging impact cards. Click any card on the line for the shopkeeper to unclip it and show it to you."
            className="w-full h-[420px] sm:h-[480px] lg:h-[540px]"
          />
        )}
      </div>

      {/* Clean Controls Strip Below the 3D Scene */}
      <div className="rounded-2xl border border-pine-900/10 bg-white p-5 sm:p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-pine-900/8">
          <div className="flex flex-wrap items-center gap-1.5">
            {IMPACT_CARDS.map((card, idx) => {
              const isSelected = selectedIndex === idx;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => apiRef.current?.pickCard(idx)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? 'bg-pine-900 text-white'
                      : 'bg-canvas-soft text-slate-700 hover:bg-lime-brand/60 hover:text-pine-900'
                  }`}
                >
                  {card.shortTitle}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => apiRef.current?.stepPrev()}
              aria-label="Inspect previous card"
              className="p-2 rounded-lg border border-pine-900/12 text-pine-900 hover:bg-canvas-soft cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => apiRef.current?.flipActive()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-lime-brand hover:bg-lime-hover text-pine-900 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {selectedIndex === null
                ? 'Pick a card'
                : showingFace === 'before'
                ? 'Show With Sabi AI'
                : 'Show Without Sabi AI'}
            </button>
            {selectedIndex !== null && (
              <button
                type="button"
                onClick={() => apiRef.current?.hangBack()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-pine-900/15 text-pine-900 hover:bg-canvas-soft transition-colors whitespace-nowrap cursor-pointer"
              >
                <CornerUpLeft className="w-3.5 h-3.5" />
                Hang back
              </button>
            )}
            <button
              type="button"
              onClick={() => apiRef.current?.stepNext()}
              aria-label="Inspect next card"
              className="p-2 rounded-lg border border-pine-900/12 text-pine-900 hover:bg-canvas-soft cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Readable Accessible Summary */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
          <div>
            <p className="text-xs font-semibold text-slate-500">
              {selectedIndex === null
                ? 'Click any hanging card above'
                : showingFace === 'after'
                ? 'Showing: With Sabi AI'
                : 'Showing: Without Sabi AI'}
            </p>
            <h3 className="mt-1 text-lg font-bold text-pine-900">{activeCard.title}</h3>
            <p className="mt-1.5 text-xs text-slate-500">
              Tap a card on the line and the shopkeeper will remove it from its peg and hold it out for you.
            </p>
          </div>

          <div className="md:border-l md:border-pine-900/10 md:pl-5">
            <p className="text-xs font-semibold text-[#963A2B]">{activeCard.beforeTitle}</p>
            <p className="mt-1 text-sm text-slate-600 leading-relaxed">{activeCard.beforeText}</p>
          </div>

          <div className="md:border-l md:border-pine-900/10 md:pl-5">
            <p className="text-xs font-semibold text-emerald-800">{activeCard.afterTitle}</p>
            <p className="mt-1 text-sm text-pine-900 font-medium leading-relaxed">
              {activeCard.afterText}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
