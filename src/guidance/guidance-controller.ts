import { comparer, IReactionDisposer, reaction } from "mobx";
import {
  addEndGuidanceStepListener, addGuidanceStepListener, IEndGuidanceStepMessage, IGuidanceStepStatusMessage,
  IGuidanceTarget, IShowGuidanceStepMessage, removeEndGuidanceStepListener, removeGuidanceStepListener,
  reportGuidanceStepStatus, setGuidanceTargets
} from "@concord-consortium/lara-interactive-api";
import {
  createCoachmarksEngine, CreateCoachmarksEngineArgs, EngineHandle, EngineStep
} from "@concord-consortium/coachmarks";
import { terrainPanelStepNames, TerrainPanelStepValue } from "../models/terrain-panel-steps";
import { HAZBOT_ARROW, HAZBOT_TOUR_POPOVER_OFFSET } from "../hazbot/wildfire/coach-mark-style";
import { log } from "../log";
import { getSettingActions } from "../ai/actions/instance";
import {
  buildGuidanceTargets, GuidanceStores, guidanceTargetSpecs, isOfferedTargetId, ITargetSpec, shownPanelStep
} from "./targets";

// The interactive API and engine factory, injected so tests can stand in.
export interface IGuidancePort {
  setTargets: (targets: IGuidanceTarget[]) => void;
  report: (status: IGuidanceStepStatusMessage) => void;
  onStep: (listener: (step: IShowGuidanceStepMessage) => void) => () => void;
  onEndStep: (listener: (message: IEndGuidanceStepMessage) => void) => () => void;
  createEngine: (args: CreateCoachmarksEngineArgs) => EngineHandle;
}

export const hostGuidancePort: IGuidancePort = {
  setTargets: setGuidanceTargets,
  report: reportGuidanceStepStatus,
  onStep: listener => { addGuidanceStepListener(listener); return () => removeGuidanceStepListener(listener); },
  onEndStep: listener => {
    addEndGuidanceStepListener(listener);
    return () => removeEndGuidanceStepListener(listener);
  },
  createEngine: createCoachmarksEngine,
};

// A second, unreachable step makes the real one non-terminal, so coach marks shows Next on it only
// while its target is disabled; the controller catches the advance as the real step is left.
const ADVANCE_SENTINEL: EngineStep = { popover: { position: "center", description: "" } };

interface IActiveStep {
  stepId: string;
  targetSelector: string;
  // The element the step was drawn on, from onHighlightStarted.
  anchor: HTMLElement | undefined;
  engine: EngineHandle | null;
  shown: boolean;
  finished: boolean;
}

export class GuidanceController {
  private active: IActiveStep | null = null;
  // A step that arrived over Hazbot's chat bubble or a setting-change confirmation, shown when it closes.
  private waiting: IShowGuidanceStepMessage | null = null;
  // True when the waiting step met Hazbot's chat bubble: it then waits until Hazbot closes, whatever Hazbot shows.
  private waitingBehindHazbot = false;
  private disposers: Array<() => void> = [];

  constructor(private stores: GuidanceStores, private port: IGuidancePort) {}

  public start() {
    const targetsReaction: IReactionDisposer = reaction(
      () => buildGuidanceTargets(this.stores),
      targets => this.port.setTargets(targets),
      { equals: comparer.structural, fireImmediately: true }
    );
    // Hazbot opening replaces the step. A waiting step is released a task after Hazbot closes: Clear All closes
    // Hazbot before it resets the model, and a setup panel opened any sooner would hold the old settings.
    const hazbotReaction = reaction(
      () => this.stores.ui.showHazbotFeedback,
      open => {
        if (open) this.finish("dismissed", "replaced");
        else if (this.waiting) setTimeout(() => this.releaseWaiting());
      }
    );
    // A step that arrived while the student was deciding on a setting change shows once they have answered.
    const confirmationReaction = reaction(
      () => this.confirmationOpen(),
      open => { if (!open && this.waiting) setTimeout(() => this.releaseWaiting()); }
    );
    this.disposers.push(targetsReaction, hazbotReaction, confirmationReaction,
      this.port.onStep(step => this.showStep(step)),
      this.port.onEndStep(({ stepId }) => {
        if (this.waiting?.stepId === stepId) this.waiting = null;
        else if (this.active?.stepId === stepId) this.takeDown();
      }));
  }

  public dispose() {
    this.waiting = null;
    this.takeDown();
    this.disposers.forEach(d => d());
    this.disposers = [];
  }

  public showStep(step: IShowGuidanceStepMessage) {
    this.takeDown();                                   // an unended earlier step is treated as ended
    this.replaceWaiting();
    const { stepId, targetId } = step;
    if (!isOfferedTargetId(targetId, this.stores)) {
      this.port.report({ stepId, status: "cannotShow", reason: "unknownTarget" });
      return;
    }
    if (this.stores.ui.readOnly) {
      this.port.report({ stepId, status: "cannotShow", reason: "readOnly" });
      return;
    }
    // The panel refusals are checked when a confirmation closes: applying the change (a Restart) can clear them.
    if (this.confirmationOpen()) {
      this.hold(step);
      return;
    }
    const spec = guidanceTargetSpecs[targetId];
    const panelStep = spec.panelStep?.(this.stores);
    const refusal = panelStep !== undefined ? this.panelRefusal(panelStep) : null;
    if (refusal) {
      this.port.report({ stepId, status: "cannotShow", reason: refusal });
      return;
    }
    if (this.chatBubbleOpen()) {
      this.hold(step);
      return;
    }
    if (panelStep !== undefined) {
      const { ui } = this.stores;
      if (!ui.showTerrainUI || shownPanelStep(this.stores) !== panelStep) {
        ui.openTerrainPanel(panelStep);
        log("GuidancePanelOpened", { stepId, targetId, panel: terrainPanelStepNames[panelStep] });
      }
    }
    this.stores.ui.replaceHazbotCoachMark(stepId);
    this.draw(step, spec);
  }

  private hold(step: IShowGuidanceStepMessage) {
    this.waiting = step;
    this.waitingBehindHazbot = this.chatBubbleOpen();
    this.port.report({ stepId: step.stepId, status: "waiting" });
  }

  private chatBubbleOpen() {
    const { ui } = this.stores;
    return ui.showHazbotFeedback && ui.hazbotBubble === "chat";
  }

  private confirmationOpen() {
    const actions = getSettingActions();
    return !!actions?.confirmation || !!actions?.applying;
  }

  // Shows the waiting step, checked again as if it had just arrived. If what held it is up again by the time the
  // release runs (a confirmation, Hazbot for a step that met its chat bubble, or the chat bubble itself), the step
  // keeps waiting for the next close.
  private releaseWaiting() {
    const { ui } = this.stores;
    if (this.confirmationOpen()) return;
    if (ui.showHazbotFeedback && (this.waitingBehindHazbot || this.chatBubbleOpen())) {
      this.waitingBehindHazbot = true;
      return;
    }
    const step = this.waiting;
    this.waiting = null;
    if (step) this.showStep(step);
  }

  // A newer step takes the waiting one's place; the host still counts the older one as pending. It was never
  // drawn, and the host reads "dismissed" as shown.
  private replaceWaiting() {
    const step = this.waiting;
    this.waiting = null;
    if (step) this.port.report({ stepId: step.stepId, status: "cannotShow", reason: "replaced" });
  }

  private panelRefusal(panelStep: TerrainPanelStepValue): "busy" | "locked" | "zonesCountPending" | null {
    const { simulation, ui } = this.stores;
    if (simulation.runInProgress) return "busy";
    if (!simulation.setupEnabled) return "locked";
    // Moving on would skip the panel's Next, which applies the picked count, so the student's choice would be lost.
    if (ui.terrainZonesCountPending && panelStep > shownPanelStep(this.stores)) return "zonesCountPending";
    return null;
  }

  private draw(step: IShowGuidanceStepMessage, { side = "top", clickCompletes }: ITargetSpec) {
    const { tour } = step;
    const isLast = !tour || tour.index >= tour.count - 1;
    const buttonText = isLast ? "Done" : "Next";
    const targetSelector = `[data-testid="${step.targetId}"]`;
    const active: IActiveStep = {
      stepId: step.stepId, targetSelector, anchor: undefined, engine: null, shown: false, finished: false
    };
    this.active = active;
    const real: EngineStep = {
      target: targetSelector,
      ...(step.advance === "targetAction" || clickCompletes ? { advanceOn: { event: "click" as const } } : {}),
      // Coach marks parses bold and line breaks only in the description; the guidance API lets an
      // interactive that cannot render bold show the text without its markers.
      popover: {
        side, align: "center", title: step.title?.replace(/\*\*/g, "").replace(/\n/g, " "), description: step.text
      },
    };
    active.engine = this.port.createEngine({
      actionGated: true,
      onTargetLost: "close",
      // The student may be typing in the host page when a step arrives; focusing the bubble would take the keyboard.
      initialFocus: "none",
      showAvatar: false,
      showProgress: !!tour && tour.count > 1,
      progressText: tour ? `Step ${tour.index + 1} of ${tour.count}` : undefined,
      arrow: HAZBOT_ARROW,
      popoverOffset: HAZBOT_TOUR_POPOVER_OFFSET,
      showButtons: ["next", "close"],
      nextBtnText: buttonText,
      doneBtnText: buttonText,
      onHighlightStarted: el => {
        if (active.shown || active.finished) return;
        active.shown = true;
        active.anchor = el;
        this.port.report({ stepId: active.stepId, status: "shown" });
      },
      // Fires on the advance (target click, Next or Done) and on every destroy; finish() is a no-op once
      // a final status or a take-down has marked the step finished.
      onDeselected: () => { if (this.active === active) this.finish("completed"); },
      // A lost anchor and the student's close or Escape share this callback. Check the drawn element,
      // not the selector: a panel step can replace it with a new element under the same testid.
      onCancelRequested: () => {
        if (this.active !== active) return;
        const targetGone = active.anchor
          ? !active.anchor.isConnected
          : !document.querySelector(active.targetSelector);
        this.finish("dismissed", targetGone ? "targetLost" : undefined);
      },
    });
    active.engine.drive(step.advance === "targetAction" ? [real, ADVANCE_SENTINEL] : [real]);
  }

  // Reports a final status for the active step and takes it down. A step closed before it was drawn is
  // "cannotShow": the host reads a "dismissed" with no "shown" as shown.
  private finish(end: "completed" | "dismissed", reason?: string) {
    const active = this.active;
    if (!active || active.finished) return;
    active.finished = true;
    const status = end === "dismissed" && !active.shown ? "cannotShow" : end;
    this.port.report({ stepId: active.stepId, status, ...(reason ? { reason } : {}) });
    this.takeDown();
  }

  // Takes the active step down without reporting anything. A setup panel opened for the step stays open: the
  // student may be mid-edit, and a tour moving between panel steps would otherwise close and reopen it.
  private takeDown() {
    const active = this.active;
    if (!active) return;
    active.finished = true;
    this.active = null;
    active.engine?.destroy();
  }
}
