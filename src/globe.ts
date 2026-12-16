import * as THREE from "three";
import { CENTRES, COMMODITY_SITES, COUNTRIES, SESSIONS, type ModeId } from "./globalData";

export type GlobeHandle = {
  select(id: string | null, kind?: MarkerKind): void;
  setMode(mode: ModeId): void;
  setHeat(values: Record<string, number | null>): void;
  setAutoRotate(on: boolean): void;
  zoomBy(factor: number): void;
  reset(): void;
  setHistory(on: boolean): void;
  focusLatLon(lat: number, lon: number): void;
  setSelectedCountry(id: string | null): void;
  setHeatColors(colors: Record<string, string | null> | null): void;
  destroy(): void;
};

type MarkerKind = "centre" | "country" | "commodity";

const DEG = Math.PI / 180;

function latLonToVec3(lat: number, lon: number, r: number): THREE.Vector3 {
  const phi = (90 - lat) * DEG;
  const theta = (lon + 180) * DEG;
  return new THREE.Vector3(
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  );
}

function glowTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(120,255,190,0.95)");
    g.addColorStop(0.35, "rgba(0,230,118,0.45)");
    g.addColorStop(1, "rgba(0,230,118,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const ARCS: [string, string][] = [
  ["new-york", "london"],
  ["london", "frankfurt"],
  ["london", "singapore"],
  ["singapore", "tokyo"],
  ["tokyo", "new-york"],
  ["dubai", "london"],
  ["mumbai", "singapore"],
  ["sydney", "singapore"],
];

export function createGlobe(
  host: HTMLElement,
  opts: {
    onSelect: (id: string, kind: MarkerKind) => void;
    reducedMotion: boolean;
    onReady?: () => void;
    onError?: () => void;
    onHoverCountry?: (id: string | null, name?: string) => void;
  },
): GlobeHandle {
  const compact = window.matchMedia("(max-width: 820px)").matches;
  const pixelCap = compact ? 1.5 : 1.9;

  const renderer = new THREE.WebGLRenderer({
    antialias: !compact,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelCap));
  renderer.setSize(host.clientWidth || 640, host.clientHeight || 480);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.cursor = "grab";
  renderer.domElement.style.touchAction = "none";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
  camera.position.set(0, 0.18, 3.1);

  const sunDir = new THREE.Vector3(1.0, 0.35, 0.55).normalize();
  scene.add(new THREE.AmbientLight(0x99bbff, 0.32));
  const sun = new THREE.DirectionalLight(0xffffff, 1.15);
  sun.position.copy(sunDir).multiplyScalar(8);
  scene.add(sun);

  const loader = new THREE.TextureLoader();
  const load = (path: string) =>
    loader.load(path, undefined, undefined, () => {
      opts.onError?.();
    });
  const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  const dayMap = load("/earth/day-2048.jpg");
  const nightMap = load("/earth/night-2048.jpg");
  const cloudMap = load("/earth/clouds-1024.jpg");
  [dayMap, nightMap].forEach((t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
  });
  cloudMap.anisotropy = maxAniso;

  const globeGroup = new THREE.Group();
  // XYZ: yaw spins the globe on its polar axis, then pitch tilts it toward the
  // viewer. pointCamera() relies on this order.
  globeGroup.rotation.order = "XYZ";
  scene.add(globeGroup);

  /* ---------------- earth surface ---------------- */

  const earthMat = new THREE.ShaderMaterial({
    uniforms: {
      dayMap: { value: dayMap },
      nightMap: { value: nightMap },
      sunDir: { value: sunDir },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      void main() {
        vUv = uv;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D dayMap;
      uniform sampler2D nightMap;
      uniform vec3 sunDir;
      varying vec2 vUv;
      varying vec3 vNormalW;
      void main() {
        vec3 day = texture2D(dayMap, vUv).rgb;
        vec3 night = texture2D(nightMap, vUv).rgb;
        float d = dot(normalize(vNormalW), normalize(sunDir));
        float daylight = smoothstep(-0.18, 0.30, d);
        vec3 lit = day * (0.58 + 0.80 * clamp(d, 0.0, 1.0));
        vec3 dark = night * 2.35 + vec3(0.006, 0.016, 0.034);
        vec3 col = mix(dark, lit, daylight);
        vec3 viewDir = normalize(cameraPosition - vNormalW);
        float rim = pow(1.0 - max(dot(normalize(vNormalW), viewDir), 0.0), 3.2);
        col += vec3(0.05, 0.19, 0.38) * rim * 0.75;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, compact ? 48 : 72, compact ? 32 : 48), earthMat);
  globeGroup.add(earth);

  // clouds drift a little faster than the surface
  const cloudGroup = new THREE.Group();
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(1.008, compact ? 40 : 64, compact ? 26 : 44),
    new THREE.MeshLambertMaterial({
      color: 0xffffff,
      alphaMap: cloudMap,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
  );
  cloudGroup.add(clouds);
  globeGroup.add(cloudGroup);

  // atmospheric shell
  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(1.045, 48, 32),
    new THREE.ShaderMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vNormalW;
        varying vec3 vWorldPos;
        void main() {
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vNormalW;
        varying vec3 vWorldPos;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float rim = pow(1.0 - abs(dot(normalize(vNormalW), viewDir)), 2.4);
          gl_FragColor = vec4(0.16, 0.48, 0.92, 1.0) * rim * 0.42;
        }
      `,
    }),
  );
  globeGroup.add(atmosphere);

  /* ---------------- stars ---------------- */

  const starCount = compact ? 420 : 1100;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(18 + Math.random() * 16);
    starPos.set([v.x, v.y, v.z], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xdfe9e6, size: 0.075, sizeAttenuation: true, transparent: true, opacity: 0.8, depthWrite: false }),
  );
  scene.add(stars);

  /* ---------------- markers ---------------- */

  const glowTex = glowTexture();
  const hitMeshes: THREE.Mesh[] = [];
  type Marker = { id: string; kind: MarkerKind; lat: number; lon: number; dot: THREE.Mesh; glow: THREE.Sprite; hit: THREE.Mesh };
  const markerMeshes: Marker[] = [];
  const invisible = new THREE.MeshBasicMaterial({ visible: false });
  const dotGeo = new THREE.SphereGeometry(0.011, compact ? 6 : 10, compact ? 5 : 8);
  const hitGeo = new THREE.SphereGeometry(0.045, 8, 6);

  const addMarker = (id: string, lat: number, lon: number, kind: MarkerKind, size: number) => {
    const pos = latLonToVec3(lat, lon, 1.004);
    const dot = new THREE.Mesh(
      dotGeo,
      new THREE.MeshBasicMaterial({ color: kind === "centre" ? 0x8dffc4 : 0xbfe8d6 }),
    );
    dot.position.copy(pos);
    dot.scale.setScalar(kind === "country" ? size : 1);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: kind === "centre" ? 0x00e676 : 0x35d79b,
        transparent: true,
        opacity: kind === "centre" ? 0.55 : 0.38,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glow.position.copy(pos);
    glow.scale.setScalar(kind === "centre" ? 0.07 : 0.055);
    const hit = new THREE.Mesh(hitGeo, invisible);
    hit.position.copy(pos);
    hit.userData.markerId = id;
    hit.userData.markerKind = kind;
    hit.visible = true;
    globeGroup.add(dot, glow, hit);
    hitMeshes.push(hit);
    markerMeshes.push({ id, kind, lat, lon, dot, glow, hit });
  };

  const sessionCentreIds = new Set(SESSIONS.map((s) => s.centreId).filter(Boolean) as string[]);
  CENTRES.forEach((c) => addMarker(c.id, c.lat, c.lon, "centre", 1));
  COUNTRIES.forEach((c) => addMarker(c.id, c.lat, c.lon, "country", 1.25));
  COMMODITY_SITES.forEach((s, i) => addMarker(`site-${i}-${s.commodity}`, s.lat, s.lon, "commodity", 1));

  let mode: ModeId = "markets";
  const applyMode = () => {
    markerMeshes.forEach((m) => {
      let show = false;
      if (m.kind === "centre") {
        show = mode === "centres" || (mode === "sessions" && sessionCentreIds.has(m.id));
      } else if (m.kind === "country") {
        show = mode !== "centres" && mode !== "sessions" && mode !== "commodities" && mode !== "history" && mode !== "ipo";
      } else {
        show = mode === "commodities";
      }
      m.dot.visible = show;
      m.glow.visible = show;
      m.hit.visible = show;
    });
    dirty = true;
  };

  /* ---------------- connection arcs ---------------- */

  const arcGroup = new THREE.Group();
  globeGroup.add(arcGroup);
  const arcDots: { mesh: THREE.Mesh; curve: THREE.QuadraticBezierCurve3; offset: number }[] = [];
  const arcMat = new THREE.LineBasicMaterial({
    color: 0x00e676,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const byId = new Map(CENTRES.map((c) => [c.id, c]));
  ARCS.forEach(([a, b], i) => {
    const from = byId.get(a);
    const to = byId.get(b);
    if (!from || !to) return;
    const p1 = latLonToVec3(from.lat, from.lon, 1.01);
    const p2 = latLonToVec3(to.lat, to.lon, 1.01);
    const mid = p1.clone().add(p2).normalize().multiplyScalar(1.28);
    const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(48)), arcMat);
    arcGroup.add(line);
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.006, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0x9dffd0, transparent: true, opacity: 0.8, depthWrite: false }),
    );
    arcGroup.add(dot);
    arcDots.push({ mesh: dot, curve, offset: i / ARCS.length });
  });

  /* ---------------- interaction ---------------- */

  /* ---------------- historical country layer ---------------- */

  const HIST_R = 1.0035;
  let historyMode = false;
  let histLoading = false;
  let histReady = false;
  let hoveredCountry: string | null = null;
  let hoverLine: THREE.LineSegments | null = null;
  const hoverMat = new THREE.LineBasicMaterial({
    color: 0x9dffd0,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    depthTest: true,
  });
  type Ring = [number, number][];
  type CountryShape = { id: string; name: string; label: [number, number]; polygons: Ring[][] };
  let shapes: CountryShape[] = [];
  let shapeById = new Map<string, CountryShape>();
  let selectedCountryId: string | null = null;
  let heatColorsCache: Record<string, string | null> | null = null;
  let pickData: Uint8ClampedArray | null = null;
  let pickW = 2048;
  let pickH = 1024;

  const heatCanvas = document.createElement("canvas");
  heatCanvas.width = 2048;
  heatCanvas.height = 1024;
  const heatTexture = new THREE.CanvasTexture(heatCanvas);
  heatTexture.colorSpace = THREE.SRGBColorSpace;
  heatTexture.minFilter = THREE.LinearFilter;
  heatTexture.generateMipmaps = false;
  const heatMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.0008, 96, 64),
    new THREE.MeshBasicMaterial({ map: heatTexture, transparent: true, depthWrite: false }),
  );
  heatMesh.visible = false;
  heatMesh.renderOrder = 1;
  globeGroup.add(heatMesh);

  const selectCanvas = document.createElement("canvas");
  selectCanvas.width = 2048;
  selectCanvas.height = 1024;
  const selectTexture = new THREE.CanvasTexture(selectCanvas);
  selectTexture.colorSpace = THREE.SRGBColorSpace;
  selectTexture.minFilter = THREE.LinearFilter;
  selectTexture.generateMipmaps = false;
  const selectMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.0012, 96, 64),
    new THREE.MeshBasicMaterial({ map: selectTexture, transparent: true, depthWrite: false }),
  );
  selectMesh.visible = false;
  selectMesh.renderOrder = 2;
  globeGroup.add(selectMesh);

  const lonX = (lon: number, w: number) => ((lon + 180) / 360) * w;
  const latY = (lat: number, h: number) => ((90 - lat) / 180) * h;

  function traceCountry(ctx: CanvasRenderingContext2D, shape: CountryShape, w: number, h: number): void {
    ctx.beginPath();
    for (const poly of shape.polygons) {
      for (const ring of poly) {
        if (!ring.length) continue;
        let prevX = 0;
        ring.forEach(([lon, lat], i) => {
          const x = lonX(lon, w);
          const y = latY(lat, h);
          if (i === 0) ctx.moveTo(x, y);
          else if (Math.abs(x - prevX) < w * 0.4) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
          prevX = x;
        });
        ctx.closePath();
      }
    }
  }

  function paintCountry(ctx: CanvasRenderingContext2D, shape: CountryShape, fill: string | null, stroke: string | null, width: number): void {
    traceCountry(ctx, shape, ctx.canvas.width, ctx.canvas.height);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill("evenodd");
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }

  function clearHover(): void {
    if (!hoveredCountry) return;
    hoveredCountry = null;
    if (hoverLine) {
      globeGroup.remove(hoverLine);
      hoverLine.geometry.dispose();
      hoverLine = null;
    }
    opts.onHoverCountry?.(null);
    dirty = true;
  }

  function setHover(id: string | null): void {
    if (id === hoveredCountry) return;
    hoveredCountry = id;
    const shape = id ? shapeById.get(id) : undefined;
    opts.onHoverCountry?.(id, shape?.name);
    if (hoverLine) {
      globeGroup.remove(hoverLine);
      hoverLine.geometry.dispose();
      hoverLine = null;
    }
    if (shape) {
      const points: THREE.Vector3[] = [];
      for (const poly of shape.polygons) {
        for (const ring of poly) {
          for (let i = 0; i < ring.length; i++) {
            const a = ring[i];
            const b = ring[(i + 1) % ring.length];
            if (Math.abs(a[0] - b[0]) > 180) continue;
            points.push(latLonToVec3(a[1], a[0], HIST_R), latLonToVec3(b[1], b[0], HIST_R));
          }
        }
      }
      if (points.length) {
        hoverLine = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), hoverMat);
        hoverLine.renderOrder = 4;
        globeGroup.add(hoverLine);
      }
    }
    dirty = true;
  }

  function parseShapes(data: { features?: unknown[] }): CountryShape[] {
    const out: CountryShape[] = [];
    for (const raw of data.features ?? []) {
      const f = raw as {
        id?: string;
        name?: string;
        label?: [number, number];
        geometry?: { type?: string; coordinates?: unknown };
      };
      if (!f.id || !f.geometry) continue;
      const polygons: Ring[][] = [];
      const geom = f.geometry;
      if (geom.type === "Polygon") {
        polygons.push(geom.coordinates as Ring[]);
      } else if (geom.type === "MultiPolygon") {
        for (const poly of geom.coordinates as Ring[][]) polygons.push(poly);
      }
      if (!polygons.length) continue;
      out.push({
        id: f.id,
        name: f.name || f.id,
        label: f.label || [0, 0],
        polygons,
      });
    }
    return out;
  }

  async function loadHistoryGeometry(): Promise<void> {
    if (histReady || histLoading) return;
    histLoading = true;
    try {
      const res = await fetch("/geo/countries-50m.geojson");
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { features?: unknown[] };
      shapes = parseShapes(data);
      shapeById = new Map(shapes.map((s) => [s.id, s]));

      const canvas = document.createElement("canvas");
      canvas.width = pickW;
      canvas.height = pickH;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("no 2d context");
      ctx.clearRect(0, 0, pickW, pickH);
      ctx.imageSmoothingEnabled = false;
      shapes.forEach((shape, i) => {
        const v = i + 1;
        ctx.fillStyle = `rgb(${v & 255},${(v >> 8) & 255},128)`;
        paintCountry(ctx, shape, ctx.fillStyle, null, 0);
        // Give small states and islands a usable hit area at every zoom.
        let minLon = 180;
        let maxLon = -180;
        let minLat = 90;
        let maxLat = -90;
        for (const poly of shape.polygons) {
          for (const [lon, lat] of poly[0] ?? []) {
            if (lon < minLon) minLon = lon;
            if (lon > maxLon) maxLon = lon;
            if (lat < minLat) minLat = lat;
            if (lat > maxLat) maxLat = lat;
          }
        }
        if ((maxLon - minLon) * (maxLat - minLat) < 5 || shape.polygons.length === 0) {
          const x = lonX(shape.label[0], pickW);
          const y = latY(shape.label[1], pickH);
          ctx.beginPath();
          ctx.arc(x, y, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      pickData = ctx.getImageData(0, 0, pickW, pickH).data;
      histReady = true;
      drawSelection(selectedCountryId);
      if (heatColorsCache) drawHeat(heatColorsCache);
      if (historyMode) {
        selectMesh.visible = true;
        if (heatMesh.userData.on) heatMesh.visible = true;
        dirty = true;
      }
    } catch (err) {
      console.warn("AKVERSE historical country layer unavailable:", err);
      histLoading = false;
      setTimeout(() => {
        if (!histReady) histLoading = false;
      }, 15000);
    } finally {
      histLoading = false;
    }
  }

  const countryPicker = new THREE.Raycaster();
  function countryAt(clientX: number, clientY: number): string | null {
    if (!pickData) return null;
    const rect = el.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    countryPicker.setFromCamera(ndc, camera);
    const hit = countryPicker.intersectObject(earth, false)[0];
    if (!hit) return null;
    const local = globeGroup.worldToLocal(hit.point.clone()).normalize();
    const lat = (Math.asin(THREE.MathUtils.clamp(local.y, -1, 1)) * 180) / Math.PI;
    let lon = (Math.atan2(local.z, -local.x) * 180) / Math.PI - 180;
    lon = ((lon + 540) % 360) - 180;
    const x = Math.min(pickW - 1, Math.max(0, Math.floor(((lon + 180) / 360) * pickW)));
    const y = Math.min(pickH - 1, Math.max(0, Math.floor(((90 - lat) / 180) * pickH)));
    return pickIdNear(x, y);
  }

  /**
   * Read a 5×5 pixel window and return the most common country. This absorbs
   * single-pixel coastline artifacts and keeps small states easy to hit.
   */
  function pickIdNear(x: number, y: number): string | null {
    if (!pickData) return null;
    const counts = new Map<string, { n: number; dist: number }>();
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const px = Math.min(pickW - 1, Math.max(0, x + dx));
        const py = Math.min(pickH - 1, Math.max(0, y + dy));
        const i = (py * pickW + px) * 4;
        if (pickData[i + 2] !== 128) continue;
        const v = pickData[i] | (pickData[i + 1] << 8);
        const id = v ? shapes[v - 1]?.id : undefined;
        if (!id) continue;
        const e = counts.get(id) ?? { n: 0, dist: 0 };
        e.n += 1;
        e.dist += dx * dx + dy * dy;
        counts.set(id, e);
      }
    }
    let best: string | null = null;
    let bestN = 0;
    let bestDist = Infinity;
    for (const [id, e] of counts) {
      if (e.n > bestN || (e.n === bestN && e.dist < bestDist)) {
        best = id;
        bestN = e.n;
        bestDist = e.dist;
      }
    }
    return best;
  }

  function drawSelection(id: string | null): void {
    const ctx = selectCanvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, selectCanvas.width, selectCanvas.height);
    const shape = id ? shapeById.get(id) : undefined;
    if (shape) {
      paintCountry(ctx, shape, "rgba(0,230,118,0.34)", "rgba(220,255,238,0.95)", 3.2);
    }
    selectTexture.needsUpdate = true;
    dirty = true;
  }

  function drawHeat(colors: Record<string, string | null> | null): void {
    heatMesh.userData.on = !!colors;
    const ctx = heatCanvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, heatCanvas.width, heatCanvas.height);
    if (colors) {
      for (const shape of shapes) {
        const c = colors[shape.id];
        paintCountry(ctx, shape, c || "rgba(110,122,118,0.30)", null, 0);
      }
    }
    heatTexture.needsUpdate = true;
    heatMesh.visible = !!colors && historyMode;
    dirty = true;
  }

  /* ---------------- interaction ---------------- */

  const el = renderer.domElement;
  let yaw = 0.35;
  let pitch = 0.16;
  let targetYaw = yaw;
  let targetPitch = pitch;
  let autoRotate = !opts.reducedMotion;
  let distance = 3.1;
  let targetDistance = distance;
  let dragging = false;
  let dragged = 0;
  let lastX = 0;
  let lastY = 0;
  let selected: string | null = null;
  let dirty = true;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchStart = 0;

  globeGroup.rotation.y = yaw;
  globeGroup.rotation.x = pitch;

  function pick(clientX: number, clientY: number): { id: string; kind: MarkerKind } | null {
    const rect = el.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(hitMeshes.filter((h) => h.visible), false);
    if (!hits.length) return null;
    return {
      id: String(hits[0].object.userData.markerId),
      kind: hits[0].object.userData.markerKind as MarkerKind,
    };
  }

  const onPointerDown = (e: PointerEvent) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    el.setPointerCapture?.(e.pointerId);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
    }
    dragging = pointers.size === 1;
    dragged = 0;
    lastX = e.clientX;
    lastY = e.clientY;
    el.style.cursor = "grabbing";
    dirty = true;
  };

  let hoverAt = 0;
  const onPointerMove = (e: PointerEvent) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (historyMode && !dragging && pointers.size === 0 && performance.now() - hoverAt > 60) {
      hoverAt = performance.now();
      setHover(countryAt(e.clientX, e.clientY));
    }
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchStart > 0) {
        targetDistance = THREE.MathUtils.clamp(targetDistance * (pinchStart / Math.max(d, 1)), 1.55, 4.3);
        pinchStart = d;
        dirty = true;
      }
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    dragged += Math.abs(dx) + Math.abs(dy);
    targetYaw += dx * 0.0052;
    targetPitch = THREE.MathUtils.clamp(targetPitch + dy * 0.0042, -1.2, 1.2);
    yaw = targetYaw;
    pitch = targetPitch;
    dirty = true;
  };

  const onPointerUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    el.releasePointerCapture?.(e.pointerId);
    if (pointers.size === 0) {
      el.style.cursor = "grab";
      if (dragging && dragged < 7) {
        if (historyMode) {
          const iso = countryAt(e.clientX, e.clientY);
          if (iso) opts.onSelect(iso, "country");
        } else {
          const found = pick(e.clientX, e.clientY);
          if (found) opts.onSelect(found.id, found.kind);
        }
      }
      dragging = false;
    }
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    targetDistance = THREE.MathUtils.clamp(targetDistance + e.deltaY * 0.0016, 1.55, 4.3);
    dirty = true;
  };

  const onPointerLeave = () => {
    if (historyMode) {
      clearHover();
      if (!dragging) el.style.cursor = "grab";
    }
  };
  el.addEventListener("pointerdown", onPointerDown);
  el.addEventListener("pointermove", onPointerMove);
  el.addEventListener("pointerup", onPointerUp);
  el.addEventListener("pointercancel", onPointerUp);
  el.addEventListener("pointerleave", onPointerLeave);
  el.addEventListener("wheel", onWheel, { passive: false });

  /* ---------------- render loop ---------------- */

  let raf = 0;
  let last = performance.now();
  let onScreen = true;
  let disposed = false;
  const clock = new THREE.Clock();

  const visIO = new IntersectionObserver(
    (entries) => {
      onScreen = entries[0]?.isIntersecting ?? true;
      dirty = true;
    },
    { threshold: 0.02 },
  );
  visIO.observe(host);

  const resize = () => {
    const w = host.clientWidth || 640;
    const h = host.clientHeight || 480;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  function update(dt: number): void {
    const t = clock.elapsedTime;
    if (autoRotate && !dragging) targetYaw += dt * 0.055;

    yaw += (targetYaw - yaw) * Math.min(1, dt * 6);
    pitch += (targetPitch - pitch) * Math.min(1, dt * 6);
    distance += (targetDistance - distance) * Math.min(1, dt * 6);
    globeGroup.rotation.y = yaw;
    globeGroup.rotation.x = pitch;
    camera.position.set(0, 0.18, distance);
    camera.lookAt(0, 0, 0);

    if (!opts.reducedMotion) {
      clouds.rotation.y = t * 0.006;
      stars.rotation.y = t * 0.0025;
      arcMat.opacity = 0.12 + Math.sin(t * 0.9) * 0.05;
      arcDots.forEach((d) => {
        const p = d.curve.getPointAt((t * 0.06 + d.offset) % 1);
        d.mesh.position.copy(p);
      });
      markerMeshes.forEach((m, i) => {
        const pulse = 0.5 + Math.sin(t * 1.6 + i * 0.7) * 0.14;
        (m.glow.material as THREE.SpriteMaterial).opacity = selected === m.id ? 0.9 : pulse;
      });
    }
  }

  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    if (disposed) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!onScreen || document.hidden) return;
    if (opts.reducedMotion && !dirty) return;
    dirty = false;
    update(dt);
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);
  opts.onReady?.();

  function pointCamera(lat: number, lon: number): void {
    const dir = latLonToVec3(lat, lon, 1).normalize();
    const desiredYaw = -Math.atan2(dir.x, dir.z);
    const horiz = Math.hypot(dir.x, dir.z);
    const desiredPitch = Math.atan2(dir.y, horiz);
    const twoPi = Math.PI * 2;
    let delta = (((desiredYaw - yaw) % twoPi) + twoPi) % twoPi;
    if (delta > Math.PI) delta -= twoPi;
    targetYaw = yaw + delta;
    targetPitch = THREE.MathUtils.clamp(desiredPitch, -1.1, 1.1);
    dirty = true;
  }

  function focus(id: string | null, kindHint?: MarkerKind): void {
    selected = id;
    const target = id ? markerMeshes.find((m) => m.id === id && (!kindHint || m.kind === kindHint)) : undefined;
    markerMeshes.forEach((m) => {
      if (m.kind === "country") {
        const on = !!target && m === target;
        m.dot.scale.setScalar(on ? 2 : 1.25);
        const gmat = m.glow.material as THREE.SpriteMaterial;
        gmat.opacity = on ? 0.95 : 0.38;
        gmat.color.setHex(on ? 0xffffff : 0x35d79b);
        m.glow.scale.setScalar(on ? 0.1 : 0.055);
        return;
      }
      const on = !!target && m === target;
      m.dot.scale.setScalar(on ? 1.9 : 1);
      (m.glow.material as THREE.SpriteMaterial).opacity = on ? 0.95 : 0.55;
      (m.glow.material as THREE.SpriteMaterial).color.setHex(on ? 0xffffff : 0x00e676);
      m.glow.scale.setScalar(on ? 0.105 : 0.07);
    });
    if (!id || !target) return;
    pointCamera(target.lat, target.lon);
    autoRotate = false;
  }

  applyMode();

  return {
    select(id, kind) {
      focus(id, kind);
    },
    setMode(next) {
      if (next === mode) return;
      mode = next;
      applyMode();
    },
    setHeat(values) {
      markerMeshes.forEach((m) => {
        if (m.kind !== "country") return;
        const v = values[m.id];
        const color = v == null ? 0x6f7a75 : v >= 0 ? 0x00e676 : 0xff5c5c;
        (m.dot.material as THREE.MeshBasicMaterial).color.setHex(color);
        (m.glow.material as THREE.SpriteMaterial).color.setHex(color);
      });
      dirty = true;
    },
    setHistory(on) {
      historyMode = on;
      arcGroup.visible = !on;
      clouds.visible = !on;
      selectMesh.visible = on && histReady;
      heatMesh.visible = on && heatMesh.userData.on === true;
      if (on) void loadHistoryGeometry();
      else {
        clearHover();
        selectMesh.visible = false;
        heatMesh.visible = false;
        if (selectMesh.material instanceof THREE.MeshBasicMaterial) selectMesh.material.needsUpdate = true;
      }
      dirty = true;
    },
    focusLatLon(lat, lon) {
      pointCamera(lat, lon);
      autoRotate = false;
    },
    setSelectedCountry(id) {
      selectedCountryId = id;
      if (!histReady && id) void loadHistoryGeometry();
      drawSelection(id);
      if (historyMode) selectMesh.visible = true;
    },
    setHeatColors(colors) {
      heatColorsCache = colors;
      if (!histReady && colors) void loadHistoryGeometry();
      drawHeat(colors);
    },
    setAutoRotate(on) {
      autoRotate = on;
      dirty = true;
    },
    zoomBy(factor) {
      targetDistance = THREE.MathUtils.clamp(targetDistance * factor, 1.55, 4.3);
      dirty = true;
    },
    reset() {
      selected = null;
      markerMeshes.forEach((m) => {
        const mat = m.glow.material as THREE.SpriteMaterial;
        if (m.kind === "centre") {
          m.dot.scale.setScalar(1);
          mat.opacity = 0.55;
          mat.color.setHex(0x00e676);
          m.glow.scale.setScalar(0.07);
        } else {
          m.dot.scale.setScalar(1.25);
          mat.opacity = 0.38;
          mat.color.setHex(0x35d79b);
          m.glow.scale.setScalar(0.055);
        }
        if (m.kind === "commodity") {
          m.dot.scale.setScalar(1);
          mat.opacity = 0.34;
          mat.color.setHex(0x9fd6c4);
          m.glow.scale.setScalar(0.05);
        }
      });
      targetYaw = 0.35;
      targetPitch = 0.16;
      targetDistance = 3.1;
      autoRotate = !opts.reducedMotion;
      dirty = true;
    },
    destroy() {
      disposed = true;
      cancelAnimationFrame(raf);
      visIO.disconnect();
      ro.disconnect();
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerup", onPointerUp);
      el.removeEventListener("pointercancel", onPointerUp);
      el.removeEventListener("pointerleave", onPointerLeave);
      el.removeEventListener("wheel", onWheel);
      hoverLine?.geometry.dispose();
      heatMesh.geometry.dispose();
      (heatMesh.material as THREE.Material).dispose();
      heatTexture.dispose();
      selectMesh.geometry.dispose();
      (selectMesh.material as THREE.Material).dispose();
      selectTexture.dispose();
      hoverMat.dispose();
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        mats.forEach((m) => {
          Object.values(m as unknown as Record<string, unknown>).forEach((v) => {
            const tex = v as THREE.Texture | null;
            if (tex && tex.isTexture) tex.dispose();
          });
          m.dispose();
        });
      });
      renderer.dispose();
      el.remove();
    },
  };
}
