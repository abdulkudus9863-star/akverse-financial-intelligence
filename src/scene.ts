import * as THREE from "three";
import { CSS3DObject, CSS3DRenderer } from "three/examples/jsm/renderers/CSS3DRenderer.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Candle } from "./market";

export type MonitorId = "market" | "strategy" | "research";

export interface StudioHandles {
  monitors: Record<MonitorId, HTMLElement>;
  setSection(index: number): void;
  reset(): void;
  setCandles(candles: Candle[]): void;
  destroy(): void;
}

interface Keyframe {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

const ZONES: Keyframe[] = [
  { pos: new THREE.Vector3(0, 1.68, 4.9), target: new THREE.Vector3(0, 1.28, -1.2) }, // home
  { pos: new THREE.Vector3(28, 1.8, 6.2), target: new THREE.Vector3(28, 1.44, -2.6) }, // journey
  { pos: new THREE.Vector3(-31.3, 1.8, 3.4), target: new THREE.Vector3(-27.8, 1.5, -2.4) }, // strategy
  { pos: new THREE.Vector3(0, 1.86, -31.4), target: new THREE.Vector3(0, 1.5, -36.2) }, // indicators
  { pos: new THREE.Vector3(31.7, 1.78, -31.2), target: new THREE.Vector3(27.6, 1.45, -36) }, // market
  { pos: new THREE.Vector3(4.4, 1.95, -67.2), target: new THREE.Vector3(0, 1.5, -72) }, // performance
  { pos: new THREE.Vector3(-24.6, 1.72, -31), target: new THREE.Vector3(-27.8, 1.42, -36) }, // journal
  { pos: new THREE.Vector3(0, 2.2, -101), target: new THREE.Vector3(0, 1.6, -107) }, // global
  { pos: new THREE.Vector3(28.4, 1.8, -67.1), target: new THREE.Vector3(27.8, 1.55, -72) }, // about
];

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (ctx) draw(ctx);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function labelTex(title: string, sub: string, accent = "#00e676", w = 1024, h = 512): THREE.CanvasTexture {
  return canvasTexture(w, h, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#0c1210");
    g.addColorStop(1, "#050807");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(191,197,202,0.16)";
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = accent;
    ctx.fillRect(48, 60, 70, 4);
    ctx.fillStyle = "#ffffff";
    ctx.font = "600 62px 'Space Grotesk', system-ui, sans-serif";
    ctx.fillText(title, 48, h / 2 + 10);
    ctx.fillStyle = "#8a9297";
    ctx.font = "400 24px 'JetBrains Mono', monospace";
    ctx.fillText(sub, 48, h / 2 + 62);
  });
}

function addGlowTexture(): THREE.Texture {
  return canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(0,230,118,0.55)");
    g.addColorStop(0.45, "rgba(0,230,118,0.12)");
    g.addColorStop(1, "rgba(0,230,118,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
}

function glowPlane(size: number, tex: THREE.Texture): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  return m;
}

function chairMat(color: number, roughness: number, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function chairBall(r: number, material: THREE.Material, seg = 18): THREE.Mesh {
  return new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(10, Math.round(seg * 0.7))), material);
}

export function createChair(): THREE.Group {
  const g = new THREE.Group();
  const leather = chairMat(0x060708, 0.6, 0.1);
  const leatherSoft = chairMat(0x0a0c0d, 0.68, 0.08);
  const frame = chairMat(0x121416, 0.55, 0.2);
  const accent = new THREE.MeshStandardMaterial({
    color: 0x0a2a1c,
    emissive: 0x00e676,
    emissiveIntensity: 0.16,
    roughness: 0.6,
  });

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.11, 0.52), leather);
  seat.position.set(0, 0.465, 0.02);
  g.add(seat);
  [-1, 1].forEach((s) => {
    const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.5), leatherSoft);
    bolster.position.set(s * 0.275, 0.475, 0.02);
    g.add(bolster);
  });

  const back = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.9, 0.13), leather);
  back.position.set(0, 0.95, -0.24);
  back.rotation.x = -0.1;
  g.add(back);
  [-1, 1].forEach((s) => {
    const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.86, 0.15), leatherSoft);
    bolster.position.set(s * 0.255, 0.95, -0.22);
    bolster.rotation.x = -0.1;
    g.add(bolster);
    const pipe = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.8, 0.008), accent);
    pipe.position.set(s * 0.243, 0.95, -0.165);
    pipe.rotation.x = -0.1;
    g.add(pipe);
  });

  const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.12), leatherSoft);
  headrest.position.set(0, 1.44, -0.31);
  headrest.rotation.x = -0.12;
  g.add(headrest);

  [-1, 1].forEach((s) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.045, 0.34), leatherSoft);
    arm.position.set(s * 0.3, 0.68, 0.02);
    g.add(arm);
    const support = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.05), frame);
    support.position.set(s * 0.3, 0.575, 0.12);
    g.add(support);
  });

  const gas = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.3, 18), frame);
  gas.position.set(0, 0.3, 0.02);
  g.add(gas);

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.035, 0.3), frame);
    arm.position.set(Math.sin(a) * 0.14, 0.075, Math.cos(a) * 0.14 + 0.02);
    arm.rotation.y = a;
    g.add(arm);
    const caster = chairBall(0.03, chairMat(0x0d0f10, 0.6, 0.2), 12);
    caster.position.set(Math.sin(a) * 0.28, 0.03, Math.cos(a) * 0.28 + 0.02);
    g.add(caster);
  }

  return g;
}

export function createStudio(host: HTMLElement, opts: { onMonitorClick: (id: MonitorId) => void; onZoneClick?: (id: string) => void }): StudioHandles {
  const isMobile = window.matchMedia("(max-width: 820px)").matches;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------------------------------------------------------- */
  /* renderer, scene, camera                                          */
  /* ---------------------------------------------------------------- */

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.35 : 1.9));
  renderer.setSize(host.clientWidth, host.clientHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !isMobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.position = "absolute";
  renderer.domElement.style.inset = "0";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const clickables: THREE.Object3D[] = [];
  scene.background = new THREE.Color(0x040505);
  scene.fog = new THREE.FogExp2(0x040505, 0.026);

  const camera = new THREE.PerspectiveCamera(42, host.clientWidth / host.clientHeight, 0.1, 160);
  camera.position.set(0, 2.1, 7.4);

  const css3d = new CSS3DRenderer();
  css3d.setSize(host.clientWidth, host.clientHeight);
  css3d.domElement.style.position = "absolute";
  css3d.domElement.style.inset = "0";
  css3d.domElement.style.pointerEvents = "none";
  css3d.domElement.id = "css3d";
  host.appendChild(css3d.domElement);

  // environment map for believable metal and glass
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  scene.environmentIntensity = 0.45;
  (envScene as unknown as { dispose?: () => void }).dispose?.();
  pmrem.dispose();

  /* ---------------------------------------------------------------- */
  /* lighting                                                         */
  /* ---------------------------------------------------------------- */

  const hemi = new THREE.HemisphereLight(0x2b3a34, 0x050505, 0.34);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xbcd8e8, 1.1);
  key.position.set(1.6, 4.4, -5.5);
  key.castShadow = !isMobile;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 16;
  key.shadow.camera.left = -5;
  key.shadow.camera.right = 5;
  key.shadow.camera.top = 5;
  key.shadow.camera.bottom = -3;
  key.shadow.bias = -0.0006;
  scene.add(key);

  const deskLight = new THREE.PointLight(0x00e676, 1.6, 2.3, 2);
  deskLight.position.set(0, 0.72, -0.9);
  scene.add(deskLight);

  const lamp = new THREE.SpotLight(0xffd9a8, 9, 5, Math.PI / 5, 0.45, 1.6);
  lamp.position.set(-1.7, 1.72, -0.9);
  lamp.target.position.set(-0.6, 0.82, -1.1);
  scene.add(lamp, lamp.target);

  const screensGlow = new THREE.PointLight(0x8fffd0, 2.2, 3.2, 2);
  screensGlow.position.set(0, 1.35, -1.1);
  scene.add(screensGlow);

  // green bounce back off the desk surface
  const bounceLight = new THREE.PointLight(0x00e676, 0.8, 3.1, 2);
  bounceLight.position.set(0, 0.34, -1.05);
  scene.add(bounceLight);

  const zoneLight = new THREE.PointLight(0x9fd8c4, 3.4, 15, 2);
  zoneLight.position.set(28, 3, -1);
  scene.add(zoneLight);

  /* ---------------------------------------------------------------- */
  /* shared materials                                                 */
  /* ---------------------------------------------------------------- */

  const matteBlack = new THREE.MeshStandardMaterial({ color: 0x0c0e10, roughness: 0.82, metalness: 0.18 });
  const brushed = new THREE.MeshStandardMaterial({ color: 0x565c60, roughness: 0.45, metalness: 0.85 });
  const deskMat = new THREE.MeshStandardMaterial({ color: 0x0b0e10, roughness: 0.56, metalness: 0.22 });
  const screenTex = canvasTexture(1024, 640, (ctx) => {
    ctx.fillStyle = "#040807";
    ctx.fillRect(0, 0, 1024, 640);
    ctx.strokeStyle = "rgba(0,230,118,0.16)";
    for (let i = 1; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(0, (640 / 8) * i);
      ctx.lineTo(1024, (640 / 8) * i);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(0,230,118,0.85)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 60; i++) {
      const x = 40 + i * 16;
      const y = 340 - Math.sin(i * 0.22) * 90 - i * 1.4;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = "rgba(0,230,118,0.6)";
    ctx.font = "500 18px 'JetBrains Mono', monospace";
    ctx.fillText("AKVERSE TERMINAL", 40, 48);
    ctx.fillStyle = "rgba(191,197,202,0.35)";
    ctx.fillText("BTCUSDT · 1H", 40, 76);
  });
  const screenOff = new THREE.MeshBasicMaterial({ map: screenTex });
  const glowTex = addGlowTexture();

  /* ---------------------------------------------------------------- */
  /* the room                                                         */
  /* ---------------------------------------------------------------- */

  const room = new THREE.Group();
  scene.add(room);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 24),
    new THREE.MeshStandardMaterial({ color: 0x050708, roughness: 0.46, metalness: 0.32 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -2);
  floor.receiveShadow = true;
  room.add(floor);

  // dark back wall with a panoramic window band
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x0b0d0e, roughness: 0.95, metalness: 0.05 });
  const backWallTop = new THREE.Mesh(new THREE.BoxGeometry(15, 1.1, 0.2), wallMat);
  backWallTop.position.set(0, 4.05, -6.2);
  const backWallBottom = new THREE.Mesh(new THREE.BoxGeometry(15, 1.7, 0.2), wallMat);
  backWallBottom.position.set(0, 0.85, -6.2);
  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.6, 12), wallMat);
  sideL.position.set(-7.4, 2.3, -0.6);
  const sideR = sideL.clone();
  sideR.position.x = 7.4;
  room.add(backWallTop, backWallBottom, sideL, sideR);

  const skyline = canvasTexture(2048, 768, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 768);
    sky.addColorStop(0, "#03060a");
    sky.addColorStop(0.55, "#071018");
    sky.addColorStop(1, "#0b151a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 2048, 768);
    // horizon haze
    const haze = ctx.createLinearGradient(0, 420, 0, 768);
    haze.addColorStop(0, "rgba(60,120,140,0)");
    haze.addColorStop(1, "rgba(40,90,105,0.35)");
    ctx.fillStyle = haze;
    ctx.fillRect(0, 420, 2048, 348);
    let x = 0;
    let seed = 42;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    while (x < 2048) {
      const w = 30 + rnd() * 90;
      const h = 100 + rnd() * 430;
      const y = 700 - h;
      ctx.fillStyle = `rgba(${8 + rnd() * 10},${12 + rnd() * 12},${16 + rnd() * 14},1)`;
      ctx.fillRect(x, y, w, h);
      // windows
      for (let wy = y + 14; wy < 690; wy += 16) {
        for (let wx = x + 7; wx < x + w - 7; wx += 12) {
          if (rnd() > 0.72) {
            const warm = rnd() > 0.55;
            ctx.fillStyle = warm ? "rgba(255,206,140,0.55)" : "rgba(150,220,235,0.42)";
            ctx.fillRect(wx, wy, 4, 6);
          }
        }
      }
      x += w + 6 + rnd() * 18;
    }
    // near towers
    ctx.fillStyle = "#05090c";
    ctx.fillRect(1180, 260, 170, 460);
    ctx.fillRect(240, 340, 120, 380);
    for (let wy = 280; wy < 700; wy += 22) {
      for (let wx = 1200; wx < 1330; wx += 18) {
        if (rnd() > 0.6) {
          ctx.fillStyle = "rgba(0,230,118,0.18)";
          ctx.fillRect(wx, wy, 6, 8);
        }
      }
    }
  });

  const windowPane = new THREE.Mesh(
    new THREE.PlaneGeometry(13.4, 2.4),
    new THREE.MeshBasicMaterial({ map: skyline }),
  );
  windowPane.position.set(0, 2.75, -6.08);
  room.add(windowPane);

  // window mullions
  for (let i = -3; i <= 3; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.44, 0.06), matteBlack);
    bar.position.set(i * 1.9, 2.75, -6.0);
    room.add(bar);
  }
  const sill = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.08, 0.24), brushed);
  sill.position.set(0, 1.53, -6.0);
  room.add(sill);

  // soft window light spill on the floor
  const spill = glowPlane(3, glowTex);
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(0, 0.012, -4.2);
  spill.scale.set(1.2, 1, 1);
  room.add(spill);

  /* ---------------------------------------------------------------- */
  /* desk                                                             */
  /* ---------------------------------------------------------------- */

  const desk = new THREE.Group();
  scene.add(desk);

  const top = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.065, 1.2), deskMat);
  top.position.set(0, 0.79, -1.2);
  top.castShadow = true;
  top.receiveShadow = true;
  desk.add(top);

  const topEdge = new THREE.Mesh(new THREE.BoxGeometry(3.87, 0.012, 1.22), brushed);
  topEdge.position.set(0, 0.755, -1.2);
  desk.add(topEdge);

  const legGeo = new THREE.BoxGeometry(0.07, 0.76, 0.07);
  [
    [-1.72, -0.75],
    [1.72, -0.75],
    [-1.72, -1.62],
    [1.72, -1.62],
  ].forEach(([x, z]) => {
    const leg = new THREE.Mesh(legGeo, brushed);
    leg.position.set(x, 0.38, z);
    leg.castShadow = true;
    desk.add(leg);
  });

  const underGlow = new THREE.Mesh(
    new THREE.BoxGeometry(3.5, 0.012, 0.02),
    new THREE.MeshBasicMaterial({ color: 0x00e676 }),
  );
  underGlow.position.set(0, 0.745, -0.62);
  desk.add(underGlow);

  /* ---------------------------------------------------------------- */
  /* monitors (HTML surfaces)                                         */
  /* ---------------------------------------------------------------- */

  const monitors = {} as Record<MonitorId, HTMLElement>;
  const monitorGroup = new THREE.Group();
  scene.add(monitorGroup);

  const screens: { id: MonitorId; pos: [number, number, number]; rotY: number; w: number; h: number }[] = [
    { id: "market", pos: [-1.29, 1.37, -1.5], rotY: 0.3, w: 1.22, h: 0.76 },
    { id: "strategy", pos: [0, 1.45, -1.72], rotY: 0, w: 1.4, h: 0.86 },
    { id: "research", pos: [1.29, 1.37, -1.5], rotY: -0.3, w: 1.22, h: 0.76 },
  ];

  screens.forEach((s) => {
    const g = new THREE.Group();
    g.position.set(...s.pos);
    g.rotation.y = s.rotY;

    const bezel = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.05, s.h + 0.05, 0.035), matteBlack);
    bezel.castShadow = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.94, s.h * 0.9, 0.05), matteBlack);
    back.position.z = -0.05;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), screenOff);
    screen.position.z = 0.019;
    screen.userData.action = `monitor:${s.id}`;
    clickables.push(screen);
    g.add(bezel, back, screen);

    // the stand must reach the desk surface, not float under the screen
    const deskTop = 0.8225;
    const localDesk = deskTop - s.pos[1];
    const bottom = -s.h / 2;
    const neckH = Math.max(0.06, localDesk - bottom);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.09, neckH, 0.05), brushed);
    neck.position.set(0, (bottom + localDesk) / 2, -0.04);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.014, 32), brushed);
    base.position.set(0, localDesk + 0.008, -0.04);
    g.add(neck, base);

    // screen glow behind the panel
    const glow = glowPlane(1.5, glowTex);
    glow.position.set(0, 0, -0.08);
    glow.scale.set(1.2, 0.9, 1);
    g.add(glow);

    const el = document.createElement("div");
    el.className = "monitor-ui";
    el.dataset.monitor = s.id;
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    el.setAttribute("aria-label", `${s.id} monitor — open workspace`);
    const obj = new CSS3DObject(el);
    obj.scale.setScalar(s.w / 1280);
    obj.position.z = 0.021;
    g.add(obj);

    el.addEventListener("click", (ev) => {
      ev.stopPropagation();
      opts.onMonitorClick(s.id);
    });
    el.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        opts.onMonitorClick(s.id);
      }
    });

    monitors[s.id] = el;
    monitorGroup.add(g);
  });

  /* ---------------------------------------------------------------- */
  /* desk props                                                       */
  /* ---------------------------------------------------------------- */

  // keyboard
  const kb = new THREE.Group();
  kb.position.set(0, 0.828, -0.72);
  const kbBase = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.018, 0.25), new THREE.MeshStandardMaterial({ color: 0x0c0f10, roughness: 0.78, metalness: 0.15 }));
  kbBase.castShadow = true;
  kb.add(kbBase);
  const keyGeo = new THREE.BoxGeometry(0.028, 0.012, 0.026);
  const keyMat = new THREE.MeshStandardMaterial({ color: 0x1b1f21, roughness: 0.85 });
  const keyGlow = new THREE.MeshStandardMaterial({ color: 0x0f3a28, emissive: 0x00e676, emissiveIntensity: 0.35, roughness: 0.6 });
  const keys = new THREE.InstancedMesh(keyGeo, keyMat, 14 * 5);
  const m4 = new THREE.Matrix4();
  let k = 0;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 14; c++) {
      m4.setPosition(-0.35 + c * 0.052, 0.016, -0.09 + r * 0.046);
      keys.setMatrixAt(k++, m4);
    }
  }
  keys.position.set(0, 0.0, 0);
  kb.add(keys);
  const spaceBar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.013, 0.026), keyGlow);
  spaceBar.position.set(0, 0.017, 0.045);
  kb.add(spaceBar);
  desk.add(kb);

  // mouse
  const mouse = new THREE.Group();
  mouse.position.set(0.6, 0.84, -0.68);
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 24, 16, 0, Math.PI * 2, 0, Math.PI / 1.75),
    new THREE.MeshStandardMaterial({ color: 0x15181a, roughness: 0.4, metalness: 0.5 }),
  );
  shell.scale.set(0.72, 0.5, 1.2);
  shell.rotation.x = Math.PI / 2;
  shell.castShadow = true;
  const mouseGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.005), new THREE.MeshBasicMaterial({ color: 0x00e676 }));
  mouseGlow.position.set(0, 0.02, 0.02);
  mouse.add(shell, mouseGlow);
  desk.add(mouse);

  // notebook and pen
  const book = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.018, 0.32), new THREE.MeshStandardMaterial({ color: 0x101314, roughness: 0.95 }));
  book.position.set(-0.78, 0.832, -0.72);
  book.rotation.y = 0.16;
  book.castShadow = true;
  desk.add(book);
  const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.15, 8), brushed);
  pen.rotation.z = Math.PI / 2;
  pen.rotation.y = 0.3;
  pen.position.set(-0.66, 0.848, -0.6);
  desk.add(pen);

  // mug
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.09, 20), new THREE.MeshStandardMaterial({ color: 0x101416, roughness: 0.85, metalness: 0.1 }));
  mug.position.set(1.12, 0.868, -0.7);
  mug.castShadow = true;
  desk.add(mug);

  // monitor light bar
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.02, 0.02), new THREE.MeshBasicMaterial({ color: 0xd8f5e8 }));
  bar.position.set(0, 1.93, -1.66);
  desk.add(bar);

  // desk lamp
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.02, 24), matteBlack);
  lampBase.position.set(-1.7, 0.812, -0.95);
  const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.82, 10), brushed);
  lampArm.position.set(-1.7, 1.2, -0.95);
  lampArm.rotation.z = 0.2;
  const lampHead = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.16, 20, 1, true), matteBlack);
  lampHead.position.set(-1.62, 1.6, -0.95);
  lampHead.rotation.x = Math.PI * 0.82;
  lampHead.rotation.z = -0.2;
  const lampBulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe2b8 }));
  lampBulb.position.set(-1.62, 1.54, -0.95);
  desk.add(lampBase, lampArm, lampHead, lampBulb);

  /* ---------------------------------------------------------------- */
  /* computer tower                                                   */
  /* ---------------------------------------------------------------- */

  const tower = new THREE.Group();
  tower.position.set(1.62, 0.0, -1.18);
  const caseMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.6, 0.52),
    new THREE.MeshStandardMaterial({ color: 0x080a0b, roughness: 0.62, metalness: 0.28 }),
  );
  caseMesh.position.y = 0.31;
  caseMesh.castShadow = true;
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(0.005, 0.5, 0.44),
    new THREE.MeshPhysicalMaterial({ color: 0x0b1412, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, transmission: 0.4 }),
  );
  glass.position.set(-0.132, 0.31, 0);
  const towerGlow = new THREE.PointLight(0x00e676, 0.4, 0.8, 2);
  towerGlow.position.set(0.1, 0.28, 0.18);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.44, 0.012), new THREE.MeshBasicMaterial({ color: 0x00e676 }));
  strip.position.set(0.131, 0.31, -0.16);
  const fan = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.008, 10, 28), new THREE.MeshBasicMaterial({ color: 0x1f6b4f }));
  fan.rotation.y = Math.PI / 2;
  fan.position.set(0.134, 0.38, 0.08);
  tower.add(caseMesh, glass, strip, fan, towerGlow);
  scene.add(tower);

  /* ---------------------------------------------------------------- */
  /* trading chair                                                    */
  /* ---------------------------------------------------------------- */

  const chair = createChair();
  chair.position.set(2.35, 0, -0.9);
  chair.rotation.y = -0.9;
  scene.add(chair);

  /* ---------------------------------------------------------------- */
  /* atmosphere                                                       */
  /* ---------------------------------------------------------------- */

  const dustGeo = new THREE.BufferGeometry();
  const dustCount = isMobile ? 180 : 460;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 9;
    dustPos[i * 3 + 1] = Math.random() * 3.6;
    dustPos[i * 3 + 2] = -6 + Math.random() * 9;
  }
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({ color: 0x9fd8c4, size: 0.012, transparent: true, opacity: 0.35, depthWrite: false, sizeAttenuation: true }),
  );
  scene.add(dust);

  // cheap contact shadow under the workstation: grounds the desk without a
  // second shadow map, which phones cannot afford.
  const contactTex = canvasTexture(256, 256, (ctx) => {
    const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
    g.addColorStop(0, "rgba(0,0,0,0.7)");
    g.addColorStop(0.55, "rgba(0,0,0,0.3)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 3.6),
    new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(0, 0.0035, -1.3);
  scene.add(contact);

  /* ---------------------------------------------------------------- */
  /* other zones                                                      */
  /* ---------------------------------------------------------------- */

  function floorPatch(x: number, z: number, w = 12, d = 14, color = 0x080a0b): void {
    const f = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.28 }),
    );
    f.rotation.x = -Math.PI / 2;
    f.position.set(x, 0.001, z);
    scene.add(f);
  }

  function wall(x: number, z: number, w: number, rotY = 0, h = 3.4): void {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x0a0c0d, roughness: 0.9, metalness: 0.1 }),
    );
    m.position.set(x, h / 2, z);
    m.rotation.y = rotY;
    scene.add(m);
  }

  /* ---- journey corridor ---- */
  const journey = new THREE.Group();
  journey.position.set(28, 0, -3);
  scene.add(journey);
  floorPatch(28, -3, 7, 18, 0x070909);
  wall(24.4, -3, 18, Math.PI / 2, 3.2);
  wall(31.6, -3, 18, Math.PI / 2, 3.2);

  for (let i = 0; i < 5; i++) {
    const z = 4.2 - i * 2.1;
    const arch = new THREE.Group();
    arch.position.set(28, 0, z);
    const sideGeo = new THREE.BoxGeometry(0.1, 2.5, 0.12);
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x0e1112, roughness: 0.5, metalness: 0.6 });
    const l = new THREE.Mesh(sideGeo, sideMat);
    l.position.set(-1.5, 1.25, 0);
    const r = new THREE.Mesh(sideGeo, sideMat);
    r.position.set(1.5, 1.25, 0);
    const capTop = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.08, 0.12), sideMat);
    capTop.position.set(0, 2.54, 0);
    const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.3, 0.02), new THREE.MeshBasicMaterial({ color: 0x00e676 }));
    stripL.position.set(-1.42, 1.2, 0.07);
    const stripR = stripL.clone();
    stripR.position.x = 1.42;
    arch.add(l, r, capTop, stripL, stripR);

    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 1.05),
      new THREE.MeshBasicMaterial({ map: labelTex(`STAGE 0${i + 1}`, ["BEGINNING", "TECHNICAL", "ENGINEERING", "RESEARCH", "CONTINUOUS"][i]) }),
    );
    panel.position.set(0, 1.55, -0.02);
    panel.userData.action = `journey:${i}`;
    arch.add(panel);
    clickables.push(panel);
    journey.add(arch);
  }
  const corridorGlow = new THREE.PointLight(0x00e676, 1.1, 9, 2);
  corridorGlow.position.set(28, 2.1, 1.5);
  scene.add(corridorGlow);

  /* ---- strategy lab ---- */
  floorPatch(-28, -2, 12, 14, 0x070909);
  wall(-28, -9, 12);
  const labGlow = new THREE.PointLight(0x6fe3b4, 2.4, 12, 2);
  labGlow.position.set(-28, 2.2, -2);
  scene.add(labGlow);

  const codePanel = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 2.3),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(1200, 760, (ctx) => {
        ctx.fillStyle = "#060909";
        ctx.fillRect(0, 0, 1200, 760);
        ctx.strokeStyle = "rgba(191,197,202,0.15)";
        ctx.strokeRect(4, 4, 1192, 752);
        ctx.fillStyle = "#00e676";
        ctx.font = "500 22px 'JetBrains Mono', monospace";
        ctx.fillText("AK QUANT EDGE V2.2  ·  PINE v5", 40, 54);
        ctx.fillStyle = "rgba(0,230,118,0.25)";
        ctx.fillRect(40, 70, 1120, 2);
        const lines = [
          ["fastEma  = ta.ema(close, 21)", "#bfc5ca"],
          ["slowEma  = ta.ema(close, 55)", "#bfc5ca"],
          ["trendEma = ta.ema(close, 200)", "#bfc5ca"],
          ["atr      = ta.atr(14)", "#8ed4ff"],
          ["bullRegime = close > trendEma", "#a5d6a7"],
          ["longTrigger = ta.crossover(fastEma, slowEma)", "#00e676"],
          ["stop = avg - atr * 2.0", "#ffb74d"],
          ["target = avg + atr * 2.0 * 2.5", "#ffb74d"],
          ["strategy.entry('LONG', strategy.long)", "#bfc5ca"],
          ["strategy.exit('EXIT', stop, target)", "#bfc5ca"],
          ["// awaiting independent validation", "#5d6a63"],
        ];
        lines.forEach(([t, c], i) => {
          ctx.fillStyle = "#3a4340";
          ctx.font = "400 19px 'JetBrains Mono', monospace";
          ctx.fillText(String(i + 1).padStart(2, "0"), 34, 118 + i * 50);
          ctx.fillStyle = c;
          ctx.font = "400 21px 'JetBrains Mono', monospace";
          ctx.fillText(t, 86, 118 + i * 50);
        });
      }),
    }),
  );
  codePanel.position.set(-28, 1.7, -6.4);
  scene.add(codePanel);

  const labFrames = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 0.62),
      new THREE.MeshBasicMaterial({ map: labelTex(["ENTRY LOGIC", "RISK MODEL", "EXIT MODULE"][i], ["EMA CROSS + BIAS", "ATR SCALE", "2.5R TARGET"][i], "#8ed4ff", 900, 330) }),
    );
    p.position.set(-29.6 + i * 1.75, 0.95, -4.4);
    p.rotation.x = -0.1;
    labFrames.add(p);
  }
  scene.add(labFrames);

  /* ---- indicator lab ---- */
  floorPatch(0, -36, 12, 14, 0x070909);
  wall(0, -43, 12);
  const indGlow = new THREE.PointLight(0x8ed4ff, 2.6, 12, 2);
  indGlow.position.set(0, 2.4, -36);
  scene.add(indGlow);

  const indGroup = new THREE.Group();
  indGroup.position.set(0, 0, -37.6);
  const indCandles = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.16, 1, 0.16),
    new THREE.MeshStandardMaterial({ color: 0x00e676, roughness: 0.35, metalness: 0.4, emissive: 0x00381f, emissiveIntensity: 0.6 }),
    48,
  );
  const indWickGeo = new THREE.BoxGeometry(0.025, 1, 0.025);
  const indWicks = new THREE.InstancedMesh(indWickGeo, new THREE.MeshBasicMaterial({ color: 0x2f6b52 }), 48);
  const dummy = new THREE.Object3D();
  const heights: number[] = [];
  for (let i = 0; i < 48; i++) {
    const h = 0.5 + Math.abs(Math.sin(i * 0.55) * 0.9) + Math.sin(i * 0.21) * 0.35;
    heights.push(h);
    dummy.position.set(-3.4 + i * 0.144, h / 2, 0);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    indCandles.setMatrixAt(i, dummy.matrix);
    const ww = h + 0.5;
    dummy.position.set(-3.4 + i * 0.144, ww / 2, 0);
    dummy.scale.set(1, ww, 1);
    dummy.updateMatrix();
    indWicks.setMatrixAt(i, dummy.matrix);
    indCandles.setColorAt(i, new THREE.Color(i % 4 === 0 ? 0xff5c5c : 0x00e676));
  }
  indGroup.add(indCandles, indWicks);

  const ribbonPts: THREE.Vector3[] = [];
  for (let i = 0; i < 48; i++) ribbonPts.push(new THREE.Vector3(-3.4 + i * 0.144, heights[i] + 0.35, 0.2));
  const ribbon = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(ribbonPts),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }),
  );
  indGroup.add(ribbon);

  const indPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 0.9),
    new THREE.MeshBasicMaterial({ map: labelTex("INDICATOR RESEARCH", "STRUCTURE · VOLATILITY · TREND", "#8ed4ff", 1100, 320) }),
  );
  indPanel.position.set(0, 2.15, -2);
  indGroup.add(indPanel);
  scene.add(indGroup);

  /* ---- market studio ---- */
  floorPatch(28, -36, 13, 14, 0x070909);
  wall(28, -43, 13);
  const marketGlow = new THREE.PointLight(0x00e676, 3, 13, 2);
  marketGlow.position.set(28, 2.2, -35.5);
  scene.add(marketGlow);

  const marketWall = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 2.1),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(1500, 700, (ctx) => {
        ctx.fillStyle = "#050808";
        ctx.fillRect(0, 0, 1500, 700);
        ctx.strokeStyle = "rgba(0,230,118,0.35)";
        ctx.strokeRect(6, 6, 1488, 688);
        ctx.fillStyle = "#00e676";
        ctx.font = "600 34px 'JetBrains Mono', monospace";
        ctx.fillText("BTCUSDT", 40, 62);
        ctx.fillStyle = "#bfc5ca";
        ctx.font = "400 22px 'JetBrains Mono', monospace";
        ctx.fillText("MARKET STRUCTURE · MULTI-TIMEFRAME", 40, 96);
        ctx.fillStyle = "rgba(191,197,202,0.5)";
        ctx.font = "400 16px 'JetBrains Mono', monospace";
        ctx.fillText("AWAITING VERIFIED RESEARCH DATA", 900, 62);
      }),
    }),
  );
  marketWall.position.set(28, 2.2, -40.5);
  scene.add(marketWall);

  const mCandles = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.09, 1, 0.09),
    new THREE.MeshStandardMaterial({ color: 0x00e676, roughness: 0.4, metalness: 0.5, emissive: 0x00402a, emissiveIntensity: 0.7 }),
    40,
  );
  mCandles.position.set(28, 0, -38.9);
  scene.add(mCandles);
  const mVolumes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.08, 1, 0.08),
    new THREE.MeshBasicMaterial({ color: 0x0f5a3c }),
    40,
  );
  mVolumes.position.set(28, 0, -38.6);
  scene.add(mVolumes);

  /* ---- performance lab ---- */
  floorPatch(0, -72, 12, 14, 0x070909);
  wall(0, -79, 12);
  const perfGlow = new THREE.PointLight(0xffffff, 2, 12, 2);
  perfGlow.position.set(0, 2.4, -71);
  scene.add(perfGlow);

  const perfFrame = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 2.2),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(1400, 740, (ctx) => {
        ctx.fillStyle = "#050707";
        ctx.fillRect(0, 0, 1400, 740);
        ctx.strokeStyle = "rgba(191,197,202,0.2)";
        ctx.setLineDash([6, 8]);
        ctx.strokeRect(10, 10, 1380, 720);
        ctx.setLineDash([]);
        ctx.strokeStyle = "rgba(191,197,202,0.08)";
        for (let i = 1; i < 8; i++) {
          ctx.beginPath();
          ctx.moveTo(10, (740 / 8) * i);
          ctx.lineTo(1390, (740 / 8) * i);
          ctx.stroke();
        }
        ctx.fillStyle = "#ffffff";
        ctx.font = "600 44px 'Space Grotesk', system-ui, sans-serif";
        ctx.fillText("AWAITING VERIFIED REPORT", 90, 330);
        ctx.fillStyle = "#7d868a";
        ctx.font = "400 20px 'JetBrains Mono', monospace";
        ctx.fillText("NO PERFORMANCE IS CLAIMED WITHOUT AN IMPORTED, VALIDATED REPORT", 90, 374);
        ctx.fillStyle = "#00e676";
        ctx.font = "500 18px 'JetBrains Mono', monospace";
        ctx.fillText("PERFORMANCE LAB · EMPTY STATE", 90, 640);
      }),
    }),
  );
  perfFrame.position.set(0, 1.9, -76.6);
  scene.add(perfFrame);

  /* ---- journal archive ---- */
  floorPatch(-28, -36, 12, 14, 0x070909);
  wall(-28, -43, 12);
  const journalGlow = new THREE.PointLight(0xffd9a8, 2, 12, 2);
  journalGlow.position.set(-28, 2.3, -35);
  scene.add(journalGlow);

  const shelfMat = new THREE.MeshStandardMaterial({ color: 0x101314, roughness: 0.8, metalness: 0.2 });
  const journalGroup = new THREE.Group();
  journalGroup.position.set(-28, 0, -37.5);
  for (let row = 0; row < 3; row++) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.06, 0.6), shelfMat);
    shelf.position.set(0, 0.7 + row * 0.78, 0);
    journalGroup.add(shelf);
    for (let i = 0; i < 9; i++) {
      const w = 0.09 + ((i * 7) % 5) * 0.012;
      const h = 0.42 + ((i * 3) % 4) * 0.03;
      const folder = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, 0.42),
        new THREE.MeshStandardMaterial({ color: i % 3 === 0 ? 0x0d2a1e : 0x151a1c, roughness: 0.7, metalness: 0.3 }),
      );
      folder.position.set(-1.9 + i * 0.45, 0.73 + row * 0.78 + h / 2, 0.02);
      folder.rotation.z = ((i % 4) - 1.5) * 0.012;
      folder.userData.action = "journal";
      journalGroup.add(folder);
      clickables.push(folder);
    }
  }
  const archiveLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(3, 0.62),
    new THREE.MeshBasicMaterial({ map: labelTex("RESEARCH ARCHIVE", "SELECTED PUBLIC NOTES", "#ffd9a8", 1100, 260) }),
  );
  archiveLabel.position.set(-28, 2.9, -42.3);
  scene.add(archiveLabel);
  scene.add(journalGroup);

  /* ---- about ---- */
  floorPatch(28, -72, 12, 14, 0x070909);
  wall(28, -79, 12);
  const aboutGlow = new THREE.PointLight(0x9fd8c4, 2.4, 12, 2);
  aboutGlow.position.set(28, 2.2, -71);
  scene.add(aboutGlow);

  const aboutPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 2.6),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(1300, 780, (ctx) => {
        ctx.fillStyle = "#060807";
        ctx.fillRect(0, 0, 1300, 780);
        ctx.strokeStyle = "rgba(0,230,118,0.28)";
        ctx.strokeRect(8, 8, 1284, 764);
        ctx.fillStyle = "#00e676";
        ctx.fillRect(70, 110, 60, 4);
        ctx.fillStyle = "#ffffff";
        ctx.font = "600 54px 'Space Grotesk', system-ui, sans-serif";
        ctx.fillText("THE PERSON", 70, 210);
        ctx.fillText("BEHIND THE CHARTS.", 70, 272);
        ctx.fillStyle = "#9aa3a7";
        ctx.font = "400 22px 'Inter', system-ui, sans-serif";
        [
          "Independent learner exploring financial markets,",
          "systematic trading and programming.",
          "",
          "Documenting the process: analysis, engineering,",
          "experiments and continuous improvement.",
        ].forEach((l, i) => ctx.fillText(l, 70, 360 + i * 40));
        ctx.fillStyle = "#5f6d67";
        ctx.font = "400 17px 'JetBrains Mono', monospace";
        ctx.fillText("AKVERSE TRADING · BEYOND THE CHARTS", 70, 700);
      }),
    }),
  );
  aboutPanel.position.set(28, 1.9, -76.8);
  aboutPanel.userData.action = "about";
  clickables.push(aboutPanel);
  scene.add(aboutPanel);

  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.3, 0.3, 32),
    new THREE.MeshStandardMaterial({ color: 0x0e1213, roughness: 0.5, metalness: 0.6 }),
  );
  pedestal.position.set(28, 0.15, -76.6);
  scene.add(pedestal);

  /* ---------------------------------------------------------------- */
  /* camera control                                                   */
  /* ---------------------------------------------------------------- */

  let section = 0;
  let desired = { pos: ZONES[0].pos.clone(), target: ZONES[0].target.clone() };
  let lookAt = ZONES[0].target.clone();
  const pointer = new THREE.Vector2(0, 0);
  let yaw = 0;
  let pitch = 0;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let moved = 0;
  let intro = true;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  // intro camera state
  camera.position.set(0.6, 2.35, 8.2);

  function setSection(index: number): void {
    section = Math.max(0, Math.min(ZONES.length - 1, index));
    const z = ZONES[section];
    desired.pos.copy(z.pos);
    desired.target.copy(z.target);
    if (section !== 0) yaw = 0, (pitch = 0);
    intro = false;
  }

  function reset(): void {
    yaw = 0;
    pitch = 0;
    const z = ZONES[section];
    desired.pos.copy(z.pos);
    desired.target.copy(z.target);
  }

  let lastHover = 0;
  const onPointerMove = (e: PointerEvent): void => {
    const rect = host.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    if (!dragging) {
      const now = performance.now();
      if (now - lastHover > 140) {
        lastHover = now;
        ndc.set(pointer.x, -pointer.y);
        raycaster.setFromCamera(ndc, camera);
        const over = raycaster.intersectObjects(clickables, false).length > 0;
        renderer.domElement.style.cursor = over ? "pointer" : "grab";
      }
      return;
    }
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    moved += Math.abs(dx) + Math.abs(dy);
    lastX = e.clientX;
    lastY = e.clientY;
    yaw -= dx * 0.0042;
    pitch = Math.max(-0.42, Math.min(0.42, pitch - dy * 0.0032));
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    dragging = true;
    moved = 0;
    lastX = e.clientX;
    lastY = e.clientY;
    renderer.domElement.style.cursor = "grabbing";
  };

  function tryClick(clientX: number, clientY: number): void {
    const rect = host.getBoundingClientRect();
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(clickables, false);
    if (hits.length && hits[0].object.userData.action) {
      const action = String(hits[0].object.userData.action);
      if (action.startsWith("journey:")) opts.onZoneClick?.(action);
      else opts.onZoneClick?.(action);
    }
  }

  const onPointerUp = (e: PointerEvent): void => {
    const wasDragging = dragging;
    dragging = false;
    renderer.domElement.style.cursor = "grab";
    if (wasDragging && moved < 6) tryClick(e.clientX, e.clientY);
  };

  const onWheel = (): void => {
    // page scroll drives the camera; no wheel hijack
  };

  renderer.domElement.style.cursor = "grab";
  renderer.domElement.addEventListener("pointermove", onPointerMove);
  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("wheel", onWheel, { passive: true });

  /* ---------------------------------------------------------------- */
  /* data-driven 3D candles                                           */
  /* ---------------------------------------------------------------- */

  function setCandles(candles: Candle[]): void {
    if (!candles.length) return;
    const slice = candles.slice(-40);
    let hi = -Infinity;
    let lo = Infinity;
    for (const c of slice) {
      hi = Math.max(hi, c.h);
      lo = Math.min(lo, c.l);
    }
    const range = hi - lo || 1;
    let maxV = 0;
    for (const c of slice) maxV = Math.max(maxV, c.v);
    const scaleY = 1.5;
    const baseY = 0.62;
    const tempColor = new THREE.Color();

    for (let i = 0; i < 40; i++) {
      const c = slice[Math.max(0, slice.length - 40 + i)];
      const h = c ? Math.max(0.02, ((c.h - c.l) / range) * scaleY) : 0.02;
      const mid = c ? ((c.h + c.l) / 2 - lo) / range : 0;
      dummy.position.set(-1.8 + i * 0.092, baseY + mid * scaleY, 0);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      mCandles.setMatrixAt(i, dummy.matrix);
      const up = c ? c.c >= c.o : true;
      tempColor.setHex(up ? 0x00e676 : 0xff5c5c);
      mCandles.setColorAt(i, tempColor);

      const vh = c && maxV ? Math.max(0.01, (c.v / maxV) * 0.4) : 0.01;
      dummy.position.set(-1.8 + i * 0.092, 0.02 + vh / 2, 0);
      dummy.scale.set(1, vh, 1);
      dummy.updateMatrix();
      mVolumes.setMatrixAt(i, dummy.matrix);
    }
    mCandles.instanceMatrix.needsUpdate = true;
    mVolumes.instanceMatrix.needsUpdate = true;
    if (mCandles.instanceColor) mCandles.instanceColor.needsUpdate = true;
  }

  /* ---------------------------------------------------------------- */
  /* loop                                                             */
  /* ---------------------------------------------------------------- */

  let raf = 0;
  let last = performance.now();
  let slowFrames = 0;
  let degraded = false;
  let onScreen = true;

  // stop drawing when the studio is scrolled away or the tab is hidden
  const visIO = new IntersectionObserver(
    (entries) => {
      onScreen = entries[0]?.isIntersecting ?? true;
    },
    { threshold: 0.01 },
  );
  visIO.observe(host);

  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    if (!onScreen || document.hidden) {
      last = now;
      return;
    }
    const dt = Math.min(0.12, (now - last) / 1000);
    last = now;

    if (intro) {
      if (now > 1800) {
        intro = false;
        desired.pos.copy(ZONES[0].pos);
        desired.target.copy(ZONES[0].target);
      }
    }

    // a compact, pulled-back view for phones
    if (window.innerWidth < 821 && section === 0) {
      desired.pos.set(0, 1.55, 6.6);
      desired.target.set(0, 2.55, -1.2);
    }

    const offset = desired.pos.clone().sub(desired.target);
    const euler = new THREE.Euler(pitch, yaw, 0, "YXZ");
    offset.applyEuler(euler);
    const parallax = reduceMotion ? 0 : 0.12;
    const wantPos = desired.target.clone().add(offset);
    wantPos.x += pointer.x * parallax;
    wantPos.y += -pointer.y * parallax * 0.6;

    const k = 1 - Math.exp(-5 * dt);
    camera.position.lerp(wantPos, k);
    lookAt.lerp(desired.target, k);
    camera.lookAt(lookAt);

    // living environment
    const t = now * 0.001;
    if (!reduceMotion) {
      dust.rotation.y = t * 0.012;
      dust.position.y = Math.sin(t * 0.3) * 0.04;
      deskLight.intensity = 5.1 + Math.sin(t * 1.7) * 0.5 + Math.sin(t * 0.37) * 0.3;
      screensGlow.intensity = 2 + Math.sin(t * 2.2) * 0.18;
      screensGlow.color.setHSL(0.42, 0.55, 0.62 + Math.sin(t * 0.9) * 0.03);
      zoneLight.intensity = 3.2 + Math.sin(t * 0.8) * 0.4;
      glowPulse.forEach((g, i) => {
        (g.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(t * 1.2 + i) * 0.12;
      });
    }

    renderer.render(scene, camera);
    css3d.render(scene, camera);

    // adaptive resolution
    const fps = 1 / Math.max(dt, 0.0001);
    if (!degraded && fps < 34) slowFrames++;
    else slowFrames = Math.max(0, slowFrames - 1);
    if (slowFrames > 90) {
      degraded = true;
      renderer.setPixelRatio(1);
      renderer.setSize(host.clientWidth, host.clientHeight);
    }
  }

  const glowPulse: THREE.Mesh[] = [spill, underGlow];
  void glowPulse;

  const onResize = (): void => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    camera.aspect = w / h;
    camera.fov = w < 820 ? 52 : 42;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    css3d.setSize(w, h);
  };
  window.addEventListener("resize", onResize);
  onResize();
  raf = requestAnimationFrame(frame);

  return {
    monitors,
    setSection,
    reset,
    setCandles,
    destroy(): void {
      cancelAnimationFrame(raf);
      visIO.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("wheel", onWheel);
      // release geometry, materials and every texture they hold
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        mats.forEach((mat) => {
          Object.values(mat as unknown as Record<string, unknown>).forEach((value) => {
            const tex = value as THREE.Texture | null;
            if (tex && tex.isTexture) tex.dispose();
          });
          mat.dispose();
        });
      });
      scene.environment?.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      css3d.domElement.remove();
    },
  };
}
