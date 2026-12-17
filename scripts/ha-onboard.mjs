// Prepares the dev container's Home Assistant: completes the onboarding, so
// the dashboard is reachable without clicking through the wizard, and sets up
// the two Nuki integrations against the simulated Bridges (dev/bridge). Safe
// to run again: it only does what is still missing.
//
// The account is for the local test instance only (published on 127.0.0.1).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";

const BASE = process.env.HA_URL ?? "http://homeassistant:8123";
const CLIENT_ID = `${BASE}/`;
const USER = { name: "Dev", username: "dev", password: "dev-dev-dev", language: "en" };

// The nuki_ng custom integration (https://github.com/kvj/hass_nuki_ng), release
// 0.5.5, pinned by commit. Downloaded into Home Assistant's custom_components,
// which the dev container sees as /ha-custom.
const NUKI_NG_COMMIT = "7c4ac6f66bba838f74640fb6a287d5703615cb58";
const NUKI_NG_DIR = "/ha-custom/nuki_ng";
// Devices and locks named as on the reference install, where the user renamed
// them. The other entities keep the IDs nuki_ng gives them.
const NUKI_NG_LOCKS = [
  { device: "Nuki Wohnung", from: "lock.nuki_wohnung_lock", to: "lock.wohnung", name: "Wohnung" },
  { device: "Nuki Haustür", from: "lock.nuki_haustur_lock", to: "lock.haustur", name: "Haustür" },
];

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

/** Downloads nuki_ng when it is missing. True when Home Assistant must restart to see it. */
async function downloadNukiNg() {
  if (existsSync(`${NUKI_NG_DIR}/manifest.json`)) return false;
  if (!existsSync("/ha-custom")) {
    throw new Error("/ha-custom is missing: recreate the containers (docker compose up -d).");
  }
  const url = `https://github.com/kvj/hass_nuki_ng/archive/${NUKI_NG_COMMIT}.tar.gz`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download of nuki_ng failed: ${res.status} ${url}`);
  const archive = "/tmp/nuki_ng.tar.gz";
  writeFileSync(archive, Buffer.from(await res.arrayBuffer()));
  rmSync(NUKI_NG_DIR, { recursive: true, force: true });
  mkdirSync(NUKI_NG_DIR, { recursive: true });
  execFileSync("tar", [
    "-xzf",
    archive,
    "-C",
    NUKI_NG_DIR,
    "--strip-components=3",
    `hass_nuki_ng-${NUKI_NG_COMMIT}/custom_components/nuki_ng`,
  ]);
  rmSync(archive);
  console.log(`Downloaded nuki_ng (${NUKI_NG_COMMIT.slice(0, 7)}) into custom_components.`);
  return true;
}

async function restartHa(token) {
  console.log("Restarting Home Assistant so that it finds nuki_ng ...");
  // The answer may be cut off by the restart itself.
  await post("/api/services/homeassistant/restart", {}, token).catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 10_000));
  await waitForHa();
  for (let attempt = 0; attempt < 90; attempt++) {
    try {
      const res = await fetch(`${BASE}/api/config`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok && (await res.json()).state === "RUNNING") return;
    } catch {
      // Not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error("Home Assistant did not come back after the restart.");
}

// Neither integration has a YAML setup, so both go through their config flow,
// as a user would.
async function setUpIntegration(token, domain, input) {
  const res = await fetch(`${BASE}/api/config/config_entries/entry`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const entries = await res.json();
  if (entries.some((entry) => entry.domain === domain)) {
    console.log(`${domain} is already set up.`);
    return;
  }
  const flow = await post("/api/config/config_entries/flow", { handler: domain }, token);
  const result = await post(`/api/config/config_entries/flow/${flow.flow_id}`, input, token);
  if (result.type !== "create_entry") {
    throw new Error(`${domain} config flow did not finish: ${JSON.stringify(result)}`);
  }
  console.log(`${domain} set up with its simulated Bridge.`);
}

/** Renames the nuki_ng devices and locks. There is no REST call for the registries. */
async function renameLocks(token) {
  const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/api/websocket`);
  let id = 0;
  const waiting = new Map();
  const ready = new Promise((resolve, reject) => {
    ws.onerror = () => {
      reject(new Error("WebSocket to Home Assistant failed."));
    };
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.type === "auth_required") {
        ws.send(JSON.stringify({ type: "auth", access_token: token }));
      } else if (message.type === "auth_ok") resolve();
      else if (message.type === "auth_invalid") reject(new Error("WebSocket login refused."));
      else if (message.type === "result") {
        waiting.get(message.id)?.(message);
        waiting.delete(message.id);
      }
    };
  });
  await ready;
  const send = (message) =>
    new Promise((resolve) => {
      waiting.set(++id, resolve);
      ws.send(JSON.stringify({ id, ...message }));
    });
  const devices = (await send({ type: "config/device_registry/list" })).result ?? [];
  for (const lock of NUKI_NG_LOCKS) {
    const device = devices.find((entry) => entry.name === lock.device);
    if (device && device.name_by_user !== lock.name) {
      await send({
        type: "config/device_registry/update",
        device_id: device.id,
        name_by_user: lock.name,
      });
      console.log(`Renamed the device ${lock.device} to ${lock.name}.`);
    }
    const result = await send({
      type: "config/entity_registry/update",
      entity_id: lock.from,
      new_entity_id: lock.to,
    });
    // Not found: renamed on an earlier run.
    if (result.success) console.log(`Renamed ${lock.from} to ${lock.to}.`);
    else if (result.error?.code !== "not_found") {
      throw new Error(`Renaming ${lock.from} failed: ${JSON.stringify(result.error)}`);
    }
  }
  ws.close();
}

async function setUpNuki(token) {
  if (await downloadNukiNg()) await restartHa(token);
  await setUpIntegration(token, "nuki", { host: "bridge", port: 8080, token: "simulated" });
  await setUpIntegration(token, "nuki_ng", {
    address: "bridge:8081",
    hass_url: BASE,
    token: "simulated",
    update_seconds: 30,
  });
  await renameLocks(token);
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
