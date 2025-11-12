// mesh.js — Mesh Link + session + holdings + transfer

export function setupMesh({ linkBtn, holdingsBtn, holdingsOutput, payBtn }) {
  import("https://esm.sh/@meshconnect/web-link-sdk@latest")
    .then(({ createLink }) => {
      const API_BASE       = "https://bjan4s6nfc.execute-api.us-east-1.amazonaws.com";
      const LINKTOKEN_URL  = `${API_BASE}/mesh/link-token`;
      const SESSION_URL    = `${API_BASE}/mesh/session`;
      const PORTFOLIO_URL  = `${API_BASE}/mesh/portfolio`;
      const TRANSFER_URL   = `${API_BASE}/mesh/transfer`;

      let sessionId = null;

      const logStep = (label, data = null) =>
        console.log(`[${new Date().toISOString()}] [${label}]`, data ?? "");

      // Render holdings as JSON (keeps UI simple, per your preference)
      function renderHoldingsJSON(data) {
        if (!holdingsOutput) return;
        holdingsOutput.textContent = JSON.stringify(data, null, 2);
      }

      const mesh = createLink({
        onSuccess: (evt) => logStep("Mesh onSuccess", evt),
        onExit:    (evt) => logStep("Mesh onExit", evt),
        onEvent:   (evt) => {
          logStep("Mesh onEvent", evt);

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
                  refreshToken: accountToken.refreshToken,
                },
                type
              })
            })
            .then(r => r.json())
            .then(d => {
              sessionId = d.sessionId;
              logStep("Session created", { sessionId });
              if (holdingsBtn) holdingsBtn.disabled = false;
              if (payBtn)      payBtn.disabled = false;
            })
            .catch(err => console.error("Session error:", err));
          }
        },
      });

      // Open Mesh Link
      if (linkBtn) {
        linkBtn.onclick = async () => {
          logStep("Requesting link token");
          const r = await fetch(LINKTOKEN_URL, { method: "POST" });
          if (!r.ok) return console.error("Link token error:", await r.text());
          const { linkToken } = await r.json();
          logStep("Opening Mesh Link", { linkToken });
          mesh.openLink(linkToken); // Choose Coinbase; Sandbox MFA is 123456
        };
      }

      // Get Holdings (uses stored session)
      if (holdingsBtn) {
        holdingsBtn.onclick = async () => {
          if (!sessionId) return logStep("No sessionId found");
          logStep("Requesting holdings");
          const r = await fetch(`${PORTFOLIO_URL}?session=${encodeURIComponent(sessionId)}`);
          if (!r.ok) return console.error("Holdings error:", await r.text());
          const data = await r.json();
          logStep("Holdings received", data);
          renderHoldingsJSON(data);
        };
      }

      // Pay $50 USDC (server-side API call, no re-open of Link)
      if (payBtn) {
        payBtn.onclick = async () => {
          if (!sessionId) return logStep("No sessionId found");
          logStep("Initiating transfer");

          const r = await fetch(TRANSFER_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              session:   sessionId,
              amount:    50,
              symbol:    "USDC",
              // IMPORTANT: Mesh expects `targetAddress`, not `toAddress`
              targetAddress: "0x0Ff0000f0A0f0000F0F000000000ffFf00f0F0f0",
              networkId: "ethereum-mainnet"
            }),
          });

          if (!r.ok) {
            return console.error("Transfer error:", await r.text());
          }
          const data = await r.json();
          logStep("Transfer response", data);

          // Optional: refresh holdings a moment later
          setTimeout(async () => {
            logStep("Refreshing holdings");
            const rr = await fetch(`${PORTFOLIO_URL}?session=${encodeURIComponent(sessionId)}`);
            if (rr.ok) renderHoldingsJSON(await rr.json());
          }, 2000);
        };
      }
    });
}