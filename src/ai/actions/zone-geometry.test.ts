import { SimulationModel } from "../../models/simulation";
import { DroughtLevel, TerrainType, Vegetation } from "../../types";
import { zoneBounds, zonePoint } from "./zone-geometry";

const zone = { terrainType: TerrainType.Plains, vegetation: Vegetation.Grass, droughtLevel: DroughtLevel.MildDrought };

describe("zonePoint", () => {
  it("moves the point into the zone when its box's center lies in another zone", async () => {
    const simulation = new SimulationModel({
      modelWidth: 90000, modelHeight: 90000, gridWidth: 9, sparks: [[10000, 10000]],
      zones: [zone, zone], zoneIndex: [[0, 0, 0], [0, 1, 0], [0, 0, 0]],
      elevation: [[0]], unburntIslands: [[0]], riverData: null,
    });
    await simulation.dataReadyPromise;

    const inner = zonePoint(simulation, 1);
    expect(inner && simulation.cellAt(inner.x, inner.y).zoneIdx).toBe(1);

    expect(zoneBounds(simulation, 1)).toEqual({
      minX: 30000, maxX: 50000, minY: 30000, maxY: 50000, centerX: 40000, centerY: 40000,
    });

    const outer = zonePoint(simulation, 0);
    expect(simulation.cellAt(45000, 45000).zoneIdx).toBe(1);
    expect(outer && simulation.cellAt(outer.x, outer.y).zoneIdx).toBe(0);
  });

  it("is null for a zone with no cells", async () => {
    const simulation = new SimulationModel({
      modelWidth: 90000, modelHeight: 90000, gridWidth: 9, sparks: [[10000, 10000]],
      zones: [zone, zone], zoneIndex: [[0]], elevation: [[0]], unburntIslands: [[0]], riverData: null,
    });
    await simulation.dataReadyPromise;
    expect(zonePoint(simulation, 1)).toBeNull();
  });
});
