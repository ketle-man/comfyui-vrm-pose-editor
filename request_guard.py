"""副作用のあるルート（音声の作成・削除、API 設定の保存）の接続元チェック。

ComfyUI には認証が無く、--listen や --enable-cors-header 付きで起動すると、
LAN 内の別端末やほかの Web サイトからもルートを呼べる。ComfyUI を動かしている PC で
開いた ComfyUI の画面からの要求だけを通す。

限界: Host を 127.0.0.1 に書き換え、転送ヘッダーも付けないリバースプロキシを通った要求は、
同じ PC からの要求と見分けられない。その構成ではプロキシ側で認証するか /pose_editor/ を塞ぐ必要がある。
"""
import functools
import ipaddress
from urllib.parse import urlsplit

from aiohttp import web

LOCAL_ONLY_MESSAGE = (
    "This operation is only allowed from the ComfyUI page opened on the PC running ComfyUI "
    "(http://127.0.0.1 or http://localhost)."
)

# リバースプロキシが付けるヘッダー。同じ PC で開いた画面からの要求には付かない。
_FORWARDING_HEADERS = (
    "Forwarded",
    "Via",
    "X-Forwarded-For",
    "X-Forwarded-Host",
    "X-Forwarded-Proto",
    "X-Real-IP",
)


def _is_loopback_ip(value) -> bool:
    try:
        ip = ipaddress.ip_address((value or "").split("%")[0])
    except ValueError:
        return False
    return (getattr(ip, "ipv4_mapped", None) or ip).is_loopback


def _split_netloc(netloc: str):
    """"host:port" を (小文字のホスト名, ポート) に分ける。不正な値は (None, None)。"""
    try:
        parts = urlsplit("//" + netloc)
        return parts.hostname, parts.port
    except ValueError:
        return None, None


def is_local_request(remote, headers) -> bool:
    if not _is_loopback_ip(remote):
        return False
    # プロキシ経由だと remote がプロキシ自身（127.0.0.1）になるので、転送ヘッダーで見分ける
    if any(name in headers for name in _FORWARDING_HEADERS):
        return False
    # Host がループバック以外なら拒否する（DNS リバインディング、Host を書き換えないプロキシ）
    host, host_port = _split_netloc(headers.get("Host", ""))
    if host != "localhost" and not _is_loopback_ip(host):
        return False
    # ほかのサイトからの要求（CSRF）を拒否する
    if headers.get("Sec-Fetch-Site", "same-origin") not in ("same-origin", "none"):
        return False
    origin = headers.get("Origin")
    if origin is None:
        return True  # ブラウザ以外（同じ PC のスクリプトなど）
    scheme, _, netloc = origin.partition("://")
    if scheme not in ("http", "https"):
        return False
    default_port = 443 if scheme == "https" else 80
    origin_host, origin_port = _split_netloc(netloc)
    return (origin_host, origin_port or default_port) == (host, host_port or default_port)


def local_only(handler):
    """is_local_request を満たさない要求に、本文を読む前に 403 を返すデコレーター。"""

    @functools.wraps(handler)
    async def wrapper(request: web.Request):
        if not is_local_request(request.remote, request.headers):
            return web.json_response({"error": LOCAL_ONLY_MESSAGE}, status=403)
        return await handler(request)

    return wrapper
