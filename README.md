# 🚀 Company Agent Universe

우주 배경 위에 **행성 = 프로젝트**, **우주선 = AI 에이전트**로 회사 업무를 시각화한 웹사이트입니다.
기획서: [PLAN.md](PLAN.md)

## 실행
```bash
python server.py              # → http://localhost:8000 (이 PC 전용)
python server.py 8000 --lan   # 폰 등 다른 기기에서도 접속 (외부 기기는 보기 전용)
```

## 🔗 행성별 접속 주소 (PC · 폰)
- 각 행성 라벨의 **💻 PC / 📱 폰** 버튼, 상세 패널의 **🔗 접속 주소**(복사 버튼 포함)
- 실제 프로젝트 주소는 `data/projects.json` 에 `"localUrl": "http://localhost:3000"` 처럼 추가 →
  폰 주소는 `localhost` 를 PC의 Wi-Fi / Tailscale IP 로 바꿔 자동 생성 (외부 도메인이면 그대로 사용)
- `localUrl` 이 없으면 이 사이트에서 그 행성으로 바로 가는 링크(`/#orion` 등)를 사용
- 폰에서 안 열리면 Windows 방화벽에서 TCP 8000(또는 해당 포트) 인바운드 허용 필요

## 🌌 3D 우주 조작법
- **달성률이 높을수록** 행성이 **본부(HQ)에 가깝고 크게** 표시됩니다 (0% → 4.3 AU·작게, 100% → 1.5 AU·크게)
- 행성/우주선 **클릭** → 워프 효과와 함께 날아가 근접 관찰 (대상을 따라 이동)
- **드래그** 회전 · **휠** 확대/축소 · **ESC** 또는 「본부로 귀환」 버튼으로 전경 복귀
- 3D 엔진: Three.js r187 (`js/vendor/`, 인터넷 연결 불필요) · 이전 2D 버전: `js/legacy/main-2d.js`

## 🎨 행성 이미지 만들기 (Gemini 앱 · Plus 구독 사용)
1. 사이트 오른쪽 위 **🎨 행성 이미지 작업실** 클릭 (또는 http://localhost:8000/prompts.html)
2. 행성 카드의 **프롬프트 복사** → **Gemini 앱 열기** → 붙여넣고 전송
3. 생성된 이미지 다운로드 → 해당 카드의 점선 칸에 끌어다 놓기
4. 우주 화면 새로고침 → 반영 완료 (워터마크·배경은 원형으로 잘려 자동 처리)

## 에이전트(우주선) 작업 도구
| 명령 | 담당 | 하는 일 |
|---|---|---|
| `python tools/gemini_agents.py scout` | 🔭 스카우트호 (Gemini) | 웹검색으로 행성 레퍼런스 수집 → `research/planet_research.md` |
| `python tools/gemini_agents.py atelier` | 🎨 아틀리에호 (Gemini) | 리서치 기반 이미지 프롬프트 디자인 → `data/planet_prompts.json` |
| `python tools/generate_planets.py` | 🎨 아틀리에호 (Gemini) | 행성 이미지 생성 → `assets/planets/*.png` (생기면 사이트에 자동 반영) |
| `python tools/ask_chatgpt.py copy` | 📝 스크라이브호 (ChatGPT) | 행성 소개 문구 작성, 스크라이브호 온라인 전환 |

필요 환경변수: `GEMINI_API_KEY`, (선택) `OPENAI_API_KEY`

> ⚠️ Gemini API 무료 등급에서는 **이미지 생성**과 **Google 검색 그라운딩**이 할당량 0이라 동작하지 않습니다.
> Google AI Studio에서 결제(유료 등급)를 활성화한 뒤 위 명령을 다시 실행하면 실제 웹검색·이미지로 교체됩니다.
> 그 전까지 행성은 아틀리에호의 디자인을 바탕으로 코드(Canvas)로 렌더링됩니다.

## 구조
```
index.html          화면 구조
css/style.css       우주 테마 UI
js/ships.js         우주선 5종 디자인 (커맨더 · 원반 · 정찰기 · 캡슐 · 화물선)
js/main.js          별 배경 · 행성 렌더링/궤도 · 우주선 비행 AI · 미션 로그
server.py           Python 웹서버 + /api/state, /api/log
data/               projects.json(행성) · agents.json(우주선) · mission_log.json · planet_prompts.json
research/           스카우트호 리서치 보고서
tools/              에이전트 작업 스크립트
```

## 행성·우주선 추가/수정
- 행성(프로젝트): `data/projects.json` — `texture`: ocean / gas / desert / ice / lava / jungle
- 우주선(에이전트): `data/agents.json` — `shape`: commander / saucer / scout / capsule / cargo
- 진행사항 기록: `POST /api/log` `{"agent":"commander","text":"..."}`
