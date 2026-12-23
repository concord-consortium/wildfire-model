import { captureRunSetup } from "./run-setup";
import { DroughtLevel, TerrainType, Vegetation } from "../types";

describe("captureRunSetup", () => {
  it("copies the zones and the wind, so later edits to the model leave them unchanged", () => {
    const zone = { terrainType: TerrainType.Foothills, vegetation: Vegetation.Forest, droughtLevel: DroughtLevel.SevereDrought };
    const model = { zones: [zone], zoneIndex: [[0]], wind: { speed: 4, direction: 90 } };
    const setup = captureRunSetup(model);
    zone.vegetation = Vegetation.Grass;
    model.wind.speed = 1;
    expect(setup).toEqual({
      zones: [{ terrainType: TerrainType.Foothills, vegetation: Vegetation.Forest, droughtLevel: DroughtLevel.SevereDrought }],
      zoneIndex: [[0]], windSpeed: 4, windDirection: 90,
    });
  });
});
