import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export interface PhoneScreenRow {
  label: string;
  meta: string;
  value: string;
  accent?: 'pine' | 'amber' | 'neutral';
}

export interface PhoneScreenConfig {
  headerTitle: string;
  headerSubtitle: string;
  metricLabel: string;
  metricValue: string;
  metricCaption: string;
  chatBubble?: {
    sender: string;
    text: string;
    reply: string;
  };
  rows: PhoneScreenRow[];
  quickActions?: string[];
  accentTheme?: 'hero' | 'feature';
  toastMessage?: string;
}

interface PhoneMockup3DProps {
  screen: PhoneScreenConfig;
  className?: string;
  tiltStrength?: number;
  initialYaw?: number;
  initialPitch?: number;
  floating?: boolean;
  actionPulse?: number;
  onPhoneClick?: () => void;
}

function detectSoftwareGl(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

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

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 3
): number {
  const words = text.split(' ');
  let line = '';
  let linesDrawn = 0;
  let curY = y;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      linesDrawn += 1;
      if (linesDrawn >= maxLines) {
        ctx.fillText(`${line.trim()}…`, x, curY);
        return curY + lineHeight;
      }
      ctx.fillText(line, x, curY);
      line = words[i];
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

function drawPhoneScreenCanvas(
  canvas: HTMLCanvasElement,
  config: PhoneScreenConfig,
  toastProgress = 0
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  ctx.save();
  roundRectPath(ctx, 0, 0, W, H, 68);
  ctx.clip();

  // Balanced soft-white screen surface (easy on eyes, zero glare)
  ctx.fillStyle = '#F7F9F7';
  ctx.fillRect(0, 0, W, H);

  // Clean calm forest header with gentle tonal depth
  const headerH = config.accentTheme === 'hero' ? 470 : 350;
  const grad = ctx.createLinearGradient(0, 0, 0, headerH);
  grad.addColorStop(0, '#0C2D27');
  grad.addColorStop(1, '#14493F');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, headerH);

  // Soft status bar
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = '600 23px "DM Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('9:41', 54, 62);

  // Signal bars & battery
  ctx.fillRect(W - 118, 46, 8, 16);
  ctx.fillRect(W - 106, 41, 8, 21);
  ctx.fillRect(W - 94, 36, 8, 26);
  roundRectPath(ctx, W - 78, 41, 36, 20, 5);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#B8E96A';
  roundRectPath(ctx, W - 74, 45, 24, 12, 2);
  ctx.fill();

  // Dynamic Island
  ctx.fillStyle = '#071412';
  roundRectPath(ctx, W / 2 - 80, 32, 160, 40, 20);
  ctx.fill();
  ctx.fillStyle = '#1E3531';
  ctx.beginPath();
  ctx.arc(W / 2 + 48, 52, 7.5, 0, Math.PI * 2);
  ctx.fill();

  // App Brand Row
  roundRectPath(ctx, 44, 102, 46, 46, 12);
  ctx.fillStyle = '#C6F474';
  ctx.fill();
  ctx.strokeStyle = '#07211D';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(58, 134);
  ctx.bezierCurveTo(64, 140, 79, 137, 77, 127);
  ctx.bezierCurveTo(76, 120, 57, 125, 58, 117);
  ctx.bezierCurveTo(59, 111, 71, 110, 76, 116);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(config.headerTitle, 104, 124);
  ctx.fillStyle = '#CBE2DA';
  ctx.font = '500 20px "DM Sans", system-ui, sans-serif';
  ctx.fillText(config.headerSubtitle, 104, 150);

  // Metric with calm legible contrast
  const metricTop = config.accentTheme === 'hero' ? 222 : 206;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#CFE4DD';
  ctx.font = '500 22px "DM Sans", system-ui, sans-serif';
  ctx.fillText(config.metricLabel, W / 2, metricTop);

  ctx.fillStyle = '#E8FDE1';
  ctx.font = '700 62px "JetBrains Mono", monospace';
  ctx.fillText(config.metricValue, W / 2, metricTop + 68);

  ctx.fillStyle = '#CBE2DA';
  ctx.font = '500 20px "DM Sans", system-ui, sans-serif';
  ctx.fillText(config.metricCaption, W / 2, metricTop + 102);

  // Quick Action buttons in hero mode
  if (config.accentTheme === 'hero' && config.quickActions && config.quickActions.length > 0) {
    const count = Math.min(config.quickActions.length, 3);
    const tileW = 152;
    const gap = 18;
    const startX = (W - (tileW * count + gap * (count - 1))) / 2;
    const tileY = 368;
    for (let i = 0; i < count; i++) {
      const tx = startX + i * (tileW + gap);
      roundRectPath(ctx, tx, tileY, tileW, 68, 16);
      ctx.fillStyle = i === 0 ? '#C6F474' : '#1E5B4F';
      ctx.fill();

      ctx.fillStyle = i === 0 ? '#07211D' : '#EFF7F4';
      ctx.font = '700 22px "DM Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(config.quickActions[i], tx + tileW / 2, tileY + 42);
    }
  }

  let bodyY = headerH + 30;

  // WhatsApp / Live Event Card
  if (config.chatBubble) {
    roundRectPath(ctx, 34, bodyY, W - 68, 186, 22);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#DCE5E0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1E5B4F';
    ctx.font = '700 19px "DM Sans", system-ui, sans-serif';
    ctx.fillText(config.chatBubble.sender, 58, bodyY + 34);

    ctx.fillStyle = '#162C27';
    ctx.font = '600 21px "DM Sans", system-ui, sans-serif';
    const nextY = wrapText(ctx, config.chatBubble.text, 58, bodyY + 68, W - 116, 28, 2);

    ctx.strokeStyle = '#E6ECE8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(58, nextY + 2);
    ctx.lineTo(W - 58, nextY + 2);
    ctx.stroke();

    ctx.fillStyle = '#116149';
    ctx.font = '600 20px "DM Sans", system-ui, sans-serif';
    wrapText(ctx, config.chatBubble.reply, 58, nextY + 32, W - 116, 26, 2);

    bodyY += 212;
  }

  // Section Header
  ctx.textAlign = 'left';
  ctx.fillStyle = '#142924';
  ctx.font = '700 23px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(config.accentTheme === 'hero' ? 'Live Stock & Basket' : 'Recorded Items', 38, bodyY + 14);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#1E6F5C';
  ctx.font = '600 19px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Up to date', W - 38, bodyY + 14);
  bodyY += 34;

  // Readable soft-tinted product rows
  for (let i = 0; i < config.rows.length; i++) {
    const row = config.rows[i];
    const rowH = 98;
    if (bodyY + rowH > H - 96) break;

    roundRectPath(ctx, 34, bodyY, W - 68, rowH - 12, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#DCE5E0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle =
      row.accent === 'amber'
        ? '#FDECC8'
        : row.accent === 'pine'
        ? '#D9F4A5'
        : '#E6ECE9';
    ctx.beginPath();
    ctx.arc(78, bodyY + 43, 21, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = row.accent === 'amber' ? '#8A4B08' : '#102C26';
    ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(row.label.charAt(0).toUpperCase(), 78, bodyY + 50);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#142924';
    ctx.font = '600 22px "DM Sans", system-ui, sans-serif';
    ctx.fillText(row.label, 114, bodyY + 37);

    ctx.fillStyle = '#536863';
    ctx.font = '500 19px "DM Sans", system-ui, sans-serif';
    ctx.fillText(row.meta, 114, bodyY + 65);

    ctx.textAlign = 'right';
    ctx.fillStyle =
      row.accent === 'amber'
        ? '#9A5206'
        : row.accent === 'pine'
        ? '#116149'
        : '#142924';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(row.value, W - 56, bodyY + 51);

    bodyY += rowH;
  }

  // Interactive sliding notification toast when an action is triggered on the phone
  if (toastProgress > 0.02 && config.toastMessage) {
    const ty = THREE.MathUtils.lerp(-96, 86, Math.min(1, toastProgress));
    ctx.save();
    roundRectPath(ctx, 42, ty, W - 84, 72, 20);
    ctx.fillStyle = '#C6F474';
    ctx.fill();
    ctx.strokeStyle = '#0B2D27';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#07211D';
    ctx.font = '700 20px "DM Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(config.toastMessage, W / 2, ty + 43);
    ctx.restore();
  }

  // Bottom bar
  ctx.fillStyle = '#EDF2EE';
  ctx.fillRect(0, H - 96, W, 96);
  ctx.strokeStyle = '#DCE5E0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, H - 96);
  ctx.lineTo(W, H - 96);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#4A5F59';
  ctx.font = '600 19px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Sabi AI · Private Shop Ledger', W / 2, H - 52);

  ctx.fillStyle = '#142924';
  roundRectPath(ctx, W / 2 - 86, H - 28, 172, 9, 4.5);
  ctx.fill();

  ctx.restore();
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  s.moveTo(x + radius, y);
  s.lineTo(x + width - radius, y);
  s.quadraticCurveTo(x + width, y, x + width, y + radius);
  s.lineTo(x + width, y + height - radius);
  s.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  s.lineTo(x + radius, y + height);
  s.quadraticCurveTo(x, y + height, x, y + height - radius);
  s.lineTo(x, y + radius);
  s.quadraticCurveTo(x, y, x + radius, y);
  return s;
}

export function PhoneMockup3D({
  screen,
  className = '',
  tiltStrength = 0.2,
  initialYaw = -0.1,
  initialPitch = 0.02,
  floating = true,
  actionPulse = 0,
  onPhoneClick,
}: PhoneMockup3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const screenRef = useRef(screen);
  screenRef.current = screen;

  const onPhoneClickRef = useRef(onPhoneClick);
  onPhoneClickRef.current = onPhoneClick;

  const triggerActionRef = useRef<(() => void) | null>(null);
  const canvasDrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    canvasDrawRef.current?.();
  }, [screen]);

  useEffect(() => {
    if (actionPulse > 0) {
      triggerActionRef.current?.();
    }
  }, [actionPulse]);

  useEffect(() => {
    const mount = containerRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmrem.dispose();

    const width = Math.max(mount.clientWidth, 1);
    const height = Math.max(mount.clientHeight, 1);
    renderer.setSize(width, height, false);

    // Pulled back slightly so full phone + gentle bobbing/tilting never clips any edge
    const camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 40);
    camera.position.set(0, 0, 9.35);

    // Soft balanced studio lighting strictly for metallic frame & bezels (screen uses exact unlit sRGB!)
    const hemiLight = new THREE.HemisphereLight(0xf3fff8, 0x1a3630, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7e8, 1.55);
    keyLight.position.set(3.5, 4.2, 4.8);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xc8f4dc, 0.85);
    fillLight.position.set(-4.0, 1.2, 3.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xc6f474, 1.15);
    rimLight.position.set(-2.4, 3.5, -3.8);
    scene.add(rimLight);

    const phoneGroup = new THREE.Group();
    scene.add(phoneGroup);

    const bodyW = 1.96;
    const bodyH = 4.02;
    const bodyR = 0.28;
    const bodyDepth = 0.16;

    // 1. Machined Titanium Chassis
    const chassisGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(bodyW, bodyH, bodyR), {
      depth: bodyDepth,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.028,
      bevelSegments: 5,
      curveSegments: 16,
    });
    chassisGeo.center();

    const titaniumMat = new THREE.MeshPhysicalMaterial({
      color: 0x34423e,
      metalness: 0.9,
      roughness: 0.24,
      clearcoat: 0.3,
      clearcoatRoughness: 0.28,
    });
    const chassisMesh = new THREE.Mesh(chassisGeo, titaniumMat);
    phoneGroup.add(chassisMesh);

    // 2. Slim Dark Bezel
    const bezelGeo = new THREE.ShapeGeometry(
      createRoundedRectShape(bodyW - 0.06, bodyH - 0.06, bodyR - 0.03),
      18
    );
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x070c0b,
      metalness: 0.12,
      roughness: 0.24,
    });
    const bezelMesh = new THREE.Mesh(bezelGeo, bezelMat);
    bezelMesh.position.z = bodyDepth / 2 + 0.033;
    phoneGroup.add(bezelMesh);

    // 3. True-Contrast Unlit sRGB App Screen (zero glare or blown-out whites!)
    const screenCanvas = document.createElement('canvas');
    screenCanvas.width = 600;
    screenCanvas.height = 1260;
    drawPhoneScreenCanvas(screenCanvas, screenRef.current, 0);

    const screenTexture = new THREE.CanvasTexture(screenCanvas);
    screenTexture.colorSpace = THREE.SRGBColorSpace;
    screenTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const screenW = bodyW - 0.13;
    const screenH = bodyH - 0.13;
    const screenShape = createRoundedRectShape(screenW, screenH, bodyR - 0.06);
    const screenGeo = new THREE.ShapeGeometry(screenShape, 18);

    const pos = screenGeo.attributes.position;
    const uvAttr = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvAttr[i * 2] = (pos.getX(i) + screenW / 2) / screenW;
      uvAttr[i * 2 + 1] = (pos.getY(i) + screenH / 2) / screenH;
    }
    screenGeo.setAttribute('uv', new THREE.BufferAttribute(uvAttr, 2));

    const screenMat = new THREE.MeshBasicMaterial({
      map: screenTexture,
      toneMapped: false,
    });
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.z = bodyDepth / 2 + 0.036;
    phoneGroup.add(screenMesh);

    // 4. Very subtle optical edge reflection sheen (keeps text razor crisp)
    const glassGeo = new THREE.ShapeGeometry(screenShape, 18);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.03,
      roughness: 0.06,
      metalness: 0.05,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
      depthWrite: false,
    });
    const glassMesh = new THREE.Mesh(glassGeo, glassMat);
    glassMesh.position.z = bodyDepth / 2 + 0.04;
    phoneGroup.add(glassMesh);

    // 5. Rear Back Plate & Triple Camera Island
    const backPlateGeo = new THREE.ShapeGeometry(
      createRoundedRectShape(bodyW - 0.08, bodyH - 0.08, bodyR - 0.04),
      16
    );
    const backPlateMat = new THREE.MeshStandardMaterial({
      color: 0x0e312a,
      metalness: 0.2,
      roughness: 0.56,
    });
    const backPlateMesh = new THREE.Mesh(backPlateGeo, backPlateMat);
    backPlateMesh.rotation.y = Math.PI;
    backPlateMesh.position.z = -(bodyDepth / 2 + 0.033);
    phoneGroup.add(backPlateMesh);

    const camBumpGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(0.76, 0.78, 0.15), {
      depth: 0.04,
      bevelEnabled: true,
      bevelSize: 0.015,
      bevelThickness: 0.015,
      bevelSegments: 3,
    });
    camBumpGeo.center();
    const camBumpMesh = new THREE.Mesh(camBumpGeo, titaniumMat);
    camBumpMesh.position.set(0.45, 1.4, -(bodyDepth / 2 + 0.05));
    phoneGroup.add(camBumpMesh);

    const lensRingGeo = new THREE.TorusGeometry(0.11, 0.022, 12, 24);
    const lensGlassGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.02, 20);
    const lensGlassMat = new THREE.MeshStandardMaterial({
      color: 0x091614,
      metalness: 0.9,
      roughness: 0.08,
    });
    const lensOffsets: Array<[number, number]> = [
      [0.18, 0.19],
      [0.18, -0.19],
      [-0.17, 0],
    ];
    for (const [lx, ly] of lensOffsets) {
      const ring = new THREE.Mesh(lensRingGeo, titaniumMat);
      ring.position.set(0.45 + lx, 1.4 + ly, -(bodyDepth / 2 + 0.085));
      phoneGroup.add(ring);

      const glass = new THREE.Mesh(lensGlassGeo, lensGlassMat);
      glass.rotation.x = Math.PI / 2;
      glass.position.set(0.45 + lx, 1.4 + ly, -(bodyDepth / 2 + 0.082));
      phoneGroup.add(glass);
    }

    // 6. Hardware Side Buttons
    const btnGeo = new THREE.BoxGeometry(0.032, 0.44, 0.055);
    const powerBtn = new THREE.Mesh(btnGeo, titaniumMat);
    powerBtn.position.set(bodyW / 2 + 0.035, 0.52, 0);
    phoneGroup.add(powerBtn);

    const volUpBtn = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.34, 0.055), titaniumMat);
    volUpBtn.position.set(-(bodyW / 2 + 0.035), 0.72, 0);
    phoneGroup.add(volUpBtn);

    const volDownBtn = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.34, 0.055), titaniumMat);
    volDownBtn.position.set(-(bodyW / 2 + 0.035), 0.3, 0);
    phoneGroup.add(volDownBtn);

    const actionBtn = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.18, 0.055), titaniumMat);
    actionBtn.position.set(-(bodyW / 2 + 0.035), 1.08, 0);
    phoneGroup.add(actionBtn);

    phoneGroup.rotation.y = initialYaw;
    phoneGroup.rotation.x = initialPitch;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let toastTimer = 0;
    let lastDrawnToast = -1;
    let popKick = 0;

    triggerActionRef.current = () => {
      toastTimer = 2.6;
      popKick = 0.24;
    };

    canvasDrawRef.current = () => {
      const progress = toastTimer > 0.4 ? Math.min(1, (2.6 - toastTimer) * 4.5) : Math.max(0, toastTimer * 2.5);
      drawPhoneScreenCanvas(screenCanvas, screenRef.current, progress);
      screenTexture.needsUpdate = true;
      lastDrawnToast = progress;
      renderer.render(scene, camera);
    };

    let targetYaw = initialYaw;
    let targetPitch = initialPitch;
    let currentYaw = initialYaw;
    let currentPitch = initialPitch;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = mount.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      targetYaw = initialYaw + nx * tiltStrength;
      targetPitch = initialPitch + ny * (tiltStrength * 0.6);
    };

    const handlePointerLeave = () => {
      targetYaw = initialYaw;
      targetPitch = initialPitch;
    };

    const handleClick = () => {
      triggerActionRef.current?.();
      onPhoneClickRef.current?.();
    };

    mount.addEventListener('pointermove', handlePointerMove, { passive: true });
    mount.addEventListener('pointerleave', handlePointerLeave);
    mount.addEventListener('click', handleClick);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.round(entry.contentRect.width), 1);
        const h = Math.max(Math.round(entry.contentRect.height), 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        renderer.render(scene, camera);
      }
    });
    resizeObserver.observe(mount);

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
        if (disposed) {
          if (sync) gl.deleteSync(sync);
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

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      if (toastTimer > 0) {
        toastTimer = Math.max(0, toastTimer - dt);
        const progress =
          toastTimer > 0.35
            ? Math.min(1, (2.6 - toastTimer) * 5.0)
            : Math.max(0, toastTimer / 0.35);
        if (Math.abs(progress - lastDrawnToast) > 0.02 || toastTimer === 0) {
          drawPhoneScreenCanvas(screenCanvas, screenRef.current, progress);
          screenTexture.needsUpdate = true;
          lastDrawnToast = progress;
        }
      }

      popKick = THREE.MathUtils.damp(popKick, 0, 8.0, dt);

      const gentleYaw = floating ? Math.sin(elapsed * 0.65) * 0.045 : 0;
      const gentleBob = floating ? Math.sin(elapsed * 1.1) * 0.045 : 0;

      currentYaw = THREE.MathUtils.damp(currentYaw, targetYaw + gentleYaw + popKick * 0.85, 5.5, dt);
      currentPitch = THREE.MathUtils.damp(currentPitch, targetPitch - popKick * 0.12, 5.5, dt);

      phoneGroup.rotation.y = currentYaw;
      phoneGroup.rotation.x = currentPitch;
      phoneGroup.position.y = gentleBob + popKick * 0.12;

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      canvasDrawRef.current = null;
      triggerActionRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      mount.removeEventListener('pointermove', handlePointerMove);
      mount.removeEventListener('pointerleave', handlePointerLeave);
      mount.removeEventListener('click', handleClick);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      screenTexture.dispose();
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [initialYaw, initialPitch, tiltStrength, floating]);

  if (webglFailed) {
    return (
      <div
        className={`flex items-center justify-center rounded-3xl bg-pine-900 text-white p-6 ${className}`}
      >
        <div className="text-center space-y-2">
          <p className="text-xs font-semibold text-mint-brand">{screen.headerTitle}</p>
          <p className="text-2xl font-bold font-mono tabular-nums">{screen.metricValue}</p>
          <p className="text-xs text-white/75">{screen.metricCaption}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={`Interactive 3D phone mockup displaying ${screen.headerTitle}: ${screen.metricValue} ${screen.metricCaption}`}
      className={`relative w-full h-full select-none cursor-pointer ${className}`}
    />
  );
}
