import { observable, makeObservable } from "mobx";
import { CHART_TAB_INITIAL_OPEN } from "../hazbot/wildfire/constants";
import { log } from "../log";
import type { ISavedRunState } from "./saved-state";
import { TerrainPanelStep, TerrainPanelStepValue } from "./terrain-panel-steps";

export enum Interaction {
  PlaceSpark = "PlaceSpark",
  DrawFireLine = "DrawFireLine",
  HoverOverDraggable = "HoverOverDraggable",
  Helitack = "Helitack"
}

export class UIModel {
  @observable public showChart = CHART_TAB_INITIAL_OPEN;
  // Vegetation Key. Pure view state, like showChart: it survives both Restart and
  // Clear All, neither of which touches it. Seeded from config.showVegetationKey
  // in stores.ts, so ?showVegetationKey=true opens a task with the key already on.
  @observable public showVegetationKey = false;
  @observable public showTerrainUI = false;
  // The setup panel's current step. TerrainPanel resets it to the first step whenever the panel closes.
  @observable public terrainPanelStep: TerrainPanelStepValue = TerrainPanelStep.Zones;
  // True while the student has picked a zone count that the zones step's Next has not applied yet. Applying it
  // resets the zones, so only the student's own Next may do it.
  @observable public terrainZonesCountPending = false;
  // True in report mode, where a saved run is only looked at.
  @observable public readOnly = false;
  // True once the student met the question-unlock rule, in this visit or a saved one. Never cleared.
  public questionsUnlocked = false;
  // True once runtime init declared question gating to the host; no unlock is sent before it.
  public questionGatingDeclared = false;
  // The state last sent to the host: set only when a run ended and was saved in this visit.
  public lastSavedState: ISavedRunState | undefined = undefined;
  @observable public maxSparks: number;

  @observable public interaction: Interaction | null = null;
  @observable public dragging = false;

  // True between the first and second click of a fire line placement. Both markers
  // exist from the first click on, so fireLineMarkers.length cannot tell a half-placed
  // line from a completed one.
  @observable public fireLinePlacementInProgress = false;

  // WM-6 Hazbot button. `showHazbotFeedback` is the contract the sibling WM-11
  // panel story reads (set true on button click); WM-6 does not render the panel.
  @observable public showHazbotFeedback = false;
  // True once a run has "completed" (manual Stop or natural burnout) and the
  // student has not yet clicked the Hazbot button. Drives the ready/pulse state
  // together with simulationStarted && !simulationRunning. Reset on the next
  // Start and on the click that opens feedback. A Fire Line pause does NOT set
  // it (mid-intervention), so the pulse stays off during a fire-line pause.
  @observable public hazbotPulseArmed = false;
  // Category id -> the highest feedback level shown for that category in this page
  // session. Nothing inside a run resets it: a category the student returns to resumes
  // where it left off rather than replaying level 1. Cleared wholesale by
  // resetHazbotFeedback().
  @observable public hazbotFeedbackLevels = new Map<number, number>();
  // The level and source last displayed, for the dev sidebar's readout only.
  @observable public hazbotLastFeedbackShown?: { level: number; source: string } = undefined;
  // True while a coach-mark tour is driving, as opposed to the intro popover. Lives here
  // rather than in the button because resetHazbotFeedback() has to read it.
  @observable public hazbotTourActive = false;
  // What Hazbot's open bubble shows: the tutor's reply (chat mode) or the rules feedback. Chosen when a
  // click opens Hazbot, and switched to rules when the tutor does not answer.
  @observable public hazbotBubble: "rules" | "chat" = "rules";

  // The guidance step that last closed Hazbot's coach mark, for the teardown's log; cleared when the rules next open.
  public hazbotReplacedByStepId: string | undefined = undefined;

  constructor() {
    makeObservable(this);
  }

  // The one way to change showChart: the Hazbot chartTabOpen temporal variable follows these events.
  public setShowChart(open: boolean) {
    if (open === this.showChart) return;
    this.showChart = open;
    log(open ? "ChartTabShown" : "ChartTabHidden");
  }

  // Opens the setup panel at a step, or moves it there if it is already open.
  public openTerrainPanel(step: TerrainPanelStepValue) {
    this.interaction = null;
    this.terrainPanelStep = step;
    this.showTerrainUI = true;
  }

  // Opens Hazbot showing `bubble`. Every opener names what the bubble shows, so an open never reuses the
  // value an earlier open left; a call while Hazbot is open changes nothing.
  public openHazbot(bubble: "rules" | "chat") {
    if (this.showHazbotFeedback) return;
    this.hazbotBubble = bubble;
    this.showHazbotFeedback = true;
  }

  // Closes Hazbot's coach mark for a guidance step; lowering showHazbotFeedback is the whole teardown, as for a
  // run start. Does nothing while Hazbot is closed. A field set here that no teardown reads is cleared by
  // Hazbot's next rules open.
  public replaceHazbotCoachMark(stepId: string) {
    if (!this.showHazbotFeedback) return;
    this.hazbotReplacedByStepId = stepId;
    this.showHazbotFeedback = false;
  }

  // Clear All and window.test.resetHazbotFeedbackLevels() both come through here.
  // Lowering showHazbotFeedback is load-bearing, not tidiness: it closes whichever bubble
  // is open, and the rules bubble's effect cleanup cancels an open deferred by the
  // avatar's scale-up. Without it a press made just before the reset lands its level
  // back into the map afterwards.
  //
  // A driving tour has to survive, though: the Clear All tours instruct this very click
  // as their first step, so tearing the tour down here leaves their second step
  // unreachable. A deferred open has no tour yet, so the two states cannot overlap.
  public resetHazbotFeedback() {
    if (!this.hazbotTourActive) this.showHazbotFeedback = false;
    this.hazbotFeedbackLevels.clear();
    this.hazbotLastFeedbackShown = undefined;
  }
}
