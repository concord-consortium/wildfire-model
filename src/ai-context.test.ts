import { setAiContext } from "@concord-consortium/lara-interactive-api";
import { AI_FEEDBACK_ITEMS_KEY, buildWildfireAiContext, pushWildfireAiContext } from "./ai-context";
import { getAnalysisEngine } from "./hazbot/wildfire";
import { readHazbotView } from "./hazbot/wildfire/hazbot-ai-context";
import { IStores } from "./models/stores";
import { DroughtLevel, TerrainType, Vegetation } from "./types";
import { getAiRunState } from "./run-state";
import { SimulationModel } from "./models/simulation";
import { ChartStore } from "./models/chart-store";
import { UIModel } from "./models/ui";
import type { IUrlConfig } from "./config";
import { SettingActions } from "./ai/actions/setting-actions";
import { setSettingActions } from "./ai/actions/instance";

jest.mock("@concord-consortium/lara-interactive-api", () => ({ setAiContext: jest.fn() }));
jest.mock("./hazbot/wildfire", () => ({ getAnalysisEngine: jest.fn() }));
jest.mock("./run-state", () => ({ ...jest.requireActual("./run-state"), getAiRunState: jest.fn() }));
jest.mock("./log", () => ({ log: jest.fn() }));
// The jsdom suite cannot derive a heightmap from zones, so terrain changes load no elevation.
jest.mock("./models/utils/data-loaders", () => ({
  ...jest.requireActual("./models/utils/data-loaders"),
  getElevationData: () => Promise.resolve(undefined),
}));
jest.mock("./hazbot/wildfire/hazbot-ai-context", () => ({
  ...jest.requireActual("./hazbot/wildfire/hazbot-ai-context"),
  readHazbotView: jest.fn(),
}));

describe("buildWildfireAiContext", () => {
  it("reads the engine and the ladder map at each call and puts the feedback items under the reserved key", () => {
    const levels = new Map([[2, 1]]);
    const stores = { ui: { hazbotFeedbackLevels: levels } } as unknown as IStores;
    const first = { id: "first" };
    const second = { id: "second" };
    (getAnalysisEngine as jest.Mock).mockReturnValueOnce(first).mockReturnValueOnce(second);
    (getAiRunState as jest.Mock).mockReturnValueOnce({ state: "idle" }).mockReturnValueOnce({ state: "running", runId: "r1" });
    (readHazbotView as jest.Mock).mockReturnValue({
      ruleSetId: "23", categoryId: 2, studentAction: "Did not run", feedbackLevel: 2, feedbackText: "Run it!",
    });

    const built = buildWildfireAiContext(stores);
    const later = buildWildfireAiContext(stores);

    expect((readHazbotView as jest.Mock).mock.calls).toEqual([[first, levels], [second, levels]]);
    expect(built).toEqual({
      context: { hazbot: { ruleSetId: "23", categoryId: 2 }, [AI_FEEDBACK_ITEMS_KEY]: ["Did not run", "Run it!"] },
      run: { state: "idle" },
    });
    expect(later.run).toEqual({ state: "running", runId: "r1" });
  });

  it("pushes the built context with the run it is given, not the tracker's latest", () => {
    const stores = { ui: { hazbotFeedbackLevels: new Map() } } as unknown as IStores;
    (getAiRunState as jest.Mock).mockReturnValue({ state: "idle" });
    (readHazbotView as jest.Mock).mockReturnValue({
      ruleSetId: null, categoryId: null, studentAction: null, feedbackLevel: null, feedbackText: null,
    });
    pushWildfireAiContext(stores, { state: "paused", runId: "r2" });
    expect((setAiContext as jest.Mock).mock.calls).toEqual([[
      { hazbot: { ruleSetId: null, categoryId: null }, [AI_FEEDBACK_ITEMS_KEY]: [] },
      { state: "paused", runId: "r2" },
    ]]);
  });
});

describe("the setting actions' part of the context", () => {
  const createStores = async (config: Partial<IUrlConfig> = {}) => {
    const simulation = new SimulationModel({
      modelWidth: 120000, modelHeight: 80000, gridWidth: 60, sparks: [[10000, 40000]],
      unburntIslands: [[0]], riverData: null, ...config,
    } as IUrlConfig);
    await simulation.dataReadyPromise;
    const stores = { simulation, chartStore: new ChartStore(), ui: new UIModel() } as IStores;
    const actions = new SettingActions(stores);
    setSettingActions(actions);
    return { stores, actions };
  };

  // ForeverLearning's flattening of the context: dotted leaf paths without the top-level feedback items, kept by
  // depth and then alphabetically, 12 at most.
  const flattenedKept = (context: Record<string, unknown>) => {
    const leaves: string[] = [];
    const walk = (value: unknown, path: string) => {
      if (value !== null && typeof value === "object" && !Array.isArray(value)) {
        Object.keys(value).forEach(key => walk((value as Record<string, unknown>)[key], path ? `${path}.${key}` : key));
      } else {
        leaves.push(path);
      }
    };
    Object.keys(context).filter(key => key !== AI_FEEDBACK_ITEMS_KEY).forEach(key => walk(context[key], key));
    const depth = (path: string) => path.split(".").length;
    return leaves.sort((a, b) => depth(a) - depth(b) || (a < b ? -1 : 1)).slice(0, 12);
  };
  const settings = (paths: string[]) => paths.filter(path => !path.includes("."));
  const strings = (context: Record<string, unknown>) =>
    JSON.stringify(context).match(/"(?:[^"\\]|\\.)*"/g)?.map(text => JSON.parse(text) as string) ?? [];

  beforeEach(() => {
    (readHazbotView as jest.Mock).mockReturnValue({
      ruleSetId: "23", categoryId: 4, studentAction: "Ran once", feedbackLevel: 1, feedbackText: "Try again",
    });
  });
  afterEach(() => setSettingActions(undefined));

  it("reports each declared setting in the student's units and labels, with the simulation's state", async () => {
    const { stores } = await createStores({
      zonesCount: 2, windScaleFactor: 0.2,
      zones: [
        { terrainType: TerrainType.Plains, vegetation: Vegetation.Shrub, droughtLevel: DroughtLevel.MildDrought },
        { terrainType: TerrainType.Plains, vegetation: Vegetation.Forest, droughtLevel: DroughtLevel.MildDrought },
      ],
    });
    stores.simulation.setWindSpeed(4);
    stores.simulation.setWindDirection(89.7);
    const { context } = buildWildfireAiContext(stores);
    expect(context).toMatchObject({
      "wind-speed": 20, "wind-direction": 90, "zone2-vegetation": "Forest",
      hazbot: { ruleSetId: "23", categoryId: 4 }, [AI_FEEDBACK_ITEMS_KEY]: ["Ran once", "Try again"],
      simulation: { state: "Run: idle. Setup panel closed. Sparks: 1, 0" },
    });
    expect(Object.keys(context).filter(key => /^(zone-count|zone3-|run$)/.test(key))).toEqual([]);
    stores.ui.showTerrainUI = true;
    expect(buildWildfireAiContext(stores).context.simulation).toEqual({ state: "Run: idle. Setup panel open. Sparks: 1, 0" });
  });

  it("keeps every value through the flattening with the zone count fixed at 3", async () => {
    const { stores } = await createStores({ zonesCount: 3 });
    const { context } = buildWildfireAiContext(stores);
    const kept = flattenedKept(context);
    expect(settings(kept)).toHaveLength(9);
    expect(kept.filter(path => path.includes("."))).toEqual(["hazbot.categoryId", "hazbot.ruleSetId", "simulation.state"]);
    expect(strings(context).every(text => text.length <= 64)).toBe(true);
  });

  it("keeps the settings and Hazbot's values with the zone count left to the student", async () => {
    const { stores, actions } = await createStores();
    await actions.run("zone-count", { value: 2 }, { source: "test", confirm: "apply" });
    let kept = flattenedKept(buildWildfireAiContext(stores).context);
    expect(settings(kept)).toHaveLength(10);
    expect(kept.slice(10)).toEqual(["hazbot.categoryId", "hazbot.ruleSetId"]);

    await actions.run("zone-count", { value: 3 }, { source: "test", confirm: "apply" });
    const { context } = buildWildfireAiContext(stores);
    kept = flattenedKept(context);
    expect(settings(kept)).toHaveLength(10);
    expect(settings(kept).filter(key => /terrain/.test(key))).toEqual([]);
    expect(settings(kept)).toContain("zone3-vegetation");
    expect(kept.slice(10)).toEqual(["hazbot.categoryId", "hazbot.ruleSetId"]);
    expect(strings(context).every(text => text.length <= 64)).toBe(true);
  });
});
