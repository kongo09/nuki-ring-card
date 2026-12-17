// A simulated Nuki Bridge for the test Home Assistant. It answers the part of
// the Bridge HTTP API that Home Assistant's built-in nuki integration uses, so
// the card is tested against that integration itself and not a rebuilt copy.
//
// Two devices with invented IDs: a Smart Lock with a door sensor ("Garten")
// and an Opener ("Hof"). Any token is accepted. Test tooling only.
//
// Beyond the Bridge API there is /sim, for what cannot be done from Home
// Assistant: /sim?nukiId=400000003&doorsensorState=3 opens the door,
// state=254 blocks the motor, /sim?nukiId=400000004&mode=3&state=3 is
// continuous mode started in the Nuki app.
import { existsSync } from "node:fs";
import { createServer } from "node:http";

if (!existsSync("/.dockerenv") && process.env.GUIDE_ALLOW_HOST !== "1") {
  console.error("This script runs in its container. Set GUIDE_ALLOW_HOST=1 to run it on the host.");
  process.exit(1);
}

const PORT = 8080;
/** How long the simulated motor takes for one movement. */
const MOVE_MS = 1500;

const LOCK_STATES = {
  1: "locked",
  2: "unlocking",
  3: "unlocked",
  4: "locking",
  5: "unlatched",
  7: "unlatching",
  254: "motor blocked",
  255: "undefined",
};
const OPENER_STATES = { 1: "online", 3: "rto active", 5: "open", 7: "opening", 255: "undefined" };
const DOOR_STATES = {
  1: "deactivated",
  2: "door closed",
  3: "door opened",
  4: "door state unknown",
  5: "calibrating",
};
const OPENER = 2;

const devices = [
  {
    nukiId: 400000003,
    deviceType: 4,
    name: "Garten",
    firmwareVersion: "3.9.5",
    lastKnownState: {
      mode: 2,
      state: 1,
      batteryCritical: false,
      batteryCharging: false,
      batteryChargeState: 64,
      doorsensorState: 2,
    },
  },
  {
    nukiId: 400000004,
    deviceType: OPENER,
    name: "Hof",
    firmwareVersion: "1.11.2",
    lastKnownState: { mode: 2, state: 1, batteryCritical: false, ringactionState: false },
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

// Callbacks, as the Bridge keeps them: Home Assistant registers its webhook.
let callbacks = [];
let nextCallbackId = 0;

/** Change a device and tell Home Assistant, as the Bridge does. */
function set(device, changes) {
  Object.assign(device.lastKnownState, changes);
  const body = JSON.stringify({
    nukiId: device.nukiId,
    deviceType: device.deviceType,
    ...stateOf(device),
  });
  console.log(`${device.name}: ${body}`);
  for (const { url } of callbacks) {
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body }).catch(
      (error) => {
        console.error(`callback to ${url} failed: ${error.message}`);
      },
    );
  }
}

const later = (ms, run) => setTimeout(run, ms);

function act(device, action) {
  const state = device.lastKnownState;
  if (device.deviceType === OPENER) {
    const continuous = state.mode === 3;
    if (action === 1) set(device, { state: 3 });
    // Ending Ring to Open leaves continuous mode on.
    else if (action === 2) set(device, { state: continuous ? 3 : 1 });
    else if (action === 3) {
      const back = state.state;
      set(device, { state: 7 });
      later(MOVE_MS / 2, () => set(device, { state: 5 }));
      later(MOVE_MS, () => set(device, { state: back }));
    } else if (action === 4) set(device, { mode: 3, state: 3 });
    else if (action === 5) set(device, { mode: 2, state: 1 });
    else return false;
    return true;
  }
  if (state.state === 254) return false;
  if (action === 1) {
    set(device, { state: 2 });
    later(MOVE_MS, () => set(device, { state: 3 }));
  } else if (action === 2) {
    set(device, { state: 4 });
    later(MOVE_MS, () => set(device, { state: 1 }));
  } else if (action === 3) {
    set(device, { state: 7 });
    later(MOVE_MS, () => set(device, { state: 5 }));
    later(2 * MOVE_MS, () => set(device, { state: 3 }));
  } else return false;
  return true;
}

function route(path, query) {
  const device = devices.find((d) => String(d.nukiId) === query.get("nukiId"));
  switch (path) {
    case "/info":
      return {
        bridgeType: 1,
        ids: { hardwareId: 400000000, serverId: 400000000 },
        versions: { firmwareVersion: "2.16.0", wifiFirmwareVersion: "2.3.0" },
        uptime: 1000,
        currentTime: new Date().toISOString(),
        serverConnected: true,
        scanResults: [],
      };
    case "/list":
      return devices.map((d) => ({ ...d, lastKnownState: stateOf(d) }));
    case "/lockState":
      return device ? { ...stateOf(device), success: true } : undefined;
    case "/lockAction":
      if (!device) return undefined;
      return { success: act(device, Number(query.get("action"))), batteryCritical: false };
    case "/callback/add":
      callbacks.push({ id: nextCallbackId++, url: query.get("url") });
      return { success: true };
    case "/callback/list":
      return { callbacks };
    case "/callback/remove":
      callbacks = callbacks.filter((c) => String(c.id) !== query.get("id"));
      return { success: true };
    case "/sim": {
      if (!device) return undefined;
      const changes = {};
      for (const key of ["state", "mode", "doorsensorState"]) {
        if (query.has(key)) changes[key] = Number(query.get(key));
      }
      set(device, changes);
      return { success: true };
    }
    default:
      return undefined;
  }
}

createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://bridge");
  const answer = route(url.pathname, url.searchParams);
  response.writeHead(answer === undefined ? 404 : 200, { "Content-Type": "application/json" });
  response.end(JSON.stringify(answer ?? { success: false }));
}).listen(PORT, () => {
  console.log(`Simulated Nuki Bridge on port ${PORT}`);
});
