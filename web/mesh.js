export function setupMesh({ linkBtn, holdingsBtn, holdingsOutput }) {
    import("https://esm.sh/@meshconnect/web-link-sdk@latest")
        .then(({ createLink }) => {

            const API_BASE = "https://9oz3o40xpg.execute-api.us-east-1.amazonaws.com";
            const LINKTOKEN_URL = `${API_BASE}/mesh/link-token`;
            const SESSION_URL   = `${API_BASE}/mesh/session`;
            const PORTFOLIO_URL = `${API_BASE}/mesh/portfolio`;

            let sessionId = null;

            const mesh = createLink({
                onSuccess: (evt) => console.log("onSuccess:", evt),
                onExit:    (evt) => console.log("onExit:", evt),
                onEvent:   (evt) => {
                    console.log("onEvent:", evt);

                    if (evt.type === "integrationConnected") {
                        const accountToken = evt.payload?.accessToken?.accountTokens?.[0];
                        const type = evt.payload?.brokerType;

                        if (!accountToken?.accessToken) {
                            console.error("Missing accessToken");
                            return;
                        }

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
                            console.log("Session created:", sessionId);
                            holdingsBtn.disabled = false;
                        });
                    }
                }
            });

            // Open Mesh Link
            linkBtn.onclick = async () => {
                console.log("Requesting link token...");
                const r = await fetch(LINKTOKEN_URL, { method: "POST" });
                const { linkToken } = await r.json();
                console.log("Opening Mesh...");
                mesh.openLink(linkToken);
            };

            // Get portfolio
            holdingsBtn.onclick = async () => {
                console.log("Fetching holdings...");
                const r = await fetch(`${PORTFOLIO_URL}?session=${sessionId}`);
                const data = await r.json();
                console.log("Holdings result:", data);

                holdingsOutput.textContent = JSON.stringify(data, null, 2);
            };
        });
}