import { SimulationModel } from "../../models/simulation";
import { ChartStore } from "../../models/chart-store";
import { Interaction, UIModel } from "../../models/ui";
import type { IStores } from "../../models/stores";
import type { IUrlConfig } from "../../config";
import { DroughtLevel, TerrainType, Vegetation } from "../../types";
import { Zone } from "../../models/zone";
import { log } from "../../log";
import { actionDefinitions } from "./definitions";
import { SettingActions } from "./setting-actions";
import type { IActionCancellation } from "./types";

jest.mock("../../log", () => ({ log: jest.fn() }));
// The jsdom suite cannot derive a heightmap from zones, so terrain changes load no elevation.
jest.mock("../../models/utils/data-loaders", () => ({
  ...jest.requireActual("../../models/utils/data-loaders"),
  getElevationData: () => Promise.resolve(undefined),
}));

const mockLog = log as jest.Mock;

const createStores = async (config: Partial<IUrlConfig> = {}): Promise<IStores> => {
  const simulation = new SimulationModel({
    modelWidth: 120000, modelHeight: 80000, gridWidth: 60, unburntIslands: [[0]], riverData: null,
    forestWithSuppressionAvailable: true, sparks: [[10000, 40000]], ...config,
  } as IUrlConfig);
  await simulation.dataReadyPromise;
  mockLog.mockClear();
  return { simulation, chartStore: new ChartStore(), ui: new UIModel() };
};

const logged = (name: string) => mockLog.mock.calls.filter(([event]) => event === name).map(([, data]) => data);
const eventNames = () => mockLog.mock.calls.map(([event]) => event);

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const until = async (condition: () => boolean) => {
  for (let i = 0; i < 50 && !condition(); i++) await tick();
  expect(condition()).toBe(true);
};

const cancellation = () => {
  let canceled = false;
  const listeners: Array<() => void> = [];
  const token: IActionCancellation & { cancel: () => void } = {
    get canceled() { return canceled; },
    onCancel: listener => { listeners.push(listener); },
    cancel: () => { canceled = true; listeners.forEach(listener => listener()); },
  };
  return token;
};

const topLevelScalars = (data: Record<string, unknown>) =>
  Object.values(data).filter(value => value === null || ["string", "number", "boolean"].includes(typeof value));

describe("SettingActions", () => {
  it("applies a change, logging its events first and AssistedChange last", async () => {
    const stores = await createStores();
    const actions = new SettingActions(stores);
    const result = await actions.run("wind-direction", { value: 90 }, { source: "test", confirm: "apply" });
    expect(result).toEqual({ status: "applied", changes: [{ field: "windDirection", from: 0, to: 90 }] });
    expect(eventNames()).toEqual(["WindUpdated", "AssistedChange"]);
    const [summary] = logged("AssistedChange");
    expect(logged("WindUpdated")).toEqual([{ angle: 90, direction: "E", assisted: true, changeId: summary.changeId }]);
    expect(summary).toMatchObject({
      action: "wind-direction", parameters: { value: 90 }, source: "test", status: "applied", windFrom: "from N (0°)",
    });
  });

  it("carries the values to set back an applied useSetupFromRun as top-level fields that fit", async () => {
    const stores = await createStores();
    const { simulation } = stores;
    const actions = new SettingActions(stores);
    simulation.start();
    simulation.restart();
    const changed = { terrainType: TerrainType.Mountains, vegetation: Vegetation.ForestWithSuppression,
      droughtLevel: DroughtLevel.NoDrought };
    simulation.updateZones([changed, changed, changed].map(z => new Zone(z)));
    simulation.setWindSpeed(4);
    await simulation.dataReadyPromise;
    mockLog.mockClear();

    await actions.run("useSetupFromRun", {}, { source: "test", confirm: "apply" });
    const [summary] = logged("AssistedChange");
    expect(summary).toMatchObject({
      zone1From: "Mountains, Forest with Suppression, No Drought",
      zone2From: "Mountains, Forest with Suppression, No Drought",
      zone3From: "Mountains, Forest with Suppression, No Drought",
      windFrom: "20 MPH",
    });
    expect(topLevelScalars(summary).length).toBeLessThanOrEqual(9);
    expect(topLevelScalars(summary).every(value => typeof value !== "string" || value.length <= 64)).toBe(true);
  });

  it("carries the zone count to set back when useSetupFromRun changes it", async () => {
    const stores = await createStores();
    const { simulation } = stores;
    const actions = new SettingActions(stores);
    await actions.run("zone-count", { value: 2 }, { source: "test", confirm: "apply" });
    simulation.start();
    simulation.restart();
    await actions.run("zone-count", { value: 3 }, { source: "test", confirm: "apply" });
    await actions.run("zone1-vegetation", { value: "Forest" }, { source: "test", confirm: "apply" });
    await actions.run("zone2-drought", { value: "No Drought" }, { source: "test", confirm: "apply" });
    await actions.run("wind-speed", { value: 20 }, { source: "test", confirm: "apply" });
    mockLog.mockClear();

    await actions.run("useSetupFromRun", {}, { source: "test", confirm: "apply" });
    const [summary] = logged("AssistedChange");
    expect(summary).toMatchObject({
      zoneCountFrom: 3, zone1From: "Forest", zone2From: "No Drought", windFrom: "20 MPH",
    });
    expect(summary).not.toHaveProperty("zone3From");
    expect(topLevelScalars(summary).length).toBeLessThanOrEqual(9);
    expect(topLevelScalars(summary).every(value => typeof value !== "string" || value.length <= 64)).toBe(true);
  });

  it("offers nothing to set back for a declined change or one that cannot be undone", async () => {
    const stores = await createStores({ sparks: [] });
    const actions = new SettingActions(stores);
    await actions.run("wind-speed", { value: 20 }, { source: "test", confirm: "decline" });
    await actions.run("placeSpark", { zone: 1 }, { source: "test", confirm: "apply" });
    const summaries = logged("AssistedChange");
    expect(summaries.map(s => s.status)).toEqual(["declined", "applied"]);
    summaries.forEach(summary => expect(Object.keys(summary).some(key => key.endsWith("From"))).toBe(false));
  });

  it("applies a change the student confirms", async () => {
    const stores = await createStores();
    const actions = new SettingActions(stores);
    const result = actions.run("wind-speed", { value: 20 }, { source: "tutor" });
    await until(() => actions.confirmation !== null);
    expect(eventNames()).toEqual([]);
    actions.respond("apply");
    expect(await result).toEqual({ status: "applied", changes: [{ field: "windSpeed", from: 0, to: 20 }] });
    expect(actions.confirmation).toBeNull();
    expect(stores.simulation.wind.speed).toBe(4);
    expect(eventNames()).toEqual(["WindUpdated", "AssistedChange"]);
    const [summary] = logged("AssistedChange");
    expect(logged("WindUpdated")).toEqual([{ speed: 20, assisted: true, changeId: summary.changeId }]);
  });

  it("answers a request that changes nothing without asking the student", async () => {
    const stores = await createStores();
    const actions = new SettingActions(stores);
    const result = await actions.run("wind-direction", { value: 0 }, { source: "test" });
    expect(result).toEqual({ status: "applied", changes: [] });
    expect(actions.confirmation).toBeNull();
    expect(logged("AssistedChange")).toHaveLength(1);
  });

  it("answers a request for the whole degrees a dial-set direction reads as without asking", async () => {
    const stores = await createStores();
    const actions = new SettingActions(stores);
    stores.simulation.setWindDirection(89.7);
    expect(await actions.run("wind-direction", { value: 90 }, { source: "tutor" })).toEqual({ status: "applied", changes: [] });
    expect(actions.confirmation).toBeNull();
    expect(eventNames()).toEqual(["AssistedChange"]);
  });

  it("reports applying while an applied change waits for the model", async () => {
    const stores = await createStores();
    const actions = new SettingActions(stores);
    const definition = actionDefinitions.find(d => d.name === "wind-speed");
    if (!definition) throw new Error("no wind-speed");
    let ready: () => void = () => undefined;
    const spy = jest.spyOn(definition, "plan").mockReturnValue({
      changes: [{ field: "windSpeed", from: 0, to: 20 }], apply: () => new Promise<void>(resolve => { ready = resolve; }),
    });
    try {
      const result = actions.run("wind-speed", { value: 20 }, { source: "tutor" });
      await until(() => actions.confirmation !== null);
      actions.respond("apply");
      await until(() => actions.applying);
      expect(actions.confirmation).toBeNull();
      ready();
      expect(await result).toMatchObject({ status: "applied" });
      expect(actions.applying).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it("asks one confirmation at a time, closing one whose conditions end", async () => {
    const stores = await createStores();
    const actions = new SettingActions(stores);
    const first = actions.run("wind-speed", { value: 20 }, { source: "tutor", turnId: "t1" });
    const second = actions.run("wind-direction", { value: 90 }, { source: "tutor", turnId: "t2" });
    await until(() => actions.confirmation !== null);
    expect(actions.confirmation?.action).toBe("wind-speed");
    await tick();
    expect(actions.confirmation?.action).toBe("wind-speed");

    actions.respond("decline");
    expect(await first).toEqual({ status: "declined" });
    expect(logged("AssistedChange")[0]).toMatchObject({
      status: "declined", turnId: "t1", changes: [{ field: "windSpeed", from: 0, to: 20 }],
    });

    await until(() => actions.confirmation?.action === "wind-direction");
    stores.ui.showTerrainUI = true;
    expect(await second).toEqual({ status: "refused", reason: "panelOpen" });
    expect(actions.confirmation).toBeNull();
  });

  it("closes the confirmation when the request is canceled", async () => {
    const stores = await createStores();
    const actions = new SettingActions(stores);
    const token = cancellation();
    const result = actions.run("wind-speed", { value: 20 }, { source: "tutor", cancellation: token });
    await until(() => actions.confirmation !== null);
    token.cancel();
    expect(await result).toEqual({ status: "declined" });
    expect(actions.confirmation).toBeNull();
    expect(logged("AssistedChange")[0]).toMatchObject({ status: "canceled" });
  });

  it("never shows a request canceled while it waited its turn", async () => {
    const stores = await createStores();
    const actions = new SettingActions(stores);
    const token = cancellation();
    const first = actions.run("wind-speed", { value: 20 }, { source: "tutor" });
    const second = actions.run("wind-direction", { value: 90 }, { source: "tutor", cancellation: token });
    await until(() => actions.confirmation !== null);
    token.cancel();
    actions.respond("decline");
    await first;
    expect(await second).toEqual({ status: "declined" });
    expect(logged("AssistedChange")[1]).toMatchObject({ action: "wind-direction", status: "canceled", changes: [] });
    expect(actions.confirmation).toBeNull();
  });

  it("refuses a request on arrival when nothing is queued", async () => {
    const stores = await createStores();
    const actions = new SettingActions(stores);
    expect(await actions.run("restart", {}, { source: "tutor" })).toEqual({ status: "refused", reason: "notStarted" });
    expect(actions.confirmation).toBeNull();
  });

  it("checks a request queued behind another when its turn comes, after the first's effect", async () => {
    const stores = await createStores({ sparks: [] });
    const actions = new SettingActions(stores);
    const first = actions.run("placeSpark", { zone: 1 }, { source: "tutor" });
    const second = actions.run("start", {}, { source: "tutor" });
    await until(() => actions.confirmation?.action === "placeSpark");
    actions.respond("apply");
    expect(await first).toMatchObject({ status: "applied" });
    await until(() => actions.confirmation?.action === "start");
    actions.respond("apply");
    expect(await second).toEqual({ status: "applied", changes: [{ field: "run", from: "idle", to: "running" }] });
  });

  it("asks again when the model changes the plan under an open confirmation", async () => {
    const stores = await createStores({ sparks: [[60000, 40000]] });
    const { simulation } = stores;
    const actions = new SettingActions(stores);
    simulation.start();
    const result = actions.run("restart", {}, { source: "tutor" });
    await until(() => actions.confirmation !== null);
    const firstShown = actions.confirmation;
    expect(firstShown?.changes).toEqual([{ field: "run", from: "running", to: "idle" }]);
    // The run's wind change (config.changeWindOnDay) while the student reads the confirmation.
    simulation.userDefinedWind = { speed: 10 * simulation.config.windScaleFactor, direction: 0 };
    simulation.wind.speed = 20 * simulation.config.windScaleFactor;
    simulation.wind.direction = 90;
    actions.respond("apply");
    await until(() => actions.confirmation !== null && actions.confirmation !== firstShown);
    expect(simulation.simulationStarted).toBe(true);
    const changes = [
      { field: "run", from: "running", to: "idle" },
      { field: "windSpeed", from: 20, to: 10 },
      { field: "windDirection", from: 90, to: 0 },
    ];
    expect(actions.confirmation?.changes).toEqual(changes);
    actions.respond("apply");
    expect(await result).toEqual({ status: "applied", changes });
    expect(simulation.simulationStarted).toBe(false);
  });

  it("disarms an armed Fire Line tool as the student's controls do, flagged as assisted", async () => {
    const stores = await createStores();
    const { simulation, ui } = stores;
    const actions = new SettingActions(stores);
    simulation.start();
    simulation.stop();
    ui.interaction = Interaction.DrawFireLine;
    mockLog.mockClear();
    await actions.run("start", {}, { source: "test", confirm: "apply" });
    const [summary] = logged("AssistedChange");
    expect(eventNames().slice(0, 2)).toEqual(["FireLineCanceled", "SimulationStarted"]);
    expect(logged("FireLineCanceled")).toEqual([{ reason: "start", assisted: true, changeId: summary.changeId }]);

    simulation.stop();
    ui.interaction = Interaction.DrawFireLine;
    mockLog.mockClear();
    await actions.run("speed", { value: "2x" }, { source: "test", confirm: "apply" });
    expect(logged("FireLineCanceled")).toEqual([expect.objectContaining({ reason: "toolSwitch", assisted: true })]);
  });

  it("resolves failed when applying throws", async () => {
    const stores = await createStores();
    const actions = new SettingActions(stores);
    const definition = actionDefinitions.find(d => d.name === "wind-speed");
    if (!definition) throw new Error("no wind-speed");
    const spy = jest.spyOn(definition, "plan").mockReturnValue({
      changes: [{ field: "windSpeed", from: 0, to: 20 }], apply: () => { throw new Error("boom"); },
    });
    try {
      expect(await actions.run("wind-speed", { value: 20 }, { source: "test", confirm: "apply" }))
        .toEqual({ status: "failed", reason: "boom" });
      expect(logged("AssistedChange")[0]).toMatchObject({ status: "failed", reason: "boom" });
    } finally {
      spy.mockRestore();
    }
  });

  it("refuses an unknown action without logging the caller's parameters", async () => {
    const stores = await createStores();
    const actions = new SettingActions(stores);
    expect(await actions.run("fly", { to: "moon" }, { source: "tutor" }))
      .toEqual({ status: "refused", reason: "invalidParameters" });
    expect(logged("AssistedChange")[0]).toMatchObject({ action: "fly", parameters: {}, status: "refused" });
  });
});
