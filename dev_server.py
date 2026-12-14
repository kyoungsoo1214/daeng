"""
내 컴퓨터에서 앱을 실행하는 서버 (개발용)

- 앱 파일(index.html 등)을 보여주고,
- /api/public 요청은 .env의 키를 붙여서 공공데이터포털에 대신 요청해요. (api/public.js와 같은 규칙)
- 키는 브라우저로 절대 보내지 않아요.

실행: python dev_server.py   →   http://localhost:5173
"""

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("PORT", "5173"))

SERVICES = {
    "kma": {
        "base": "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0",
        "env_key": "KMA_SERVICE_KEY",
        "ops": ["getUltraSrtNcst", "getUltraSrtFcst", "getVilageFcst"],
        "params": ["pageNo", "numOfRows", "dataType", "base_date", "base_time", "nx", "ny"],
    },
    "air": {
        "base": "https://apis.data.go.kr/B552584/ArpltnInforInqireSvc",
        "env_key": "AIRKOREA_SERVICE_KEY",
        "ops": ["getCtprvnRltmMesureDnsty", "getMsrstnAcctoRltmMesureDnsty"],
        "params": ["pageNo", "numOfRows", "returnType", "sidoName", "stationName", "dataTerm", "ver"],
    },
}


def load_env():
    """.env 파일을 읽어요. 매 요청마다 읽어서, 키를 바꾸면 서버를 다시 켜지 않아도 돼요."""
    env = {}
    path = os.path.join(ROOT, ".env")
    if os.path.exists(path):
        with open(path, encoding="utf-8-sig") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def clean_key(raw):
    k = (raw or "").strip()
    if "%" in k:
        try:
            k = urllib.parse.unquote(k)
        except Exception:
            pass
    return k


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    # 키가 들어 있는 파일이나 서버 코드는 브라우저에서 열 수 없게 막아요.
    BLOCKED = (".env", "dev_server.py", ".git", ".claude")

    def send_json(self, status, obj, cache="no-store"):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", cache)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        rel = urllib.parse.unquote(parsed.path).lstrip("/")
        if any(rel == b or rel.startswith(b + "/") or rel.startswith(b) for b in self.BLOCKED):
            return self.send_json(404, {"error": "not found"})
        if parsed.path == "/api/public":
            return self.handle_api(urllib.parse.parse_qs(parsed.query))
        return super().do_GET()

    def end_headers(self):
        # 개발 중에는 고친 파일이 바로 보이게 캐시를 끕니다.
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def handle_api(self, qs):
        q = {k: v[0] for k, v in qs.items()}
        env = load_env()

        if q.get("svc") == "status":
            return self.send_json(200, {
                "kma": bool(clean_key(env.get("KMA_SERVICE_KEY"))),
                "air": bool(clean_key(env.get("AIRKOREA_SERVICE_KEY"))),
            })

        svc = SERVICES.get(q.get("svc"))
        if not svc or q.get("op") not in svc["ops"]:
            return self.send_json(400, {"error": "허용되지 않은 요청이에요."})

        key = clean_key(env.get(svc["env_key"]))
        if not key:
            return self.send_json(503, {"error": f"{svc['env_key']}가 설정되지 않았어요. .env 파일을 확인해 주세요."})

        params = {"serviceKey": key}
        for p in svc["params"]:
            if p in q and len(q[p]) <= 40:
                params[p] = q[p]
        url = f"{svc['base']}/{q['op']}?{urllib.parse.urlencode(params)}"

        body = None
        for attempt in range(2):  # 공공데이터 서버가 가끔 연결을 끊어서 한 번 더 시도해요
            try:
                req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "daengnyang-dev"})
                with urllib.request.urlopen(req, timeout=15) as r:
                    body = r.read()
                    ctype = r.headers.get("Content-Type", "application/json; charset=utf-8")
                    status = r.status
                break
            except urllib.error.HTTPError as e:
                body, ctype, status = e.read(), e.headers.get("Content-Type", "text/plain"), e.code
                break
            except Exception:
                continue
        if body is None:
            # 오류 메시지에 키가 담긴 주소가 섞일 수 있어서, 자세한 내용은 내보내지 않아요.
            return self.send_json(502, {"error": "공공데이터 서버에 연결하지 못했어요."})

        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        # 요청 주소에 키가 찍히지 않도록, /api 요청은 기능 이름만 남겨요.
        msg = fmt % args
        if "/api/public" in msg:
            msg = msg.split("?")[0] + " (api)"
        sys.stderr.write(f"{self.log_date_time_string()} {msg}\n")


if __name__ == "__main__":
    env = load_env()
    print(f"댕냥이 개발 서버: http://localhost:{PORT}")
    print(f"  기상청 키: {'설정됨' if clean_key(env.get('KMA_SERVICE_KEY')) else '없음'}")
    print(f"  에어코리아 키: {'설정됨' if clean_key(env.get('AIRKOREA_SERVICE_KEY')) else '없음'}")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
