"""스크라이브호(ChatGPT) — 문서·카피라이팅 담당 에이전트

    python tools/ask_chatgpt.py copy     # 행성(프로젝트)별 소개 문구 작성 → data/projects.json 의 desc 갱신

환경변수: OPENAI_API_KEY (필수), OPENAI_MODEL (선택, 기본 gpt-5-mini)
OPENAI_API_KEY 가 있으면 data/agents.json 에서 스크라이브호를 온라인으로 전환한다.
"""
import datetime
import json
import os
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROJECTS = ROOT / "data" / "projects.json"
AGENTS = ROOT / "data" / "agents.json"
LOG = ROOT / "data" / "mission_log.json"


def log(text):
    entries = json.loads(LOG.read_text(encoding="utf-8"))
    entries.append({"time": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
                    "agent": "scribe", "text": text})
    LOG.write_text(json.dumps(entries, ensure_ascii=False, indent=2), encoding="utf-8")


def ask(prompt):
    key = os.environ.get("OPENAI_API_KEY") or sys.exit("OPENAI_API_KEY 환경변수가 필요합니다.")
    body = {"model": os.environ.get("OPENAI_MODEL", "gpt-5-mini"),
            "messages": [{"role": "user", "content": prompt}],
            "response_format": {"type": "json_object"}}
    req = urllib.request.Request("https://api.openai.com/v1/chat/completions",
                                 data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json",
                                          "Authorization": f"Bearer {key}"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)["choices"][0]["message"]["content"]


def copy():
    projects = json.loads(PROJECTS.read_text(encoding="utf-8"))
    listing = "\n".join(f"- {p['id']}: {p['planet']} / {p['project']} / {p['desc']}" for p in projects)
    result = json.loads(ask(
        "우주 테마 회사 대시보드의 각 행성(프로젝트) 소개 문구를 한국어 한두 문장으로, "
        "우주 탐사 비유를 살려 작성하세요. JSON {\"<id>\": \"<문구>\"} 로만 답하세요.\n" + listing))
    for p in projects:
        p["desc"] = result.get(p["id"], p["desc"])
    PROJECTS.write_text(json.dumps(projects, ensure_ascii=False, indent=2), encoding="utf-8")
    agents = json.loads(AGENTS.read_text(encoding="utf-8"))
    for a in agents:
        if a["id"] == "scribe":
            a["online"] = True
    AGENTS.write_text(json.dumps(agents, ensure_ascii=False, indent=2), encoding="utf-8")
    log(f"행성 {len(projects)}개 소개 문구 작성 완료 — 스크라이브호 온라인 전환")
    print("완료")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "copy":
        copy()
    else:
        sys.exit(__doc__)
