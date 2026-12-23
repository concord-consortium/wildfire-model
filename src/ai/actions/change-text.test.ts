import { compassText, fromFields } from "./change-text";

describe("compassText", () => {
  it("names whole degrees", () => {
    expect(compassText(133.66)).toBe("from SE (134°)");
    expect(compassText(0)).toBe("from N (0°)");
    expect(compassText(359.6)).toBe("from N (0°)");
  });
});

describe("fromFields", () => {
  it("gives one field per zone, wind, speed and zone count", () => {
    expect(fromFields([{ field: "zone2.vegetation", from: "Grass", to: "Forest" }])).toEqual({ zone2From: "Grass" });
    expect(fromFields([{ field: "speed", from: "1x", to: "2x" }])).toEqual({ speedFrom: "1x" });
    expect(fromFields([
      { field: "windSpeed", from: 10, to: 20 }, { field: "windDirection", from: 89.7, to: 180 },
    ])).toEqual({ windFrom: "10 MPH from E (90°)" });
  });

  it("joins a zone's values and skips a zone that did not exist before", () => {
    expect(fromFields([
      { field: "zoneCount", from: 2, to: 3 },
      { field: "zone1.terrain", from: "Mountains", to: "Plains" },
      { field: "zone1.vegetation", from: "Forest with Suppression", to: "Grass" },
      { field: "zone3.terrain", from: undefined, to: "Plains" },
      { field: "zone3.vegetation", from: undefined, to: "Grass" },
    ])).toEqual({ zoneCountFrom: 2, zone1From: "Mountains, Forest with Suppression" });
  });

  it("leaves out changes that cannot be set back", () => {
    expect(fromFields([{ field: "sparks", from: 3, to: 2 }, { field: "zone1.sparks", from: 0, to: 1 }])).toEqual({});
  });
});
