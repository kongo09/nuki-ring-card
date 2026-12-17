// Completes Home Assistant's onboarding in the dev container's instance, so the
// dashboard is reachable without clicking through the wizard. Safe to run again:
// it does nothing once onboarding is done.
//
// The account is for the local test instance only (published on 127.0.0.1).
const BASE = process.env.HA_URL ?? "http://homeassistant:8123";
const CLIENT_ID = `${BASE}/`;
const USER = { name: "Dev", username: "dev", password: "dev-dev-dev", language: "en" };

async function waitForHa() {
  for (let attempt = 0; attempt < 90; attempt++) {
    try {
      const res = await fetch(`${BASE}/api/onboarding`);
      if (res.ok) return await res.json();
      // 404 means onboarding is finished and the endpoint is gone.
      if (res.status === 404) return [];
    } catch {
      // Not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(`Home Assistant did not answer at ${BASE} within 3 minutes.`);
}

async function post(path, body, token) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body ?? {}),
  });
  if (!res.ok) {
    throw new Error(`${path} failed: ${res.status} ${await res.text()}`);
  }
  return res.headers.get("content-type")?.includes("json") ? res.json() : undefined;
}

async function tokenFor(code) {
  const res = await fetch(`${BASE}/auth/token`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: CLIENT_ID }),
  });
  if (!res.ok) throw new Error(`/auth/token failed: ${res.status} ${await res.text()}`);
  return (await res.json()).access_token;
}

async function login() {
  const flow = await post("/auth/login_flow", {
    client_id: CLIENT_ID,
    handler: ["homeassistant", null],
    redirect_uri: CLIENT_ID,
  });
  const done = await post(`/auth/login_flow/${flow.flow_id}`, {
    username: USER.username,
    password: USER.password,
    client_id: CLIENT_ID,
  });
  return tokenFor(done.result);
}

// The built-in nuki integration, pointed at the simulated Bridge (dev/bridge).
// It has no YAML setup, so this goes through its config flow, as a user would.
async function setUpNuki(token) {
  const res = await fetch(`${BASE}/api/config/config_entries/entry`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const entries = await res.json();
  if (entries.some((entry) => entry.domain === "nuki")) {
    console.log("The built-in nuki integration is already set up.");
    return;
  }
  const flow = await post("/api/config/config_entries/flow", { handler: "nuki" }, token);
  const result = await post(
    `/api/config/config_entries/flow/${flow.flow_id}`,
    { host: "bridge", port: 8080, token: "simulated" },
    token,
  );
  if (result.type !== "create_entry") {
    throw new Error(`nuki config flow did not finish: ${JSON.stringify(result)}`);
  }
  console.log("Built-in nuki integration set up with the simulated Bridge.");
}

const steps = await waitForHa();
const pending = new Set(steps.filter((s) => !s.done).map((s) => s.step));

if (!pending.has("user")) {
  console.log("Onboarding is already done.");
  await setUpNuki(await login());
  process.exit(0);
}

const { auth_code: code } = await post("/api/onboarding/users", {
  client_id: CLIENT_ID,
  ...USER,
});
const token = await tokenFor(code);

if (pending.has("core_config")) await post("/api/onboarding/core_config", {}, token);
if (pending.has("analytics")) await post("/api/onboarding/analytics", {}, token);
if (pending.has("integration")) {
  await post(
    "/api/onboarding/integration",
    { client_id: CLIENT_ID, redirect_uri: `${CLIENT_ID}?auth_callback=1` },
    token,
  );
}

console.log(`Onboarding done. User "${USER.username}", password "${USER.password}".`);
await setUpNuki(token);
