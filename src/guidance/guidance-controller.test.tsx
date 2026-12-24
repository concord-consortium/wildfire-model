import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { observable } from "mobx";
import { Provider } from "mobx-react";
import type { IShowGuidanceStepMessage, IGuidanceStepStatusMessage } from "@concord-consortium/lara-interactive-api";
import { createCoachmarksEngine, CreateCoachmarksEngineArgs, EngineHandle } from "@concord-consortium/coachmarks";
import { createStores, IStores } from "../models/stores";
import { TerrainPanelStep } from "../models/terrain-panel-steps";
import { TerrainPanel } from "../components/terrain-panel";
import { BottomBar } from "../components/bottom-bar";
import { GuidanceController, IGuidancePort } from "./guidance-controller";
import type { SettingActions } from "../ai/actions/setting-actions";
import { setSettingActions } from "../ai/actions/instance";

const mockLog = jest.fn();
jest.mock("../log", () => ({ log: (...args: unknown[]) => mockLog(...args) }));

interface IFakeEngine {
  args: CreateCoachmarksEngineArgs;
  drive: jest.Mock;
  destroy: jest.Mock;
}

const makePort = (createEngine?: IGuidancePort["createEngine"]) => {
  const engines: IFakeEngine[] = [];
  const listeners: {
    step?: (step: IShowGuidanceStepMessage) => void;
    end?: (message: { stepId: string }) => void;
  } = {};
  const unsubscribeStep = jest.fn();
  const unsubscribeEnd = jest.fn();
  const port = {
    setTargets: jest.fn(),
    report: jest.fn(),
    onStep: jest.fn((listener: (step: IShowGuidanceStepMessage) => void) => {
      listeners.step = listener;
      return unsubscribeStep;
    }),
    onEndStep: jest.fn((listener: (message: { stepId: string }) => void) => {
      listeners.end = listener;
      return unsubscribeEnd;
    }),
    // The real engine fires onDeselected from destroy(), so the fake does too.
    createEngine: jest.fn(createEngine ?? ((args: CreateCoachmarksEngineArgs) => {
      const engine: IFakeEngine = { args, drive: jest.fn(), destroy: jest.fn(() => args.onDeselected?.()) };
      engines.push(engine);
      return engine as unknown as EngineHandle;
    })),
  };
  const reports = () => port.report.mock.calls.map(([status]: [IGuidanceStepStatusMessage]) => status);
  return { port, engines, listeners, reports, unsubscribeStep, unsubscribeEnd };
};

const step = (overrides: Partial<IShowGuidanceStepMessage> = {}): IShowGuidanceStepMessage => ({
  stepId: "s1", targetId: "spark-button", text: "Use Spark", advance: "button", ...overrides
});

const startRun = (stores: IStores) => {
  stores.simulation.simulationStarted = true;
  stores.simulation.simulationRunning = true;
};

const endRun = (stores: IStores) => {
  stores.simulation.restoredRunEnded = true;
  stores.simulation.simulationStarted = true;
  stores.simulation.simulationRunning = false;
};

const panelOpenedLogs = () => mockLog.mock.calls.filter(([event]) => event === "GuidancePanelOpened");

describe("GuidanceController", () => {
  let stores: IStores;
  let fake: ReturnType<typeof makePort>;
  let controller: GuidanceController;

  beforeEach(() => {
    mockLog.mockClear();
    stores = createStores();
    fake = makePort();
    controller = new GuidanceController(stores, fake.port);
  });

  afterEach(() => {
    controller.dispose();
    jest.useRealTimers();
  });

  const engineArgs = (index = 0) => fake.engines[index].args;
  const drivenSteps = (index = 0) => fake.engines[index].drive.mock.calls[0][0];

  describe("targets", () => {
    it("sends the targets once, again when one becomes visible, and not when nothing changed", () => {
      controller.start();
      expect(fake.port.setTargets).toHaveBeenCalledTimes(1);
      expect(fake.port.setTargets.mock.calls[0][0]).toHaveLength(10);

      stores.ui.openTerrainPanel(TerrainPanelStep.Zones);
      expect(fake.port.setTargets).toHaveBeenCalledTimes(2);
      const container = fake.port.setTargets.mock.calls[1][0].find(
        (t: { id: string }) => t.id === "terrain-panel-container"
      );
      expect(container.visible).toBe(true);

      stores.ui.terrainPanelStep = TerrainPanelStep.Conditions;
      expect(fake.port.setTargets).toHaveBeenCalledTimes(2);
    });

    it("dispose() removes both listeners and stops target updates", () => {
      controller.start();
      controller.dispose();
      expect(fake.unsubscribeStep).toHaveBeenCalledTimes(1);
      expect(fake.unsubscribeEnd).toHaveBeenCalledTimes(1);
      stores.ui.openTerrainPanel(TerrainPanelStep.Zones);
      expect(fake.port.setTargets).toHaveBeenCalledTimes(1);
    });
  });

  describe("refusals", () => {
    beforeEach(() => controller.start());

    it("refuses an unknown target and creates no engine", () => {
      controller.showStep(step({ targetId: "fire-intensity-scale" }));
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "cannotShow", reason: "unknownTarget" }]);
      expect(fake.port.createEngine).not.toHaveBeenCalled();
    });

    it.each<["fireLineAvailable" | "helitackAvailable", string]>([
      ["fireLineAvailable", "fireline-button"],
      ["helitackAvailable", "helitack-button"],
    ])("with %s off, refuses a step on %s as an unknown target", (flag, targetId) => {
      stores.simulation.config[flag] = false;
      controller.showStep(step({ targetId }));
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "cannotShow", reason: "unknownTarget" }]);
      expect(fake.port.createEngine).not.toHaveBeenCalled();
    });

    it.each(["fireline-button", "helitack-button"])("with its tool on, shows a step on %s", targetId => {
      controller.showStep(step({ targetId }));
      expect(fake.reports()).not.toContainEqual(expect.objectContaining({ status: "cannotShow" }));
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
    });

    it("refuses a bottom-bar step in a report", () => {
      stores.ui.readOnly = true;
      controller.showStep(step());
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "cannotShow", reason: "readOnly" }]);
      expect(fake.port.createEngine).not.toHaveBeenCalled();
    });

    it("refuses a panel step in a report, even with a run in progress", () => {
      stores.ui.readOnly = true;
      startRun(stores);
      controller.showStep(step({ targetId: "terrain-wind" }));
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "cannotShow", reason: "readOnly" }]);
      expect(stores.ui.showTerrainUI).toBe(false);
    });

    it("refuses a panel step as busy while a run is in progress, before a run has ended", () => {
      startRun(stores);
      controller.showStep(step({ targetId: "terrain-wind" }));
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "cannotShow", reason: "busy" }]);
      expect(stores.ui.showTerrainUI).toBe(false);
    });

    it("refuses a panel step as locked after a run has ended", () => {
      endRun(stores);
      expect(stores.simulation.runInProgress).toBe(false);
      controller.showStep(step({ targetId: "terrain-wind" }));
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "cannotShow", reason: "locked" }]);
      expect(stores.ui.showTerrainUI).toBe(false);
    });

    it("draws a bottom-bar step while a run is in progress", () => {
      startRun(stores);
      controller.showStep(step());
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
      expect(fake.reports()).toEqual([]);
    });

    describe("with a picked zone count not yet applied", () => {
      beforeEach(() => {
        stores.ui.openTerrainPanel(TerrainPanelStep.Zones);
        stores.ui.terrainZonesCountPending = true;
        mockLog.mockClear();
      });

      it("refuses a step that would move the panel on from the zones step", () => {
        controller.showStep(step({ targetId: "terrain-wind" }));
        expect(fake.reports()).toEqual([{ stepId: "s1", status: "cannotShow", reason: "zonesCountPending" }]);
        expect(stores.ui.terrainPanelStep).toBe(TerrainPanelStep.Zones);
        expect(panelOpenedLogs()).toEqual([]);
      });

      it("draws a step on the zones step's own Next", () => {
        controller.showStep(step({ targetId: "terrain-next" }));
        expect(fake.reports()).toEqual([]);
        expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
        expect(stores.ui.terrainPanelStep).toBe(TerrainPanelStep.Zones);
      });
    });
  });

  describe("opening the setup panel", () => {
    beforeEach(() => controller.start());

    it("opens a closed panel at the wind step, logs it, and anchors the step to the wind control", () => {
      const openSpy = jest.spyOn(stores.ui, "openTerrainPanel");
      controller.showStep(step({ targetId: "terrain-wind" }));
      expect(openSpy).toHaveBeenCalledWith(TerrainPanelStep.Wind);
      expect(stores.ui.showTerrainUI).toBe(true);
      expect(panelOpenedLogs()).toEqual([
        ["GuidancePanelOpened", { stepId: "s1", targetId: "terrain-wind", panel: "wind" }]
      ]);
      expect(drivenSteps()).toHaveLength(1);
      expect(drivenSteps()[0].target).toBe('[data-testid="terrain-wind"]');
    });

    it("logs nothing when the panel is already at the step", () => {
      stores.ui.openTerrainPanel(TerrainPanelStep.Wind);
      controller.showStep(step({ targetId: "terrain-wind" }));
      expect(panelOpenedLogs()).toEqual([]);
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
    });
  });

  describe("drawing", () => {
    beforeEach(() => controller.start());

    it("drives one step for a button step, and the step plus a sentinel for a targetAction step", () => {
      controller.showStep(step());
      expect(drivenSteps(0)).toHaveLength(1);
      expect(drivenSteps(0)[0].advanceOn).toBeUndefined();
      controller.showStep(step({ stepId: "s2", advance: "targetAction" }));
      expect(drivenSteps(1)).toHaveLength(2);
      expect(drivenSteps(1)[0].advanceOn).toEqual({ event: "click" });
    });

    it("leaves the keyboard where it is", () => {
      controller.showStep(step());
      expect(engineArgs().initialFocus).toBe("none");
    });

    it("completes a button step on terrain-next with a click on the target, but not one on terrain-wind", () => {
      controller.showStep(step({ targetId: "terrain-next" }));
      expect(drivenSteps(0)).toHaveLength(1);
      expect(drivenSteps(0)[0].advanceOn).toEqual({ event: "click" });
      controller.showStep(step({ stepId: "s2", targetId: "terrain-wind" }));
      expect(drivenSteps(1)).toHaveLength(1);
      expect(drivenSteps(1)[0].advanceOn).toBeUndefined();
    });

    it.each([
      [{ tourId: "t", index: 1, count: 3 }, true, "Step 2 of 3", "Next"],
      [{ tourId: "t", index: 2, count: 3 }, true, "Step 3 of 3", "Done"],
      [{ tourId: "t", index: 0, count: 1 }, false, "Step 1 of 1", "Done"],
      [undefined, false, undefined, "Done"],
    ])("tour %j shows progress %s (%s) with button %s", (tour, showProgress, progressText, button) => {
      controller.showStep(step({ tour }));
      expect(engineArgs()).toMatchObject({ showProgress, nextBtnText: button, doneBtnText: button });
      expect(engineArgs().progressText).toBe(progressText);
    });

    it("strips bold markers from the title and keeps them in the text", () => {
      controller.showStep(step({ title: "Use the **Wind**", text: "Set the **wind**" }));
      expect(drivenSteps()[0].popover).toMatchObject({ title: "Use the Wind", description: "Set the **wind**" });
    });

    it("shows a line break in the title as a space", () => {
      controller.showStep(step({ title: "Wind\nspeed" }));
      expect(drivenSteps()[0].popover.title).toBe("Wind speed");
    });

    it("places the setup panel's bubble to its right and the others on top", () => {
      controller.showStep(step({ targetId: "terrain-panel-container" }));
      expect(drivenSteps(0)[0].popover.side).toBe("right");
      controller.showStep(step({ stepId: "s2" }));
      expect(drivenSteps(1)[0].popover.side).toBe("top");
    });

    it("shows no Hazbot avatar", () => {
      controller.showStep(step());
      expect(engineArgs().showAvatar).toBe(false);
    });
  });

  describe("statuses", () => {
    beforeEach(() => controller.start());

    const anchor = () => {
      const el = document.createElement("button");
      el.setAttribute("data-testid", "spark-button");
      document.body.appendChild(el);
      return el;
    };

    afterEach(() => { document.body.innerHTML = ""; });

    it("reports shown once", () => {
      controller.showStep(step());
      engineArgs().onHighlightStarted?.(anchor(), {} as any, {} as any);
      engineArgs().onHighlightStarted?.(anchor(), {} as any, {} as any);
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "shown" }]);
    });

    it("reports completed once on the advance, and nothing for the destroy that follows", () => {
      controller.showStep(step());
      engineArgs().onHighlightStarted?.(anchor(), {} as any, {} as any);
      engineArgs().onDeselected?.();
      expect(fake.engines[0].destroy).toHaveBeenCalled();
      engineArgs().onDeselected?.();
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "shown" }, { stepId: "s1", status: "completed" }]);
    });

    it("reports the student's close as dismissed with no reason", () => {
      controller.showStep(step());
      engineArgs().onHighlightStarted?.(anchor(), {} as any, {} as any);
      engineArgs().onCancelRequested?.();
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "shown" }, { stepId: "s1", status: "dismissed" }]);
    });

    it("reports a lost anchor as dismissed, targetLost", () => {
      controller.showStep(step());
      const el = anchor();
      engineArgs().onHighlightStarted?.(el, {} as any, {} as any);
      el.remove();
      engineArgs().onCancelRequested?.();
      expect(fake.reports()[1]).toEqual({ stepId: "s1", status: "dismissed", reason: "targetLost" });
    });

    it("reports targetLost when the anchor was replaced by a new element under the same testid", () => {
      controller.showStep(step());
      const el = anchor();
      engineArgs().onHighlightStarted?.(el, {} as any, {} as any);
      el.remove();
      anchor();
      engineArgs().onCancelRequested?.();
      expect(fake.reports()[1]).toEqual({ stepId: "s1", status: "dismissed", reason: "targetLost" });
    });

    it("reports a step closed before it was drawn, its target missing, as cannotShow, targetLost", () => {
      controller.showStep(step());
      engineArgs().onCancelRequested?.();
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "cannotShow", reason: "targetLost" }]);
    });

    it("reports a step closed before it was drawn, its target present, as cannotShow with no reason", () => {
      controller.showStep(step());
      anchor();
      engineArgs().onCancelRequested?.();
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "cannotShow" }]);
    });

    it("takes the step down without a status when the host ends it, and ignores an end for another step", () => {
      controller.showStep(step());
      engineArgs().onHighlightStarted?.(anchor(), {} as any, {} as any);
      fake.listeners.end?.({ stepId: "other" });
      expect(fake.engines[0].destroy).not.toHaveBeenCalled();
      fake.listeners.end?.({ stepId: "s1" });
      expect(fake.engines[0].destroy).toHaveBeenCalled();
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "shown" }]);
    });

    it("ignores a cancel from a replaced step's engine", () => {
      controller.showStep(step());
      const replacedArgs = engineArgs();
      controller.showStep(step({ stepId: "s2" }));
      engineArgs(1).onHighlightStarted?.(anchor(), {} as any, {} as any);
      replacedArgs.onCancelRequested?.();
      expect(fake.engines[1].destroy).not.toHaveBeenCalled();
      expect(fake.reports()).toEqual([{ stepId: "s2", status: "shown" }]);
    });

    it("takes an unended step down without a status when the next one arrives", () => {
      fake.listeners.step?.(step());
      engineArgs().onHighlightStarted?.(anchor(), {} as any, {} as any);
      fake.listeners.step?.(step({ stepId: "s2" }));
      expect(fake.engines[0].destroy).toHaveBeenCalled();
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "shown" }]);
      expect(fake.port.createEngine).toHaveBeenCalledTimes(2);
    });
  });

  describe("Hazbot's rules coach mark", () => {
    beforeEach(() => controller.start());

    it("is replaced by a step, before the step is drawn, with no waiting", () => {
      stores.ui.openHazbot("rules");
      const replaceSpy = jest.spyOn(stores.ui, "replaceHazbotCoachMark");
      controller.showStep(step());
      expect(replaceSpy).toHaveBeenCalledWith("s1");
      expect(replaceSpy.mock.invocationCallOrder[0]).toBeLessThan(fake.port.createEngine.mock.invocationCallOrder[0]);
      expect(stores.ui.showHazbotFeedback).toBe(false);
      expect(fake.reports()).toEqual([]);
    });

    it("opening takes a drawn step down as dismissed, replaced", () => {
      controller.showStep(step());
      engineArgs().onHighlightStarted?.(document.body, {} as any, {} as any);
      stores.ui.openHazbot("rules");
      expect(fake.engines[0].destroy).toHaveBeenCalled();
      expect(fake.reports()).toEqual([
        { stepId: "s1", status: "shown" }, { stepId: "s1", status: "dismissed", reason: "replaced" }
      ]);
    });

    it("opening before the step is drawn reports cannotShow, replaced, and nothing after", () => {
      controller.showStep(step());
      stores.ui.showHazbotFeedback = true;
      engineArgs().onHighlightStarted?.(document.body, {} as any, {} as any);
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "cannotShow", reason: "replaced" }]);
    });

    it("opening with no step up reports nothing", () => {
      stores.ui.openHazbot("rules");
      expect(fake.reports()).toEqual([]);
    });

    it("leaves Hazbot's ladder, pulse and question unlock as they were", () => {
      stores.ui.hazbotFeedbackLevels.set(2, 1);
      stores.ui.hazbotPulseArmed = true;
      stores.ui.questionsUnlocked = false;
      stores.ui.openHazbot("rules");
      controller.showStep(step());
      engineArgs().onHighlightStarted?.(document.body, {} as any, {} as any);
      engineArgs().onDeselected?.();
      expect(fake.reports().map(r => r.status)).toEqual(["shown", "completed"]);
      expect(Array.from(stores.ui.hazbotFeedbackLevels.entries())).toEqual([[2, 1]]);
      expect(stores.ui.hazbotPulseArmed).toBe(true);
      expect(stores.ui.questionsUnlocked).toBe(false);
    });
  });

  describe("behind a setting-change confirmation", () => {
    let actions: { confirmation: object | null; applying: boolean };

    beforeEach(() => {
      jest.useFakeTimers();
      actions = observable({ confirmation: { action: "wind-speed" } as object | null, applying: false });
      setSettingActions(actions as unknown as SettingActions);
      controller.start();
    });

    afterEach(() => setSettingActions(undefined));

    const closeConfirmation = () => { actions.confirmation = null; };
    const openConfirmation = () => { actions.confirmation = { action: "wind-direction" }; };
    const waitingReports = () => fake.reports().filter(report => report.status === "waiting");

    it("waits, then draws the step a task after the confirmation closes", () => {
      controller.showStep(step());
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "waiting" }]);
      expect(fake.port.createEngine).not.toHaveBeenCalled();
      closeConfirmation();
      expect(fake.port.createEngine).not.toHaveBeenCalled();
      jest.runAllTimers();
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
      engineArgs().onHighlightStarted?.(document.body, {} as any, {} as any);
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "waiting" }, { stepId: "s1", status: "shown" }]);
    });

    it("opens no panel for a waiting panel step", () => {
      controller.showStep(step({ targetId: "terrain-wind" }));
      expect(stores.ui.showTerrainUI).toBe(false);
      expect(panelOpenedLogs()).toEqual([]);
    });

    it("holds a panel step through a run until the confirmation closes, then checks it", () => {
      startRun(stores);
      controller.showStep(step({ targetId: "terrain-wind" }));
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "waiting" }]);
      stores.simulation.simulationStarted = false;
      stores.simulation.simulationRunning = false;
      closeConfirmation();
      jest.runAllTimers();
      expect(stores.ui.showTerrainUI).toBe(true);
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
    });

    it("refuses a held panel step on release when the run is still in progress", () => {
      startRun(stores);
      controller.showStep(step({ targetId: "terrain-wind" }));
      closeConfirmation();
      jest.runAllTimers();
      expect(fake.reports()).toEqual([
        { stepId: "s1", status: "waiting" }, { stepId: "s1", status: "cannotShow", reason: "busy" },
      ]);
      expect(fake.port.createEngine).not.toHaveBeenCalled();
    });

    it("keeps waiting behind the next confirmation in the queue", () => {
      controller.showStep(step());
      closeConfirmation();
      openConfirmation();
      jest.runAllTimers();
      expect(fake.port.createEngine).not.toHaveBeenCalled();
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "waiting" }]);
      closeConfirmation();
      jest.runAllTimers();
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
    });

    it("waits for the chat bubble when the confirmation closes first", () => {
      stores.ui.openHazbot("chat");
      controller.showStep(step());
      closeConfirmation();
      jest.runAllTimers();
      expect(fake.port.createEngine).not.toHaveBeenCalled();
      stores.ui.showHazbotFeedback = false;
      jest.runAllTimers();
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
      expect(waitingReports()).toHaveLength(1);
    });

    it("waits for the confirmation when the chat bubble closes first", () => {
      stores.ui.openHazbot("chat");
      controller.showStep(step());
      stores.ui.showHazbotFeedback = false;
      jest.runAllTimers();
      expect(fake.port.createEngine).not.toHaveBeenCalled();
      closeConfirmation();
      jest.runAllTimers();
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
      expect(waitingReports()).toHaveLength(1);
    });

    it("waits for Hazbot to close after a failed turn switches the bubble to the rules", () => {
      stores.ui.openHazbot("chat");
      controller.showStep(step());
      stores.ui.hazbotBubble = "rules";
      closeConfirmation();
      jest.runAllTimers();
      expect(fake.port.createEngine).not.toHaveBeenCalled();
      stores.ui.showHazbotFeedback = false;
      jest.runAllTimers();
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
    });

    it("waits for Hazbot once its release has met the chat bubble", () => {
      controller.showStep(step());
      stores.ui.openHazbot("chat");
      closeConfirmation();
      jest.runAllTimers();
      stores.ui.hazbotBubble = "rules";
      openConfirmation();
      closeConfirmation();
      jest.runAllTimers();
      expect(fake.port.createEngine).not.toHaveBeenCalled();
      stores.ui.showHazbotFeedback = false;
      jest.runAllTimers();
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
      expect(waitingReports()).toHaveLength(1);
    });

    it("keeps waiting while an applied change waits for the model", async () => {
      controller.showStep(step());
      closeConfirmation();
      await Promise.resolve();
      actions.applying = true;
      jest.runAllTimers();
      expect(fake.port.createEngine).not.toHaveBeenCalled();
      actions.applying = false;
      jest.runAllTimers();
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
      expect(waitingReports()).toHaveLength(1);
    });

    it("draws at once without the setting actions", () => {
      setSettingActions(undefined);
      controller.showStep(step());
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
      expect(waitingReports()).toEqual([]);
    });
  });

  describe("behind Hazbot's chat bubble", () => {
    beforeEach(() => {
      jest.useFakeTimers();
      controller.start();
      stores.ui.openHazbot("chat");
    });

    const closeBubble = () => {
      stores.ui.showHazbotFeedback = false;
      jest.runAllTimers();
    };

    it("waits, reported once, with no engine and the bubble left open", () => {
      controller.showStep(step());
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "waiting" }]);
      expect(fake.port.createEngine).not.toHaveBeenCalled();
      expect(stores.ui.showHazbotFeedback).toBe(true);
    });

    it("opens no panel for a waiting panel step", () => {
      controller.showStep(step({ targetId: "terrain-wind" }));
      expect(stores.ui.showTerrainUI).toBe(false);
      expect(panelOpenedLogs()).toEqual([]);
    });

    it("draws the step once the bubble closes", () => {
      controller.showStep(step());
      closeBubble();
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
      engineArgs().onHighlightStarted?.(document.body, {} as any, {} as any);
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "waiting" }, { stepId: "s1", status: "shown" }]);
    });

    it("keeps waiting when Hazbot reopens before the release runs", () => {
      controller.showStep(step());
      stores.ui.showHazbotFeedback = false;
      stores.ui.openHazbot("chat");
      jest.runAllTimers();
      expect(fake.port.createEngine).not.toHaveBeenCalled();
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "waiting" }]);
      closeBubble();
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
    });

    it("keeps waiting when a failed turn switches the bubble to the rules", () => {
      controller.showStep(step());
      stores.ui.hazbotBubble = "rules";
      jest.runAllTimers();
      expect(fake.port.createEngine).not.toHaveBeenCalled();
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "waiting" }]);
      expect(stores.ui.showHazbotFeedback).toBe(true);
      closeBubble();
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
    });

    it("never shows a waiting step the host ended", () => {
      controller.showStep(step());
      fake.listeners.end?.({ stepId: "s1" });
      closeBubble();
      expect(fake.port.createEngine).not.toHaveBeenCalled();
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "waiting" }]);
    });

    it("lets a newer step take the waiting one's place, reporting the older cannotShow, replaced", () => {
      controller.showStep(step());
      controller.showStep(step({ stepId: "s2" }));
      expect(fake.reports()).toEqual([
        { stepId: "s1", status: "waiting" },
        { stepId: "s1", status: "cannotShow", reason: "replaced" },
        { stepId: "s2", status: "waiting" },
      ]);
      closeBubble();
      expect(fake.port.createEngine).toHaveBeenCalledTimes(1);
      expect(drivenSteps()[0].target).toBe('[data-testid="spark-button"]');
      engineArgs().onHighlightStarted?.(document.body, {} as any, {} as any);
      expect(fake.reports()[3]).toEqual({ stepId: "s2", status: "shown" });
    });

    it("refuses at once, without waiting, a step that would be refused", () => {
      stores.ui.showHazbotFeedback = false;
      endRun(stores);
      stores.ui.openHazbot("chat");
      controller.showStep(step({ targetId: "terrain-wind" }));
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "cannotShow", reason: "locked" }]);
    });

    it("checks a released step again, refusing a panel step once a run has started", () => {
      controller.showStep(step({ targetId: "terrain-wind" }));
      startRun(stores);
      closeBubble();
      expect(fake.reports()).toEqual([
        { stepId: "s1", status: "waiting" }, { stepId: "s1", status: "cannotShow", reason: "busy" }
      ]);
      expect(stores.ui.showTerrainUI).toBe(false);
    });

    it("drops a release already scheduled when disposed", () => {
      controller.showStep(step());
      stores.ui.showHazbotFeedback = false;
      controller.dispose();
      jest.runAllTimers();
      expect(fake.port.createEngine).not.toHaveBeenCalled();
      expect(fake.reports()).toEqual([{ stepId: "s1", status: "waiting" }]);
    });
  });
});

// Coach marks measures and scrolls its anchor; jsdom lays nothing out.
const stubLayout = () => {
  const rect = { x: 100, y: 100, top: 100, left: 100, right: 200, bottom: 140, width: 100, height: 40 };
  const restore: Array<() => void> = [];
  const define = (target: object, key: string, descriptor: PropertyDescriptor) => {
    const previous = Object.getOwnPropertyDescriptor(target, key);
    Object.defineProperty(target, key, { configurable: true, ...descriptor });
    restore.push(() => previous ? Object.defineProperty(target, key, previous) : delete (target as any)[key]);
  };
  // eslint-disable-next-line testing-library/no-node-access
  define(HTMLElement.prototype, "offsetParent", { get() { return this.parentNode; } });
  define(Element.prototype, "getBoundingClientRect", { value: () => ({ ...rect, toJSON: () => rect }) });
  define(Element.prototype, "scrollIntoView", { value: () => undefined });
  define(window, "matchMedia", {
    value: () => ({
      matches: false, addListener: () => undefined, removeListener: () => undefined,
      addEventListener: () => undefined, removeEventListener: () => undefined,
    })
  });
  define(window, "DOMRect", {
    value: class {
      constructor(public x = 0, public y = 0, public width = 0, public height = 0) {}
      get top() { return this.y; }
      get left() { return this.x; }
      get right() { return this.x + this.width; }
      get bottom() { return this.y + this.height; }
    }
  });
  define(window, "ResizeObserver", {
    value: class { observe() { /* no layout */ } unobserve() { /* no layout */ } disconnect() { /* no layout */ } }
  });
  return () => restore.reverse().forEach(r => r());
};

describe("GuidanceController with the real coach marks and setup panel", () => {
  let unstub: () => void;
  let stores: IStores;
  let fake: ReturnType<typeof makePort>;
  let controller: GuidanceController;

  beforeEach(() => {
    unstub = stubLayout();
    mockLog.mockClear();
    stores = createStores();
    stores.simulation.config.zonesCount = 2;
    fake = makePort(createCoachmarksEngine);
    controller = new GuidanceController(stores, fake.port);
    controller.start();
  });

  afterEach(() => {
    act(() => controller.dispose());
    unstub();
  });

  const showNextStep = async () => {
    render(<Provider stores={stores}><TerrainPanel /></Provider>);
    act(() => controller.showStep(step({ targetId: "terrain-next" })));
    await waitFor(() => expect(fake.reports()).toEqual([{ stepId: "s1", status: "shown" }]));
  };

  it("completes a step on the panel's Next when the student presses that Next", async () => {
    await showNextStep();
    act(() => screen.getByTestId("terrain-next").click());
    expect(await screen.findByTestId("terrain-wind")).toBeInTheDocument();
    expect(fake.reports()).toEqual([{ stepId: "s1", status: "shown" }, { stepId: "s1", status: "completed" }]);
  });

  it("moves an open panel to the step's control keeping an unsaved edit, which OK! then applies", async () => {
    render(<Provider stores={stores}><TerrainPanel /></Provider>);
    act(() => stores.ui.openTerrainPanel(TerrainPanelStep.Conditions));
    const before = stores.simulation.zones[0].droughtLevel;
    const edited = before === 3 ? 0 : 3;
    // eslint-disable-next-line testing-library/no-node-access
    fireEvent.change(screen.getByTestId("drought-slider").querySelector("input")!, { target: { value: `${edited}` } });
    act(() => controller.showStep(step({ targetId: "terrain-wind" })));
    expect(await screen.findByTestId("terrain-wind")).toBeInTheDocument();
    expect(stores.simulation.zones[0].droughtLevel).toBe(before);
    act(() => screen.getByRole("button", { name: "OK!" }).click());
    expect(stores.simulation.zones[0].droughtLevel).toBe(edited);
  });

  it("completes a step on the panel's Next when the student presses the bubble's button", async () => {
    await showNextStep();
    act(() => screen.getByRole("button", { name: "Done" }).click());
    await waitFor(() => expect(fake.reports()).toHaveLength(2));
    expect(fake.reports()).toEqual([{ stepId: "s1", status: "shown" }, { stepId: "s1", status: "completed" }]);
  });
});

describe("GuidanceController with the real coach marks and bottom bar", () => {
  let unstub: () => void;
  let stores: IStores;
  let fake: ReturnType<typeof makePort>;
  let controller: GuidanceController;

  beforeEach(() => {
    unstub = stubLayout();
    mockLog.mockClear();
    stores = createStores();
    fake = makePort(createCoachmarksEngine);
    controller = new GuidanceController(stores, fake.port);
    controller.start();
  });

  afterEach(() => {
    act(() => controller.dispose());
    unstub();
  });

  const shown = [{ stepId: "s1", status: "shown" }];
  const stepButton = () => screen.queryByTestId("coachmarks-popover-next-btn");

  const showAndWait = async (overrides: Partial<IShowGuidanceStepMessage>) => {
    render(
      <Provider stores={stores}>
        <TerrainPanel />
        <BottomBar />
      </Provider>
    );
    act(() => controller.showStep(step(overrides)));
    await waitFor(() => expect(fake.reports()).toEqual(shown));
  };

  it("shows the step's button on a disabled target for a targetAction step, and completes on it", async () => {
    await showAndWait({ targetId: "fireline-button", advance: "targetAction" });
    expect(screen.getByTestId("fireline-button")).toBeDisabled();
    expect(stepButton()).toHaveTextContent("Done");
    act(() => stepButton()?.click());
    await waitFor(() => expect(fake.reports()).toEqual([...shown, { stepId: "s1", status: "completed" }]));
  });

  it("hides the step's button on a usable target for a targetAction step, and completes on a click on it", async () => {
    await showAndWait({ targetId: "terrain-button", advance: "targetAction" });
    expect(screen.getByTestId("terrain-button")).toBeEnabled();
    expect(stepButton()).toBeNull();
    act(() => screen.getByTestId("terrain-button").click());
    await waitFor(() => expect(fake.reports()).toEqual([...shown, { stepId: "s1", status: "completed" }]));
  });

  it("reports targetLost when the student cancels the setup panel under a step on it", async () => {
    await showAndWait({ targetId: "terrain-wind" });
    act(() => screen.getByTestId("terrain-cancel").click());
    await waitFor(() => expect(fake.reports()).toEqual([
      ...shown, { stepId: "s1", status: "dismissed", reason: "targetLost" }
    ]));
  });
});

describe("Releasing a waiting step on Clear All", () => {
  let previousActEnvironment: unknown;

  beforeEach(() => {
    previousActEnvironment = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    mockLog.mockClear();
  });

  afterEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
  });

  it("opens the panel with the settings Clear All restored, so OK! keeps them", async () => {
    const defaults = createStores().simulation;
    const defaultWindSpeed = defaults.wind.speed;
    const defaultDrought = defaults.zones.map(z => z.droughtLevel);

    const stores = createStores();
    const changed = stores.simulation.zones.map(z => z.clone());
    changed.forEach(z => { z.droughtLevel = z.droughtLevel === 0 ? 1 : 0; });
    stores.simulation.updateZones(changed);
    stores.simulation.setWindSpeed(defaultWindSpeed + 5);
    stores.simulation.setSetupChanged(true);

    const fake = makePort();
    const controller = new GuidanceController(stores, fake.port);
    controller.start();
    render(
      <Provider stores={stores}>
        <TerrainPanel />
        <BottomBar />
      </Provider>
    );
    stores.ui.openHazbot("chat");
    controller.showStep(step({ targetId: "terrain-wind" }));
    expect(fake.reports()).toEqual([{ stepId: "s1", status: "waiting" }]);

    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = false;
    screen.getByTestId("clear-all-button").click();
    expect(await screen.findByTestId("terrain-wind")).toBeInTheDocument();
    screen.getByRole("button", { name: "OK!" }).click();
    await waitFor(() => expect(stores.ui.showTerrainUI).toBe(false));

    expect(stores.simulation.wind.speed).toBe(defaultWindSpeed);
    expect(stores.simulation.zones.map(z => z.droughtLevel)).toEqual(defaultDrought);
    controller.dispose();
  });
});
