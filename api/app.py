# app.py — Lambda (API Gateway HTTP API v2.0)
import json, os, uuid, urllib.request, urllib.error

MESH_BASE = "https://sandbox-integration-api.meshconnect.com"
LINKTOKEN_URL   = f"{MESH_BASE}/api/v1/linktoken"
BALANCE_GET_URL = f"{MESH_BASE}/api/v1/holdings/get"
TRANSFER_URL    = f"{MESH_BASE}/api/v1/transfers"  # <— add this

CLIENT_ID = os.environ["MESH_CLIENT_ID"]
CLIENT_SECRET = os.environ["MESH_CLIENT_SECRET"]

# Demo-only in-memory store: sessionId -> tokens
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
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))

def handler(event, _context):
    # CORS preflight
    if event.get("requestContext", {}).get("http", {}).get("method") == "OPTIONS":
        return _options()

    method = event.get("requestContext", {}).get("http", {}).get("method")
    path   = event.get("requestContext", {}).get("http", {}).get("path", "")

    # --- POST /mesh/link-token
    if method == "POST" and path.endswith("/mesh/link-token"):
        try:
            data = _post(LINKTOKEN_URL, {"userId": "demo-user-123"})
            token = data.get("content", {}).get("linkToken")
            return _resp(200, {"linkToken": token})
        except Exception as e:
            return _resp(500, {"error": f"Failed to create linkToken: {e}"})

    # --- POST /mesh/session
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

    # --- GET /mesh/portfolio?session=...
    if method == "GET" and path.endswith("/mesh/portfolio"):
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
            data = _post(BALANCE_GET_URL, {
                "authToken": entry["authToken"],
                "type": entry["type"],
                "includeMarketValue": True
            })
            return _resp(200, {"holdings": data})
        except urllib.error.HTTPError as he:
            try:
                raw = he.read().decode("utf-8")
            except Exception:
                raw = ""
            return _resp(502, {"error": f"Upstream {he.code} from Mesh", "body": raw})
        except Exception as e:
            return _resp(500, {"error": f"Failed to fetch portfolio: {e}"})

    # --- POST /mesh/transfer   (NEW)
    # Body: { session, amount, symbol, targetAddress, networkId }
    if method == "POST" and path.endswith("/mesh/transfer"):
        try:
            body = json.loads(event.get("body") or "{}")
            sid  = body.get("session")
            if not sid or sid not in SESSIONS:
                return _resp(400, {"error": "Invalid or missing session"})
            entry = SESSIONS[sid]

            # inside: if method == "POST" and path.endswith("/mesh/transfer"):
            transfer_data = {
                "authToken": entry["authToken"],
                "type": entry["type"],
                "amount": body.get("amount", 50),          # $50
                "symbol": body.get("symbol", "USDC"),      # USDC
                "targetAddress": body.get("targetAddress"),# <-- IMPORTANT: use targetAddress
                "networkId": body.get("networkId", "ethereum-mainnet")
            }

            # basic validation
            if not transfer_data["targetAddress"]:
                return _resp(400, {"error": "targetAddress is required"})

            data = _post(TRANSFER_URL, transfer_data)
            return _resp(200, {"transfer": data})
        except urllib.error.HTTPError as he:
            try:
                raw = he.read().decode("utf-8")
            except Exception:
                raw = ""
            return _resp(502, {"error": f"Upstream {he.code} from Mesh", "body": raw})
        except Exception as e:
            return _resp(500, {"error": f"Failed to initiate transfer: {e}"})

    return _resp(404, {"message": "Not Found"})