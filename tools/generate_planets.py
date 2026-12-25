"""아틀리에호(Gemini) — 행성 이미지 생성기

data/planet_prompts.json 의 프롬프트로 Gemini 이미지 모델을 호출해
assets/planets/<id>.png 를 만든다. 표준 라이브러리만 사용.

사용법:
    python tools/generate_planets.py            # 없는 이미지만 생성
    python tools/generate_planets.py --force    # 전부 다시 생성
    python tools/generate_planets.py orion vega # 특정 행성만
환경변수: GEMINI_API_KEY (필수), GEMINI_IMAGE_MODEL (선택)
"""
import base64
import datetime
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROMPTS = ROOT / "data" / "planet_prompts.json"
OUT_DIR = ROOT / "assets" / "planets"
LOG = ROOT / "data" / "mission_log.json"

MODELS = [m for m in [os.environ.get("GEMINI_IMAGE_MODEL"),
                      "gemini-3.1-flash-image",
                      "gemini-2.5-flash-image"] if m and "pro" not in m]  # Pro 이미지 모델은 유료라 쓰지 않는다
API = "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent"


def log(agent, text):
    entries = json.loads(LOG.read_text(encoding="utf-8")) if LOG.exists() else []
    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    entries.append({"time": now, "agent": agent, "text": text})
    LOG.write_text(json.dumps(entries, ensure_ascii=False, indent=2), encoding="utf-8")


def generate(prompt, key):
    body = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseModalities": ["TEXT", "IMAGE"]},
    }).encode()
    last_err = None
    for model in MODELS:
        req = urllib.request.Request(API.format(model), data=body, method="POST",
                                     headers={"Content-Type": "application/json",
                                              "x-goog-api-key": key})
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                data = json.load(r)
        except urllib.error.HTTPError as e:
            last_err = f"{model}: HTTP {e.code} {e.read()[:200]!r}"
            continue
        except Exception as e:  # 네트워크 오류 등
            last_err = f"{model}: {e}"
            continue
        for cand in data.get("candidates", []):
            for part in cand.get("content", {}).get("parts", []):
                inline = part.get("inlineData") or part.get("inline_data")
                if inline and inline.get("data"):
                    return model, base64.b64decode(inline["data"])
        last_err = f"{model}: 이미지 없음"
    raise RuntimeError(last_err)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    force = "--force" in sys.argv
    cfg = json.loads(PROMPTS.read_text(encoding="utf-8"))
    style = cfg.get("style", "")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    todo = [p["id"] for p in cfg["planets"] if (not args or p["id"] in args) and (force or not (OUT_DIR / f"{p['id']}.png").exists())]
    if not todo:
        return print("새로 만들 행성 이미지가 없어요.")
    import gemini_gate as gate
    try:  # 이미지 생성은 유료(장당 약 0.04달러) → 대시보드 「제미나이 결제 승인」을 받은 뒤에만
        key = gate.paid_key("companyagent", f"행성 이미지 {len(todo)}장", f"약 {0.04 * len(todo):.2f}달러", detail=",".join(todo))
    except (gate.NeedApproval, gate.NoKey) as e:
        print(e)
        sys.exit(3)

    for p in cfg["planets"]:
        pid = p["id"]
        if args and pid not in args:
            continue
        out = OUT_DIR / f"{pid}.png"
        if out.exists() and not force:
            print(f"[건너뜀] {pid} (이미 있음)")
            continue
        prompt = f"{p['prompt']}\n\nStyle: {style}"
        print(f"[생성중] {pid} ...", flush=True)
        try:
            model, img = generate(prompt, key)
        except RuntimeError as e:
            print(f"[실패] {pid}: {e}")
            log("atelier", f"{pid} 행성 이미지 생성 실패")
            continue
        out.write_bytes(img)
        print(f"[완료] {pid} ← {model} ({len(img)//1024} KB)")
        log("atelier", f"{pid} 행성 이미지 생성 완료 ({model})")


if __name__ == "__main__":
    main()
