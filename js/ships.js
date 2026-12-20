/* =========================================================
 * 우주선 디자인 (Claude 제작)
 * 모든 우주선은 원점(0,0)을 중심으로 +x 방향을 바라보게 그린다.
 * size: 우주선 길이의 절반(px), t: 시간(초) — 깜빡이는 불빛/회전용
 * ========================================================= */
(function () {
  function glow(ctx, color, blur) {
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
  }

  function flame(ctx, x, y, len, w, t, color) {
    const flick = 0.75 + 0.25 * Math.sin(t * 40 + x);
    const g = ctx.createLinearGradient(x, y, x - len * flick, y);
    g.addColorStop(0, "rgba(255,255,255,0.95)");
    g.addColorStop(0.3, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y - w);
    ctx.quadraticCurveTo(x - len * flick * 0.6, y, x - len * flick, y);
    ctx.quadraticCurveTo(x - len * flick * 0.6, y, x, y + w);
    ctx.closePath();
    ctx.fill();
  }

  function metal(ctx, s, base) {
    const g = ctx.createLinearGradient(0, -s, 0, s);
    g.addColorStop(0, "#f1f5ff");
    g.addColorStop(0.45, base);
    g.addColorStop(1, "#1e2238");
    return g;
  }

  /* 1) 커맨더호 — 대형 사령선 (후퇴익, 쌍발 엔진, 함교) */
  function commander(ctx, s, color, t) {
    flame(ctx, -s * 0.75, -s * 0.28, s * 0.9, s * 0.12, t, "#fb923c");
    flame(ctx, -s * 0.75, s * 0.28, s * 0.9, s * 0.12, t, "#fb923c");
    // 날개
    ctx.fillStyle = metal(ctx, s, "#7c8199");
    ctx.beginPath();
    ctx.moveTo(s * 0.1, 0);
    ctx.lineTo(-s * 0.6, -s * 0.85);
    ctx.lineTo(-s * 0.85, -s * 0.8);
    ctx.lineTo(-s * 0.55, 0);
    ctx.lineTo(-s * 0.85, s * 0.8);
    ctx.lineTo(-s * 0.6, s * 0.85);
    ctx.closePath();
    ctx.fill();
    // 날개 끝 표시등
    ctx.fillStyle = color;
    glow(ctx, color, 8);
    ctx.fillRect(-s * 0.82, -s * 0.84, s * 0.22, s * 0.07);
    ctx.fillRect(-s * 0.82, s * 0.77, s * 0.22, s * 0.07);
    ctx.shadowBlur = 0;
    // 동체
    ctx.fillStyle = metal(ctx, s * 0.4, "#b8bfd8");
    ctx.beginPath();
    ctx.moveTo(s, 0);
    ctx.quadraticCurveTo(s * 0.4, -s * 0.32, -s * 0.75, -s * 0.36);
    ctx.lineTo(-s * 0.75, s * 0.36);
    ctx.quadraticCurveTo(s * 0.4, s * 0.32, s, 0);
    ctx.fill();
    // 줄무늬
    ctx.strokeStyle = color;
    ctx.lineWidth = s * 0.06;
    ctx.beginPath();
    ctx.moveTo(-s * 0.6, 0);
    ctx.lineTo(s * 0.55, 0);
    ctx.stroke();
    // 함교 (캐노피)
    const c = ctx.createRadialGradient(s * 0.45, -s * 0.05, 1, s * 0.4, 0, s * 0.2);
    c.addColorStop(0, "#e0f2fe");
    c.addColorStop(1, "#0369a1");
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(s * 0.38, 0, s * 0.2, s * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  /* 2) 아틀리에호 — 원반형 UFO (돔 + 회전하는 무지개 조명) */
  function saucer(ctx, s, color, t) {
    // 하부 빔 글로우
    const beam = ctx.createRadialGradient(0, s * 0.25, 0, 0, s * 0.25, s * 0.9);
    beam.addColorStop(0, color + "88");
    beam.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.arc(0, s * 0.25, s * 0.9, 0, Math.PI * 2);
    ctx.fill();
    // 원반
    ctx.fillStyle = metal(ctx, s * 0.35, "#8fa3c7");
    ctx.beginPath();
    ctx.ellipse(0, 0, s, s * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3b4563";
    ctx.beginPath();
    ctx.ellipse(0, s * 0.08, s * 0.7, s * 0.14, 0, 0, Math.PI);
    ctx.fill();
    // 회전 조명
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + t * 2.2;
      const x = Math.cos(a) * s * 0.85;
      const y = Math.sin(a) * s * 0.26;
      if (Math.sin(a) < -0.2) continue; // 뒤쪽은 숨김
      const hue = (i * 45 + t * 90) % 360;
      ctx.fillStyle = `hsl(${hue},95%,65%)`;
      glow(ctx, ctx.fillStyle, 10);
      ctx.beginPath();
      ctx.arc(x, y, s * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    // 돔
    const d = ctx.createRadialGradient(-s * 0.12, -s * 0.38, 1, 0, -s * 0.2, s * 0.45);
    d.addColorStop(0, "rgba(255,255,255,0.95)");
    d.addColorStop(0.4, color + "cc");
    d.addColorStop(1, "rgba(30,64,175,0.6)");
    ctx.fillStyle = d;
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.12, s * 0.42, s * 0.36, 0, Math.PI, 0);
    ctx.fill();
    // 붓 모양 안테나 (디자이너 표시)
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = s * 0.04;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.47);
    ctx.lineTo(s * 0.12, -s * 0.72);
    ctx.stroke();
    ctx.fillStyle = `hsl(${(t * 120) % 360},90%,65%)`;
    ctx.beginPath();
    ctx.arc(s * 0.12, -s * 0.74, s * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }

  /* 3) 스카우트호 — 소형 정찰기 (삼각 다트 + 탐사 레이더) */
  function scout(ctx, s, color, t) {
    flame(ctx, -s * 0.55, 0, s * 0.8, s * 0.14, t, "#5eead4");
    ctx.fillStyle = metal(ctx, s * 0.6, "#6b7a99");
    ctx.beginPath();
    ctx.moveTo(s, 0);
    ctx.lineTo(-s * 0.6, -s * 0.6);
    ctx.lineTo(-s * 0.4, 0);
    ctx.lineTo(-s * 0.6, s * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = s * 0.05;
    glow(ctx, color, 6);
    ctx.beginPath();
    ctx.moveTo(s * 0.85, 0);
    ctx.lineTo(-s * 0.5, -s * 0.5);
    ctx.moveTo(s * 0.85, 0);
    ctx.lineTo(-s * 0.5, s * 0.5);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#a7f3d0";
    ctx.beginPath();
    ctx.ellipse(s * 0.2, 0, s * 0.22, s * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
    // 레이더 파동
    const r = ((t * 1.2) % 1) * s * 1.6;
    ctx.strokeStyle = `rgba(52,211,153,${1 - r / (s * 1.6)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(s * 0.9, 0, r, -0.7, 0.7);
    ctx.stroke();
  }

  /* 4) 스크라이브호 — 캡슐형 (둥근 동체, 원형 창문, 깃펜 안테나) */
  function capsule(ctx, s, color, t, offline) {
    if (!offline) flame(ctx, -s * 0.8, 0, s * 0.6, s * 0.18, t, "#6ee7b7");
    ctx.fillStyle = metal(ctx, s * 0.45, "#cbd5e1");
    ctx.beginPath();
    ctx.moveTo(-s * 0.8, -s * 0.3);
    ctx.lineTo(s * 0.3, -s * 0.42);
    ctx.arc(s * 0.4, 0, s * 0.42, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(-s * 0.8, s * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillRect(-s * 0.55, -s * 0.38, s * 0.12, s * 0.76);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = offline ? "#334155" : "#e0f2fe";
      ctx.beginPath();
      ctx.arc(-s * 0.2 + i * s * 0.28, 0, s * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
    // 깃펜 안테나
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = s * 0.04;
    ctx.beginPath();
    ctx.moveTo(-s * 0.1, -s * 0.38);
    ctx.quadraticCurveTo(-s * 0.3, -s * 0.8, -s * 0.6, -s * 0.85);
    ctx.stroke();
    if (offline) {
      ctx.fillStyle = "#f87171";
      ctx.globalAlpha *= 0.5 + 0.5 * Math.sin(t * 4);
      ctx.beginPath();
      ctx.arc(-s * 0.6, -s * 0.85, s * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* 5) 카고호 — 화물선 (컨테이너 모듈 + 3연 엔진) */
  function cargo(ctx, s, color, t) {
    [-0.3, 0, 0.3].forEach((y) => flame(ctx, -s * 0.85, y * s, s * 0.6, s * 0.09, t, "#fde047"));
    ctx.fillStyle = "#4b5563";
    ctx.fillRect(-s * 0.85, -s * 0.42, s * 0.2, s * 0.84);
    const boxes = ["#eab308", "#f97316", "#38bdf8", "#a3e635"];
    for (let i = 0; i < 4; i++) {
      const x = -s * 0.62 + i * s * 0.32;
      ctx.fillStyle = boxes[i];
      ctx.fillRect(x, -s * 0.45, s * 0.28, s * 0.4);
      ctx.fillStyle = boxes[(i + 2) % 4];
      ctx.fillRect(x, s * 0.05, s * 0.28, s * 0.4);
      ctx.strokeStyle = "rgba(0,0,0,0.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x, -s * 0.45, s * 0.28, s * 0.4);
      ctx.strokeRect(x, s * 0.05, s * 0.28, s * 0.4);
    }
    // 조종실
    ctx.fillStyle = metal(ctx, s * 0.3, "#9ca3af");
    ctx.beginPath();
    ctx.moveTo(s * 0.66, -s * 0.3);
    ctx.lineTo(s, -s * 0.1);
    ctx.lineTo(s, s * 0.1);
    ctx.lineTo(s * 0.66, s * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#7dd3fc";
    ctx.fillRect(s * 0.8, -s * 0.12, s * 0.12, s * 0.24);
    // 경고등
    if (Math.sin(t * 6) > 0) {
      ctx.fillStyle = color;
      glow(ctx, color, 10);
      ctx.beginPath();
      ctx.arc(-s * 0.75, -s * 0.48, s * 0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  const SHAPES = { commander, saucer, scout, capsule, cargo };

  /** 우주선 그리기 */
  window.drawShip = function (ctx, shape, x, y, angle, size, color, t, opts = {}) {
    ctx.save();
    ctx.translate(x, y);
    // 원반형은 기울기만 살짝
    ctx.rotate(shape === "saucer" ? Math.sin(angle) * 0.15 : angle);
    if (opts.offline) ctx.globalAlpha *= 0.55;
    (SHAPES[shape] || scout)(ctx, size, color, t, opts.offline);
    ctx.restore();
  };

  /** 함대 목록용 작은 아이콘 */
  window.shipIcon = function (shape, color, offline) {
    const c = document.createElement("canvas");
    const dpr = window.devicePixelRatio || 1;
    c.width = c.height = 44 * dpr;
    c.style.width = c.style.height = "44px";
    const ctx = c.getContext("2d");
    ctx.scale(dpr, dpr);
    const tick = (now) => {
      ctx.clearRect(0, 0, 44, 44);
      drawShip(ctx, shape, 24, 22, 0, 14, color, now / 1000, { offline });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return c;
  };
})();
