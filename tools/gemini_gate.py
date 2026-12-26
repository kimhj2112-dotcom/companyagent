"""제미나이 결제 관문 — 돈이 드는 제미나이 호출은 사용자 승인을 받은 뒤에만 한다.

원본: whatareaidoing/gemini_gate.py. 프로젝트마다 같은 파일을 복사해 둔다
(고친 뒤 `python whatareaidoing/gemini_gate.py --copy` 로 모든 프로젝트에 다시 복사).

키 두 가지
  GEMINI_API_KEY    무료 키 — 결제를 연결하지 않은 프로젝트의 키 (set-free-gemini-key 로 넣는다).
                    글 · 분석 같은 무료 등급 호출에 쓴다. 넣은 뒤에는 승인 없이 쓴다.
  GEMINI_PAID_KEY   결제 키 — 이미지 · 노래(Lyria) · 영상처럼 돈이 드는 호출에만, 승인 받은 뒤에 쓴다.
                    (예전 이름 GEMINI_MUSIC_KEY 도 읽는다)

쓰는 법 (프로젝트 코드)
  import gemini_gate as gate
  key = gate.text_key("writebase", "자료 조사")                         # 글 · 분석
  key = gate.paid_key("makelong", "발표자 이미지 6장", "약 0.24달러", detail=slug)  # 돈이 드는 것
  → 승인이 없으면 gate.NeedApproval 을 던진다 (메시지에 무엇 · 얼마 · 승인하는 곳이 들어 있다).
    같은 작업을 승인 뒤 다시 부르면 그때 키를 돌려준다.

노래(Lyria · make_song.py)는 사용자가 정해서 승인 없이 바로 진행한다 (is_song · 요금 기록은 spent.jsonl 에 남는다).
이미지 · 영상 · 그 밖의 유료 호출은 그대로 승인을 받는다.

승인하는 곳: 대시보드(PC http://127.0.0.1:8766/gemini.html · 폰은 대시보드 주소 뒤에 /gemini.html).
Claude(에이전트)는 승인을 스스로 하지 않는다 — 사용자에게 무엇 · 얼마인지 말하고 기다린다.

기록 (PC마다 따로): ~/.config/gemini-gate/
  pending.json    승인 기다리는 것      approvals.json  승인한 것(남은 횟수 · 끝나는 때)
  spent.jsonl     실제로 결제 키를 꺼내 준 기록     free-key        무료 키를 넣었다는 표시(set-free-gemini-key가 만든다)
"""

import hashlib
import json
import os
import sys
import time
from pathlib import Path

DIR = Path.home() / ".config" / "gemini-gate"
PENDING = DIR / "pending.json"
APPROVALS = DIR / "approvals.json"
SPENT = DIR / "spent.jsonl"
FREE_MARK = DIR / "free-key"
WHERE = "대시보드의 「제미나이 결제 승인」(http://127.0.0.1:8766/gemini.html, 폰은 대시보드 주소 뒤에 /gemini.html)"


class NeedApproval(RuntimeError):
    """돈이 드는 호출인데 승인이 없다. 작업을 멈추고 사용자에게 알린다."""


class NoKey(RuntimeError):
    pass


# ---------- 키 읽기 ----------

def _env(name):
    v = os.environ.get(name, "").strip()
    if not v and os.name == "nt":  # setx 로 넣은 직후에도 서버를 다시 켜지 않아도 되게
        try:
            import winreg
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as k:
                v = str(winreg.QueryValueEx(k, name)[0]).strip()
        except OSError:
            pass
    if not v:  # 리눅스: set-free-gemini-key · makemusic save-key.sh 가 저장한 곳
        for f in (Path.home() / ".config/environment.d/60-gemini.conf", Path.home() / ".config/makemusic/keys.env"):
            try:
                for row in f.read_text(encoding="utf-8").splitlines():
                    k, _, val = row.partition("=")
                    if k.strip().removeprefix("export ").strip() == name:
                        v = val.strip().strip("'\"")
            except OSError:
                pass
    return v


def free_key_set():
    return FREE_MARK.exists()


def text_key(project, what):
    """글 · 분석용 키. 무료 키를 넣어 두었으면 그대로, 아니면(지금 키에 결제가 붙어 있을 수 있음) 승인을 받는다."""
    key = _env("GEMINI_API_KEY")
    if not key:
        raise NoKey("GEMINI_API_KEY 가 없어요. whatareaidoing 의 set-free-gemini-key 로 무료 키를 넣어 주세요.")
    if not free_key_set():
        _approve(project, what, "1회 몇 원 안팎",
                 note="지금 GEMINI_API_KEY 에 결제가 연결돼 있어요. 무료 키로 바꾸면(set-free-gemini-key) 승인 없이 됩니다.",
                 detail="text")
    return key


SONG_WORDS = ("노래", "lyria", "song", "music", "음악")


def is_song(what):
    """노래 만들기 · 편집 호출인가 — 사용자가 노래는 승인 없이 진행하기로 정했다."""
    w = (what or "").lower()
    return any(k in w for k in SONG_WORDS)


def paid_key(project, what, cost, detail=""):
    """돈이 드는 호출(이미지 · 노래 · 영상 · 유료 모델)용 키. 승인이 있을 때만 돌려준다 (노래는 승인 없이)."""
    if is_song(what):
        _log_spent(project, what, cost, detail, auto=True)
    else:
        _approve(project, what, cost, detail=detail)
    key = _env("GEMINI_PAID_KEY") or _env("GEMINI_MUSIC_KEY") or ("" if free_key_set() else _env("GEMINI_API_KEY"))
    if not key:
        raise NoKey("결제 키(GEMINI_PAID_KEY)가 없어요. 승인은 됐지만 돈이 드는 호출을 할 키가 없습니다.")
    return key


def is_paid_model(model):
    m = (model or "").lower()
    return any(w in m for w in ("image", "imagen", "veo", "lyria", "pro", "omni", "tts"))


# ---------- 승인 ----------

def _id(project, what, detail):
    return hashlib.sha1(f"{project}|{what}|{detail}".encode("utf-8")).hexdigest()[:10]


def _read(path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write(path, data):
    DIR.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, path)


def _log_spent(project, what, cost, detail, auto=False):
    DIR.mkdir(parents=True, exist_ok=True)
    rec = {"t": time.strftime("%Y-%m-%d %H:%M:%S"), "project": project, "what": what,
           "cost": cost, "detail": str(detail)[:80]}
    if auto:
        rec["auto"] = "노래 — 승인 없이"
    with SPENT.open("a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")


def _approve(project, what, cost, note="", detail=""):
    rid = _id(project, what, detail)
    now = time.time()
    approvals = _read(APPROVALS, {})
    approvals = {k: a for k, a in approvals.items() if a.get("until", 0) > now and a.get("left", 0) > 0}
    for k in (rid, _id(project, what, "*")):  # 이번 것 → 「오늘 이 작업 계속」
        a = approvals.get(k)
        if a:
            a["left"] -= 1
            _write(APPROVALS, approvals)
            pending = _read(PENDING, {})
            if pending.pop(rid, None) is not None:
                _write(PENDING, pending)
            _log_spent(project, what, cost, detail)
            return
    _write(APPROVALS, approvals)
    pending = _read(PENDING, {})
    if rid not in pending:
        pending[rid] = {"project": project, "what": what, "cost": cost, "note": note,
                        "detail": str(detail)[:200], "asked": time.strftime("%Y-%m-%d %H:%M:%S")}
        _write(PENDING, pending)
        _notify(f"{project}: {what} ({cost})")
    raise NeedApproval(f"돈이 드는 제미나이 작업이라 멈췄어요 — {project} · {what} · {cost}. "
                       f"{note + ' ' if note else ''}승인: {WHERE}. 승인한 뒤 같은 작업을 다시 하면 됩니다. (요청 {rid})")


def _notify(text):
    if os.name == "nt":
        return
    try:
        import subprocess
        subprocess.run(["notify-send", "제미나이 결제 승인 필요", text], timeout=5, capture_output=True)
    except Exception:
        pass


# ---------- 대시보드가 쓰는 함수 ----------

def state():
    now = time.time()
    approvals = {k: a for k, a in _read(APPROVALS, {}).items() if a.get("until", 0) > now and a.get("left", 0) > 0}
    spent = []
    try:
        spent = [json.loads(l) for l in SPENT.read_text(encoding="utf-8").splitlines()[-30:]]
    except (OSError, ValueError):
        pass
    return {"pending": _read(PENDING, {}), "approvals": approvals, "spent": spent[::-1], "free_key": free_key_set()}


def decide(rid, how):
    """how: once(이번 한 번) · today(오늘 이 작업 계속) · deny(거절)"""
    pending = _read(PENDING, {})
    p = pending.pop(rid, None)
    if p is None:
        return False
    _write(PENDING, pending)
    if how == "deny":
        return True
    approvals = _read(APPROVALS, {})
    end_of_day = time.mktime(time.strptime(time.strftime("%Y-%m-%d") + " 23:59:59", "%Y-%m-%d %H:%M:%S"))
    if how == "today":
        approvals[_id(p["project"], p["what"], "*")] = {**p, "detail": "*", "left": 999, "until": end_of_day}
    else:
        approvals[rid] = {**p, "left": 1, "until": time.time() + 24 * 3600}
    _write(APPROVALS, approvals)
    return True


def revoke(rid):
    approvals = _read(APPROVALS, {})
    if approvals.pop(rid, None) is None:
        return False
    _write(APPROVALS, approvals)
    return True


# ---------- 원본을 프로젝트에 복사 ----------

COPIES = [  # (저장소, 그 안의 자리)
    ("makemusic", "studio"), ("makelong", "tools"), ("allaboutdeploy", "."), ("writebase", "collectors"),
    ("projectmerge", "tools"), ("companyagent", "tools"), ("higsmake", "tools"), ("writebetter", "tools"), ("stylemake", "."),
]

if __name__ == "__main__" and "--copy" in sys.argv:
    src = Path(__file__).resolve()
    for repo, sub in COPIES:
        d = src.parent.parent / repo / sub
        if d.is_dir():
            (d / "gemini_gate.py").write_bytes(src.read_bytes())
            print("복사", d / "gemini_gate.py")
