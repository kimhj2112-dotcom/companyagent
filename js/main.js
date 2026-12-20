/* =========================================================
 * Company Agent Universe — 3D 엔진 (Claude 제작, Three.js)
 *  · 행성 = 프로젝트 : 달성률이 높을수록 본부(HQ)에 가깝고 크다
 *  · 우주선 = 에이전트 : 행성 사이를 3D 곡선으로 비행하며 임무 수행
 *  · 클릭하면 워프하듯 날아가 행성/우주선에 다가가고, ESC 로 본부 귀환
 * ========================================================= */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const nowStr = () => new Date().toTimeString().slice(0, 5);
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* ---------------- 달성률 → 거리 · 크기 ---------------- */
const SUN_R = 34;
const ORBIT_NEAR = 150, ORBIT_FAR = 430;   // 100% → 가까이, 0% → 멀리
const orbitFor = (pr) => ORBIT_FAR - ((ORBIT_FAR - ORBIT_NEAR) * pr) / 100;
const radiusFor = (pr) => 9 + (19 * pr) / 100;  // 0% → 9, 100% → 28
const ORBIT_SPEED = 0.03;                   // 모든 행성 동일 각속도 → 서로 추월/충돌 없음
const HOME_POS = new THREE.Vector3(0, 330, 640);
const HOME_TARGET = new THREE.Vector3(0, -20, 0);

/* ---------------- 3D 값 노이즈 (행성 텍스처) ---------------- */
const PERM = new Uint8Array(512);
{
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}
const fade = (t) => t * t * (3 - 2 * t);
const hash = (x, y, z) => PERM[(PERM[(PERM[x & 255] + y) & 255] + z) & 255] / 255;
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = fade(x - xi), yf = fade(y - yi), zf = fade(z - zi);
  const c = (dx, dy, dz) => hash(xi + dx, yi + dy, zi + dz);
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), xf), lerp(c(0, 1, 0), c(1, 1, 0), xf), yf),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), xf), lerp(c(0, 1, 1), c(1, 1, 1), xf), yf), zf);
}
function fbm(x, y, z, oct = 5) {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += a * noise3(x * f, y * f, z * f); a *= 0.5; f *= 2.03; }
  return v / (1 - Math.pow(0.5, oct));
}
const ridge = (x, y, z) => 1 - Math.abs(fbm(x, y, z, 4) * 2 - 1);
const mix = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
const ramp = (stops, t) => {
  t = clamp(t, 0, 0.9999);
  const n = stops.length - 1, i = Math.floor(t * n);
  return mix(stops[i], stops[i + 1], t * n - i);
};

const SURFACE = {
  ocean(x, y, z, s) {
    const c = ramp([[6, 22, 74], [18, 64, 160], [40, 120, 220], [120, 190, 255]], fbm(x * 2 + s, y * 2, z * 2));
    const cloud = clamp((fbm(x * 3 + s * 2, y * 6, z * 3 + 9) - 0.55) * 4, 0, 1);
    return mix(c, [245, 250, 255], cloud * 0.9);
  },
  gas(x, y, z, s) {
    const warp = fbm(x * 2 + s, y * 2, z * 2) * 2.2;
    const band = 0.5 + 0.5 * Math.sin(y * 14 + warp * 3);
    return ramp([[52, 16, 92], [126, 34, 206], [217, 70, 239], [250, 200, 255]], band * 0.8 + fbm(x * 6, y * 30, z * 6) * 0.2);
  },
  desert(x, y, z, s) {
    let c = ramp([[90, 22, 14], [170, 56, 30], [214, 104, 58], [240, 170, 110]], fbm(x * 2.5 + s, y * 2.5, z * 2.5));
    const r = ridge(x * 4 + s, y * 4, z * 4);
    if (r > 0.86) c = mix(c, [60, 14, 10], (r - 0.86) * 6);
    return mix(c, [250, 200, 150], clamp((fbm(x * 2, y * 5 + s, z * 2) - 0.6) * 3, 0, 1) * 0.5);
  },
  ice(x, y, z, s) {
    let c = ramp([[120, 170, 210], [190, 225, 245], [235, 248, 255]], fbm(x * 3 + s, y * 3, z * 3));
    const r = ridge(x * 5 + s, y * 5, z * 5);
    if (r > 0.82) c = mix(c, [34, 211, 238], (r - 0.82) * 5.5);
    return c;
  },
  lava(x, y, z, s) {
    let c = ramp([[28, 10, 6], [60, 22, 10], [90, 40, 16]], fbm(x * 2.5 + s, y * 2.5, z * 2.5));
    const r = ridge(x * 3.5 + s, y * 3.5, z * 3.5);
    if (r > 0.72) c = mix(c, r > 0.9 ? [255, 240, 150] : [255, 140, 20], clamp((r - 0.72) * 5, 0, 1));
    return c;
  },
  jungle(x, y, z, s) {
    const n = fbm(x * 2 + s, y * 2, z * 2);
    const c = n < 0.5 ? ramp([[4, 60, 70], [10, 120, 110]], n * 2) : ramp([[20, 110, 40], [40, 150, 50], [110, 170, 70]], (n - 0.5) * 2);
    return mix(c, [240, 255, 245], clamp((fbm(x * 3 + 7, y * 5, z * 3 + s) - 0.58) * 4, 0, 1) * 0.85);
  },
  sun(x, y, z, s) {
    const n = fbm(x * 4 + s, y * 4, z * 4);
    return ramp([[255, 120, 20], [255, 190, 60], [255, 240, 170]], n);
  },
};

/* 등장방형(equirectangular) 텍스처를 조금씩 그리는 작업 큐 — 화면 끊김 방지 */
const jobs = [];
function* paintJob(canvas, fn, seed) {
  const W = canvas.width, H = canvas.height, g = canvas.getContext("2d");
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const lat = (0.5 - (y + 0.5) / H) * Math.PI, cl = Math.cos(lat), sl = Math.sin(lat);
    for (let x = 0; x < W; x++) {
      const lon = ((x + 0.5) / W) * Math.PI * 2;
      const col = fn(cl * Math.cos(lon), sl, cl * Math.sin(lon), seed);
      const i = (y * W + x) * 4;
      img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
    }
    if (y % 6 === 5) yield;
  }
  g.putImageData(img, 0, 0);
}
function queuePaint(W, H, fn, seed, done) {
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  jobs.push({ it: paintJob(canvas, fn, seed), done: () => done(canvas) });
}
function runJobs(budget) {
  const start = performance.now();
  while (jobs.length && performance.now() - start < budget) {
    if (jobs[0].it.next().done) { jobs[0].done(); jobs.shift(); }
  }
}

function glowTexture(hex, inner = 0.55) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d"), [r, gg, b] = hexRgb(hex);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, `rgba(${r},${gg},${b},${inner})`);
  grad.addColorStop(0.35, `rgba(${r},${gg},${b},${inner * 0.45})`);
  grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const texOf = (canvas) => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

/* ---------------- 장면 ---------------- */
const container = $("space");
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (e) {
  $("toast").innerHTML = "⚠️ 이 브라우저에서 WebGL(3D)을 사용할 수 없습니다.";
  $("toast").classList.remove("hidden");
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight);
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 1, 30000);
camera.position.copy(HOME_POS);
scene.add(camera);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(HOME_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.minDistance = 60;
controls.maxDistance = 1600;
controls.update();

scene.add(new THREE.AmbientLight(0x4a5590, 0.55));
const sunLight = new THREE.PointLight(0xfff0dc, 3.2, 0, 0);
scene.add(sunLight);

/* 별 · 성운 */
function buildStars(count, radius, size, colors) {
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(radius * rand(0.8, 1));
    pos.set([v.x, v.y, v.z], i * 3);
    c.set(pick(colors)).multiplyScalar(rand(0.5, 1));
    col.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false }));
}
const starsFar = buildStars(5000, 9000, 1.3, ["#ffffff", "#cfe0ff", "#ffe9c4", "#ffd0d0", "#bfefff"]);
const starsNear = buildStars(700, 7000, 2.4, ["#ffffff", "#dbe7ff", "#fff1c9"]);
scene.add(starsFar, starsNear);
{
  const c = document.createElement("canvas");
  c.width = 2048; c.height = 1024;
  const g = c.getContext("2d");
  g.fillStyle = "#02030a";
  g.fillRect(0, 0, c.width, c.height);
  const blobs = [["#5b21b6", 0.22], ["#1d4ed8", 0.2], ["#be185d", 0.15], ["#0e7490", 0.15], ["#7c3aed", 0.14]];
  for (let i = 0; i < 16; i++) {
    const [hex, a] = blobs[i % blobs.length], [r, gg, b] = hexRgb(hex);
    const x = rand(0, c.width), y = rand(c.height * 0.2, c.height * 0.8), rr = rand(150, 480);
    const grad = g.createRadialGradient(x, y, 0, x, y, rr);
    grad.addColorStop(0, `rgba(${r},${gg},${b},${a})`);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
  }
  const neb = new THREE.Mesh(new THREE.SphereGeometry(12000, 48, 24),
    new THREE.MeshBasicMaterial({ map: texOf(c), side: THREE.BackSide, depthWrite: false }));
  scene.add(neb);
}

/* 본부 항성 */
const sun = new THREE.Mesh(new THREE.SphereGeometry(SUN_R, 64, 32), new THREE.MeshBasicMaterial({ color: 0xffc95a }));
scene.add(sun);
queuePaint(256, 128, SURFACE.sun, 3, (cv) => { sun.material.map = texOf(cv); sun.material.color.set(0xffffff); sun.material.needsUpdate = true; });
const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture("#ffb347", 0.9), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
sunGlow.scale.setScalar(SUN_R * 9);
scene.add(sunGlow);

/* 워프 스트리크 (여행 중 카메라 앞을 스쳐가는 빛줄기) */
const WARP_N = 420;
const warpPos = new Float32Array(WARP_N * 6);
const warpSeeds = [];
for (let i = 0; i < WARP_N; i++) {
  const a = rand(0, Math.PI * 2), r = rand(15, 180);
  warpSeeds.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, z: -rand(30, 1400), len: rand(30, 110) });
}
const warpGeo = new THREE.BufferGeometry();
warpGeo.setAttribute("position", new THREE.BufferAttribute(warpPos, 3));
const warpMat = new THREE.LineBasicMaterial({ color: 0xbfd8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const warpLines = new THREE.LineSegments(warpGeo, warpMat);
warpLines.frustumCulled = false;
camera.add(warpLines);

/* ---------------- 상태 ---------------- */
let projects = [], agents = [], realLog = [];
let network = { port: 8000, lan: false, wifi: [], tailscale: [] };
const liveLog = [];
let hover = null, selected = null;
const pickables = [];
const W = () => innerWidth, H = () => innerHeight;

/* ---------------- 행성 ---------------- */
const unitSphere = new THREE.SphereGeometry(1, 64, 32);
const orbitGeo = (() => {
  const pts = [];
  for (let i = 0; i <= 160; i++) { const a = (i / 160) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a))); }
  return new THREE.BufferGeometry().setFromPoints(pts);
})();

function ringMesh() {
  const geo = new THREE.RingGeometry(1.45, 2.45, 128, 1);
  const pos = geo.attributes.position, uv = geo.attributes.uv, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); uv.setXY(i, (v.length() - 1.45) / 1.0, 0.5); }
  const c = document.createElement("canvas");
  c.width = 256; c.height = 4;
  const g = c.getContext("2d");
  for (let x = 0; x < 256; x++) {
    const t = x / 256, band = 0.5 + 0.5 * Math.sin(t * 40) * Math.sin(t * 9 + 1);
    const a = (t < 0.05 || t > 0.97 ? 0.15 : 0.35 + band * 0.5) * (t > 0.55 && t < 0.6 ? 0.15 : 1);
    g.fillStyle = `rgba(${230 - t * 40},${190 - t * 60},255,${a})`;
    g.fillRect(x, 0, 1, 4);
  }
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: texOf(c), transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 1 }));
  mesh.rotation.x = -Math.PI / 2 + 0.42;
  mesh.rotation.y = 0.25;
  return mesh;
}

function buildPlanet(p, i, n) {
  p.angle = (i / n) * Math.PI * 2;
  p.incl = rand(-0.07, 0.07);
  p.orbitCur = orbitFor(p.progress);
  p.rCur = radiusFor(p.progress);
  p.seed = rand(0, 100);
  p.spin = rand(0.08, 0.16);
  p.pos = new THREE.Vector3();

  p.group = new THREE.Group();
  const emissive = { lava: 0.85, ice: 0.18 }[p.texture] ?? 0.06;
  p.mesh = new THREE.Mesh(unitSphere, new THREE.MeshStandardMaterial({
    color: new THREE.Color(p.color), roughness: 0.92, metalness: 0,
    emissive: new THREE.Color(0xffffff), emissiveIntensity: 0,
  }));
  p.mesh.rotation.z = 0.3;
  p.mesh.userData.ref = p;
  p.group.add(p.mesh);
  pickables.push(p.mesh);

  p.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(p.color, 0.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  p.glow.scale.setScalar(3.4);
  p.group.add(p.glow);

  if (p.rings) { p.ring = ringMesh(); p.group.add(p.ring); }
  scene.add(p.group);

  p.orbitLine = new THREE.LineLoop(orbitGeo, new THREE.LineBasicMaterial({ color: 0x8fa2ff, transparent: true, opacity: 0.13 }));
  p.orbitLine.rotation.x = p.incl;
  scene.add(p.orbitLine);

  // 저해상도 → (여행 시) 고해상도 텍스처
  const fn = SURFACE[p.texture] || SURFACE.ocean;
  const apply = (cv) => {
    const m = p.mesh.material;
    m.map = texOf(cv);
    m.emissiveMap = m.map;
    m.emissiveIntensity = emissive;
    m.color.set(0xffffff);
    m.needsUpdate = true;
  };
  queuePaint(512, 256, fn, p.seed, apply);
  p.upgrade = () => { if (!p.hires) { p.hires = true; queuePaint(1536, 768, fn, p.seed, apply); } };

  if (p.image) loadPlanetImage(p);

  // 라벨
  p.lbl = document.createElement("div");
  p.lbl.className = "lbl planet";
  p.lbl.onclick = () => travelTo(p);
  $("labels").appendChild(p.lbl);
  updatePlanetLabel(p);
}

/* Gemini 앱 이미지가 있으면: 원형으로 잘라(워터마크 제거) 빌보드로 표시 */
function loadPlanetImage(p) {
  new THREE.ImageLoader().load(p.image, (img) => {
    const side = Math.min(img.width, img.height), S = 1024;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d");
    g.beginPath();
    g.arc(S / 2, S / 2, S * (p.rings ? 0.48 : 0.42), 0, Math.PI * 2);
    g.clip();
    g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
    p.billboard = new THREE.Sprite(new THREE.SpriteMaterial({ map: texOf(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    p.billboard.scale.setScalar(2 / 0.75);
    p.billboard.userData.ref = p;
    p.group.add(p.billboard);
    pickables.push(p.billboard);
    p.mesh.visible = false;
    if (p.ring) p.ring.visible = false;
  });
}

/* ---------------- 프로젝트 접속 주소 (PC · 폰) ---------------- */
// localUrl 이 있으면 그 주소, 없으면 이 우주 사이트에서 해당 행성으로 바로 가는 링크
function projectLinks(p) {
  const local = new URL(p.localUrl || `http://localhost:${network.port}/#${p.id}`);
  const isLocalHost = ["localhost", "127.0.0.1"].includes(local.hostname);
  const swap = (ip) => { const u = new URL(local); u.hostname = ip; return u.href; };
  const phone = [];
  if (!isLocalHost) phone.push({ kind: "폰", url: local.href });      // 이미 외부 주소
  else {
    network.wifi.forEach((ip) => phone.push({ kind: "폰 · Wi-Fi", url: swap(ip) }));
    network.tailscale.forEach((ip) => phone.push({ kind: "폰 · Tailscale", url: swap(ip) }));
  }
  return { local: local.href, phone, phoneReady: !isLocalHost || network.lan };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function updatePlanetLabel(p) {
  const L = projectLinks(p);
  const ph = L.phone[0];
  p.lbl.innerHTML = `<b>${p.planet}</b><span>${p.project}</span><i style="color:${p.color}">달성 ${p.progress}%</i>
    <div class="chips">
      <a class="chip" href="${esc(L.local)}" target="_blank" rel="noopener" title="${esc(L.local)}">💻 PC</a>
      ${ph && L.phoneReady ? `<a class="chip" href="${esc(ph.url)}" target="_blank" rel="noopener" title="${esc(ph.url)}">📱 폰</a>` : ""}
    </div>`;
  p.lbl.querySelectorAll(".chip").forEach((a) => a.addEventListener("click", (e) => e.stopPropagation()));
}

function planetWorldPos(p, out = new THREE.Vector3()) {
  const lx = Math.cos(p.angle) * p.orbitCur, lz = Math.sin(p.angle) * p.orbitCur;
  return out.set(lx, -lz * Math.sin(p.incl), lz * Math.cos(p.incl));
}

function updatePlanets(dt) {
  for (const p of projects) {
    p.orbitCur = lerp(p.orbitCur, orbitFor(p.progress), Math.min(1, dt * 1.5));
    p.rCur = lerp(p.rCur, radiusFor(p.progress), Math.min(1, dt * 1.5));
    p.angle += ORBIT_SPEED * dt;
    planetWorldPos(p, p.pos);
    p.group.position.copy(p.pos);
    const s = p.rCur * (p === hover ? 1.06 : 1);
    p.group.scale.setScalar(s);
    p.mesh.rotation.y += p.spin * dt;
    p.orbitLine.scale.setScalar(p.orbitCur);
    const hl = p === hover || p === selected || focus === p;
    p.orbitLine.material.opacity = hl ? 0.55 : 0.13;
    p.orbitLine.material.color.set(hl ? p.color : 0x8fa2ff);
  }
}

/* ---------------- 우주선 에이전트 ---------------- */
const MISSIONS = {
  commander: [
    (p) => `${p.planet} 행성 진행률 점검 (${p.progress}%) — 다음 단계 계획 수립`,
    (p) => `${p.planet} 「${p.project}」 일정 재조정 및 우선순위 지시`,
    (p) => `${p.planet} 팀 브리핑 — 리스크 점검 완료`,
  ],
  atelier: [
    (p) => `${p.planet} 행성 디자인 시안 작업 중`,
    (p) => `${p.planet} 「${p.project}」 컬러 팔레트·UI 디자인 제안`,
    (p) => `${p.planet} 비주얼 에셋 이미지 생성 요청 처리`,
  ],
  scout: [
    (p) => `${p.planet} 관련 웹검색 · 레퍼런스 수집 중`,
    (p) => `${p.planet} 「${p.project}」 경쟁사·시장 자료 조사`,
    (p) => `${p.planet} 최신 트렌드 자료 수집 완료 → 본부 전송`,
  ],
  scribe: [(p) => `${p.planet} 문서 정리 (ChatGPT 연결 대기)`],
  cargo: [
    (p, q) => `${q ? q.planet : "본부"} → ${p.planet} 산출물 운반 완료`,
    (p) => `${p.planet} 빌드 결과물 통합 · 배포 준비`,
  ],
};
const SHIP_SPEED = { scout: 170, commander: 120, cargo: 95 };
const TRAIL_N = 40;
const OFFLINE_POS = new THREE.Vector3(-SUN_R - 46, 14, 34);

function buildShip(a, i) {
  a.size = a.shape === "commander" ? 17 : a.shape === "cargo" ? 15 : 12;
  const ang = (i / agents.length) * Math.PI * 2;
  a.pos = a.online ? new THREE.Vector3(Math.cos(ang) * 70, 12, Math.sin(ang) * 70) : OFFLINE_POS.clone();
  a.prevPos = a.pos.clone();
  a.state = "idle";
  a.wait = rand(0.5, 2.5);
  a.task = a.online ? "출격 준비" : "오프라인 — 본부 대기";
  a.visit = i;

  a.canvas = document.createElement("canvas");
  a.canvas.width = a.canvas.height = 160;
  a.tex = new THREE.CanvasTexture(a.canvas);
  a.tex.colorSpace = THREE.SRGBColorSpace;
  a.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.tex, transparent: true, depthWrite: false }));
  a.sprite.scale.setScalar(a.size * 2.6);
  a.sprite.userData.ref = a;
  scene.add(a.sprite);
  pickables.push(a.sprite);

  // 꼬리 궤적
  const tp = new Float32Array(TRAIL_N * 3), tc = new Float32Array(TRAIL_N * 3);
  const col = new THREE.Color(a.color);
  for (let k = 0; k < TRAIL_N; k++) {
    tp.set([a.pos.x, a.pos.y, a.pos.z], k * 3);
    const f = (k / TRAIL_N) ** 1.6;
    tc.set([col.r * f, col.g * f, col.b * f], k * 3);
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute("position", new THREE.BufferAttribute(tp, 3));
  tg.setAttribute("color", new THREE.BufferAttribute(tc, 3));
  a.trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  a.trail.frustumCulled = false;
  a.trail.visible = a.online;
  scene.add(a.trail);

  a.lbl = document.createElement("div");
  a.lbl.className = "lbl ship";
  a.lbl.style.color = a.online ? a.color : "#94a3b8";
  a.lbl.textContent = a.name + (a.online ? "" : " (오프라인)");
  a.lbl.onclick = () => travelTo(a);
  $("labels").appendChild(a.lbl);
}

function nextTarget(a) {
  if (a.shape === "commander") { a.visit = (a.visit + 1) % projects.length; return projects[a.visit]; }
  let p;
  do { p = pick(projects); } while (projects.length > 1 && p === a.target);
  return p;
}

const _v = new THREE.Vector3(), _w = new THREE.Vector3();
function shipOrbitPoint(a, angle, out) {
  const R = a.target.rCur * 1.9 + 10;
  return out.set(a.target.pos.x + Math.cos(angle) * R, a.target.pos.y + Math.sin(angle * 2) * a.target.rCur * 0.35, a.target.pos.z + Math.sin(angle) * R);
}

function launch(a) {
  a.prev = a.target;
  a.target = nextTarget(a);
  a.from = a.pos.clone();
  a.entryA = rand(0, Math.PI * 2);
  const dist = a.from.distanceTo(a.target.pos);
  a.dur = clamp(dist / (SHIP_SPEED[a.shape] || 140), 2, 9);
  a.lift = dist * rand(0.12, 0.3) * (Math.random() < 0.5 ? 1 : -0.6);
  a.side = rand(-0.3, 0.3);
  a.t = 0;
  a.state = "travel";
  a.task = `${a.target.planet} 행성으로 이동 중`;
  renderFleet();
}

function updateShip(a, dt) {
  a.prevPos.copy(a.pos);
  if (!a.online) {
    const t = performance.now() / 1000;
    a.pos.set(OFFLINE_POS.x + Math.sin(t * 0.4) * 5, OFFLINE_POS.y + Math.cos(t * 0.6) * 3, OFFLINE_POS.z);
    return;
  }
  if (a.state === "idle") { a.wait -= dt; if (a.wait <= 0) launch(a); return; }
  if (a.state === "travel") {
    a.t = Math.min(1, a.t + dt / a.dur);
    const e = a.t < 0.5 ? 2 * a.t * a.t : 1 - Math.pow(-2 * a.t + 2, 2) / 2;
    const end = shipOrbitPoint(a, a.entryA, _v);
    // 2차 베지어: 중간점을 위로 띄우고 옆으로 비틀어 3D 곡선 비행
    const mid = _w.copy(a.from).add(end).multiplyScalar(0.5);
    mid.y += a.lift;
    mid.x += (end.z - a.from.z) * a.side;
    mid.z -= (end.x - a.from.x) * a.side;
    const u = 1 - e;
    a.pos.set(
      u * u * a.from.x + 2 * u * e * mid.x + e * e * end.x,
      u * u * a.from.y + 2 * u * e * mid.y + e * e * end.y,
      u * u * a.from.z + 2 * u * e * mid.z + e * e * end.z);
    if (a.t >= 1) {
      a.state = "work";
      a.work = rand(4, 7);
      a.orbitA = a.entryA;
      a.task = pick(MISSIONS[a.id] || MISSIONS.scout)(a.target, a.prev);
      pushLive(a, a.task);
      if ((a.id === "commander" || a.id === "cargo") && Math.random() < 0.5 && a.target.progress < 100) {
        a.target.progress += 1;       // 달성률 ↑ → 행성이 본부 쪽으로 다가가며 커짐
        updatePlanetLabel(a.target);
        renderStats();
        if (selected === a.target) showPlanet(a.target);
      }
      renderFleet();
    }
  } else if (a.state === "work") {
    a.work -= dt;
    a.orbitA += dt * 0.8;
    shipOrbitPoint(a, a.orbitA, a.pos);
    if (a.work <= 0) launch(a);
  }
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
function drawShips(t) {
  for (const a of agents) {
    const g = a.canvas.getContext("2d");
    g.clearRect(0, 0, 160, 160);
    drawShip(g, a.shape, 92, 80, 0, 34, a.color, t, { offline: !a.online });
    a.tex.needsUpdate = true;
    a.sprite.position.copy(a.pos);
    a.sprite.scale.setScalar(a.size * 2.6 * (a === hover ? 1.3 : 1));
    // 화면상 진행 방향으로 회전
    const vel = _b.copy(a.pos).sub(a.prevPos);
    if (vel.lengthSq() > 1e-6) {
      _a.copy(a.pos).project(camera);
      _b.copy(a.pos).add(vel.normalize().multiplyScalar(5)).project(camera);
      const ang = Math.atan2((_b.y - _a.y) * H(), (_b.x - _a.x) * W());
      a.heading = a.shape === "saucer" ? Math.sin(ang) * 0.2 : ang;
    }
    a.sprite.material.rotation = a.heading || 0;
    // 꼬리
    if (a.online) {
      const arr = a.trail.geometry.attributes.position.array;
      arr.copyWithin(0, 3);
      arr.set([a.pos.x, a.pos.y, a.pos.z], (TRAIL_N - 1) * 3);
      a.trail.geometry.attributes.position.needsUpdate = true;
    }
  }
}

/* ---------------- 카메라 여행 ---------------- */
let focus = null;   // 따라가는 대상 (행성/우주선) — null 이면 본부 전경
let fly = null;     // 비행 중 정보
const lastFocusPos = new THREE.Vector3();
const Y_AXIS = new THREE.Vector3(0, 1, 0);

function entityPos(e) { return e === "home" ? HOME_TARGET : (e.pos || HOME_TARGET); }
function viewDistance(e) { return e === "home" ? 0 : e.group ? e.rCur * 5.2 + 18 : 55; }

function destCamPos(e, out) {
  if (e === "home") return out.copy(HOME_POS);
  const tp = entityPos(e);
  // 본부(빛) 쪽에서 바라보도록: 대상→본부 방향을 약 35° 돌리고 위로 살짝
  const dir = _v.set(-tp.x, 0, -tp.z);
  if (dir.lengthSq() < 1) dir.set(0, 0, 1);
  dir.normalize().applyAxisAngle(Y_AXIS, 0.6);
  dir.y = 0.38;
  dir.normalize();
  return out.copy(tp).addScaledVector(dir, viewDistance(e));
}

function travelTo(e) {
  if (e !== "home") {
    if (e.group) { e.upgrade(); showPlanet(e); history.replaceState(null, "", "#" + e.id); }
    else showAgent(e);
  } else {
    history.replaceState(null, "", location.pathname);
  }
  const from = camera.position.clone();
  const dest = destCamPos(e, new THREE.Vector3());
  const dist = from.distanceTo(dest);
  fly = {
    e, t: 0, from, fromTarget: controls.target.clone(),
    dur: clamp(dist / 420, 1.4, 3.2),
    arc: Math.min(220, dist * 0.35),
  };
  focus = null;
  controls.enabled = false;
  $("homeBtn").classList.toggle("hidden", e === "home");
}

function updateCamera(dt) {
  let warp = 0;
  if (fly) {
    fly.t = Math.min(1, fly.t + dt / fly.dur);
    const e = ease(fly.t);
    const dest = destCamPos(fly.e, new THREE.Vector3());
    const tgt = entityPos(fly.e);
    const mid = fly.from.clone().add(dest).multiplyScalar(0.5);
    mid.y += fly.arc;
    const u = 1 - e;
    camera.position.set(
      u * u * fly.from.x + 2 * u * e * mid.x + e * e * dest.x,
      u * u * fly.from.y + 2 * u * e * mid.y + e * e * dest.y,
      u * u * fly.from.z + 2 * u * e * mid.z + e * e * dest.z);
    controls.target.lerpVectors(fly.fromTarget, tgt, e);
    camera.lookAt(controls.target);
    warp = Math.sin(Math.PI * fly.t);
    if (fly.t >= 1) {
      focus = fly.e === "home" ? null : fly.e;
      if (focus) lastFocusPos.copy(entityPos(focus));
      controls.minDistance = focus ? (focus.group ? focus.rCur * 1.6 : 20) : 60;
      controls.enabled = true;
      fly = null;
    }
  } else if (focus) {
    // 대상과 함께 이동 (공전하는 행성을 따라가며 관찰)
    const cur = entityPos(focus);
    const delta = _w.copy(cur).sub(lastFocusPos);
    camera.position.add(delta);
    controls.target.add(delta);
    lastFocusPos.copy(cur);
  }
  camera.fov = 45 + warp * 22;
  camera.updateProjectionMatrix();
  // 워프 스트리크
  warpMat.opacity = warp * 0.9;
  $("warp").style.opacity = warp;
  if (warp > 0.01) {
    for (let i = 0; i < WARP_N; i++) {
      const s = warpSeeds[i];
      s.z += dt * 1600 * warp;
      if (s.z > -20) s.z = -1400;
      warpPos.set([s.x, s.y, s.z, s.x, s.y, s.z - s.len * (0.3 + warp * 2.5)], i * 6);
    }
    warpGeo.attributes.position.needsUpdate = true;
  }
  if (!fly) controls.update();
}

/* ---------------- 라벨 (HTML 오버레이) ---------------- */
const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _right = new THREE.Vector3();
function placeLabels() {
  _right.setFromMatrixColumn(camera.matrixWorld, 0);
  for (const p of projects) {
    _p.copy(p.pos).project(camera);
    _q.copy(p.pos).addScaledVector(_right, p.rCur).project(camera);
    const vis = _p.z < 1 && Math.abs(_p.x) < 1.2 && Math.abs(_p.y) < 1.2;
    p.lbl.classList.toggle("hide", !vis);
    if (!vis) continue;
    const sx = (_p.x * 0.5 + 0.5) * W(), sy = (-_p.y * 0.5 + 0.5) * H();
    const sr = Math.abs(_q.x - _p.x) * 0.5 * W();
    p.lbl.style.transform = `translate(-50%, 0) translate(${sx}px, ${sy + sr * 1.15 + 8}px)`;
  }
  for (const a of agents) {
    const show = a === hover || a === selected || focus === a || (a.online && a.state === "work");
    _p.copy(a.pos).project(camera);
    const vis = show && _p.z < 1 && Math.abs(_p.x) < 1.1 && Math.abs(_p.y) < 1.1;
    a.lbl.classList.toggle("hide", !vis);
    if (!vis) continue;
    const sx = (_p.x * 0.5 + 0.5) * W(), sy = (-_p.y * 0.5 + 0.5) * H();
    a.lbl.style.transform = `translate(-50%, -100%) translate(${sx}px, ${sy - 14}px)`;
  }
}

/* ---------------- UI 패널 ---------------- */
function pushLive(a, text) {
  liveLog.push({ time: nowStr(), agent: a.id, text, live: true });
  if (liveLog.length > 40) liveLog.shift();
  renderLog();
}
const agentById = (id) => agents.find((a) => a.id === id);

function renderLog() {
  const all = [...realLog.map((l) => ({ ...l, time: l.time.slice(11) || l.time })), ...liveLog];
  const ol = $("log");
  ol.innerHTML = "";
  all.slice(-40).reverse().forEach((l) => {
    const a = agentById(l.agent);
    const li = document.createElement("li");
    li.className = l.live ? "live" : "real";
    li.innerHTML = `<time>${l.time}</time><span class="who" style="color:${a ? a.color : "#ccc"}">${a ? a.name : l.agent}</span><span class="text"></span>`;
    li.querySelector(".text").textContent = l.text;
    ol.appendChild(li);
  });
}

function renderFleet() {
  const ul = $("fleet");
  if (!ul.children.length) {
    agents.forEach((a) => {
      const li = document.createElement("li");
      li.dataset.id = a.id;
      li.appendChild(shipIcon(a.shape, a.color, !a.online));
      li.insertAdjacentHTML("beforeend",
        `<div class="info"><div class="name"><span class="dot ${a.online ? "" : "off"}"></span>${a.name}<span class="ai">${a.ai}</span></div>
         <div class="role">${a.role}</div><div class="task"></div></div>`);
      li.onclick = () => travelTo(a);
      ul.appendChild(li);
    });
  }
  agents.forEach((a) => {
    const li = ul.querySelector(`[data-id="${a.id}"]`);
    li.querySelector(".task").textContent = "▸ " + a.task;
    li.classList.toggle("active", a === selected);
  });
}

function renderStats() {
  const avg = Math.round(projects.reduce((s, p) => s + p.progress, 0) / (projects.length || 1));
  const on = agents.filter((a) => a.online).length;
  $("stats").innerHTML = [
    [projects.length, "프로젝트 행성"],
    [avg + "%", "평균 달성률"],
    [`${on}/${agents.length}`, "가동 에이전트"],
  ].map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join("") +
    `<a class="stat workshop" href="prompts.html" title="Gemini 앱으로 행성 이미지 만들기"><b>🎨</b><span>행성 이미지 작업실</span></a>`;
}

function openDetail(html) {
  $("detailBody").innerHTML = html;
  $("detail").classList.remove("hidden");
  renderFleet();
}

function linksHtml(p) {
  const L = projectLinks(p);
  const row = (icon, label, url) => `
    <div class="link-row"><span>${icon} ${label}</span>
      <a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>
      <button class="copy" data-url="${esc(url)}" title="주소 복사">📋</button></div>`;
  const phones = L.phoneReady
    ? L.phone.map((x) => row("📱", x.kind, x.url)).join("") || `<div class="link-note">PC 네트워크 주소를 찾지 못했습니다.</div>`
    : `<div class="link-note">📱 폰 주소를 쓰려면 서버를 <code>python server.py 8000 --lan</code> 으로 실행하세요.</div>`;
  return `<div class="links"><b>🔗 접속 주소</b>${row("💻", "PC (로컬)", L.local)}${phones}
    ${p.localUrl ? "" : `<div class="link-note">이 프로젝트의 실제 주소는 data/projects.json 의 <code>localUrl</code> 에 넣으면 바뀝니다.</div>`}</div>`;
}

function showPlanet(p) {
  selected = p;
  const here = agents.filter((a) => a.target === p && a.online);
  const thumb = p.image ? `<img class="thumb" src="${p.image}" alt="">` : "";
  const rank = [...projects].sort((a, b) => b.progress - a.progress).indexOf(p) + 1;
  openDetail(`${thumb}
    <h3 style="color:${p.color}">🪐 ${p.planet}</h3>
    <div class="sub">${p.project}</div>
    <div class="row"><span>상태</span><span>${p.status}</span></div>
    <div class="row"><span>달성률</span><span>${p.progress}% (전체 ${rank}위)</span></div>
    <div class="row"><span>본부까지 거리</span><span>${(orbitFor(p.progress) / 100).toFixed(2)} AU</span></div>
    <div class="bar"><i style="width:${p.progress}%;background:${p.color}"></i></div>
    <p>${p.desc}</p>
    ${p.design_note ? `<p>🎨 <b>아틀리에호 디자인 노트</b><br>${p.design_note}</p>` : ""}
    <p><b>현재 배치된 우주선</b><br>${here.length ? here.map((a) => `<span class="tag" style="color:${a.color}">${a.name}</span>`).join("") : "없음"}</p>
    ${linksHtml(p)}`);
}

function showAgent(a) {
  selected = a;
  const mine = [...realLog, ...liveLog].filter((l) => l.agent === a.id).slice(-5).reverse();
  openDetail(`
    <h3 style="color:${a.color}">🚀 ${a.name}</h3>
    <div class="sub">${a.ai} 에이전트</div>
    <div class="row"><span>임무</span><span>${a.role}</span></div>
    <div class="row"><span>상태</span><span>${a.online ? "🟢 가동중" : "⚫ 오프라인"}</span></div>
    <div class="row"><span>현재 작업</span><span>${a.task}</span></div>
    <p><b>최근 활동</b><br>${mine.map((l) => "· " + l.text).join("<br>") || "아직 없음"}</p>
    ${a.online ? "" : `<p style="color:#fca5a5">ChatGPT 연결이 필요합니다. OPENAI_API_KEY 설정 후 활성화할 수 있습니다.</p>`}`);
}

$("detailBody").addEventListener("click", async (e) => {
  const btn = e.target.closest("button.copy");
  if (!btn) return;
  try { await navigator.clipboard.writeText(btn.dataset.url); btn.textContent = "✅"; }
  catch { btn.textContent = "⚠️"; }
  setTimeout(() => (btn.textContent = "📋"), 1500);
});
$("detailClose").onclick = () => { $("detail").classList.add("hidden"); selected = null; renderFleet(); };
$("homeBtn").onclick = () => { travelTo("home"); $("detail").classList.add("hidden"); selected = null; renderFleet(); };
addEventListener("keydown", (e) => { if (e.key === "Escape") $("homeBtn").onclick(); });

/* ---------------- 입력: 호버 · 클릭(드래그와 구분) ---------------- */
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function pickAt(x, y) {
  ndc.set((x / W()) * 2 - 1, -(y / H()) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObjects(pickables, false)[0];
  return hit ? hit.object.userData.ref : null;
}
let downAt = null;
renderer.domElement.addEventListener("pointerdown", (e) => { downAt = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener("pointermove", (e) => {
  hover = pickAt(e.clientX, e.clientY);
  container.classList.toggle("pointer", !!hover);
});
renderer.domElement.addEventListener("pointerup", (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) return;
  const h = pickAt(e.clientX, e.clientY);
  if (h) travelTo(h);
});

addEventListener("resize", () => {
  camera.aspect = W() / H();
  camera.updateProjectionMatrix();
  renderer.setSize(W(), H());
});

/* ---------------- 루프 ---------------- */
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;
  runJobs(10);
  sun.rotation.y += dt * 0.05;
  sunGlow.scale.setScalar(SUN_R * 9 * (1 + 0.04 * Math.sin(t * 2)));
  starsNear.material.opacity = 0.75 + 0.25 * Math.sin(t * 1.7);
  updatePlanets(dt);
  for (const a of agents) updateShip(a, dt);
  updateCamera(dt);
  drawShips(t);
  renderer.render(scene, camera);
  placeLabels();
}

/* ---------------- 데이터 로딩 ---------------- */
async function fetchState() {
  const res = await fetch("/api/state", { cache: "no-store" });
  if (!res.ok) throw new Error(res.status);
  return res.json();
}

async function init() {
  let state;
  try {
    state = await fetchState();
  } catch {
    $("toast").innerHTML = "⚠️ 서버에 연결할 수 없습니다.<br><code>python server.py</code> 실행 후<br><b>http://localhost:8000</b> 으로 접속하세요.";
    $("toast").classList.remove("hidden");
    renderer.setAnimationLoop(() => { runJobs(10); controls.update(); renderer.render(scene, camera); });
    return;
  }
  projects = state.projects;
  projects.forEach((p, i) => buildPlanet(p, i, projects.length));
  agents = state.agents;
  agents.forEach((a, i) => buildShip(a, i));
  realLog = state.log;
  network = state.network || network;
  projects.forEach(updatePlanetLabel);
  renderFleet();
  renderStats();
  renderLog();
  pushLive(agentById("commander"), "전 함대 출격 명령 — 프로젝트 순찰 시작");
  renderer.setAnimationLoop(frame);
  // 주소에 #행성id 가 있으면 그 행성으로 바로 여행
  const deep = projects.find((p) => "#" + p.id === decodeURIComponent(location.hash));
  if (deep) setTimeout(() => travelTo(deep), 600);
  setInterval(async () => {
    try { realLog = (await fetchState()).log; renderLog(); } catch { /* 무시 */ }
  }, 15000);
}

init();
