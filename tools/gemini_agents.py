"""Gemini 에이전트 호출 도구 (스카우트호 · 아틀리에호)

  python tools/gemini_agents.py scout    # 웹검색(Google Search 그라운딩)으로 행성 레퍼런스 수집
  python tools/gemini_agents.py atelier  # 리서치 기반 행성 이미지 프롬프트 디자인

환경변수: GEMINI_API_KEY (필수), GEMINI_TEXT_MODEL (선택)
"""
import datetime
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROJECTS = ROOT / "data" / "projects.json"
RESEARCH = ROOT / "research" / "planet_research.md"
PROMPTS = ROOT / "data" / "planet_prompts.json"
LOG = ROOT / "data" / "mission_log.json"
API = "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent"
MODELS = [m for m in [os.environ.get("GEMINI_TEXT_MODEL") if "pro" not in os.environ.get("GEMINI_TEXT_MODEL", "") else None,
                      "gemini-3.8-flash", "gemini-3-flash-preview", "gemini-flash-latest"] if m]


def log(agent, text):
    entries = json.loads(LOG.read_text(encoding="utf-8")) if LOG.exists() else []
    entries.append({"time": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
                    "agent": agent, "text": text})
    LOG.write_text(json.dumps(entries, ensure_ascii=False, indent=2), encoding="utf-8")


def call(prompt, *, search=False, json_out=False):
    import gemini_gate as gate
    try:  # 글 작업은 무료 키로만 (무료 키를 아직 안 넣었으면 대시보드 승인)
        key = gate.text_key("companyagent", "행성 조사 · 프롬프트 쓰기")
    except (gate.NeedApproval, gate.NoKey) as e:
        sys.exit(f"{e}")
    body = {"contents": [{"parts": [{"text": prompt}]}]}
    if search:
        body["tools"] = [{"google_search": {}}]
    if json_out:
        body["generationConfig"] = {"responseMimeType": "application/json"}
    errs = []
    for model in MODELS:
        req = urllib.request.Request(API.format(model), data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json",
                                              "x-goog-api-key": key})
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                data = json.load(r)
        except urllib.error.HTTPError as e:
            errs.append(f"{model}: HTTP {e.code} {e.read()[:300]!r}")
            continue
        except Exception as e:
            errs.append(f"{model}: {e}")
            continue
        cand = data["candidates"][0]
        text = "".join(p.get("text", "") for p in cand["content"]["parts"])
        sources = []
        for ch in cand.get("groundingMetadata", {}).get("groundingChunks", []):
            web = ch.get("web", {})
            if web.get("uri"):
                sources.append((web.get("title", ""), web["uri"]))
        queries = cand.get("groundingMetadata", {}).get("webSearchQueries", [])
        return model, text, sources, queries
    if search:  # 무료 등급은 검색 그라운딩 할당량이 0 → 검색 없이 재시도
        print("⚠️ Google 검색 그라운딩 불가(할당량) → Gemini 자체 지식으로 진행")
        model, text, _, _ = call(prompt, search=False, json_out=json_out)
        return model, text, None, []
    sys.exit("Gemini 호출 실패:\n" + "\n".join(errs))


def planets_desc():
    projects = json.loads(PROJECTS.read_text(encoding="utf-8"))
    return "\n".join(f"- {p['id']} ({p['planet']}, 프로젝트: {p['project']}): {p['theme']}"
                     for p in projects)


def scout():
    prompt = f"""당신은 우주 테마 회사 웹사이트의 '스카우트호'(자료수집 담당) 에이전트입니다.
아래 6개 행성 테마 각각에 대해 Google 검색으로 실제 천체(NASA/ESA 관측 이미지, 예: 해왕성,
목성·토성 고리, 화성 협곡, 유로파 얼음 표면, 이오 화산, 외계행성 상상도)와
행성 일러스트 레퍼런스를 조사하세요.

{planets_desc()}

한국어 마크다운으로, 행성별로 다음 형식을 지켜 작성하세요(인사말 없이 본문만):
### <id> (<한글이름>)
- 참고 천체:
- 시각 특징 키워드:
- 디자인 제안:
"""
    model, text, sources, queries = call(prompt, search=True)
    mode = ("Google 검색 그라운딩" if sources is not None
            else "⚠️ 웹검색 불가(API 무료 등급) — Gemini 자체 지식 기반")
    sources = sources or []
    out = [f"# 🔭 스카우트호 리서치 보고서\n\n> 담당: Gemini ({model}) · {mode}\n"
           f"> 생성: {datetime.datetime.now():%Y-%m-%d %H:%M}\n", text.strip()]
    if queries:
        out.append("\n## 실행한 검색어\n" + "\n".join(f"- {q}" for q in queries))
    if sources:
        out.append("\n## 출처 (웹검색 결과)\n" + "\n".join(f"- [{t}]({u})" for t, u in sources))
    RESEARCH.write_text("\n\n".join(out) + "\n", encoding="utf-8")
    if sources:
        log("scout", f"웹검색 {len(queries)}건 · 출처 {len(sources)}개 수집 → planet_research.md")
    else:
        log("scout", "행성 레퍼런스 리서치 완료 → planet_research.md (실시간 웹검색 불가, Gemini 지식 기반)")
    print(f"완료: {RESEARCH} (검색 {len(queries)}건, 출처 {len(sources)}개)")


def atelier():
    research = RESEARCH.read_text(encoding="utf-8") if RESEARCH.exists() else ""
    prompt = f"""당신은 우주 테마 회사 웹사이트의 '아틀리에호'(디자인 담당) 에이전트입니다.
아래 리서치를 바탕으로 각 행성 이미지 생성용 영어 프롬프트를 디자인하세요.

행성:
{planets_desc()}

리서치:
{research}

요구사항: 웹 위에 올릴 행성 이미지 — 하나의 구형 행성이 정중앙, 가장자리에 여백(행성 지름이
이미지의 약 75%), 완전한 순수 검정(#000000) 배경, 별/텍스트/로고/테두리 없음, 한쪽에서 빛을
받아 입체감 있는 명암과 대기 림 글로우, 사실적인 고퀄리티 디지털 일러스트, 정사각형.
andromeda 만 고리를 포함(고리도 이미지 안에 다 들어오게).

다음 JSON 형식으로만 출력:
{{"style": "<공통 스타일, 영어>", "planets": [{{"id": "orion", "name_ko": "오리온", "prompt": "<영어>", "design_note_ko": "<한국어 한 줄 설명>"}}]}}
6개 id 모두 포함."""
    model, text, _, _ = call(prompt, json_out=True)
    data = json.loads(text)
    PROMPTS.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    log("atelier", f"행성 {len(data['planets'])}개 이미지 프롬프트 디자인 완료 ({model})")
    print(f"완료: {PROMPTS}")


if __name__ == "__main__":
    {"scout": scout, "atelier": atelier}.get(sys.argv[1] if len(sys.argv) > 1 else "",
                                             lambda: sys.exit(__doc__))()
