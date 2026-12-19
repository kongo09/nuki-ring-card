import { describe, expect, it } from "vitest";
import { cardStyles } from "../src/styles";

// Layout is not computed in the tests; the rule itself is checked here, the
// result in a sections view of the test Home Assistant.
describe("styles", () => {
  it("keeps the ring at the top with rows: auto, next to a taller neighbour", () => {
    const rule = /:host\(\[layout="grid"\]\[auto-rows\]\) \.ring-area \{([^}]*)\}/.exec(
      cardStyles.cssText,
    )?.[1];
    expect(rule).toMatch(/flex: none;/);
  });
});
