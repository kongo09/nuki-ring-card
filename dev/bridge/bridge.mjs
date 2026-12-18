// Simulated Nuki Bridges for the test Home Assistant. They answer the part of
// the Bridge HTTP API that the integrations use, so the card is tested against
// the integrations themselves and not against rebuilt copies.
//
// Two Bridges, one per integration. A single Bridge would serve both, but
// then every device would appear twice in Home Assistant, the lock IDs of
// the two integrations would clash, and a test of one card would change the
// state under the other. All IDs are invented, any token is accepted.
//   port 8080, for Home Assistant's built-in nuki integration:
//     Smart Lock "Garten" (with door sensor), Opener "Hof"
//   port 8081, for the nuki_ng custom integration:
//     Smart Lock "Wohnung" (with door sensor), Opener "Haustür"
//
// Beyond the Bridge API there is /sim, for what cannot be done from Home
// Assistant: /sim?nukiId=400000003&doorsensorState=3 opens the door,
// state=254 blocks the motor, /sim?nukiId=400000004&mode=3&state=3 is
// continuous mode started in the Nuki app. /sim reaches every device from
// either port. Test tooling only.
import { existsSync } from "node:fs";
import { createServer } from "node:http";

if (!existsSync("/.dockerenv") && process.env.GUIDE_ALLOW_HOST !== "1") {
  console.error("This script runs in its container. Set GUIDE_ALLOW_HOST=1 to run it on the host.");
  process.exit(1);
}

/** How long the simulated motor takes for one movement. */
const MOVE_MS = 1500;

const LOCK_STATES = {
  0: "uncalibrated",
  1: "locked",
  2: "unlocking",
  3: "unlocked",
  4: "locking",
  5: "unlatched",
  6: "unlocked (lock 'n' go)",
  7: "unlatching",
  254: "motor blocked",
  255: "undefined",
};
const OPENER_STATES = {
  0: "untrained",
  1: "online",
  3: "rto active",
  5: "open",
  7: "opening",
  253: "boot run",
  255: "undefined",
};
const DOOR_STATES = {
  1: "deactivated",
  2: "door closed",
  3: "door opened",
  4: "door state unknown",
  5: "calibrating",
  16: "uncalibrated",
  240: "removed",
  255: "unknown",
};
const OPENER = 2;

const smartLock = (nukiId, name) => ({
  nukiId,
  deviceType: 4,
  name,
  firmwareVersion: "3.9.5",
  lastKnownState: {
    mode: 2,
    state: 1,
    batteryCritical: false,
    batteryCharging: false,
    batteryChargeState: 64,
    doorsensorState: 2,
  },
});
const opener = (nukiId, name) => ({
  nukiId,
  deviceType: OPENER,
  name,
  firmwareVersion: "1.11.2",
  lastKnownState: { mode: 2, state: 1, batteryCritical: false, ringactionState: false },
});

const bridges = [
  {
    port: 8080,
    hardwareId: 400000000,
    devices: [smartLock(400000003, "Garten"), opener(400000004, "Hof")],
    callbacks: [],
    nextCallbackId: 0,
  },
  {
    port: 8081,
    hardwareId: 400000010,
    devices: [smartLock(400000001, "Wohnung"), opener(400000002, "Haustür")],
    callbacks: [],
    nextCallbackId: 0,
  },
];

function stateOf(device) {
  const state = { ...device.lastKnownState };
  const names = device.deviceType === OPENER ? OPENER_STATES : LOCK_STATES;
  state.stateName = names[state.state] ?? "undefined";
  if (state.doorsensorState !== undefined) {
    state.doorsensorStateName = DOOR_STATES[state.doorsensorState] ?? "unavailable";
  }
  state.timestamp = new Date().toISOString();
  return state;
}

/** Change a device and tell Home Assistant, as the Bridge does. */
function set(bridge, device, changes) {
  Object.assign(device.lastKnownState, changes);
  const body = JSON.stringify({
    nukiId: device.nukiId,
    deviceType: device.deviceType,
    ...stateOf(device),
  });
  console.log(`${device.name}: ${body}`);
  for (const { url } of bridge.callbacks) {
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body }).catch(
      (error) => {
        console.error(`callback to ${url} failed: ${error.message}`);
      },
    );
  }
}

/** Start an action. Returns how long it takes in milliseconds, or false. */
function act(bridge, device, action) {
  const state = device.lastKnownState;
  const change = (changes) => {
    set(bridge, device, changes);
  };
  const later = (ms, changes) => setTimeout(change, ms, changes);

  if (device.deviceType === OPENER) {
    const continuous = state.mode === 3;
    if (action === 1) change({ state: 3 });
    // Ending Ring to Open leaves continuous mode on.
    else if (action === 2) change({ state: continuous ? 3 : 1 });
    else if (action === 3) {
      const back = state.state;
      change({ state: 7 });
      later(MOVE_MS / 2, { state: 5 });
      later(MOVE_MS, { state: back });
      return MOVE_MS;
    } else if (action === 4) change({ mode: 3, state: 3 });
    else if (action === 5) change({ mode: 2, state: 1 });
    else return false;
    return 0;
  }
  if (state.state === 254) return false;
  if (action === 1) {
    change({ state: 2 });
    later(MOVE_MS, { state: 3 });
  } else if (action === 2) {
    change({ state: 4 });
    later(MOVE_MS, { state: 1 });
  } else if (action === 3) {
    change({ state: 7 });
    later(MOVE_MS, { state: 5 });
    later(2 * MOVE_MS, { state: 3 });
    return 2 * MOVE_MS;
  } else return false;
  return MOVE_MS;
}

/**
 * The Bridge answers an action when the device is done with it, unless the
 * caller asks it not to wait. nuki_ng waits, the built-in integration does not.
 */
function lockAction(bridge, device, query) {
  const ms = act(bridge, device, Number(query.get("action")));
  const answer = { success: ms !== false, batteryCritical: false };
  if (ms === false || query.get("noWait") === "1") return answer;
  return new Promise((resolve) => setTimeout(resolve, ms, answer));
}

function route(bridge, path, query) {
  const device = bridge.devices.find((d) => String(d.nukiId) === query.get("nukiId"));
  switch (path) {
    case "/info":
      return {
        bridgeType: 1,
        ids: { hardwareId: bridge.hardwareId, serverId: bridge.hardwareId },
        versions: { firmwareVersion: "2.16.0", wifiFirmwareVersion: "2.3.0" },
        uptime: 1000,
        currentTime: new Date().toISOString(),
        serverConnected: true,
        scanResults: bridge.devices.map((d) => ({
          nukiId: d.nukiId,
          deviceType: d.deviceType,
          name: `Nuki_${d.nukiId.toString(16).toUpperCase()}`,
          rssi: -60,
          paired: true,
        })),
      };
    case "/list":
      return bridge.devices.map((d) => ({ ...d, lastKnownState: stateOf(d) }));
    case "/lockState":
      return device ? { ...stateOf(device), success: true } : undefined;
    case "/lockAction":
      return device ? lockAction(bridge, device, query) : undefined;
    case "/callback/add":
      bridge.callbacks.push({ id: bridge.nextCallbackId++, url: query.get("url") });
      return { success: true };
    case "/callback/list":
      return { callbacks: bridge.callbacks };
    case "/callback/remove":
      bridge.callbacks = bridge.callbacks.filter((c) => String(c.id) !== query.get("id"));
      return { success: true };
    case "/sim": {
      // Any device, whichever Bridge it is on.
      for (const owner of bridges) {
        const target = owner.devices.find((d) => String(d.nukiId) === query.get("nukiId"));
        if (!target) continue;
        const changes = {};
        for (const key of ["state", "mode", "doorsensorState"]) {
          if (query.has(key)) changes[key] = Number(query.get(key));
        }
        set(owner, target, changes);
        return { success: true };
      }
      return undefined;
    }
    default:
      return undefined;
  }
}

for (const bridge of bridges) {
  createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://bridge");
    const answer = await route(bridge, url.pathname, url.searchParams);
    response.writeHead(answer === undefined ? 404 : 200, { "Content-Type": "application/json" });
    response.end(JSON.stringify(answer ?? { success: false }));
  }).listen(bridge.port, () => {
    console.log(`Simulated Nuki Bridge on port ${bridge.port}`);
  });
}
