import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "mobx-react";
import { runInAction } from "mobx";
import { Vector2 } from "three";
import {
  flushStateUpdates, getInitInteractiveMessage, inIframe, setAiActionHandler, setAiActions, setAiContextHandler,
  setGuidanceTargets, setInteractiveState, setSupportedFeatures, unlockQuestions
} from "@concord-consortium/lara-interactive-api";
import { initInteractiveState, logSimulationEnded, unlockQuestionsIfEarned } from "./interactive-state";
import { SimulationModel } from "./models/simulation";
import { ChartStore } from "./models/chart-store";
import { Interaction, UIModel } from "./models/ui";
import { FireState } from "./models/cell";
import { IStores, createStores } from "./models/stores";
import { buildSavedState, validateSavedState } from "./models/saved-state";
import { BottomBar } from "./components/bottom-bar";
import { TopBar } from "./components/top-bar/top-bar";
import { DroughtLevel, TerrainType, Vegetation } from "./types";
import { getAnalysisEngine } from "./hazbot/wildfire";
import { buildWildfireAiContext, pushWildfireAiContext } from "./ai-context";
import { buildGuidanceTargets } from "./guidance/targets";
import { SettingActions } from "./ai/actions/setting-actions";
import { setSettingActions } from "./ai/actions/instance";

jest.mock("@concord-consortium/lara-interactive-api", () => ({
  log: jest.fn(),
  inIframe: jest.fn(),
  getInitInteractiveMessage: jest.fn(),
  setInteractiveState: jest.fn(),
  flushStateUpdates: jest.fn(),
  setSupportedFeatures: jest.fn(),
  setAiContextHandler: jest.fn(),
  setAiActions: jest.fn(),
  setAiActionHandler: jest.fn(),
  setAiContext: jest.fn(),
  unlockQuestions: jest.fn(),
  setGuidanceTargets: jest.fn(),
  addGuidanceStepListener: jest.fn(),
  removeGuidanceStepListener: jest.fn(),
  addEndGuidanceStepListener: jest.fn(),
  removeEndGuidanceStepListener: jest.fn(),
  reportGuidanceStepStatus: jest.fn(),
}));
jest.mock("./ai-context", () => ({
  buildWildfireAiContext: jest.fn(() => ({ context: { hazbot: "context" }, run: { state: "idle" } })),
  pushWildfireAiContext: jest.fn(),
}));
// Undefined by default, since log.ts hands every event to the engine; rule-set cases use withRuleSetOnce.
jest.mock("./hazbot/wildfire", () => ({
  ...jest.requireActual("./hazbot/wildfire"),
  getAnalysisEngine: jest.fn()
}));

const mockInIframe = inIframe as jest.Mock;
const mockGetInit = getInitInteractiveMessage as jest.Mock;
const mockSetState = setInteractiveState as jest.Mock;
const mockFlush = flushStateUpdates as jest.Mock;
const mockSetFeatures = setSupportedFeatures as jest.Mock;
const mockUnlock = unlockQuestions as jest.Mock;
const mockGetEngine = getAnalysisEngine as jest.Mock;
const withRuleSetOnce = () => mockGetEngine.mockReturnValueOnce({ ruleSet: {} });

const createTestStores = async (): Promise<IStores> => {
  const simulation = new SimulationModel({
    modelWidth: 120000,
    modelHeight: 80000,
    gridWidth: 60,
    sparks: [[30000, 40000], [90000, 40000]],
    zones: [
      { terrainType: TerrainType.Plains, vegetation: Vegetation.Grass, droughtLevel: DroughtLevel.MildDrought },
      { terrainType: TerrainType.Plains, vegetation: Vegetation.Shrub, droughtLevel: DroughtLevel.MediumDrought }
    ],
    elevation: [[0]],
    unburntIslands: [[0]],
    riverData: null
  });
  await simulation.dataReadyPromise;
  return { simulation, chartStore: new ChartStore(), ui: new UIModel() };
};

const createSavedState = async () => {
  const stores = await createTestStores();
  const { simulation } = stores;
  simulation.simulationStarted = true;
  simulation.time = 300;
  simulation.zones[0].vegetation = Vegetation.Forest;
  simulation.cells[100].fireState = FireState.Burnt;
  return JSON.parse(JSON.stringify(buildSavedState(stores, "ByItself")));
};

const savedReasons = () => mockSetState.mock.calls.map(([state]) => state.endReason);

const expectFlushedAfterEachSave = () => {
  expect(mockFlush).toHaveBeenCalledTimes(mockSetState.mock.calls.length);
  mockSetState.mock.invocationCallOrder.forEach((order, i) => {
    expect(mockFlush.mock.invocationCallOrder[i]).toBeGreaterThan(order);
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockGetEngine.mockReset();
  mockInIframe.mockReturnValue(true);
  mockGetInit.mockReturnValue(new Promise(() => undefined));
});

describe("initInteractiveState", () => {
  it("does nothing standalone and never waits for an init message", async () => {
    mockInIframe.mockReturnValue(false);
    const stores = await createTestStores();
    await initInteractiveState(stores);
    expect(mockGetInit).not.toHaveBeenCalled();
    expect(stores.ui.readOnly).toBe(false);
  });

  it("leaves the model fresh in runtime mode and keeps saving", async () => {
    const stores = await createTestStores();
    mockGetInit.mockResolvedValue({ mode: "runtime", interactiveState: await createSavedState() });

    await initInteractiveState(stores);

    expect(stores.ui.readOnly).toBe(false);
    expect(stores.simulation.simulationStarted).toBe(false);
    expect(stores.simulation.time).toBe(0);
    expect(stores.simulation.zones[0].vegetation).toBe(Vegetation.Grass);

    stores.simulation.simulationStarted = true;
    logSimulationEnded(stores, "SimulationRestarted");
    expect(savedReasons()).toEqual(["SimulationRestarted"]);
  });

  it("draws a valid saved run read-only in report mode", async () => {
    const stores = await createTestStores();
    mockGetInit.mockResolvedValue({ mode: "report", interactiveState: await createSavedState() });

    await initInteractiveState(stores);

    expect(stores.ui.readOnly).toBe(true);
    expect(stores.simulation.simulationEnded).toBe(true);
    expect(stores.simulation.time).toBe(300);
    expect(stores.simulation.zones[0].vegetation).toBe(Vegetation.Forest);
    expect(stores.simulation.cells[100].fireState).toBe(FireState.Burnt);
  });

  it("ignores an invalid saved run in report mode, with the reason on the console", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const stores = await createTestStores();
    const state = await createSavedState();
    mockGetInit.mockResolvedValue({ mode: "report", interactiveState: { ...state, identity: { ...state.identity, preset: "other" } } });

    await initInteractiveState(stores);

    expect(stores.ui.readOnly).toBe(true);
    expect(stores.simulation.simulationStarted).toBe(false);
    expect(stores.simulation.zones[0].vegetation).toBe(Vegetation.Grass);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/preset "other"/));
    warn.mockRestore();
  });

  it("resets to a fresh model when a valid-looking run cannot be drawn", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const stores = await createTestStores();
    const state = await createSavedState();
    state.setup.helitackDrops = [{ x: 60000, y: 40000, time: 10 }];
    jest.spyOn(stores.simulation, "setHelitackPoint").mockImplementation(() => { throw new Error("replay failed"); });
    mockGetInit.mockResolvedValue({ mode: "report", interactiveState: state });

    await initInteractiveState(stores);

    expect(warn).toHaveBeenCalledWith("Wildfire could not draw the saved state", expect.anything());
    expect(stores.simulation.simulationStarted).toBe(false);
    expect(stores.simulation.restoredRunEnded).toBe(false);
    warn.mockRestore();
  });

  it("draws a run with a helitack drop on the front edge of the map", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const stores = await createTestStores();
    const state = await createSavedState();
    state.setup.helitackDrops = [{ x: 60000, y: 0, time: 10 }];
    mockGetInit.mockResolvedValue({ mode: "report", interactiveState: state });

    await initInteractiveState(stores);

    expect(warn).not.toHaveBeenCalled();
    expect(stores.simulation.restoredRunEnded).toBe(true);
    expect(stores.simulation.cells[100].fireState).toBe(FireState.Burnt);
    warn.mockRestore();
  });

  it("undoes anything opened or started before a report-mode init message arrives", async () => {
    const stores = await createTestStores();
    stores.ui.showTerrainUI = true;
    stores.ui.interaction = Interaction.PlaceSpark;
    stores.simulation.start();
    expect(stores.simulation.simulationStarted).toBe(true);
    mockGetInit.mockResolvedValue({ mode: "report", interactiveState: undefined });

    await initInteractiveState(stores);

    expect(stores.ui.readOnly).toBe(true);
    expect(stores.ui.showTerrainUI).toBe(false);
    expect(stores.ui.interaction).toBeNull();
    expect(stores.simulation.simulationStarted).toBe(false);
    expect(stores.simulation.simulationRunning).toBe(false);
  });

  it("never saves in report mode", async () => {
    const stores = await createTestStores();
    mockGetInit.mockResolvedValue({ mode: "report", interactiveState: await createSavedState() });
    await initInteractiveState(stores);

    stores.simulation.simulationEndedLogged = false;
    logSimulationEnded(stores, "SimulationRestarted");
    expect(mockSetState).not.toHaveBeenCalled();
    expect(stores.ui.lastSavedState).toBeUndefined();
  });
});

describe("logSimulationEnded", () => {
  it("saves a run's first end, sent at once", async () => {
    const stores = await createTestStores();
    stores.simulation.simulationStarted = true;
    logSimulationEnded(stores, "ByItself");
    expect(savedReasons()).toEqual(["ByItself"]);
    expectFlushedAfterEachSave();
  });

  it.each(["SimulationRestarted", "SimulationReloaded", "TopBarReloadButtonClicked"])(
    "saves a burned-out run once when %s follows", async (reason) => {
      const stores = await createTestStores();
      stores.simulation.simulationStarted = true;
      logSimulationEnded(stores, "ByItself");
      logSimulationEnded(stores, reason);
      expect(savedReasons()).toEqual(["ByItself"]);
    }
  );

  describe("the graph's last hourly sample", () => {
    const endedOnHour = async (samples: Array<Array<{ time: number; acres: number }>>) => {
      const stores = await createTestStores();
      const { simulation, chartStore } = stores;
      simulation.simulationStarted = true;
      simulation.time = 130;
      (simulation as any).engine = { fireDidStop: true, burnedCellsInZone: { 0: 12, 1: 0 } };
      chartStore.rawBurnData = samples;
      return stores;
    };
    const savedSamples = () => mockSetState.mock.calls[0][0].burnSamples;

    it("is recorded for an hour the run ended in before the graph sampled it", async () => {
      const stores = await endedOnHour([[{ time: 0, acres: 0 }, { time: 1, acres: 0.5 }], [{ time: 0, acres: 0 }, { time: 1, acres: 0 }]]);
      const acres = stores.simulation.getZoneBurnedThousandAcres(0);
      expect(acres).toBeGreaterThan(0.5);

      logSimulationEnded(stores, "ByItself");

      expect(savedSamples()[0]).toEqual([[0, 0], [1, 0.5], [2, Math.round(acres * 10000) / 10000]]);
      expect(savedSamples()[1]).toEqual([[0, 0], [1, 0], [2, 0]]);
      expect(mockSetState.mock.calls[0][0].outcome.zones[0].burnRates).toHaveLength(2);
    });

    it("is left alone when the graph already sampled the hour", async () => {
      const stores = await endedOnHour([[{ time: 0, acres: 0 }, { time: 2, acres: 0.25 }], [{ time: 0, acres: 0 }, { time: 2, acres: 0 }]]);
      logSimulationEnded(stores, "ByItself");
      expect(savedSamples()[0]).toEqual([[0, 0], [2, 0.25]]);
    });
  });

  it("saves nothing for a model that was never run", async () => {
    const stores = await createTestStores();
    logSimulationEnded(stores, "TopBarReloadButtonClicked");
    expect(mockSetState).not.toHaveBeenCalled();
  });

  it("saves nothing standalone", async () => {
    mockInIframe.mockReturnValue(false);
    const stores = await createTestStores();
    stores.simulation.simulationStarted = true;
    logSimulationEnded(stores, "ByItself");
    expect(mockSetState).not.toHaveBeenCalled();
    expect(stores.ui.lastSavedState).toBeUndefined();
  });

  it("keeps the state it sent", async () => {
    const stores = await createTestStores();
    stores.simulation.simulationStarted = true;
    logSimulationEnded(stores, "ByItself");
    expect(mockSetState).toHaveBeenCalledTimes(1);
    expect(stores.ui.lastSavedState).toBe(mockSetState.mock.calls[0][0]);
  });

  it("saves the next run again after a Restart", async () => {
    const stores = await createTestStores();
    stores.simulation.simulationStarted = true;
    logSimulationEnded(stores, "ByItself");
    logSimulationEnded(stores, "SimulationRestarted");
    stores.simulation.restart();
    stores.simulation.start();
    stores.simulation.stop();
    logSimulationEnded(stores, "SimulationRestarted");
    expect(savedReasons()).toEqual(["ByItself", "SimulationRestarted"]);
  });
});

describe("the run-end controls", () => {
  const mountWithStores = (ui: React.ReactElement) => {
    const stores = createStores();
    render(<Provider stores={stores}>{ui}</Provider>);
    return stores;
  };

  it("Restart saves the run it ends", async () => {
    const stores = mountWithStores(<BottomBar />);
    stores.simulation.simulationStarted = true;
    await userEvent.click(screen.getByTestId("restart-button"));
    expect(savedReasons()).toEqual(["SimulationRestarted"]);
    expectFlushedAfterEachSave();
  });

  it("Clear All saves the run it clears", async () => {
    const stores = mountWithStores(<BottomBar />);
    stores.simulation.sparks.push(new Vector2(50000, 50000));
    stores.simulation.simulationStarted = true;
    await userEvent.click(screen.getByTestId("clear-all-button"));
    expect(savedReasons()).toEqual(["SimulationReloaded"]);
    expectFlushedAfterEachSave();
  });

  it("the top bar's reload saves the run before the page reloads", async () => {
    const reload = jest.fn(() => {
      expect(savedReasons()).toEqual(["TopBarReloadButtonClicked"]);
      expectFlushedAfterEachSave();
    });
    Object.defineProperty(window, "location", { writable: true, value: { reload } });
    const stores = mountWithStores(<TopBar projectName="Test" />);
    stores.simulation.simulationStarted = true;
    await userEvent.click(screen.getByTestId("reload"));
    await new Promise(resolve => setTimeout(resolve, 150));
    expect(reload).toHaveBeenCalled();
  });
});

describe("question gating", () => {
  const mountWithStores = (ui: React.ReactElement) => {
    const stores = createStores();
    render(<Provider stores={stores}>{ui}</Provider>);
    return stores;
  };

  const initRuntime = async (stores: IStores, interactiveState: unknown) => {
    mockGetInit.mockResolvedValue({ mode: "runtime", interactiveState });
    await initInteractiveState(stores);
  };

  const declareGating = async (stores: IStores) => {
    withRuleSetOnce();
    await initRuntime(stores, undefined);
    expect(stores.ui.questionGatingDeclared).toBe(true);
  };

  const endRun = (stores: IStores, reason = "ByItself") => {
    stores.simulation.simulationStarted = true;
    stores.simulation.simulationEndedLogged = false;
    logSimulationEnded(stores, reason);
  };

  it("declares only questionGating in runtime mode with a rule set, and sends no unlock for an unflagged state", async () => {
    const stores = await createTestStores();
    withRuleSetOnce();
    await initRuntime(stores, await createSavedState());
    expect(mockSetFeatures).toHaveBeenCalledTimes(1);
    expect(mockSetFeatures).toHaveBeenCalledWith({ questionGating: true });
    expect(mockUnlock).not.toHaveBeenCalled();
    expect(stores.ui.questionsUnlocked).toBe(false);
  });

  it("restores a saved unlock once and keeps it in every later save", async () => {
    const stores = await createTestStores();
    withRuleSetOnce();
    await initRuntime(stores, { ...await createSavedState(), questionsUnlocked: true });
    expect(mockUnlock).toHaveBeenCalledTimes(1);
    expect(mockUnlock).toHaveBeenCalledWith({ restored: true });
    expect(stores.ui.questionsUnlocked).toBe(true);
    expect(mockSetState).not.toHaveBeenCalled();

    endRun(stores);
    expect(mockSetState).toHaveBeenCalledTimes(1);
    expect(mockSetState.mock.calls[0][0].questionsUnlocked).toBe(true);

    unlockQuestionsIfEarned(stores.ui);
    expect(mockUnlock).toHaveBeenCalledTimes(1);
    expect(mockSetState).toHaveBeenCalledTimes(1);
  });

  it("re-saves a run that ended before init with the restored flag", async () => {
    const stores = await createTestStores();
    endRun(stores);
    expect(mockSetState).toHaveBeenCalledTimes(1);
    const runState = mockSetState.mock.calls[0][0];
    expect(runState).not.toHaveProperty("questionsUnlocked");

    withRuleSetOnce();
    await initRuntime(stores, { ...await createSavedState(), questionsUnlocked: true });
    expect(mockUnlock).toHaveBeenCalledWith({ restored: true });
    expect(mockSetState).toHaveBeenCalledTimes(2);
    expect(mockSetState.mock.calls[1][0]).toEqual({ ...runState, questionsUnlocked: true });
    expectFlushedAfterEachSave();
  });

  it("restores the unlock from a saved run that fails the identity check", async () => {
    const stores = await createTestStores();
    const state = await createSavedState();
    const flagged = { ...state, identity: { ...state.identity, preset: "other" }, questionsUnlocked: true };
    expect(validateSavedState(flagged, stores.simulation).ok).toBe(false);
    withRuleSetOnce();
    await initRuntime(stores, flagged);
    expect(mockUnlock).toHaveBeenCalledWith({ restored: true });
  });

  it("declares nothing and restores nothing without a rule set", async () => {
    const stores = await createTestStores();
    await initRuntime(stores, { ...await createSavedState(), questionsUnlocked: true });
    expect(mockSetFeatures).not.toHaveBeenCalled();
    expect(mockUnlock).not.toHaveBeenCalled();
    expect(stores.ui.questionsUnlocked).toBe(false);
  });

  it("declares nothing and restores nothing in report mode", async () => {
    const stores = await createTestStores();
    withRuleSetOnce();
    mockGetInit.mockResolvedValue({ mode: "report", interactiveState: { ...await createSavedState(), questionsUnlocked: true } });
    await initInteractiveState(stores);
    expect(stores.ui.readOnly).toBe(true);
    expect(mockSetFeatures).not.toHaveBeenCalled();
    expect(mockUnlock).not.toHaveBeenCalled();
  });

  it("sends and saves nothing before a run ended in the visit", async () => {
    const stores = await createTestStores();
    await declareGating(stores);
    unlockQuestionsIfEarned(stores.ui);
    expect(mockUnlock).not.toHaveBeenCalled();
    expect(mockSetState).not.toHaveBeenCalled();
    expect(stores.ui.questionsUnlocked).toBe(false);
  });

  it("sends nothing for a click before runtime init declares gating, then unlocks on a click after it", async () => {
    const stores = await createTestStores();
    endRun(stores);
    unlockQuestionsIfEarned(stores.ui);
    expect(mockUnlock).not.toHaveBeenCalled();
    expect(mockSetState).toHaveBeenCalledTimes(1);
    expect(stores.ui.questionsUnlocked).toBe(false);

    await declareGating(stores);
    unlockQuestionsIfEarned(stores.ui);
    expect(mockUnlock).toHaveBeenCalledTimes(1);
    expect(mockSetState).toHaveBeenCalledTimes(2);
  });

  it("sends nothing for a run that ended before a report-mode init", async () => {
    const stores = await createTestStores();
    endRun(stores);
    withRuleSetOnce();
    mockGetInit.mockResolvedValue({ mode: "report", interactiveState: undefined });
    await initInteractiveState(stores);
    unlockQuestionsIfEarned(stores.ui);
    expect(mockUnlock).not.toHaveBeenCalled();
    expect(mockSetState).toHaveBeenCalledTimes(1);
  });

  it("unlocks once after a run and a Restart, re-saving the run with the flag", async () => {
    const stores = mountWithStores(<BottomBar />);
    await declareGating(stores);
    stores.simulation.simulationStarted = true;
    stores.simulation.time = 300;
    await userEvent.click(screen.getByTestId("restart-button"));
    expect(mockSetState).toHaveBeenCalledTimes(1);
    const runState = mockSetState.mock.calls[0][0];
    expect(stores.simulation.time).toBe(0);

    unlockQuestionsIfEarned(stores.ui);
    expect(mockUnlock).toHaveBeenCalledTimes(1);
    expect(mockUnlock).toHaveBeenCalledWith();
    expect(mockSetState).toHaveBeenCalledTimes(2);
    const unlockState = mockSetState.mock.calls[1][0];
    expect(unlockState).toEqual({ ...runState, questionsUnlocked: true });
    expect(unlockState.time).toBe(300);
    expectFlushedAfterEachSave();

    unlockQuestionsIfEarned(stores.ui);
    expect(mockUnlock).toHaveBeenCalledTimes(1);
    expect(mockSetState).toHaveBeenCalledTimes(2);
  });

  it("sends nothing standalone", async () => {
    mockInIframe.mockReturnValue(false);
    const stores = await createTestStores();
    endRun(stores);
    unlockQuestionsIfEarned(stores.ui);
    expect(mockUnlock).not.toHaveBeenCalled();
    expect(mockSetState).not.toHaveBeenCalled();
  });

  it("keeps the unlock through Clear All and the next run", async () => {
    const stores = mountWithStores(<BottomBar />);
    await declareGating(stores);
    stores.simulation.simulationStarted = true;
    await userEvent.click(screen.getByTestId("restart-button"));
    unlockQuestionsIfEarned(stores.ui);
    expect(mockUnlock).toHaveBeenCalledTimes(1);

    stores.simulation.sparks.push(new Vector2(50000, 50000));
    await userEvent.click(screen.getByTestId("clear-all-button"));
    endRun(stores);
    expect(mockSetState).toHaveBeenCalledTimes(3);
    expect(mockSetState.mock.calls[2][0].questionsUnlocked).toBe(true);

    unlockQuestionsIfEarned(stores.ui);
    expect(mockUnlock).toHaveBeenCalledTimes(1);
  });
});

describe("AI conversation declaration", () => {
  const ai = { aiConversation: { version: "1.0.0" } };
  const init = async (message: Record<string, unknown>, ruleSet = true) => {
    mockGetInit.mockResolvedValue(message);
    if (ruleSet) withRuleSetOnce();
    const stores = await createTestStores();
    const actions = new SettingActions(stores);
    setSettingActions(actions);
    await initInteractiveState(stores);
    return { stores, actions };
  };

  afterEach(() => setSettingActions(undefined));

  it("declares aiConversation beside questionGating, offers the actions and answers context requests", async () => {
    const { stores, actions } = await init({ mode: "runtime", hostFeatures: ai });
    expect(mockSetFeatures.mock.calls).toEqual([[{ questionGating: true, aiConversation: true }]]);
    expect((setAiActions as jest.Mock).mock.calls).toEqual([[actions.declarations()]]);
    expect(setAiActionHandler as jest.Mock).toHaveBeenCalledTimes(1);
    expect(setAiContextHandler as jest.Mock).toHaveBeenCalledTimes(1);
    expect(buildWildfireAiContext).not.toHaveBeenCalled();
    expect((setAiContextHandler as jest.Mock).mock.calls[0][0]()).toEqual({ hazbot: "context" });
    expect(buildWildfireAiContext).toHaveBeenCalledWith(stores);
  });

  it("declares aiConversation without the Hazbot button", async () => {
    await init({ mode: "runtime", hostFeatures: ai }, false);
    expect(mockSetFeatures.mock.calls).toEqual([[{ aiConversation: true }]]);
    expect(setAiActions as jest.Mock).toHaveBeenCalledTimes(1);
    expect(setAiActionHandler as jest.Mock).toHaveBeenCalledTimes(1);
    expect(setAiContextHandler as jest.Mock).toHaveBeenCalledTimes(1);
  });

  it.each([[{}], [undefined]])("declares no aiConversation and offers no actions to a host without it (%p)",
    async (hostFeatures) => {
      await init({ mode: "runtime", hostFeatures });
      expect(mockSetFeatures.mock.calls).toEqual([[{ questionGating: true }]]);
      expect(setAiActions as jest.Mock).not.toHaveBeenCalled();
      expect(setAiActionHandler as jest.Mock).not.toHaveBeenCalled();
      expect(setAiContextHandler as jest.Mock).not.toHaveBeenCalled();
    });

  it("declares no aiConversation in a report, even on a host that offers it", async () => {
    await init({ mode: "report", hostFeatures: ai });
    expect(mockSetFeatures).not.toHaveBeenCalled();
    expect(setAiActions as jest.Mock).not.toHaveBeenCalled();
    expect(setAiActionHandler as jest.Mock).not.toHaveBeenCalled();
  });
});

describe("run state", () => {
  const init = async (mode: "runtime" | "report") => {
    jest.clearAllMocks();
    mockInIframe.mockReturnValue(true);
    mockGetInit.mockResolvedValue({ mode });
    const stores = await createTestStores();
    await initInteractiveState(stores);
    return stores;
  };
  const startRun = (stores: IStores) => runInAction(() => {
    stores.simulation.simulationStarted = true;
    stores.simulation.simulationRunning = true;
  });

  it("pushes idle at init and each run change at runtime", async () => {
    const stores = await init("runtime");
    await Promise.resolve();
    expect((pushWildfireAiContext as jest.Mock).mock.calls).toEqual([[stores, { state: "idle" }]]);
    startRun(stores);
    await Promise.resolve();
    expect((pushWildfireAiContext as jest.Mock).mock.calls).toEqual([
      [stores, { state: "idle" }], [stores, { state: "running", runId: expect.any(String) }],
    ]);
  });

  it("pushes nothing in report mode", async () => {
    startRun(await init("report"));
    await Promise.resolve();
    expect(pushWildfireAiContext).not.toHaveBeenCalled();
  });
});

describe("guidance declaration", () => {
  const guidance = { guidance: { version: "1.0.0" } };
  const mockSetTargets = setGuidanceTargets as jest.Mock;

  const init = async (message: Record<string, unknown>, { ruleSet = true } = {}) => {
    mockGetInit.mockResolvedValue(message);
    if (ruleSet) withRuleSetOnce();
    const stores = await createTestStores();
    await initInteractiveState(stores);
    return stores;
  };

  it("sends one message with questionGating and guidance at runtime, and declares the targets", async () => {
    const stores = await init({ mode: "runtime", hostFeatures: guidance });
    expect(mockSetFeatures.mock.calls).toEqual([[{ questionGating: true, guidance: true }]]);
    expect(mockSetTargets.mock.calls).toEqual([[buildGuidanceTargets(stores)]]);
  });

  it("keeps the aiConversation flag and context handler beside guidance", async () => {
    await init({ mode: "runtime", hostFeatures: { ...guidance, aiConversation: { version: "1.0.0" } } });
    expect(mockSetFeatures.mock.calls).toEqual([[{ questionGating: true, aiConversation: true, guidance: true }]]);
    expect(setAiContextHandler as jest.Mock).toHaveBeenCalledTimes(1);
  });

  it("declares no guidance and no targets to a host that offers none", async () => {
    await init({ mode: "runtime", hostFeatures: {} });
    expect(mockSetFeatures.mock.calls).toEqual([[{ questionGating: true }]]);
    expect(mockSetTargets).not.toHaveBeenCalled();
  });

  it("declares only guidance without the Hazbot button", async () => {
    const stores = await init({ mode: "runtime", hostFeatures: guidance }, { ruleSet: false });
    expect(mockSetFeatures.mock.calls).toEqual([[{ guidance: true }]]);
    expect(stores.ui.questionGatingDeclared).toBe(false);
  });

  it("declares only guidance in a report with no saved run, already read-only when the targets go out", async () => {
    let readOnlyAtTargets: boolean | undefined;
    const stores = await createTestStores();
    mockSetTargets.mockImplementationOnce(() => { readOnlyAtTargets = stores.ui.readOnly; });
    mockGetInit.mockResolvedValue({ mode: "report", hostFeatures: guidance });
    withRuleSetOnce();
    await initInteractiveState(stores);
    expect(mockSetFeatures.mock.calls).toEqual([[{ guidance: true }]]);
    expect(mockSetTargets).toHaveBeenCalledTimes(1);
    expect(readOnlyAtTargets).toBe(true);
  });

  it("declares nothing standalone", async () => {
    mockInIframe.mockReturnValue(false);
    await initInteractiveState(await createTestStores());
    expect(mockSetFeatures).not.toHaveBeenCalled();
    expect(mockSetTargets).not.toHaveBeenCalled();
  });

  it("declares nothing in authoring mode", async () => {
    await init({ mode: "authoring", hostFeatures: guidance });
    expect(mockSetFeatures).not.toHaveBeenCalled();
    expect(mockSetTargets).not.toHaveBeenCalled();
  });
});
