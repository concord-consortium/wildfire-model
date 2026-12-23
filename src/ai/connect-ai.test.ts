import { setAiActionHandler, setAiActions, setAiContext } from "@concord-consortium/lara-interactive-api";
import { SimulationModel } from "../models/simulation";
import { ChartStore } from "../models/chart-store";
import { UIModel } from "../models/ui";
import { Zone } from "../models/zone";
import type { IStores } from "../models/stores";
import { DroughtLevel, TerrainType, Vegetation } from "../types";
import { SettingActions } from "./actions/setting-actions";
import { setSettingActions } from "./actions/instance";
import { buildWildfireAiContext, pushWildfireAiContext } from "../ai-context";
import { startRunTracker } from "../run-state";
import { connectAiConversation, MAX_LABEL_LENGTH } from "./connect-ai";

jest.mock("@concord-consortium/lara-interactive-api", () => ({
  setAiActions: jest.fn(), setAiActionHandler: jest.fn(), setAiContext: jest.fn(),
}));
jest.mock("../log", () => ({ log: jest.fn() }));
// The jsdom suite cannot derive a heightmap from zones, so terrain changes load no elevation.
jest.mock("../models/utils/data-loaders", () => ({
  ...jest.requireActual("../models/utils/data-loaders"),
  getElevationData: () => Promise.resolve(undefined),
}));

const mockSetActions = setAiActions as jest.Mock;

const connect = async () => {
  const simulation = new SimulationModel({
    modelWidth: 120000, modelHeight: 80000, gridWidth: 60, sparks: [],
    elevation: [[0]], unburntIslands: [[0]], riverData: null,
  });
  await simulation.dataReadyPromise;
  const stores: IStores = { simulation, chartStore: new ChartStore(), ui: new UIModel() };
  const actions = new SettingActions(stores);
  setSettingActions(actions);
  await actions.run("zone-count", { value: 2 }, { source: "test", confirm: "apply" });
  jest.clearAllMocks();
  connectAiConversation(stores, actions);
  return { stores, actions };
};

const names = (declarations: Array<{ name: string }>) => declarations.map(d => d.name);
const values = (declarations: Array<{ name: string; parameters: any }>, name: string) =>
  declarations.find(d => d.name === name)?.parameters.properties.value.enum;

afterEach(() => setSettingActions(undefined));

describe("connectAiConversation", () => {
  it("sends the actions at once and again only when the setup changes what is offered", async () => {
    const { stores, actions } = await connect();
    expect(mockSetActions.mock.calls).toEqual([[actions.declarations()]]);

    await actions.run("zone-count", { value: 3 }, { source: "test", confirm: "apply" });
    expect(mockSetActions).toHaveBeenCalledTimes(2);
    const three = mockSetActions.mock.calls[1][0];
    expect(names(three)).toContain("zone3-vegetation");
    expect(names(three).filter(n => /^zone\d-terrain$/.test(n))).toEqual([]);

    await actions.run("wind-speed", { value: 20 }, { source: "test", confirm: "apply" });
    await actions.run("placeSpark", { zone: 1 }, { source: "test", confirm: "apply" });
    await actions.run("zone2-drought", { value: "No Drought" }, { source: "test", confirm: "apply" });
    expect(mockSetActions).toHaveBeenCalledTimes(2);

    const { simulation } = stores;
    const zones = simulation.zones.map(z => new Zone(z));
    zones[0] = new Zone({ terrainType: TerrainType.Mountains, vegetation: Vegetation.Shrub,
      droughtLevel: DroughtLevel.MildDrought });
    simulation.updateZones(zones);
    expect(mockSetActions).toHaveBeenCalledTimes(3);
    expect(values(mockSetActions.mock.calls[2][0], "zone1-vegetation")).not.toContain("Grass");
  });

  it("runs the host's requests as the tutor's, with the tutor's label when it carries one", async () => {
    const { actions } = await connect();
    const run = jest.spyOn(actions, "run").mockResolvedValue({ status: "declined", changeId: "c1" });
    const cancellation = { canceled: false, onCancel: jest.fn() };
    const handler = (setAiActionHandler as jest.Mock).mock.calls[0][0];
    expect(await handler({ name: "speed", parameters: { value: "2x" }, turnId: "t1" }, cancellation))
      .toEqual({ status: "declined", changeId: "c1" });
    expect(run).toHaveBeenLastCalledWith("speed", { value: "2x" }, { source: "tutor", turnId: "t1", cancellation });

    await handler({ name: "speed", parameters: { value: "2x" }, label: " Speed it up? " }, cancellation);
    expect(run).toHaveBeenLastCalledWith("speed", { value: "2x" },
      { source: "tutor", turnId: undefined, label: "Speed it up?", cancellation });
    await handler({ name: "speed", parameters: { value: "2x" }, label: "  " }, cancellation);
    await handler({ name: "speed", parameters: { value: "2x" }, label: 7 }, cancellation);
    run.mock.calls.slice(-2).forEach(([, , options]) => expect(options).not.toHaveProperty("label"));

    await handler({ name: "speed", parameters: { value: "2x" }, label: "x".repeat(MAX_LABEL_LENGTH) }, cancellation);
    expect(run.mock.lastCall?.[2].label).toBe("x".repeat(MAX_LABEL_LENGTH));
    await handler({ name: "speed", parameters: { value: "2x" }, label: "y".repeat(MAX_LABEL_LENGTH + 1) }, cancellation);
    expect(run.mock.lastCall?.[2].label).toBe(`${"y".repeat(MAX_LABEL_LENGTH - 1)}…`);
  });

  it("pushes the context, without a run, after each outcome", async () => {
    const { stores, actions } = await connect();
    await actions.run("wind-direction", { value: 90 }, { source: "test", confirm: "apply" });
    expect((setAiContext as jest.Mock).mock.calls).toEqual([[buildWildfireAiContext(stores).context]]);
    expect(buildWildfireAiContext(stores).context["wind-direction"]).toBe(90);
  });

  it("carries the setting values in the run-change push after an assisted start", async () => {
    const { stores, actions } = await connect();
    startRunTracker(stores.simulation, changed => pushWildfireAiContext(stores, changed));
    await actions.run("placeSpark", { zone: 1 }, { source: "test", confirm: "apply" });
    await actions.run("start", {}, { source: "test", confirm: "apply" });
    await Promise.resolve();
    const pushes = (setAiContext as jest.Mock).mock.calls.filter(call => call.length === 2);
    const [context, run] = pushes[pushes.length - 1];
    expect(run).toEqual({ state: "running", runId: expect.any(String) });
    expect(context).toMatchObject({ "wind-speed": 0, simulation: { state: "Run: running. Setup panel closed. Sparks: 1, 0" } });
  });
});
