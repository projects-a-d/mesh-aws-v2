# app.py
import json, os, urllib.request, boto3

MESH_BASE = "https://sandbox-integration-api.meshconnect.com"
LINKTOKEN_URL = f"{MESH_BASE}/api/v1/linktoken"

_sm = boto3.client("secretsmanager")

def _get_mesh_creds():
    sec_name = os.environ["SECRET_NAME"]
    sec_val = _sm.get_secret_value(SecretId=sec_name)
    creds = json.loads(sec_val["SecretString"])
    return creds["client_id"], creds["client_secret"]

def _cors():
    return {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "OPTIONS,POST",
        "Access-Control-Allow-Headers": "Content-Type",
    }

def handler(event, context):
    # HTTP API (v2) uses event['requestContext']['http']['method']
    if event.get("requestContext", {}).get("http", {}).get("method") == "OPTIONS":
        return {"statusCode": 200, "headers": _cors(), "body": ""}

    client_id, client_secret = _get_mesh_creds()

    body = json.dumps({"userId": "demo-user-123"}).encode("utf-8")
    req = urllib.request.Request(
        LINKTOKEN_URL,
        data=body,
        headers={
            "Content-Type": "application/json",
            "X-Client-Id": client_id,
            "X-Client-Secret": client_secret,
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            token = data.get("content", {}).get("linkToken")
            return {"statusCode": 200, "headers": _cors(), "body": json.dumps({"linkToken": token})}
    except Exception as e:
        return {"statusCode": 500, "headers": _cors(), "body": json.dumps({"error": str(e)})}