"""
Pose Audio Server
- 音声ファイルの管理: <output>/vrm_pose_editor/Audio の一覧・配信・削除(A タブ)
- テキストから音声を作成: 設定で選んだエンジン(Lemonade / VOICEVOX)を呼び、Audio フォルダへ保存
    Lemonade: OpenAI 互換 /api/v1/audio/speech / VOICEVOX: /audio_query → /synthesis
- API 設定: <output>/vrm_pose_editor/api_settings.json に保存(S タブ)

- 接続先は「この PC(ループバック)の決まったポート」だけ。要求や api_settings.json からは変えられない(SSRF 対策)。
  ポートを変えるときは、このフォルダに tts_endpoints.json を手で置く: {"lemonade_port": 13305, "voicevox_port": 50021}

ファイル名は英数字・_・- と .mp3/.wav に限定し、Audio フォルダの外を指せないようにする。
"""

import asyncio
import http.client
import json
import logging
import re
import urllib.parse
from datetime import datetime
from pathlib import Path

import folder_paths
import server

from .request_guard import local_only

web = server.web

ROUTES = server.PromptServer.instance.routes
log = logging.getLogger("pose_audio_server")

NAME_RE = re.compile(r"^[A-Za-z0-9_\-]{1,120}\.(mp3|wav)$")
MAX_TEXT_LEN = 2000
MAX_SETTING_LEN = 200
DEFAULT_LEMONADE = {"model": "kokoro-v1", "voice": "jf_alpha"}
DEFAULT_VOICEVOX = {"speaker": "3"}
ENGINES = ("lemonade", "voicevox")

# 音声エンジンの接続先。ホストはループバック固定で、変えられるのはポートだけ
LOOPBACK_HOSTS = ("127.0.0.1", "::1")
DEFAULT_PORTS = {"lemonade": 13305, "voicevox": 50021}
ENDPOINTS_FILE = Path(__file__).parent / "tts_endpoints.json"

# 画面に出るエラー。英語を基準にし、画面側(audio_panel.js の err_<code>)が訳す
ERRORS = {
    "empty_text": "The text is empty",
    "text_too_long": "The text must be {max} characters or fewer",
    "bad_speaker": "The VOICEVOX speaker ID must be a number",
    "generate_failed": "Could not create the audio (see the server log)",
    "connect_failed": "Could not connect (see the server log)",
    "speakers_failed": "Could not get the speaker list (see the server log)",
    "bad_settings": "The settings are invalid",
    "bad_value": "{key} is empty or too long",
}


def _error_body(code: str, **params) -> dict:
    return {"error": ERRORS[code].format(**params), "code": code, "params": params}


def _err(code: str, status: int = 400, **params):
    return web.json_response(_error_body(code, **params), status=status)


def _load_ports() -> dict:
    """接続先のポート。ComfyUI を動かす人が手で置いた tts_endpoints.json だけで変えられる。
    このファイルを書き換えるルートは作らないこと(要求から接続先を変えられてしまう)。"""
    ports = dict(DEFAULT_PORTS)
    try:
        data = json.loads(ENDPOINTS_FILE.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return ports
    except (OSError, ValueError):
        log.warning("tts_endpoints.json could not be read; using the default ports")
        return ports
    for engine in ENGINES:
        value = data.get(f"{engine}_port") if isinstance(data, dict) else None
        if value is None:
            continue
        if type(value) is int and 1 <= value <= 65535:
            ports[engine] = value
        else:
            log.warning("tts_endpoints.json: %s_port must be a number from 1 to 65535", engine)
    return ports


PORTS = _load_ports()


def _out_root() -> Path:
    return Path(folder_paths.get_output_directory()) / "vrm_pose_editor"


def _audio_dir() -> Path:
    d = _out_root() / "Audio"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _settings_path() -> Path:
    _out_root().mkdir(parents=True, exist_ok=True)
    return _out_root() / "api_settings.json"


def _audio_path(name: str):
    """名前が規則に合い、Audio フォルダ直下に実在するファイルだけ返す。それ以外は None"""
    if not NAME_RE.match(name or ""):
        return None
    p = _audio_dir() / name
    return p if p.is_file() else None


def _load_settings() -> dict:
    try:
        data = json.loads(_settings_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    if not isinstance(data, dict):
        data = {}
    result = {"engine": data.get("engine") if data.get("engine") in ENGINES else "lemonade"}
    for name, defaults in (("lemonade", DEFAULT_LEMONADE), ("voicevox", DEFAULT_VOICEVOX)):
        cfg = dict(defaults)
        saved = data.get(name)
        if isinstance(saved, dict):
            for key in defaults:
                if isinstance(saved.get(key), str) and saved[key].strip():
                    cfg[key] = saved[key].strip()
        result[name] = cfg
    return result


def _engine_request(engine: str, path: str, method: str = "GET", body: bytes | None = None,
                    headers: dict | None = None, timeout: float = 180) -> tuple[int, bytes]:
    """この PC の音声エンジンを http.client で呼ぶ。path はこのファイル内で組み立てた固定のパスだけを渡す。
    urllib は必ず "Connection: close" を付けるため、Lemonade が音声の返送中に接続を切ってしまう。
    http.client はリダイレクトを追わないので、別のホストへ飛ばされることもない。"""
    last_error: OSError | None = None
    for host in LOOPBACK_HOSTS:
        conn = http.client.HTTPConnection(host, PORTS[engine], timeout=timeout)
        try:
            try:
                conn.connect()
            except OSError as e:  # IPv4 / IPv6 の片方だけで待ち受けていることがある
                last_error = e
                continue
            conn.request(method, path, body=body, headers=headers or {})
            res = conn.getresponse()
            return res.status, res.read()
        finally:
            conn.close()
    raise last_error


def _call_lemonade_speech(cfg: dict, text: str, voice: str) -> bytes:
    payload = json.dumps({"model": cfg["model"], "input": text, "voice": voice}, ensure_ascii=False).encode("utf-8")
    status, data = _engine_request("lemonade", "/api/v1/audio/speech", "POST", payload,
                                   {"Content-Type": "application/json; charset=utf-8",
                                    "Content-Length": str(len(payload))})
    if status != 200:
        # 上流の応答本文は利用者へ返さない(詳細はログに残す)
        log.warning("Lemonade speech failed: HTTP %s %s", status, data.decode("utf-8", "replace")[:300])
        raise RuntimeError(f"Lemonade returned HTTP {status}")
    if not data:
        raise RuntimeError("Lemonade returned empty audio")
    return data


def _call_voicevox_speech(cfg: dict, text: str, speaker: str) -> bytes:
    q = urllib.parse.urlencode({"text": text, "speaker": speaker})
    status, data = _engine_request("voicevox", "/audio_query?" + q, "POST", b"", {"Content-Length": "0"}, timeout=60)
    if status != 200:
        log.warning("VOICEVOX audio_query failed: HTTP %s %s", status, data.decode("utf-8", "replace")[:300])
        raise RuntimeError(f"VOICEVOX audio_query returned HTTP {status}")
    status, wav = _engine_request("voicevox", "/synthesis?" + urllib.parse.urlencode({"speaker": speaker}), "POST", data,
                                  {"Content-Type": "application/json", "Content-Length": str(len(data))})
    if status != 200:
        log.warning("VOICEVOX synthesis failed: HTTP %s %s", status, wav.decode("utf-8", "replace")[:300])
        raise RuntimeError(f"VOICEVOX synthesis returned HTTP {status}")
    if not wav:
        raise RuntimeError("VOICEVOX returned empty audio")
    return wav


@ROUTES.get("/pose_editor/audio/list")
async def audio_list(request):
    """GET /pose_editor/audio/list — Audio フォルダの音声一覧(新しい順)"""
    files = []
    for p in _audio_dir().iterdir():
        if p.is_file() and NAME_RE.match(p.name):
            st = p.stat()
            files.append({"name": p.name, "size": st.st_size, "mtime": st.st_mtime})
    files.sort(key=lambda f: f["mtime"], reverse=True)
    return web.json_response({"files": files, "dir": str(_audio_dir())})


@ROUTES.get("/pose_editor/audio/file/{name}")
async def audio_file(request):
    """GET /pose_editor/audio/file/<name> — 音声ファイルを返す(再生用)"""
    p = _audio_path(request.match_info["name"])
    if p is None:
        return web.json_response({"error": "not found"}, status=404)
    return web.FileResponse(p)


@ROUTES.post("/pose_editor/audio/delete")
@local_only
async def audio_delete(request):
    """POST /pose_editor/audio/delete {name} — 音声ファイルを削除"""
    body = await request.json()
    p = _audio_path(str(body.get("name", "")))
    if p is None:
        return web.json_response({"error": "not found"}, status=404)
    p.unlink()
    return web.json_response({"ok": True})


@ROUTES.post("/pose_editor/tts/generate")
@local_only
async def tts_generate(request):
    """POST /pose_editor/tts/generate {text, voice?} — 設定のエンジンで音声を作成し Audio フォルダへ保存"""
    body = await request.json()
    text = str(body.get("text", "")).strip()
    if not text:
        return _err("empty_text")
    if len(text) > MAX_TEXT_LEN:
        return _err("text_too_long", max=MAX_TEXT_LEN)

    settings = _load_settings()
    engine = settings["engine"]
    cfg = settings[engine]
    if engine == "voicevox":
        voice = str(body.get("voice") or cfg["speaker"]).strip() or cfg["speaker"]
        if not voice.isdigit():
            return _err("bad_speaker")
        voice_tag, ext, call = f"vv{voice}", "wav", _call_voicevox_speech
    else:
        voice = str(body.get("voice") or cfg["voice"]).strip() or cfg["voice"]
        voice_tag = re.sub(r"[^A-Za-z0-9_\-]", "", voice)[:32] or "voice"
        ext, call = "mp3", _call_lemonade_speech
    try:
        audio = await asyncio.to_thread(call, cfg, text, voice)
    except Exception:  # noqa: BLE001 — 詳細はログへ。利用者には一般的な文言のみ返す
        log.exception("%s speech generation failed", engine)
        return _err("generate_failed", 502)

    out_dir = _audio_dir()
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    name = f"tts_{stamp}_{voice_tag}.{ext}"
    n = 1
    while (out_dir / name).exists():
        name = f"tts_{stamp}_{voice_tag}_{n}.{ext}"
        n += 1
    (out_dir / name).write_bytes(audio)
    return web.json_response({"name": name, "size": len(audio)})


@ROUTES.get("/pose_editor/tts/health")
@local_only
async def tts_health(request):
    """GET /pose_editor/tts/health — 選択中のエンジンに接続できるか確認(S タブの接続テスト)"""
    engine = _load_settings()["engine"]
    path = "/version" if engine == "voicevox" else "/api/v1/health"
    try:
        status, _ = await asyncio.to_thread(_engine_request, engine, path, timeout=5)
        if status != 200:
            raise RuntimeError(f"HTTP {status}")
    except Exception:  # noqa: BLE001
        log.exception("%s health check failed", engine)
        return web.json_response({"ok": False, **_error_body("connect_failed")})
    return web.json_response({"ok": True, "status": f"HTTP {status}"})


@ROUTES.get("/pose_editor/tts/speakers")
@local_only
async def tts_speakers(request):
    """GET /pose_editor/tts/speakers — VOICEVOX の話者(スタイル)一覧 [{id, name}]"""
    try:
        status, data = await asyncio.to_thread(_engine_request, "voicevox", "/speakers", timeout=10)
        if status != 200:
            raise RuntimeError(f"HTTP {status}")
        speakers = [{"id": str(st["id"]), "name": f"{sp['name']} ({st['name']})"}
                    for sp in json.loads(data) for st in sp.get("styles", [])]
    except Exception:  # noqa: BLE001
        log.exception("VOICEVOX speakers fetch failed")
        return _err("speakers_failed", 502)
    return web.json_response({"speakers": speakers})


def _settings_response():
    """設定に、表示用の接続先(読み取り専用)を足して返す"""
    settings = _load_settings()
    for engine in ENGINES:
        settings[engine]["base_url"] = f"http://{LOOPBACK_HOSTS[0]}:{PORTS[engine]}"
    return web.json_response({"settings": settings})


@ROUTES.get("/pose_editor/tts/settings")
async def tts_settings_get(request):
    """GET /pose_editor/tts/settings — API 設定を返す"""
    return _settings_response()


@ROUTES.post("/pose_editor/tts/settings")
@local_only
async def tts_settings_post(request):
    """POST /pose_editor/tts/settings {engine?, lemonade?: {model, voice}, voicevox?: {speaker}} — API 設定を保存
    接続先は受け取らない(base_url が送られてきても無視する)"""
    body = await request.json()
    if not isinstance(body, dict):
        return _err("bad_settings")
    current = _load_settings()
    if "engine" in body:
        if body["engine"] not in ENGINES:
            return _err("bad_settings")
        current["engine"] = body["engine"]
    for name, defaults in (("lemonade", DEFAULT_LEMONADE), ("voicevox", DEFAULT_VOICEVOX)):
        incoming = body.get(name)
        if incoming is None:
            continue
        if not isinstance(incoming, dict):
            return _err("bad_settings")
        cleaned = {}
        for key in defaults:
            value = str(incoming.get(key, "")).strip()
            if not value or len(value) > MAX_SETTING_LEN:
                return _err("bad_value", key=f"{name}.{key}")
            cleaned[key] = value
        if name == "voicevox" and not cleaned["speaker"].isdigit():
            return _err("bad_speaker")
        current[name] = cleaned
    _settings_path().write_text(json.dumps(current, ensure_ascii=False, indent=2), encoding="utf-8")
    return _settings_response()
