# app.py — single Lambda (API Gateway HTTP API, payload v2.0)
import json, os, uuid, urllib.request

MESH_BASE = "https://sandbox-integration-api.meshconnect.com"
LINKTOKEN_URL     = f"{MESH_BASE}/api/v1/linktoken"
HOLDINGS_GET_URL  = f"{MESH_BASE}/api/v1/holdings/get"   # <- correct endpoint

CLIENT_ID     = os.environ["MESH_CLIENT_ID"]
CLIENT_SECRET = os.environ["MESH_CLIENT_SECRET"]

# DEMO-ONLY in-memory map: sessionId -> {"authToken": "...", "refreshToken": "...", "type": "coinbase"}
SESSIONS = {}

def _resp(status=200, body=None, headers=None):
    return {
        "statusCode": status,
        "headers": {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "OPTIONS,GET,POST",
            "Access-Control-Allow-Headers": "Content-Type,Authorization",
            **(headers or {}),
        },
        "body": json.dumps(body or {}),
    }

def _options():
    return {
        "statusCode": 200,
        "headers": {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "OPTIONS,GET,POST",
            "Access-Control-Allow-Headers": "Content-Type,Authorization",
        },
        "body": "",
    }

def _post(url, data_obj, headers=None):
    req = urllib.request.Request(
        url,
        data=json.dumps(data_obj).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "X-Client-Id": CLIENT_ID,
            "X-Client-Secret": CLIENT_SECRET,
            **(headers or {}),
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))

def handler(event, _context):
    http = event.get("requestContext", {}).get("http", {})
    method = http.get("method")
    path   = http.get("path", "")

    # CORS preflight
    if method == "OPTIONS":
        return _options()

    # --- POST /mesh/link-token  -> { linkToken }
    if method == "POST" and path.endswith("/mesh/link-token"):
        try:
            data = _post(LINKTOKEN_URL, {"userId": "demo-user-123"})
            token = data.get("content", {}).get("linkToken")
            if not token:
                return _resp(502, {"error": "Mesh did not return linkToken", "raw": data})
            return _resp(200, {"linkToken": token})
        except Exception as e:
            return _resp(500, {"error": f"Failed to create linkToken: {e}"})

    # --- POST /mesh/session  -> { sessionId }
    # Body: { accountToken: { accessToken, refreshToken }, type: "coinbase" }
    if method == "POST" and path.endswith("/mesh/session"):
        try:
            body = json.loads(event.get("body") or "{}")
            acc  = body.get("accountToken") or {}
            atok = acc.get("accessToken")
            rtok = acc.get("refreshToken")
            typ  = (body.get("type") or "coinbase").lower()
            if not atok:
                return _resp(400, {"error": "Missing accessToken"})
            sid = str(uuid.uuid4())
            SESSIONS[sid] = {"authToken": atok, "refreshToken": rtok, "type": typ}
            return _resp(200, {"sessionId": sid})
        except Exception as e:
            return _resp(500, {"error": f"Failed to create session: {e}"})

    # --- GET /mesh/portfolio?session=...  -> call holdings/get with stored token
    if method == "GET" and path.endswith("/mesh/portfolio"):
        # parse very simply; API GW v2 puts the raw query on rawQueryString
        qs = event.get("rawQueryString") or ""
        session = None
        for part in qs.split("&"):
            if not part:
                continue
            k, _, v = part.partition("=")
            if k == "session":
                session = v
                break

        if not session or session not in SESSIONS:
            return _resp(400, {"error": "Invalid or missing session"})

        entry = SESSIONS[session]
        try:
            # includeMarketValue is optional; true gives USD values in Sandbox
            data = _post(HOLDINGS_GET_URL, {
                "authToken": entry["authToken"],
                "type": entry["type"],        # "coinbase"
                "includeMarketValue": True
            })
            return _resp(200, {"holdings": data})
        except urllib.error.HTTPError as he:
            # surface upstream code to the client for debugging
            try:
                raw = he.read().decode("utf-8")
            except Exception:
                raw = ""
            return _resp(502, {"error": f"Upstream {he.code} from Mesh", "body": raw})
        except Exception as e:
            return _resp(500, {"error": f"Failed to fetch holdings: {e}"})

    return _resp(404, {"message": "Not Found"})