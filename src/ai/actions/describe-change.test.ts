import { describeChange } from "./describe-change";

describe("describeChange", () => {
  it("describes setup changes in the student's words", () => {
    expect(describeChange({ field: "windSpeed", from: 0, to: 20 })).toBe("Wind speed: 0 → 20 MPH");
    expect(describeChange({ field: "windDirection", from: 0, to: 90 })).toBe("Wind direction: from N (0°) → from E (90°)");
    expect(describeChange({ field: "windDirection", from: 133.66, to: 90 }))
      .toBe("Wind direction: from SE (134°) → from E (90°)");
    expect(describeChange({ field: "zoneCount", from: 2, to: 3 })).toBe("Zones: 2 → 3");
    expect(describeChange({ field: "sparks", from: 3, to: 2 })).toBe("Sparks: 3 → 2");
    expect(describeChange({ field: "speed", from: "1x", to: "2x" })).toBe("Speed: 1x → 2x");
    expect(describeChange({ field: "zone1.vegetation", from: "Grass", to: "Shrub" })).toBe("Zone 1 vegetation: Grass → Shrub");
    expect(describeChange({ field: "zone1.drought", from: "No Drought", to: "Severe Drought" }))
      .toBe("Zone 1 drought: No Drought → Severe Drought");
    expect(describeChange({ field: "zone3.terrain", to: "Plains" })).toBe("Zone 3 terrain: none → Plains");
    expect(describeChange({ field: "zone2.sparks", from: 0, to: 1 })).toBe("Zone 2 sparks: 0 → 1");
  });

  it("describes interventions and run changes as actions", () => {
    expect(describeChange({ field: "zone2.fireLine", to: "placed" })).toBe("Zone 2: place a fire line");
    expect(describeChange({ field: "zone1.helitack", to: "dropped" })).toBe("Zone 1: drop a helitack");
    expect(describeChange({ field: "run", from: "idle", to: "running" })).toBe("Start the model");
    expect(describeChange({ field: "run", from: "paused", to: "running" })).toBe("Resume the model");
    expect(describeChange({ field: "run", from: "running", to: "paused" })).toBe("Pause the model");
    expect(describeChange({ field: "run", from: "ended", to: "idle" })).toBe("Restart the model");
  });
});
