# app.py
import json, os, urllib.request
import urllib.error

MESH_BASE = "https://sandbox-integration-api.meshconnect.com"
LINKTOKEN_URL = f"{MESH_BASE}/api/v1/linktoken"
BALANCE_GET_URL = f"{MESH_BASE}/api/v1/holdings/get"

CLIENT_ID = os.environ["MESH_CLIENT_ID"]
CLIENT_SECRET = os.environ["MESH_CLIENT_SECRET"]

SESSIONS = {}

def _resp(status=200, body=None, headers=None):
    return {
        "statusCode": status,
        "headers": {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "OPTIONS,GET,POST",
            "Access-Control-Allow-Headers": "Content-Type,Authorization",
        },
        "body": json.dumps(body or {}),
    }

def _options():  # CORS preflight
    return _resp()

def _post(url, data_obj):
    req = urllib.request.Request(
        url,
        data=json.dumps(data_obj).encode(),
        headers={
            "Content-Type": "application/json",
            "X-Client-Id": CLIENT_ID,
            "X-Client-Secret": CLIENT_SECRET,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode())
    
# helper that returns (status_code, parsed_json_or_text)
def _post_with_body(url, data_obj):
    req = urllib.request.Request(
        url,
        data=json.dumps(data_obj).encode(),
        headers={
            "Content-Type": "application/json",
            "X-Client-Id": CLIENT_ID,
            "X-Client-Secret": CLIENT_SECRET,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return resp.getcode(), json.loads(resp.read().decode())
    except urllib.error.HTTPError as he:
        try:
            raw = he.read().decode()
        except Exception:
            raw = ""
        # try to parse JSON; if fails, return text
        try:
            return he.code, json.loads(raw)
        except Exception:
            return he.code, {"raw": raw}

def handler(event, _context):
    method = event.get("requestContext", {}).get("http", {}).get("method", "")
    path = event.get("requestContext", {}).get("http", {}).get("path", "")

    if method == "OPTIONS":
        return _options()

    # ---- 1️⃣  Create link token (Connect)
    if method == "POST" and path.endswith("/mesh/link-token"):
        try:
            payload = {"userId": "demo-user-123", "products": ["connect"]}
            data = _post(LINKTOKEN_URL, payload)
            return _resp(200, {"linkToken": data.get("content", {}).get("linkToken")})
        except Exception as e:
            return _resp(500, {"error": f"Failed to create linkToken: {e}"})

    # ---- 2️⃣  Store session (same as before)
    if method == "POST" and path.endswith("/mesh/session"):
        body = json.loads(event.get("body") or "{}")
        sid = body.get("session")
        if not sid:
            import uuid
            sid = str(uuid.uuid4())
        SESSIONS[sid] = {
            "authToken": body.get("accountToken", {}).get("accessToken"),
            "refreshToken": body.get("accountToken", {}).get("refreshToken"),
            "type": (body.get("type") or "coinbase").lower(),
        }
        return _resp(200, {"sessionId": sid})

    # ---- 3️⃣  Holdings (unchanged)
    if method == "GET" and path.endswith("/mesh/portfolio"):
        qs = event.get("rawQueryString") or ""
        session = None
        for part in qs.split("&"):
            k, _, v = part.partition("=")
            if k == "session":
                session = v
        if not session or session not in SESSIONS:
            return _resp(400, {"error": "Invalid or missing session"})
        entry = SESSIONS[session]
        try:
            data = _post(BALANCE_GET_URL, {
                "authToken": entry["authToken"],
                "type": entry["type"],
                "includeMarketValue": True,
            })
            return _resp(200, {"holdings": data})
        except Exception as e:
            return _resp(500, {"error": f"Failed to fetch holdings: {e}"})

    # ---- 4️⃣  Payment link-token (new)
    if method == "POST" and path.endswith("/mesh/link-token/pay"):
        try:
            payload = {
                "userId": "demo-user-123",
                "products": ["transfer"],
                "integrationId": "47624467-e52e-4938-a41a-7926b6c27acf",
                "transferOptions": {
                    "toAddresses": [
                        {
                            "networkId": "e3c7fdd8-b1fc-4e51-85ae-bb276e075611",
                            "symbol": "USDC",
                            "address": "0x0Ff0000f0A0f0000F0F000000000ffFf00f0F0f0"
                        }
                    ],
                    "amountInFiat": 50,
                    "isInclusiveFeeEnabled": False,
                    "generatePayLink": False
                },
                "restrictMultipleAccounts": True
            }
            
            data = _post(LINKTOKEN_URL, payload)
            token = data.get("content", {}).get("linkToken")
            if not token:
                return _resp(502, {"error": "Mesh did not return linkToken", "meshResponse": data})
            return _resp(200, {"linkToken": token})
        except Exception as e:
            return _resp(500, {"error": f"Failed to create pay linkToken: {e}"})

        status, body = _post_with_body(LINKTOKEN_URL, payload)
        if status >= 400:
            # expose upstream body so you see *exactly* what Mesh wants
            return _resp(500, {"error": "Mesh linktoken (transfer) failed", "upstream": body, "sent": payload})
        token = (body or {}).get("content", {}).get("linkToken")
        return _resp(200, {"linkToken": token})
    
        # ---- 5️⃣  Sepolia MetaMask payment Link token
    if method == "POST" and path.endswith("/mesh/link-token/sepolia"):
        try:
            payload = {
                "userId": "demo-user-123",
                "products": ["transfer"],
                # MetaMask integration
                "integrationId": "34aeb688-decb-485f-9d80-b66466783394",
                "transferOptions": {
                    "transactionId": "sepolia-test-001",
                    "transferType": "payment",
                    "toAddresses": [
                        {
                            "symbol": "SEPOLIAETH",
                            "address": "0xe46e4053840965fbcc3c6d7de400d1f3ac434d73",
                            "networkId": "03b2d786-7092-4a6a-9737-d6013e21819b",
                            "amount": 0.001,
                        }
                    ],
                },
                "restrictMultipleAccounts": True,
            }

            data = _post(LINKTOKEN_URL, payload)
            token = (data or {}).get("content", {}).get("linkToken")
            if not token:
                return _resp(
                    502,
                    {
                        "error": "Mesh did not return linkToken for Sepolia transfer",
                        "meshResponse": data,
                        "payloadSent": payload,
                    },
                )
            return _resp(200, {"linkToken": token})
        except Exception as e:
            return _resp(500, {"error": f"Failed to create Sepolia pay linkToken: {e}"})

    return _resp(404, {"message": "Not Found"})