// mesh.js — handles Mesh Link, session creation, portfolio fetch, and UI rendering

export function setupMesh({ linkBtn, holdingsBtn, holdingsOutput }) {
  import("https://esm.sh/@meshconnect/web-link-sdk@latest")
    .then(({ createLink }) => {

      const API_BASE = "https://9oz3o40xpg.execute-api.us-east-1.amazonaws.com";
      const LINKTOKEN_URL = `${API_BASE}/mesh/link-token`;
      const SESSION_URL   = `${API_BASE}/mesh/session`;
      const PORTFOLIO_URL = `${API_BASE}/mesh/portfolio`;

      let sessionId = null;

      // ---------- Logger ----------
      const SHOW_FULL_TOKENS = false; // set to false to mask tokens in logs

      const now = () => new Date().toISOString();
      const mask = (t) => {
        if (!t || SHOW_FULL_TOKENS) return t;
        const s = String(t);
        if (s.length <= 12) return s;
        return `${s.slice(0,6)}…${s.slice(-6)}`;
      };

      function logStep(label, data = null) {
        if (data && data.linkToken) data.linkToken = mask(data.linkToken);
        if (data && data.accessToken) data.accessToken = mask(data.accessToken);
        if (data && data.refreshToken) data.refreshToken = mask(data.refreshToken);
        console.log(`[${now()}] [${label}]`, data ?? "");
      }

      // ---------- Render Holdings Table ----------
      function renderHoldingsTable(data, container) {
        const crypto = data?.holdings?.content?.cryptocurrencyPositions || [];

        if (!crypto.length) {
          container.innerHTML = "<p>No holdings found.</p>";
          return;
        }

        let html = `
          <table style="border-collapse: collapse; width: 100%;">
            <thead>
              <tr>
                <th style="border-bottom: 1px solid #ccc; text-align:left; padding:8px;">Symbol</th>
                <th style="border-bottom: 1px solid #ccc; text-align:right; padding:8px;">Amount</th>
                <th style="border-bottom: 1px solid #ccc; text-align:right; padding:8px;">Price</th>
                <th style="border-bottom: 1px solid #ccc; text-align:right; padding:8px;">Market Value</th>
                <th style="border-bottom: 1px solid #ccc; text-align:right; padding:8px;">Cost Basis</th>
              </tr>
            </thead>
            <tbody>
        `;

        for (const p of crypto) {
          html += `
            <tr>
              <td style="padding:6px 8px;">${p.symbol}</td>
              <td style="padding:6px 8px; text-align:right;">${p.amount}</td>
              <td style="padding:6px 8px; text-align:right;">$${p.lastPrice.toFixed(2)}</td>
              <td style="padding:6px 8px; text-align:right;">$${p.marketValue.toFixed(2)}</td>
              <td style="padding:6px 8px; text-align:right;">$${p.costBasis}</td>
            </tr>
          `;
        }

        html += `</tbody></table>`;
        container.innerHTML = html;
      }

      // ---------- Create Mesh Link Instance ----------
      const mesh = createLink({
        onSuccess: (evt) => logStep("Mesh onSuccess", evt),

        onExit:    (evt) => logStep("Mesh onExit", evt),

        onEvent:   (evt) => {
          logStep("Mesh onEvent", evt);

          // Handle connection event
          if (evt.type === "integrationConnected") {
            logStep("Integration connected");

            const accountToken = evt.payload?.accessToken?.accountTokens?.[0];
            const type = (evt.payload?.brokerType || "coinbase").toLowerCase();

            if (!accountToken?.accessToken) {
              console.error("Missing accessToken");
              return;
            }

            logStep("Creating backend session");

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
            .then(r => r.json())
            .then(d => {
              sessionId = d.sessionId;
              logStep("Session created", { sessionId });

              // Enable holdings button
              holdingsBtn.disabled = false;
            })
            .catch(err => console.error("Session error:", err));
          }
        }
      });

      // ---------- Open Mesh Link ----------
      linkBtn.onclick = async () => {
        logStep("Requesting link token");

        const r = await fetch(LINKTOKEN_URL, { method: "POST" });
        if (!r.ok) return console.error("Link token error:", await r.text());

        const { linkToken } = await r.json();

        // NEW: log the linkToken (masked or full based on flag)
        logStep("Link token received", { linkToken });

        logStep("Opening Mesh Link");
        mesh.openLink(linkToken);
      };

      // ---------- Fetch Holdings ----------
      holdingsBtn.onclick = async () => {
        if (!sessionId) return logStep("No sessionId found");

        logStep("Requesting holdings");

        const r = await fetch(`${PORTFOLIO_URL}?session=${encodeURIComponent(sessionId)}`);
        if (!r.ok) {
          console.error("Holdings error:", await r.text());
          return;
        }

        const data = await r.json();
        logStep("Holdings received", data);

        renderHoldingsTable(data, holdingsOutput);
      };
    });
}