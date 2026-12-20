/* =========================================================
 * Company Agent Universe — 메인 엔진 (Claude 제작)
 * 별 배경 · 행성(프로젝트) · 우주선(에이전트) 비행 · 미션 로그
 * ========================================================= */
(() => {
  const canvas = document.getElementById("space");
  const ctx = canvas.getContext("2d");
  const $ = (id) => document.getElementById(id);

  let W = 0, H = 0, DPR = 1;
  let projects = [], agents = [], realLog = [];
  const liveLog = [];
  const stars = [], shooting = [];
  let hover = null, selected = null;
  let sun = { x: 0, y: 0, r: 40 };
  let TILT = 0.42; // 궤도 타원의 세로 비율

  /* ---------------- 유틸 ---------------- */
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const nowStr = () => new Date().toTimeString().slice(0, 5);
  const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

  /* ---------------- 3D 값 노이즈 (행성 텍스처용) ---------------- */
  const PERM = new Uint8Array(512);
  {
    const p = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  }
  const fade = (t) => t * t * (3 - 2 * t);
  function hash(x, y, z) { return PERM[(PERM[(PERM[x & 255] + y) & 255] + z) & 255] / 255; }
  function noise3(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = fade(x - xi), yf = fade(y - yi), zf = fade(z - zi);
    const c = (dx, dy, dz) => hash(xi + dx, yi + dy, zi + dz);
    const x00 = lerp(c(0, 0, 0), c(1, 0, 0), xf), x10 = lerp(c(0, 1, 0), c(1, 1, 0), xf);
    const x01 = lerp(c(0, 0, 1), c(1, 0, 1), xf), x11 = lerp(c(0, 1, 1), c(1, 1, 1), xf);
    return lerp(lerp(x00, x10, yf), lerp(x01, x11, yf), zf);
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

  /* 테마별 표면 색상 함수: (x,y,z 구면좌표, seed) → [r,g,b] */
  const SURFACE = {
    ocean(x, y, z, s) {
      const n = fbm(x * 2 + s, y * 2, z * 2);
      let c = ramp([[6, 22, 74], [18, 64, 160], [40, 120, 220], [120, 190, 255]], n);
      const cl = fbm(x * 3 + s * 2, y * 6, z * 3 + 9);
      const cloud = clamp((cl - 0.55) * 4, 0, 1);
      return mix(c, [245, 250, 255], cloud * 0.9);
    },
    gas(x, y, z, s) {
      const warp = fbm(x * 2 + s, y * 2, z * 2) * 2.2;
      const band = 0.5 + 0.5 * Math.sin(y * 14 + warp * 3);
      return ramp([[52, 16, 92], [126, 34, 206], [217, 70, 239], [250, 200, 255]], band * 0.8 + fbm(x * 6, y * 30, z * 6) * 0.2);
    },
    desert(x, y, z, s) {
      const n = fbm(x * 2.5 + s, y * 2.5, z * 2.5);
      let c = ramp([[90, 22, 14], [170, 56, 30], [214, 104, 58], [240, 170, 110]], n);
      const r = ridge(x * 4 + s, y * 4, z * 4);
      if (r > 0.86) c = mix(c, [60, 14, 10], (r - 0.86) * 6);
      const dust = clamp((fbm(x * 2, y * 5 + s, z * 2) - 0.6) * 3, 0, 1);
      return mix(c, [250, 200, 150], dust * 0.5);
    },
    ice(x, y, z, s) {
      const n = fbm(x * 3 + s, y * 3, z * 3);
      let c = ramp([[120, 170, 210], [190, 225, 245], [235, 248, 255]], n);
      const r = ridge(x * 5 + s, y * 5, z * 5);
      if (r > 0.82) c = mix(c, [34, 211, 238], (r - 0.82) * 5.5);
      return c;
    },
    lava(x, y, z, s) {
      const n = fbm(x * 2.5 + s, y * 2.5, z * 2.5);
      let c = ramp([[28, 10, 6], [60, 22, 10], [90, 40, 16]], n);
      const r = ridge(x * 3.5 + s, y * 3.5, z * 3.5);
      if (r > 0.72) c = mix(c, r > 0.9 ? [255, 240, 150] : [255, 140, 20], clamp((r - 0.72) * 5, 0, 1));
      return c;
    },
    jungle(x, y, z, s) {
      const n = fbm(x * 2 + s, y * 2, z * 2);
      let c = n < 0.5 ? ramp([[4, 60, 70], [10, 120, 110]], n * 2) : ramp([[20, 110, 40], [40, 150, 50], [110, 170, 70]], (n - 0.5) * 2);
      const cloud = clamp((fbm(x * 3 + 7, y * 5, z * 3 + s) - 0.58) * 4, 0, 1);
      return mix(c, [240, 255, 245], cloud * 0.85);
    },
  };

  /* 행성 회전 프레임을 지연 생성·캐시 */
  const FRAMES = 90;
  function planetFrame(p, k) {
    p.frames = p.frames || [];
    if (p.frames[k]) return p.frames[k];
    const D = p.texSize, R = D / 2;
    const c = document.createElement("canvas");
    c.width = c.height = D;
    const g = c.getContext("2d");
    const img = g.createImageData(D, D);
    const rot = (k / FRAMES) * Math.PI * 2;
    const fn = SURFACE[p.texture] || SURFACE.ocean;
    const tilt = 0.3, ct = Math.cos(tilt), st = Math.sin(tilt);
    for (let py = 0; py < D; py++) {
      for (let px = 0; px < D; px++) {
        const nx = (px - R + 0.5) / R, ny = (py - R + 0.5) / R;
        const d2 = nx * nx + ny * ny;
        if (d2 > 1) continue;
        const nz = Math.sqrt(1 - d2);
        // 자전축 기울기 + 회전
        let x = nx, y = ny * ct - nz * st, z = ny * st + nz * ct;
        const xr = x * Math.cos(rot) - z * Math.sin(rot);
        const zr = x * Math.sin(rot) + z * Math.cos(rot);
        const col = fn(xr, y, zr, p.seed);
        const limb = 0.55 + 0.45 * Math.pow(nz, 0.5); // 가장자리 어둡게
        const i = (py * D + px) * 4;
        img.data[i] = col[0] * limb;
        img.data[i + 1] = col[1] * limb;
        img.data[i + 2] = col[2] * limb;
        img.data[i + 3] = d2 > 0.985 ? (1 - d2) / 0.015 * 255 : 255; // 안티앨리어싱
      }
    }
    g.putImageData(img, 0, 0);
    p.frames[k] = c;
    return c;
  }

  /* ---------------- 배경: 별 · 성운 · 유성 ---------------- */
  let nebula = null;
  function buildBackground() {
    stars.length = 0;
    const count = Math.floor((W * H) / 2200);
    for (let i = 0; i < count; i++) {
      const layer = Math.random() < 0.7 ? 0 : Math.random() < 0.8 ? 1 : 2;
      stars.push({
        x: Math.random() * W, y: Math.random() * H,
        r: [0.6, 1.1, 1.8][layer] * rand(0.6, 1.2),
        layer, tw: rand(0, Math.PI * 2), sp: rand(0.5, 2.5),
        hue: pick([210, 220, 40, 0, 190]),
      });
    }
    nebula = document.createElement("canvas");
    nebula.width = W; nebula.height = H;
    const g = nebula.getContext("2d");
    const blobs = [["#5b21b6", 0.18], ["#1d4ed8", 0.16], ["#be185d", 0.12], ["#0e7490", 0.12], ["#7c3aed", 0.1]];
    for (let i = 0; i < 9; i++) {
      const [col, a] = blobs[i % blobs.length];
      const x = rand(0, W), y = rand(0, H), r = rand(Math.min(W, H) * 0.25, Math.max(W, H) * 0.5);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      const [cr, cg, cb] = hexRgb(col);
      grad.addColorStop(0, `rgba(${cr},${cg},${cb},${a})`);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
    }
  }

  function drawBackground(t, dt) {
    ctx.fillStyle = "#02030a";
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(nebula, 0, 0);
    const mx = (mouse.x - W / 2) / W, my = (mouse.y - H / 2) / H;
    for (const s of stars) {
      const par = [4, 10, 20][s.layer];
      const a = 0.45 + 0.55 * Math.abs(Math.sin(t * s.sp * 0.5 + s.tw));
      ctx.fillStyle = `hsla(${s.hue},80%,${s.hue === 40 ? 80 : 90}%,${a})`;
      ctx.beginPath();
      ctx.arc((s.x - mx * par + W) % W, (s.y - my * par + H) % H, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // 유성
    if (Math.random() < dt * 0.25) {
      shooting.push({ x: rand(0, W), y: rand(0, H * 0.4), vx: rand(500, 800), vy: rand(150, 320), life: 1 });
    }
    for (let i = shooting.length - 1; i >= 0; i--) {
      const s = shooting[i];
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt * 1.2;
      if (s.life <= 0) { shooting.splice(i, 1); continue; }
      const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 0.12, s.y - s.vy * 0.12);
      g.addColorStop(0, `rgba(255,255,255,${s.life})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.12, s.y - s.vy * 0.12);
      ctx.stroke();
    }
  }

  /* ---------------- 본부 항성 (중앙) ---------------- */
  function drawSun(t) {
    const { x, y, r } = sun;
    const pul = 1 + 0.04 * Math.sin(t * 2);
    const corona = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 4 * pul);
    corona.addColorStop(0, "rgba(253,224,71,0.55)");
    corona.addColorStop(0.3, "rgba(249,115,22,0.18)");
    corona.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = corona;
    ctx.beginPath(); ctx.arc(x, y, r * 4 * pul, 0, Math.PI * 2); ctx.fill();
    const core = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
    core.addColorStop(0, "#fffbeb"); core.addColorStop(0.5, "#fde047"); core.addColorStop(1, "#f97316");
    ctx.fillStyle = core;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.font = "600 12px Malgun Gothic, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("본부 (HQ)", x, y + r + 20);
  }

  /* ---------------- 행성 ---------------- */
  function layoutPlanets() {
    const base = Math.min(W, H);
    // 좌측 함대 패널(약 290px)과 겹치지 않는 영역에 궤도 배치
    const side = W > 900 ? 300 : 30;
    const maxOrbit = Math.max(120, W / 2 - side);
    TILT = clamp((H * 0.3) / maxOrbit, 0.3, 0.5);
    sun = { x: W / 2, y: H * 0.45, r: base * 0.045 };
    const n = projects.length;
    projects.forEach((p, i) => {
      // 안쪽 궤도는 62%부터 시작 → 궤도 사이 간격 확보
      p.orbit = maxOrbit * (0.62 + (0.38 * i) / Math.max(1, n - 1));
      p.r = base * 0.036 * p.size;
      p.texSize = Math.min(256, Math.ceil(p.r * 2 * DPR));
      p.frames = [];
    });
  }

  function planetPos(p) {
    return { x: sun.x + Math.cos(p.angle) * p.orbit, y: sun.y + Math.sin(p.angle) * p.orbit * TILT };
  }

  function drawOrbits() {
    ctx.setLineDash([3, 7]);
    ctx.lineWidth = 1;
    for (const p of projects) {
      ctx.strokeStyle = p === hover || p === selected ? p.color + "aa" : "rgba(150,170,255,0.10)";
      ctx.beginPath();
      ctx.ellipse(sun.x, sun.y, p.orbit, p.orbit * TILT, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  function drawRings(p, front) {
    const { x, y } = p.pos;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.35);
    ctx.beginPath();
    if (front) ctx.rect(-p.r * 3, 0, p.r * 6, p.r * 3); else ctx.rect(-p.r * 3, -p.r * 3, p.r * 6, p.r * 3);
    ctx.clip();
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = `rgba(240,200,255,${0.5 - i * 0.1})`;
      ctx.lineWidth = p.r * (0.12 - i * 0.02);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.r * (1.45 + i * 0.2), p.r * (0.38 + i * 0.05), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlanet(p, t) {
    const { x, y } = p.pos;
    const r = p.r * (p === hover ? 1.08 : 1);
    // 대기 글로우
    const glow = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 1.7);
    const [cr, cg, cb] = hexRgb(p.color);
    glow.addColorStop(0, `rgba(${cr},${cg},${cb},0.45)`);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, r * 1.7, 0, Math.PI * 2); ctx.fill();

    const hasImg = p.img && p.img.complete && p.img.naturalWidth;
    if (p.rings && !hasImg) drawRings(p, false);

    if (hasImg) {
      // Gemini 생성 이미지: 가운데 정사각형만 사용(행성이 프레임의 약 75%),
      // 원형으로 잘라 모서리 워터마크·배경을 제거하고 screen 합성으로 검정을 투명 처리
      const iw = p.img.naturalWidth, ih = p.img.naturalHeight, side = Math.min(iw, ih);
      const s = (r * 2) / 0.75;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, p.rings ? s * 0.48 : r * 1.12, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalCompositeOperation = "screen";
      ctx.drawImage(p.img, (iw - side) / 2, (ih - side) / 2, side, side, x - s / 2, y - s / 2, s, s);
      ctx.restore();
    } else {
      const k = Math.floor(((t * p.spin) % 1 + 1) % 1 * FRAMES);
      ctx.drawImage(planetFrame(p, k), x - r, y - r, r * 2, r * 2);
    }

    // 항성 반대편 그림자
    const dx = x - sun.x, dy = y - sun.y, dl = Math.hypot(dx, dy) || 1;
    const sh = ctx.createLinearGradient(x - (dx / dl) * r, y - (dy / dl) * r, x + (dx / dl) * r, y + (dy / dl) * r);
    sh.addColorStop(0, "rgba(0,0,0,0)");
    sh.addColorStop(0.55, "rgba(0,0,8,0.25)");
    sh.addColorStop(1, "rgba(0,0,8,0.85)");
    ctx.fillStyle = sh;
    ctx.beginPath(); ctx.arc(x, y, r * 1.005, 0, Math.PI * 2); ctx.fill();

    if (p.rings && !hasImg) drawRings(p, true);

    // 이름표 + 진행률 링
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff";
    ctx.font = "700 13px Malgun Gothic, sans-serif";
    ctx.fillText(p.planet, x, y + r + 20);
    ctx.fillStyle = "rgba(200,210,255,0.75)";
    ctx.font = "11px Malgun Gothic, sans-serif";
    ctx.fillText(p.project, x, y + r + 35);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.beginPath(); ctx.arc(x, y, r * 1.28, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = p.color;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.28, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * p.progress) / 100);
    ctx.stroke();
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

  function initShips() {
    agents.forEach((a, i) => {
      const ang = (i / agents.length) * Math.PI * 2;
      a.x = sun.x + Math.cos(ang) * sun.r * 2.5;
      a.y = sun.y + Math.sin(ang) * sun.r * 1.5;
      a.angle = 0;
      a.size = a.shape === "commander" ? 17 : a.shape === "cargo" ? 15 : 12;
      a.trail = [];
      a.state = "idle";
      a.wait = rand(0.5, 2.5);
      a.task = a.online ? "출격 준비" : "오프라인 — 본부 대기";
      a.visit = i;
    });
  }

  function nextTarget(a) {
    if (a.shape === "commander") { a.visit = (a.visit + 1) % projects.length; return projects[a.visit]; }
    let p;
    do { p = pick(projects); } while (projects.length > 1 && p === a.target);
    return p;
  }

  function launch(a) {
    a.prev = a.target;
    a.target = nextTarget(a);
    a.from = { x: a.x, y: a.y };
    a.t = 0;
    const dist = Math.hypot(planetPos(a.target).x - a.x, planetPos(a.target).y - a.y);
    a.dur = clamp(dist / ({ scout: 190, commander: 120, cargo: 95 }[a.shape] || 140), 2, 9);
    a.bend = rand(-0.45, 0.45);
    a.state = "travel";
    a.task = `${a.target.planet} 행성으로 이동 중`;
    renderFleet();
  }

  function updateShip(a, dt, t) {
    if (!a.online) {
      // 오프라인: 본부 근처에서 천천히 떠다님
      a.x = sun.x - sun.r - 80 + Math.sin(t * 0.4) * 8;
      a.y = sun.y + Math.cos(t * 0.3) * 5;
      a.angle = Math.sin(t * 0.5) * 0.2;
      return;
    }
    if (a.state === "idle") {
      a.wait -= dt;
      if (a.wait <= 0) launch(a);
      return;
    }
    const tp = planetPos(a.target);
    if (a.state === "travel") {
      a.t = Math.min(1, a.t + dt / a.dur);
      const e = a.t < 0.5 ? 2 * a.t * a.t : 1 - Math.pow(-2 * a.t + 2, 2) / 2; // ease
      // 도착 지점: 행성 궤도 진입 지점
      const ex = tp.x - Math.cos(0.8) * (a.target.r + 26), ey = tp.y - Math.sin(0.8) * (a.target.r + 26);
      const mx = (a.from.x + ex) / 2 - (ey - a.from.y) * a.bend;
      const my = (a.from.y + ey) / 2 + (ex - a.from.x) * a.bend;
      const nx = (1 - e) * (1 - e) * a.from.x + 2 * (1 - e) * e * mx + e * e * ex;
      const ny = (1 - e) * (1 - e) * a.from.y + 2 * (1 - e) * e * my + e * e * ey;
      if (Math.hypot(nx - a.x, ny - a.y) > 0.3) a.angle = Math.atan2(ny - a.y, nx - a.x);
      a.x = nx; a.y = ny;
      if (a.t >= 1) {
        a.state = "work";
        a.work = rand(4, 7);
        a.orbitA = Math.atan2(a.y - tp.y, a.x - tp.x);
        a.task = pick(MISSIONS[a.id] || MISSIONS.scout)(a.target, a.prev);
        pushLive(a, a.task);
        if (a.id === "commander" || a.id === "cargo") {
          a.target.progress = Math.min(100, a.target.progress + (Math.random() < 0.5 ? 1 : 0));
          renderStats();
          if (selected === a.target) showPlanet(a.target);
        }
        renderFleet();
      }
    } else if (a.state === "work") {
      a.work -= dt;
      a.orbitA += dt * 0.9;
      const R = a.target.r + 26;
      const nx = tp.x + Math.cos(a.orbitA) * R, ny = tp.y + Math.sin(a.orbitA) * R * 0.6;
      a.angle = Math.atan2(ny - a.y, nx - a.x);
      a.x = nx; a.y = ny;
      if (a.work <= 0) launch(a);
    }
  }

  function drawShipTrail(a) {
    if (a.online && a.state !== "idle") a.trail.push({ x: a.x, y: a.y, life: 1 });
    for (let i = a.trail.length - 1; i >= 0; i--) {
      const p = a.trail[i];
      p.life -= 0.025;
      if (p.life <= 0) { a.trail.splice(i, 1); continue; }
      ctx.fillStyle = a.color + Math.floor(p.life * 120).toString(16).padStart(2, "0");
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.2 * p.life, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawShips(t) {
    for (const a of agents) {
      drawShipTrail(a);
      const s = a.size * (a === hover ? 1.25 : 1);
      drawShip(ctx, a.shape, a.x, a.y, a.angle, s, a.color, t, { offline: !a.online });
      if (a === hover || a === selected || a.state === "work" || !a.online) {
        ctx.textAlign = "center";
        ctx.font = "600 11px Malgun Gothic, sans-serif";
        ctx.fillStyle = a.online ? a.color : "#94a3b8";
        ctx.fillText(a.name + (a.online ? "" : " (오프라인)"), a.x, a.y - s - 8);
      }
    }
  }

  /* ---------------- UI ---------------- */
  function pushLive(a, text) {
    liveLog.push({ time: nowStr(), agent: a.id, text, live: true });
    if (liveLog.length > 40) liveLog.shift();
    renderLog();
  }

  function agentById(id) { return agents.find((a) => a.id === id); }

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
        li.onclick = () => showAgent(a);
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
      [avg + "%", "평균 진행률"],
      [`${on}/${agents.length}`, "가동 에이전트"],
    ].map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join("") +
      `<a class="stat workshop" href="prompts.html" title="Gemini 앱으로 행성 이미지 만들기"><b>🎨</b><span>행성 이미지 작업실</span></a>`;
  }

  function openDetail(html) {
    $("detailBody").innerHTML = html;
    $("detail").classList.remove("hidden");
    renderFleet();
  }

  function showPlanet(p) {
    selected = p;
    const here = agents.filter((a) => a.target === p && a.online);
    const thumb = p.image ? `<img class="thumb" src="${p.image}" alt="">` : "";
    openDetail(`${thumb}
      <h3 style="color:${p.color}">🪐 ${p.planet}</h3>
      <div class="sub">${p.project}</div>
      <div class="row"><span>상태</span><span>${p.status}</span></div>
      <div class="row"><span>진행률</span><span>${p.progress}%</span></div>
      <div class="bar"><i style="width:${p.progress}%;background:${p.color}"></i></div>
      <p>${p.desc}</p>
      ${p.design_note ? `<p>🎨 <b>아틀리에호 디자인 노트</b><br>${p.design_note}</p>` : ""}
      <p><b>현재 배치된 우주선</b><br>${here.length ? here.map((a) => `<span class="tag" style="color:${a.color}">${a.name}</span>`).join("") : "없음"}</p>`);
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

  $("detailClose").onclick = () => { $("detail").classList.add("hidden"); selected = null; renderFleet(); };

  /* ---------------- 입력 ---------------- */
  const mouse = { x: 0, y: 0 };
  function hitTest(x, y) {
    for (const a of agents) if (Math.hypot(a.x - x, a.y - y) < a.size + 8) return a;
    for (const p of projects) if (p.pos && Math.hypot(p.pos.x - x, p.pos.y - y) < p.r + 10) return p;
    return null;
  }
  canvas.addEventListener("mousemove", (e) => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    hover = hitTest(e.clientX, e.clientY);
    canvas.classList.toggle("pointer", !!hover);
  });
  canvas.addEventListener("click", (e) => {
    const h = hitTest(e.clientX, e.clientY);
    if (!h) return;
    h.planet ? showPlanet(h) : showAgent(h);
  });

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * DPR; canvas.height = H * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    buildBackground();
    if (projects.length) layoutPlanets();
  }
  window.addEventListener("resize", resize);

  /* ---------------- 루프 ---------------- */
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = now / 1000;
    drawBackground(t, dt);
    drawOrbits();
    for (const p of projects) { p.angle += p.speed * dt; p.pos = planetPos(p); }
    // 깊이 정렬: 항성 뒤(위쪽) 행성 → 항성 → 앞쪽 행성
    const sorted = [...projects].sort((a, b) => a.pos.y - b.pos.y);
    sorted.filter((p) => p.pos.y < sun.y).forEach((p) => drawPlanet(p, t));
    drawSun(t);
    sorted.filter((p) => p.pos.y >= sun.y).forEach((p) => drawPlanet(p, t));
    for (const a of agents) updateShip(a, dt, t);
    drawShips(t);
    requestAnimationFrame(frame);
  }

  /* ---------------- 데이터 로딩 ---------------- */
  async function fetchState() {
    const res = await fetch("/api/state", { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  }

  async function init() {
    resize();
    let state;
    try {
      state = await fetchState();
    } catch {
      $("toast").innerHTML = "⚠️ 서버에 연결할 수 없습니다.<br><code>python server.py</code> 실행 후<br><b>http://localhost:8000</b> 으로 접속하세요.";
      $("toast").classList.remove("hidden");
      requestAnimationFrame(function bg(n) { drawBackground(n / 1000, 0.016); requestAnimationFrame(bg); });
      return;
    }
    projects = state.projects.map((p, i) => ({
      ...p,
      // 60° 등간격 배치 + 모두 같은 속도로 공전 → 서로 추월하거나 겹치지 않음
      angle: (i / state.projects.length) * Math.PI * 2,
      speed: 0.03,
      spin: rand(0.012, 0.025),
      seed: rand(0, 100),
    }));
    projects.forEach((p) => {
      if (p.image) { p.img = new Image(); p.img.src = p.image; }
    });
    agents = state.agents;
    realLog = state.log;
    layoutPlanets();
    initShips();
    renderFleet();
    renderStats();
    renderLog();
    pushLive(agentById("commander"), "전 함대 출격 명령 — 프로젝트 순찰 시작");
    requestAnimationFrame(frame);
    // 실제 작업 로그 주기적 갱신
    setInterval(async () => {
      try { realLog = (await fetchState()).log; renderLog(); } catch { /* 무시 */ }
    }, 15000);
  }

  init();
})();
