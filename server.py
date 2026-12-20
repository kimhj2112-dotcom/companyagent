"""Company Agent Universe — 웹 서버 (표준 라이브러리만 사용)

    python server.py              # http://localhost:8000 (이 PC 전용)
    python server.py 8000 --lan   # 폰 등 다른 기기에서도 접속 (보기 전용)

API
  GET  /api/state  → 프로젝트(행성) · 에이전트(우주선) · 미션로그 · 행성이미지 목록
  POST /api/log    → {"agent": "commander", "text": "..."} 미션로그 추가
"""
import datetime
import ipaddress
import json
import socket
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
PLANET_DIR = ROOT / "assets" / "planets"
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp"}
MAGIC = {b"\x89PNG\r\n\x1a\n": ".png", b"\xff\xd8\xff": ".jpg", b"RIFF": ".webp"}
MAX_UPLOAD = 20 * 1024 * 1024


def network_addresses():
    """PC의 IPv4 주소를 Wi-Fi(사설망)와 Tailscale(100.64.0.0/10)로 분류"""
    try:
        ips = {i[4][0] for i in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)}
    except OSError:
        ips = set()
    ts_net = ipaddress.ip_network("100.64.0.0/10")
    out = {"wifi": [], "tailscale": []}
    for ip in sorted(ips):
        addr = ipaddress.ip_address(ip)
        if addr.is_loopback or addr.is_link_local:
            continue
        out["tailscale" if addr in ts_net else "wifi"].append(ip)
    return out


def read_json(name, default):
    path = DATA / name
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


class Handler(SimpleHTTPRequestHandler):
    port = 8000
    lan = False
    def _send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split("?")[0] == "/api/prompts":
            return self._send_json(read_json("planet_prompts.json", {}))
        if self.path.split("?")[0] == "/api/state":
            images = {}
            for p in sorted(PLANET_DIR.glob("*.*"), key=lambda f: f.stat().st_mtime):
                if p.suffix.lower() in IMAGE_EXT:  # 최신 파일 우선, ?v= 로 캐시 무효화
                    images[p.stem] = f"assets/planets/{p.name}?v={int(p.stat().st_mtime)}"
            prompts = {p["id"]: p for p in read_json("planet_prompts.json", {}).get("planets", [])}
            projects = read_json("projects.json", [])
            for proj in projects:
                proj["image"] = images.get(proj["id"])
                proj["design_note"] = prompts.get(proj["id"], {}).get("design_note_ko")
            return self._send_json({
                "projects": projects,
                "agents": read_json("agents.json", []),
                "log": read_json("mission_log.json", [])[-50:],
                "network": {"port": self.port, "lan": self.lan, **network_addresses()},
            })
        if self.path.startswith(("/data/", "/tools/", "/server.py", "/.git")):
            return self.send_error(404)
        return super().do_GET()

    def _upload_planet(self, pid):
        """Gemini 앱에서 받은 행성 이미지 업로드 → assets/planets/<id>.<ext>"""
        ids = {p["id"]: p for p in read_json("projects.json", [])}
        if pid not in ids:
            return self._send_json({"error": "알 수 없는 행성 id"}, 404)
        length = int(self.headers.get("Content-Length", 0))
        if not 0 < length <= MAX_UPLOAD:
            return self._send_json({"error": "이미지는 20MB 이하만 가능"}, 413)
        data = self.rfile.read(length)
        ext = next((e for magic, e in MAGIC.items() if data.startswith(magic)), None)
        if ext == ".webp" and data[8:12] != b"WEBP":
            ext = None
        if not ext:
            return self._send_json({"error": "PNG / JPG / WEBP 이미지만 가능"}, 415)
        PLANET_DIR.mkdir(parents=True, exist_ok=True)
        for old in PLANET_DIR.glob(f"{pid}.*"):
            old.unlink()
        (PLANET_DIR / f"{pid}{ext}").write_bytes(data)
        log = read_json("mission_log.json", [])
        log.append({"time": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"), "agent": "atelier",
                    "text": f"{ids[pid]['planet']} 행성 이미지 적용 (Gemini 앱 생성)"})
        (DATA / "mission_log.json").write_text(
            json.dumps(log, ensure_ascii=False, indent=2), encoding="utf-8")
        return self._send_json({"ok": True, "file": f"{pid}{ext}"}, 201)

    def do_POST(self):
        # 쓰기(로그 기록·이미지 업로드)는 이 PC에서만 허용 — 폰 등 외부 기기는 보기 전용
        if self.client_address[0] not in ("127.0.0.1", "::1"):
            return self._send_json({"error": "외부 기기에서는 보기만 가능합니다"}, 403)
        if self.path.startswith("/api/planet-image/"):
            return self._upload_planet(self.path.rsplit("/", 1)[-1])
        if self.path != "/api/log":
            return self.send_error(404)
        try:
            length = min(int(self.headers.get("Content-Length", 0)), 10_000)
            payload = json.loads(self.rfile.read(length) or b"{}")
            agent, text = str(payload["agent"])[:40], str(payload["text"])[:300]
        except (ValueError, KeyError):
            return self._send_json({"error": "agent, text 필요"}, 400)
        log = read_json("mission_log.json", [])
        entry = {"time": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
                 "agent": agent, "text": text}
        log.append(entry)
        (DATA / "mission_log.json").write_text(
            json.dumps(log, ensure_ascii=False, indent=2), encoding="utf-8")
        return self._send_json(entry, 201)

    def log_message(self, fmt, *args):
        pass  # 콘솔을 조용하게


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    port = int(args[0]) if args else 8000
    # --lan : 폰 등 다른 기기에서도 접속 가능 (기본은 이 PC 전용)
    host = "0.0.0.0" if "--lan" in sys.argv else "127.0.0.1"
    Handler.port, Handler.lan = port, host == "0.0.0.0"
    server = ThreadingHTTPServer((host, port), partial(Handler, directory=str(ROOT)))
    print(f"🚀 Company Agent Universe → http://localhost:{port}")
    if host == "0.0.0.0":
        net = network_addresses()
        for kind, ips in (("Wi-Fi", net["wifi"]), ("Tailscale", net["tailscale"])):
            for ip in ips:
                print(f"📱 {kind} → http://{ip}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n서버 종료")


if __name__ == "__main__":
    main()
