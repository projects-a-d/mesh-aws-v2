// web/mesh.js
import { createLink } from "https://esm.sh/@meshconnect/web-link-sdk@latest";

// SET THIS after `terraform apply`
const API_BASE = "https://bjan4s6nfc.execute-api.us-east-1.amazonaws.com";

const LINKTOKEN_URL     = `${API_BASE}/mesh/link-token`;
const SESSION_URL       = `${API_BASE}/mesh/session`;
const PORTFOLIO_URL     = `${API_BASE}/mesh/portfolio`;
const LINKTOKEN_PAY_URL = `${API_BASE}/mesh/link-token/pay`; // single source of truth

export function setupMesh({ linkBtn, holdingsBtn, payBtn, holdingsOutput }) {
  let sessionId = null;

  const log = (label, data) =>
    console.log(`[${new Date().toISOString()}] [${label}]`, data ?? "");

  // Mesh Link instance
  const mesh = createLink({
    onSuccess: (evt) => log("Mesh onSuccess", evt),
    onExit:    (evt) => log("Mesh onExit", evt),
    onEvent:   (evt) => {
      log("Mesh onEvent", evt);

      if (evt?.type === "integrationConnected") {
        log("Integration connected");

        const accountToken = evt.payload?.accessToken?.accountTokens?.[0];
        const type = (evt.payload?.brokerType || "coinbase").toLowerCase();
        if (!accountToken?.accessToken) {
          console.error("Missing accessToken from event payload");
          return;
        }

        log("Creating backend session");
        fetch(SESSION_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accountToken: {
              accessToken: accountToken.accessToken,
              refreshToken: accountToken.refreshToken
            },
            type
          })
        })
        .then(async (r) => ({ ok: r.ok, body: await r.json() }))
        .then(({ ok, body }) => {
          if (!ok || !body.sessionId) {
            log("Session create error", body);
            return;
          }
          sessionId = body.sessionId;
          log("Session created", body);
          holdingsBtn.disabled = false;
          payBtn.disabled = false;
        })
        .catch(err => console.error("Session error:", err));
      }
    }
  });

  // Connect (open Mesh)
  linkBtn.onclick = async () => {
    log("Requesting link token");
    const r = await fetch(LINKTOKEN_URL, { method: "POST" });
    if (!r.ok) { log("linkToken error", await r.text()); return; }
    const { linkToken } = await r.json();
    log("Opening Mesh Link");
    mesh.openLink(linkToken);
  };

  // Holdings (server proxies with stored authToken)
  holdingsBtn.onclick = async () => {
    if (!sessionId) { log("holdings error", "No session id"); return; }
    log("Requesting holdings");
    const r = await fetch(`${PORTFOLIO_URL}?session=${encodeURIComponent(sessionId)}`);
    if (!r.ok) { log("holdings error", await r.text()); return; }
    const data = await r.json();
    log("Holdings received", data);
    holdingsOutput.textContent = JSON.stringify(data, null, 2);
  };

  // Pay $50 (USDC) via Link UI (products:["transfer"])
  payBtn.onclick = async () => {
    log("Requesting pay link token");
    const r = await fetch(LINKTOKEN_PAY_URL, { method: "POST" });
    if (!r.ok) { log("pay linkToken error", await r.text()); return; }
    const { linkToken } = await r.json();
    log("Received pay link token", { linkToken });
    log("Opening Mesh Link for payment");
    mesh.openLink(linkToken);   // <— FIX: use the existing `mesh` instance
    // Sandbox MFA to approve the transfer is 123456
  };
}