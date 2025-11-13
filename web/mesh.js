// web/mesh.js
import { createLink } from "https://esm.sh/@meshconnect/web-link-sdk@latest";

// UPDATE to your current API Gateway base after `terraform apply`
const API_BASE = "https://bjan4s6nfc.execute-api.us-east-1.amazonaws.com";

const LINKTOKEN_URL     = `${API_BASE}/mesh/link-token`;
const SESSION_URL       = `${API_BASE}/mesh/session`;
const PORTFOLIO_URL     = `${API_BASE}/mesh/portfolio`;
const LINKTOKEN_PAY_URL = `${API_BASE}/mesh/link-token/pay`;
const LINKTOKEN_SEPOLIA_URL = `${API_BASE}/mesh/link-token/sepolia`;

export function setupMesh({ linkBtn, holdingsBtn, payBtn, sepoliaBtn, holdingsOutput, holdingsRows, statusEl }) {
  let sessionId = null;

  const log = (label, data) => console.log(`[${new Date().toISOString()}] [${label}]`, data ?? "");

  const setStatus = (text, kind = "ok") => {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.classList.remove("ok", "warn");
    if (kind) statusEl.classList.add(kind);
  };

  const renderHoldingsTable = (json) => {
    try {
      const positions = json?.holdings?.content?.cryptocurrencyPositions || [];
      holdingsRows.innerHTML = positions.map(p => `
        <tr>
          <td>${p.symbol ?? ""}</td>
          <td>${p.name ?? ""}</td>
          <td>${p.amount ?? ""}</td>
          <td>${fmt(p.lastPrice)}</td>
          <td>${fmt(p.marketValue)}</td>
        </tr>
      `).join("") || `<tr><td colspan="5" style="color:#8a90a2">No positions</td></tr>`;
    } catch {
      holdingsRows.innerHTML = `<tr><td colspan="5" style="color:#e6a23c">Unable to render table</td></tr>`;
    }
  };

  const fmt = (n) => (typeof n === "number" ? n.toLocaleString(undefined, { maximumFractionDigits: 6 }) : "");

  // Mesh Link instance (one instance for the page)
  const mesh = createLink({
    onSuccess: (evt) => log("Mesh onSuccess", evt),
    onExit:    (evt) => log("Mesh onExit", evt),
    onEvent:   (evt) => {
      log("Mesh onEvent", evt);

      if (evt?.type === "integrationConnected") {
        setStatus("Connected to Coinbase (Sandbox)");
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
          if (!ok || !body.sessionId) { log("Session create error", body); setStatus("Session error", "warn"); return; }
          sessionId = body.sessionId;
          log("Session created", body);
          holdingsBtn.disabled = false;
          setStatus("Ready");
        })
        .catch(err => { console.error("Session error:", err); setStatus("Session error", "warn"); });
      }
    }
  });

  // Open Mesh (Connect)
  linkBtn.onclick = async () => {
    setStatus("Requesting link token…");
    const r = await fetch(LINKTOKEN_URL, { method: "POST" });
    if (!r.ok) { log("linkToken error", await r.text()); setStatus("Link token error", "warn"); return; }
    const { linkToken } = await r.json();
    log("Opening Mesh Link");
    setStatus("Opening Mesh…");
    mesh.openLink(linkToken);
  };

  // Holdings
  holdingsBtn.onclick = async () => {
    if (!sessionId) { log("holdings error", "No session id"); setStatus("No session; connect first", "warn"); return; }
    setStatus("Fetching holdings…");
    const r = await fetch(`${PORTFOLIO_URL}?session=${encodeURIComponent(sessionId)}`);
    if (!r.ok) { log("holdings error", await r.text()); setStatus("Holdings error", "warn"); return; }
    const data = await r.json();
    log("Holdings received", data);
    holdingsOutput.textContent = JSON.stringify(data, null, 2);
    renderHoldingsTable(data);
    setStatus("Holdings loaded");
  };

  // Pay $50 (USDC) via Link UI
  payBtn.onclick = async () => {
    setStatus("Requesting pay link token…");
    const r = await fetch(LINKTOKEN_PAY_URL, { method: "POST" });
    if (!r.ok) { log("pay linkToken error", await r.text()); setStatus("Pay link error", "warn"); return; }
    const { linkToken } = await r.json();
    log("Received pay link token", { linkToken });
    setStatus("Opening Mesh (Pay) …");
    mesh.openLink(linkToken); // Mesh decides: connect if needed, else show transfer UI
  };

    // --- Sepolia self-custody (MetaMask) demo ---
  if (sepoliaBtn) {
    sepoliaBtn.onclick = async () => {
      log("Requesting Sepolia link token");
      try {
        const r = await fetch(LINKTOKEN_SEPOLIA_URL, { method: "POST" });
        if (!r.ok) {
          const text = await r.text();
          log("sepolia linkToken error", text);
          setStatus?.("Sepolia linkToken error", "warn");
          return;
        }
        const { linkToken } = await r.json();
        log("Opening Mesh Link (Sepolia)", { linkToken });
        setStatus?.("Opening Mesh Link (Sepolia)...");
        mesh.openLink(linkToken);  // This should bring up MetaMask on Sepolia
      } catch (e) {
        log("sepolia linkToken exception", e);
        setStatus?.("Sepolia linkToken exception", "warn");
      }
    };
  }
}