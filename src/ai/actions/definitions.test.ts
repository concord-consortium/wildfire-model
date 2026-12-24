import { SimulationModel } from "../../models/simulation";
import { ChartStore } from "../../models/chart-store";
import { UIModel } from "../../models/ui";
import type { IStores } from "../../models/stores";
import type { IUrlConfig } from "../../config";
import { DroughtLevel, TerrainType, Vegetation } from "../../types";
import { log } from "../../log";
import { actionDefinitions, IPlan } from "./definitions";
import { zonePoint } from "./zone-geometry";
import { _resetAnalysisEngineForTests } from "../../hazbot/wildfire/engine-singleton";

jest.mock("../../log", () => ({ log: jest.fn() }));
// The jsdom suite cannot derive a heightmap from zones, so terrain changes load no elevation.
jest.mock("../../models/utils/data-loaders", () => ({
  ...jest.requireActual("../../models/utils/data-loaders"),
  getElevationData: () => Promise.resolve(undefined),
}));

const mockLog = log as jest.Mock;
const fields = { assisted: true, changeId: "c1" };

const createStores = async (config: Partial<IUrlConfig> = {}): Promise<IStores> => {
  const simulation = new SimulationModel({
    modelWidth: 120000, modelHeight: 80000, gridWidth: 60, unburntIslands: [[0]], riverData: null,
    forestWithSuppressionAvailable: true, ...config,
  } as IUrlConfig);
  await simulation.dataReadyPromise;
  mockLog.mockClear();
  return { simulation, chartStore: new ChartStore(), ui: new UIModel() };
};

const definition = (name: string) => {
  const found = actionDefinitions.find(d => d.name === name);
  if (!found) throw new Error(`no action ${name}`);
  return found;
};
const declared = (stores: IStores) => actionDefinitions.filter(d => d.declare(stores)).map(d => d.name);
const plan = (stores: IStores, name: string, parameters: Record<string, unknown> = {}) =>
  definition(name).plan(stores, parameters);
const apply = async (stores: IStores, name: string, parameters: Record<string, unknown> = {}) => {
  const planned = plan(stores, name, parameters);
  if (typeof planned === "string") throw new Error(`${name} refused: ${planned}`);
  await planned.apply(fields);
  await stores.simulation.dataReadyPromise;
  return planned;
};
const changes = (planned: IPlan | string) => typeof planned === "string" ? planned : planned.changes;
const declaredValues = (stores: IStores, name: string) =>
  (definition(name).declare(stores)?.properties.value as { enum: string[] }).enum;

const COMMANDS = ["useSetupFromRun", "placeSpark", "start", "restart"];

describe("declarations", () => {
  it("follow the zone count, with terrain only for two zones", async () => {
    const stores = await createStores();
    expect(stores.simulation.zonesCount).toBe(3);
    await apply(stores, "zone-count", { value: 2 });
    const two = declared(stores);
    expect(two).toEqual(expect.arrayContaining([
      "wind-speed", "wind-direction", "zone-count", "speed", ...COMMANDS,
      "zone1-terrain", "zone1-vegetation", "zone1-drought", "zone2-terrain", "zone2-vegetation", "zone2-drought",
    ]));
    expect(two.filter(name => !COMMANDS.includes(name))).toHaveLength(10);
    expect(two.some(name => name.startsWith("zone3-"))).toBe(false);
    expect(stores.simulation.config.fireLineAvailable && stores.simulation.config.helitackAvailable).toBe(true);
    expect(two).not.toContain("placeFireLine");
    expect(two).not.toContain("dropHelitack");

    await apply(stores, "zone-count", { value: 3 });
    const three = declared(stores);
    expect(three).toEqual(expect.arrayContaining(["zone3-vegetation", "zone3-drought"]));
    expect(three.some(name => name.endsWith("-terrain"))).toBe(false);
    expect(three.filter(name => !COMMANDS.includes(name))).toHaveLength(10);
  });

  it("follow the author's flags", async () => {
    const stores = await createStores({
      elevation: [[0]], zonesCount: 2, forestWithSuppressionAvailable: false, severeDroughtAvailable: false,
      zones: [
        { terrainType: TerrainType.Mountains, vegetation: Vegetation.Forest, droughtLevel: DroughtLevel.MildDrought },
        { terrainType: TerrainType.Plains, vegetation: Vegetation.Grass, droughtLevel: DroughtLevel.MildDrought },
      ],
    });
    const names = declared(stores);
    expect(names).not.toContain("zone-count");
    expect(names.some(name => name.endsWith("-terrain"))).toBe(false);
    expect(declaredValues(stores, "zone1-vegetation")).toEqual(["Shrub", "Forest"]);
    expect(declaredValues(stores, "zone1-drought")).not.toContain("Severe Drought");
    expect(definition("placeSpark").declare(stores)?.properties.zone).toMatchObject({ maximum: 2 });

    const locked = await createStores({ droughtIndexLocked: true });
    expect(declared(locked).some(name => name.endsWith("-drought"))).toBe(false);
  });

  describe("with a Hazbot rule set", () => {
    const originalLocation = window.location;
    const setUrl = (search: string) => {
      Object.defineProperty(window, "location", {
        value: new URL(`https://wildfire-model.unexisting.url.com/${search}`), writable: true,
      });
      _resetAnalysisEngineForTests();
    };
    afterEach(() => {
      Object.defineProperty(window, "location", { value: originalLocation, writable: true });
      _resetAnalysisEngineForTests();
    });

    it("leave out placeSpark where the rules grade sparks at the top and bottom", async () => {
      const stores = await createStores({ zonesCount: 2 });
      setUrl("?hazbotRules=25");
      expect(declared(stores)).not.toContain("placeSpark");
      setUrl("?hazbotRules=23");
      expect(declared(stores)).toContain("placeSpark");
    });
  });

  it("offer each zone's vegetation for its current terrain", async () => {
    const stores = await createStores({ zonesCount: 2 });
    expect(declaredValues(stores, "zone1-vegetation")).toEqual(["Grass", "Shrub", "Forest"]);
    await apply(stores, "zone1-terrain", { value: "Mountains" });
    expect(declaredValues(stores, "zone1-vegetation")).toEqual(["Shrub", "Forest", "Forest with Suppression"]);
  });
});

describe("zone settings", () => {
  it("coerce vegetation as the panel does when terrain changes, and keep the zone map", async () => {
    const stores = await createStores({ zonesCount: 2, zoneIndex: [[1, 0]] });
    const planned = await apply(stores, "zone1-terrain", { value: "Mountains" });
    expect(planned.changes).toEqual([
      { field: "zone1.terrain", from: "Plains", to: "Mountains" },
      { field: "zone1.vegetation", from: "Grass", to: "Shrub" },
    ]);
    expect(mockLog.mock.calls).toEqual([["ZoneUpdated", { zone: 0, terrain: "Mountains", vegetation: "Shrub", ...fields }]]);
    expect(stores.simulation.zoneIndex).toEqual([[1, 0]]);
    expect(stores.simulation.cells[0].zoneIdx).toBe(1);
  });

  it("turn Forest with Suppression into Forest when terrain leaves Mountains", async () => {
    const stores = await createStores({ zonesCount: 2 });
    await apply(stores, "zone1-terrain", { value: "Mountains" });
    await apply(stores, "zone1-vegetation", { value: "Forest with Suppression" });
    expect(changes(plan(stores, "zone1-terrain", { value: "Plains" }))).toEqual([
      { field: "zone1.terrain", from: "Mountains", to: "Plains" },
      { field: "zone1.vegetation", from: "Forest with Suppression", to: "Forest" },
    ]);
  });

  it("refuse values the zone or the author does not allow", async () => {
    const stores = await createStores({ zonesCount: 2 });
    await apply(stores, "zone1-terrain", { value: "Mountains" });
    expect(plan(stores, "zone1-vegetation", { value: "Grass" })).toBe("invalidParameters");
    expect(plan(stores, "zone3-drought", { value: "No Drought" })).toBe("invalidParameters");

    const three = await createStores();
    expect(plan(three, "zone1-terrain", { value: "Hills" })).toBe("notAvailable");

    const noSuppression = await createStores({ zonesCount: 2, forestWithSuppressionAvailable: false });
    await apply(noSuppression, "zone2-terrain", { value: "Mountains" });
    expect(plan(noSuppression, "zone2-vegetation", { value: "Forest with Suppression" })).toBe("notAvailable");
  });

  it("report a zone count change with every zone it resets, and the sparks it drops", async () => {
    const stores = await createStores({ zonesCount: undefined });
    await apply(stores, "zone-count", { value: 2 });
    expect(changes(plan(stores, "zone-count", { value: 3 }))).toEqual([
      { field: "zoneCount", from: 2, to: 3 },
      { field: "zone3.terrain", from: undefined, to: "Plains" },
      { field: "zone3.vegetation", from: undefined, to: "Forest" },
      { field: "zone3.drought", from: undefined, to: "Severe Drought" },
    ]);

    const sparks = await createStores({ sparks: [[10000, 40000], [60000, 40000], [110000, 40000]] });
    expect(changes(plan(sparks, "zone-count", { value: 2 }))).toContainEqual({ field: "sparks", from: 3, to: 2 });
  });

  it("report current values in the student's units and labels", async () => {
    const stores = await createStores({ zonesCount: 2 });
    stores.simulation.setWindSpeed(4);
    stores.simulation.setWindDirection(89.7);
    expect(definition("wind-speed").current?.(stores)).toBe(20);
    expect(definition("wind-direction").current?.(stores)).toBe(90);
    expect(definition("zone2-vegetation").current?.(stores)).toBe("Shrub");
    expect(definition("zone1-drought").current?.(stores)).toBe("Mild Drought");
    expect(definition("zone1-terrain").current?.(stores)).toBe("Plains");
    expect(definition("speed").current?.(stores)).toBe(stores.simulation.speedLabel);
  });
});

describe("commands", () => {
  it("place a spark inside a zone that surrounds another", async () => {
    const stores = await createStores({ zonesCount: 2, zoneIndex: [[0, 0, 0], [0, 1, 0], [0, 0, 0]] });
    await apply(stores, "placeSpark", { zone: 1 });
    const [spark] = stores.simulation.sparks;
    expect(stores.simulation.cellAt(spark.x, spark.y).zoneIdx).toBe(0);
    expect(mockLog).toHaveBeenCalledWith("SparkPlaced", expect.objectContaining(fields));
  });

  it("pause the run and place a fire line centered on the zone, refusing a second until it is built", async () => {
    const stores = await createStores({ sparks: [[60000, 40000]], fireLineDelay: 0 });
    stores.simulation.start();
    const planned = await apply(stores, "placeFireLine", { zone: 2 });
    expect(planned.changes).toEqual([
      { field: "run", from: "running", to: "paused" },
      { field: "zone2.fireLine", to: "placed" },
    ]);
    expect(stores.simulation.simulationRunning).toBe(false);
    const [start, end] = stores.simulation.fireLineMarkers;
    const point = zonePoint(stores.simulation, 1);
    expect(end.x - start.x).toBe(15000);
    expect((start.x + end.x) / 2).toBe(point?.x);
    expect(start.y).toBe(point?.y);
    expect(definition("placeFireLine").check(stores)).toBe("cooldown");
  });

  it("log an assisted helitack drop as the Helitack event Hazbot reads", async () => {
    const stores = await createStores({ sparks: [[60000, 40000]], helitackDelay: 0 });
    stores.simulation.start();
    await apply(stores, "dropHelitack", { zone: 1 });
    expect(mockLog).toHaveBeenCalledWith("Helitack", expect.objectContaining({ ...fields, x: expect.any(Number) }));
  });

  it("refuse a start without a spark, a restart before a start, and set no speed it already has", async () => {
    const stores = await createStores();
    expect(definition("start").check(stores)).toBe("notReady");
    expect(definition("restart").check(stores)).toBe("notStarted");
    expect(changes(plan(stores, "speed", { value: stores.simulation.speedLabel }))).toEqual([]);
  });

  it("plan a start from idle and a restart from paused to idle, with no host connected", async () => {
    const stores = await createStores({ sparks: [[60000, 40000]] });
    expect(changes(plan(stores, "start"))).toEqual([{ field: "run", from: "idle", to: "running" }]);
    stores.simulation.start();
    stores.simulation.stop();
    expect(changes(plan(stores, "restart"))).toEqual([{ field: "run", from: "paused", to: "idle" }]);
  });

  it("report the student's wind a restart puts back after the run changed it", async () => {
    const stores = await createStores({ sparks: [[60000, 40000]] });
    const { simulation } = stores;
    simulation.start();
    simulation.userDefinedWind = { speed: 10 * simulation.config.windScaleFactor, direction: 0 };
    simulation.wind.speed = 20 * simulation.config.windScaleFactor;
    simulation.wind.direction = 90;
    expect(changes(plan(stores, "restart"))).toEqual([
      { field: "run", from: "running", to: "idle" },
      { field: "windSpeed", from: 20, to: 10 },
      { field: "windDirection", from: 90, to: 0 },
    ]);
  });
});

describe("while the cells load", () => {
  it("refuse setup changes and sparks until the zones reach the cells", async () => {
    const stores = await createStores();
    const { simulation } = stores;
    simulation.updateZones(simulation.zones.map(z => z.clone()));
    expect(simulation.dataReady).toBe(false);
    expect(definition("wind-speed").check(stores)).toBe("notReady");
    expect(definition("placeSpark").check(stores)).toBe("notReady");
    await simulation.dataReadyPromise;
    expect(definition("wind-speed").check(stores)).toBeUndefined();
    expect(definition("placeSpark").check(stores)).toBeUndefined();
  });
});

describe("useSetupFromRun", () => {
  it("refuses before any run and restores the run's wind after one", async () => {
    const stores = await createStores({ sparks: [[60000, 40000]] });
    expect(plan(stores, "useSetupFromRun")).toBe("noRun");
    stores.simulation.setWindSpeed(2);
    stores.simulation.start();
    stores.simulation.restart();
    await apply(stores, "wind-speed", { value: 20 });
    expect(changes(plan(stores, "useSetupFromRun"))).toEqual([{ field: "windSpeed", from: 20, to: 10 }]);
  });

  it("keeps the current zone map with the zone count, and restores the run's with its count", async () => {
    const stores = await createStores({ sparks: [[60000, 40000]], zoneIndex: [[1, 0]] });
    await apply(stores, "zone-count", { value: 2 });
    stores.simulation.updateZones(stores.simulation.zones, [[1, 0]]);
    await stores.simulation.dataReadyPromise;
    stores.simulation.start();
    stores.simulation.restart();
    stores.simulation.updateZones(stores.simulation.zones);
    await stores.simulation.dataReadyPromise;
    await apply(stores, "zone1-vegetation", { value: "Forest" });
    const splitMap = stores.simulation.zoneIndex;

    const restore = await apply(stores, "useSetupFromRun");
    expect(restore.changes).toEqual([{ field: "zone1.vegetation", from: "Forest", to: "Grass" }]);
    expect(stores.simulation.zoneIndex).toBe(splitMap);

    await apply(stores, "zone-count", { value: 3 });
    await apply(stores, "useSetupFromRun");
    expect(stores.simulation.zonesCount).toBe(2);
    expect(stores.simulation.zoneIndex).toEqual([[1, 0]]);
  });
});
