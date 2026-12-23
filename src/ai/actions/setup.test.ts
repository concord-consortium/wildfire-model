import { SimulationModel } from "../../models/simulation";
import { captureRunSetup } from "../../models/run-setup";
import { DroughtLevel, TerrainType, Vegetation } from "../../types";
import { log } from "../../log";
import { applySetup, setupChanges } from "./setup";

jest.mock("../../log", () => ({ log: jest.fn() }));

const mockLog = log as jest.Mock;
const extra = { assisted: true, changeId: "c1" };
const plainsGrass = { terrainType: TerrainType.Plains, vegetation: Vegetation.Grass, droughtLevel: DroughtLevel.MildDrought };
const hillsShrub = { terrainType: TerrainType.Foothills, vegetation: Vegetation.Shrub, droughtLevel: DroughtLevel.NoDrought };
const mountainsForest = {
  terrainType: TerrainType.Mountains, vegetation: Vegetation.Forest, droughtLevel: DroughtLevel.MediumDrought,
};

const createSimulation = async (zonesCount?: 2 | 3) => {
  const simulation = new SimulationModel({
    modelWidth: 120000, modelHeight: 80000, gridWidth: 60, windScaleFactor: 0.2, windSpeed: 2, windDirection: 0,
    sparks: [[10000, 40000], [60000, 40000], [110000, 40000]],
    zonesCount, zones: [plainsGrass, hillsShrub, mountainsForest],
    elevation: [[0]], unburntIslands: [[0]], riverData: null,
  });
  await simulation.dataReadyPromise;
  mockLog.mockClear();
  return simulation;
};

describe("setupChanges", () => {
  it("names wind in MPH, zones from 1 with display labels, a zone new after the change, and sparks as a total", async () => {
    const simulation = await createSimulation(2);
    const before = captureRunSetup(simulation);
    const after = {
      ...before, windSpeed: 4, windDirection: 90,
      zones: [{ ...before.zones[0], vegetation: Vegetation.ForestWithSuppression, terrainType: TerrainType.Foothills },
        before.zones[1], mountainsForest],
    };
    expect(setupChanges(simulation, before, after)).toEqual([
      { field: "windSpeed", from: 10, to: 20 },
      { field: "windDirection", from: 0, to: 90 },
      { field: "zoneCount", from: 2, to: 3 },
      { field: "zone1.terrain", from: "Plains", to: "Hills" },
      { field: "zone1.vegetation", from: "Grass", to: "Forest with Suppression" },
      { field: "zone3.terrain", from: undefined, to: "Mountains" },
      { field: "zone3.vegetation", from: undefined, to: "Forest" },
      { field: "zone3.drought", from: undefined, to: "Medium Drought" },
    ]);
  });

  it("reports the sparks a smaller zone count drops", async () => {
    const simulation = await createSimulation();
    expect(simulation.sparks.length).toBe(3);
    const before = captureRunSetup(simulation);
    const changes = setupChanges(simulation, before, { ...before, zones: before.zones.slice(0, 2) });
    expect(changes).toContainEqual({ field: "sparks", from: 3, to: 2 });
  });
});

describe("applySetup", () => {
  it("logs a vegetation change with the data label and resolves once the cells carry it", async () => {
    const simulation = await createSimulation(2);
    const before = captureRunSetup(simulation);
    const promise = applySetup(simulation, {
      ...before, zones: [{ ...before.zones[0], vegetation: Vegetation.ForestWithSuppression }, before.zones[1]],
    }, extra);
    expect(simulation.dataReady).toBe(false);
    await promise;
    expect(simulation.dataReady).toBe(true);
    expect(simulation.setupChanged).toBe(true);
    expect(simulation.zones[0].vegetation).toBe(Vegetation.ForestWithSuppression);
    expect(mockLog.mock.calls).toEqual([["ZoneUpdated", { zone: 0, vegetation: "Forest With Suppression", ...extra }]]);
  });

  it("logs a zone count change to the config's zones without a ZoneUpdated, and a changed zone after it", async () => {
    const simulation = await createSimulation();
    const three = captureRunSetup(simulation);
    await applySetup(simulation, { ...three, zones: three.zones.slice(0, 2), zoneIndex: undefined }, extra);
    expect(mockLog.mock.calls).toEqual([["ZonesCountChanged", { count: 2, ...extra }]]);
    expect(simulation.zonesCount).toBe(2);

    mockLog.mockClear();
    const two = captureRunSetup(simulation);
    await applySetup(simulation, {
      ...two, zones: [...two.zones, { ...mountainsForest, droughtLevel: DroughtLevel.SevereDrought }], zoneIndex: undefined,
    }, extra);
    expect(mockLog.mock.calls).toEqual([
      ["ZonesCountChanged", { count: 3, ...extra }],
      ["ZoneUpdated", { zone: 2, moisture: "Severe Drought", ...extra }],
    ]);
  });

  it("changes the wind without re-populating the cells", async () => {
    const simulation = await createSimulation(2);
    const before = captureRunSetup(simulation);
    const promise = applySetup(simulation, { ...before, windSpeed: 4, windDirection: 90 }, extra);
    expect(simulation.dataReady).toBe(true);
    await promise;
    expect(simulation.wind).toMatchObject({ speed: 4, direction: 90 });
    expect(mockLog.mock.calls).toEqual([
      ["WindUpdated", { speed: 20, ...extra }],
      ["WindUpdated", { angle: 90, direction: "E", ...extra }],
    ]);
  });
});
