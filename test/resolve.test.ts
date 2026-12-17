import { describe, expect, it } from "vitest";
import { resolve, resolveDoor, type ResolveInput, type Resolved } from "../src/resolve";

type Row = [name: string, input: Partial<ResolveInput>, expected: Partial<Resolved>];

const sensor = (state: string | undefined) => ({ state, binary: false });
const binary = (state: string | undefined) => ({ state, binary: true });

function run(deviceType: ResolveInput["deviceType"], rows: Row[]) {
  it.each(rows)("%s", (_name, input, expected) => {
    expect(resolve({ deviceType, lock: undefined, ...input })).toMatchObject(expected);
  });
}

describe("Smart Lock (spec 3.2)", () => {
  run("smartlock", [
    // Rule 1
    ["lock missing", {}, { ring: "unavailable", label: "unavailable", actionable: false }],
    ["lock unavailable", { lock: "unavailable" }, { ring: "unavailable", actionable: false }],
    ["lock unknown", { lock: "unknown" }, { ring: "unavailable", actionable: false }],
    [
      "unavailable beats an open door",
      { lock: "unavailable", door: sensor("door opened") },
      { ring: "unavailable", door: "open" },
    ],
    // Rule 2
    ["jammed", { lock: "jammed" }, { ring: "blocked", label: "blocked", actionable: false }],
    [
      "state sensor says motor blocked",
      { lock: "unlocked", nuki: "motor blocked" },
      { ring: "blocked", label: "blocked", actionable: false },
    ],
    [
      "blocked beats an open door",
      { lock: "jammed", door: sensor("door opened") },
      { ring: "blocked" },
    ],
    // Rule 3
    [
      "door opened while locked",
      { lock: "locked", door: sensor("door opened") },
      { ring: "door_open", label: "locked", door: "open", doorWarning: false, toggle: "unlock" },
    ],
    [
      "door opened while unlocked",
      { lock: "unlocked", door: sensor("door opened") },
      { ring: "door_open", label: "unlocked", toggle: "lock" },
    ],
    [
      "door opened while unlatched",
      { lock: "unlocked", nuki: "unlatched", door: sensor("door opened") },
      { ring: "door_open", label: "unlatched" },
    ],
    [
      "door opened while locking",
      { lock: "locking", door: sensor("door opened") },
      { ring: "door_open", label: "locking", flash: false, toggle: undefined },
    ],
    [
      "door opened beats pending",
      { lock: "locked", door: sensor("door opened"), pendingFrom: "locked" },
      { ring: "door_open", flash: false, toggle: undefined },
    ],
    // Rule 4
    [
      "pending from locked flashes the locked ring",
      { lock: "locked", pendingFrom: "locked" },
      { ring: "locked", label: "unlocking", flash: true, toggle: undefined, actionable: true },
    ],
    [
      "pending names the action: unlatch from locked",
      { lock: "locked", pendingFrom: "locked", pendingAction: "open" },
      { ring: "locked", label: "unlatching", flash: true },
    ],
    [
      "pending names the action: unlatch from unlocked",
      { lock: "unlocked", pendingFrom: "unlocked", pendingAction: "open" },
      { ring: "unlocked", label: "unlatching", flash: true },
    ],
    [
      "pending names the action: lock again while locked",
      { lock: "locked", pendingFrom: "locked", pendingAction: "lock" },
      { ring: "locked", label: "locking", flash: true },
    ],
    [
      "pending from unlocked flashes the unlocked ring",
      { lock: "unlocked", pendingFrom: "unlocked" },
      { ring: "unlocked", label: "locking", flash: true },
    ],
    [
      "pending beats the lock's own transition",
      { lock: "locking", pendingFrom: "unlocked" },
      { ring: "unlocked", flash: true },
    ],
    // Rule 5
    [
      "locking flashes the unlocked ring and says so",
      { lock: "locking" },
      { ring: "unlocked", label: "locking", flash: true },
    ],
    [
      "unlocking flashes the locked ring and says so",
      { lock: "unlocking" },
      { ring: "locked", label: "unlocking", flash: true },
    ],
    // Rule 6
    [
      "locked",
      { lock: "locked", nuki: "locked" },
      { ring: "locked", label: "locked", flash: false, toggle: "unlock", actionable: true },
    ],
    // Rule 7
    ["unlocked", { lock: "unlocked" }, { ring: "unlocked", label: "unlocked", toggle: "lock" }],
    [
      "unlatched",
      { lock: "unlocked", nuki: "unlatched" },
      { ring: "unlocked", label: "unlatched" },
    ],
    [
      "lock n go",
      { lock: "unlocked", nuki: "lock n go" },
      { ring: "unlocked", label: "lock_n_go" },
    ],
    [
      "lock 'n' go as the Bridge writes it",
      { lock: "unlocked", nuki: "unlocked (lock 'n' go)" },
      { label: "lock_n_go" },
    ],
    ["lock state open", { lock: "open" }, { ring: "unlocked", label: "unlatched" }],
    ["lock state opening", { lock: "opening" }, { ring: "unlocked", toggle: undefined }],
    ["state case and spaces are ignored", { lock: " Locked " }, { ring: "locked" }],
    ["a state this card does not know", { lock: "exploded" }, { ring: "unavailable" }],
    // Rule 8
    [
      "door closed: no warning",
      { lock: "locked", door: sensor("door closed") },
      { ring: "locked", door: "closed", doorWarning: false },
    ],
    ["no door entity: no door line", { lock: "locked" }, { door: undefined, doorWarning: false }],
  ]);

  // Acceptance criterion 2: a door sensor with a problem never shows as open.
  describe.each([
    ["door state unknown", "unknown"],
    ["unknown", "unknown"],
    ["calibrating", "calibrating"],
    ["uncalibrated", "uncalibrated"],
    ["removed", "removed"],
    ["unavailable", "unavailable"],
    ["something new", "unknown"],
  ])("door sensor says %s", (doorState, expected) => {
    it.each(["locked", "unlocked"])("keeps the %s ring and warns", (lock) => {
      const result = resolve({ deviceType: "smartlock", lock, door: sensor(doorState) });
      expect(result.ring).toBe(lock);
      expect(result.door).toBe(expected);
      expect(result.doorWarning).toBe(true);
    });
  });

  it("warns when the door entity does not exist", () => {
    const result = resolve({ deviceType: "smartlock", lock: "locked", door: sensor(undefined) });
    expect(result).toMatchObject({ ring: "locked", door: "unavailable", doorWarning: true });
  });

  it("treats a deactivated door sensor as no door sensor", () => {
    const result = resolve({
      deviceType: "smartlock",
      lock: "locked",
      door: sensor("deactivated"),
    });
    expect(result).toMatchObject({ ring: "locked", door: undefined, doorWarning: false });
  });
});

describe("door as a binary sensor (built-in nuki)", () => {
  it.each([
    ["on", "open"],
    ["off", "closed"],
    ["unavailable", "unavailable"],
    ["unknown", "unknown"],
    [undefined, "unavailable"],
  ])("%s is %s", (state, expected) => {
    expect(resolveDoor(binary(state))).toBe(expected);
  });

  it("shows the door open ring when on", () => {
    expect(resolve({ deviceType: "smartlock", lock: "locked", door: binary("on") }).ring).toBe(
      "door_open",
    );
  });
});

describe("Opener (spec 3.2)", () => {
  run("opener", [
    ["unavailable", { lock: "unavailable" }, { ring: "unavailable", label: "unavailable" }],
    [
      "online",
      { lock: "locked", nuki: "online" },
      { ring: "locked", label: "online", toggle: "unlock" },
    ],
    ["online without a state sensor", { lock: "locked" }, { ring: "locked", label: "online" }],
    [
      "ring-to-open",
      { lock: "unlocked", nuki: "rto active", continuous: "off" },
      { ring: "unlocked", label: "rto_active", toggle: "lock" },
    ],
    [
      "continuous mode",
      { lock: "unlocked", nuki: "online", continuous: "on" },
      { ring: "unlocked", label: "continuous" },
    ],
    [
      "opening beats continuous mode",
      { lock: "unlocked", nuki: "opening", continuous: "on" },
      { ring: "unlocked", label: "open" },
    ],
    ["open", { lock: "unlocked", nuki: "open" }, { ring: "unlocked", label: "open" }],
    [
      "boot run",
      { lock: "locked", nuki: "boot run" },
      { ring: "unavailable", label: "booting", actionable: false },
    ],
    [
      "pending, when the flash is turned on",
      { lock: "locked", nuki: "online", pendingFrom: "locked" },
      { ring: "locked", label: "online", flash: true },
    ],
    [
      "pending keeps the Opener's label: it has no transition words",
      { lock: "unlocked", nuki: "rto active", pendingFrom: "unlocked", pendingAction: "lock" },
      { ring: "unlocked", label: "rto_active", flash: true },
    ],
    [
      "pending buzz says open",
      { lock: "locked", nuki: "online", pendingFrom: "locked", pendingAction: "open" },
      { ring: "locked", label: "open", flash: true },
    ],
    ["no flash without pending", { lock: "locked", nuki: "online" }, { flash: false }],
  ]);
});
