# Implementation Plan: Wildfire Guidance Targets for AI Highlights and Tours

**Jira**: https://concord-consortium.atlassian.net/browse/WM-73
**Requirements Spec**: [requirements.md](requirements.md)
**Status**: **In Development**

## Implementation Plan

The steps build on `master`, which has WM-72 (Hazbot chat mode) and the final `lara-interactive-api` `1.16.0` (R24, no step needed). "Before" code and line numbers are `master`'s. Install with `npm install --legacy-peer-deps`, because of `react-chartjs-2`'s React 17 peer range.

"LARA-235 R<n>" names a requirement of LARA-235's spec, removed when it merged; the contract is now lara's `interactive-host-guide.md`, section 7 (requirements.md, Background).

### Hold the setup panel's step in UIModel

**Summary**: R9 and its logging bullet. The panel's step moves from `TerrainPanel`'s local state into `UIModel`, so code outside the component can open the panel at a step and `reachedWind` follows every move, whoever made it. The store also learns when the student has picked a zone count and not applied it, which R10 refuses to move past. No behavior change for the student.

**Files affected**:
- `src/models/terrain-panel-steps.ts` (new): the step constants, names and first-step rule
- `src/models/ui.ts`: `terrainPanelStep` and `openTerrainPanel`
- `src/components/terrain-panel.tsx`: read and write the store's step; tell the store when a zone count is pending
- `src/components/terrain-panel.test.tsx`: tests

**Estimated diff size**: ~170 lines

```ts
// src/models/terrain-panel-steps.ts
import type { ISimulationConfig } from "../config";

export const TerrainPanelStep = { Zones: 0, Conditions: 1, Wind: 2 } as const;
export type TerrainPanelStepValue = typeof TerrainPanelStep[keyof typeof TerrainPanelStep];

// The names TerrainPanelClosed and GuidancePanelOpened log for each step.
export const terrainPanelStepNames = ["zones", "conditions", "wind"] as const;

// The zones step exists only when the author left the zone count to the student.
export const firstTerrainPanelStep = (config: Pick<ISimulationConfig, "zonesCount">): TerrainPanelStepValue =>
  config.zonesCount === undefined ? TerrainPanelStep.Zones : TerrainPanelStep.Conditions;

// The step the panel shows: a step before the first (the zones step when the author fixed the count) is the first.
export const shownTerrainPanelStep = (
  step: TerrainPanelStepValue, config: Pick<ISimulationConfig, "zonesCount">
): TerrainPanelStepValue => Math.max(step, firstTerrainPanelStep(config)) as TerrainPanelStepValue;
```

`UIModel` cannot know the config, so its step starts at zones and is read through `shownTerrainPanelStep` everywhere it is shown or compared (the panel, the target table, the controller). Without it, a panel mounted already open with `zonesCount` set renders a zones step that does not exist: assembling this step without the clamp failed 32 of the 37 existing terrain-panel tests, and with it all 37 pass.

`src/models/ui.ts`:

```ts
  @observable public showTerrainUI = false;
  // The setup panel's current step. TerrainPanel resets it to the first step whenever the panel closes.
  @observable public terrainPanelStep: TerrainPanelStepValue = TerrainPanelStep.Zones;
  // True while the student has picked a zone count that the zones step's Next has not applied yet. Applying it
  // resets the zones, so only the student's own Next may do it.
  @observable public terrainZonesCountPending = false;

  // Opens the setup panel at a step, or moves it there if it is already open.
  public openTerrainPanel(step: TerrainPanelStepValue) {
    this.interaction = null;
    this.terrainPanelStep = step;
    this.showTerrainUI = true;
  }
```

`openTerrainPanel` disarms a placement tool as `BottomBar.handleTerrain` does; `handleTerrain` keeps its own assignments and log (it opens at whatever step the panel was reset to, which is the first one).

`src/components/terrain-panel.tsx`:
- Replace `const [currentPanel, setCurrentPanel] = useState(firstPanel)` with `const currentPanel = shownTerrainPanelStep(ui.terrainPanelStep, config)`, and `firstPanel` with `firstTerrainPanelStep(config)`. `panelNames` and `WIND_PANEL` are replaced by `terrainPanelStepNames` and `TerrainPanelStep.Wind`.
- The close-reset effect sets `ui.terrainPanelStep = firstPanel` instead of `setCurrentPanel(firstPanel)`, and `ui` joins its dependency list.
- `showNextPanel` still applies the zone count on the zones step, then sets `ui.terrainPanelStep = (currentPanel + 1) as TerrainPanelStepValue` and logs `TerrainPanelNextButtonClicked`; `showPreviousPanel` does the same with `- 1`. Neither touches `maxPanelRef` any more.
- Two effects, after the close-reset effect:

```ts
  // The furthest step shown this visit, however the panel got there.
  useEffect(() => {
    if (ui.showTerrainUI) maxPanelRef.current = Math.max(maxPanelRef.current, currentPanel);
  }, [ui.showTerrainUI, currentPanel]);

  const zonesCountPending = ui.showTerrainUI && zonesCount !== zones.length;
  useLayoutEffect(() => { ui.terrainZonesCountPending = zonesCountPending; }, [ui, zonesCountPending]);
```

`zonesCountPending` is the condition `applyZonesCountChange` already tests, so that function tests nothing new.

Tests (each names what it catches):
- Opening with `ui.openTerrainPanel(TerrainPanelStep.Wind)` renders `terrain-wind` and no `terrain-next` (catches the component still reading local state).
- On the zones step, choosing the zone count the model does not have (the default model has 3 zones, so choose 2) sets `ui.terrainZonesCountPending`; choosing 3 again clears it; choosing 2 and pressing Next clears it and logs `ZonesCountChanged` once; choosing 2 and pressing Cancel clears it (each its own test; catches a flag never set, or left up after the count is applied or dropped).
- Opening with `zonesCount: 2` while `ui.terrainPanelStep` is still Zones renders the conditions step (catches reading the store's step without `shownTerrainPanelStep`).
- Opening at the wind step and pressing Cancel logs `TerrainPanelClosed` with `panel: "wind"` and `reachedWind: true` (catches `maxPanelRef` raised only by Next).
- Closing resets `ui.terrainPanelStep` to the first step: 0 without `zonesCount`, 1 with `zonesCount: 2` (catches the reset still writing local state).
- The existing terrain-panel tests pass unchanged.

---

### Share the bottom bar's labels and the Hazbot coach-mark geometry

**Summary**: R3 and R11 need the bottom bar's on-screen names and Hazbot's tour arrow and offset in a second place. The labels move to a module of their own and the tour offset joins Hazbot's shared coach-mark style, so the guidance targets and steps derive them instead of copying.

**Files affected**:
- `src/components/bottom-bar-labels.ts` (new)
- `src/components/bottom-bar.tsx`: use the labels
- `src/hazbot/wildfire/coach-mark-style.ts` (holds `HAZBOT_ARROW` and `HAZBOT_BUBBLE_POPOVER_OFFSET`): add `HAZBOT_TOUR_POPOVER_OFFSET`
- `src/components/hazbot-button.tsx`: the tour imports it

**Estimated diff size**: ~45 lines

```ts
// src/components/bottom-bar-labels.ts
// The bottom bar's on-screen control names, also declared as guidance target labels.
export const bottomBarLabels = {
  clearAll: "Clear All",
  setup: "Setup",
  spark: "Spark",
  restart: "Restart",
  start: "Start",
  pause: "Pause",
  fireline: "Fireline",
  helitack: "Helitack",
} as const;
```

`bottom-bar.tsx` replaces the eight literals (`:165`, `:174`, `:188`, `:201`, `:213`, `:214`, `:229`, `:239`) with these. `coach-mark-style.ts` gets `HAZBOT_TOUR_POPOVER_OFFSET = 27` beside `HAZBOT_BUBBLE_POPOVER_OFFSET = 25`, with the comment that explains it moved from the tour's `popoverOffset: 27` (`hazbot-button.tsx:181-184`). Existing bottom-bar and Hazbot tests pass unchanged; no new test (the move is checked by the type checker and those tests).

---

### Declare Wildfire's guidance targets

**Summary**: R3 to R5 and the panel-step rule of R9: one table, keyed by `AnchorTestId`, giving each target's label, visibility and (for the three panel targets) the panel step that holds it. The controller builds the declared list and decides where to open the panel from this table only.

**Files affected**:
- `src/guidance/targets.ts` (new)
- `src/guidance/targets.test.tsx` (new)

**Estimated diff size**: ~170 lines

```ts
// src/guidance/targets.ts
import type { IGuidanceTarget } from "@concord-consortium/lara-interactive-api";
import { ANCHOR_TESTIDS, AnchorTestId } from "../hazbot/wildfire/anchor-testids";
import { bottomBarLabels } from "../components/bottom-bar-labels";
import {
  firstTerrainPanelStep, shownTerrainPanelStep, TerrainPanelStep, TerrainPanelStepValue
} from "../models/terrain-panel-steps";
import type { IStores } from "../models/stores";

// Guidance reads only these two stores.
export type GuidanceStores = Pick<IStores, "simulation" | "ui">;

export interface ITargetSpec {
  label: (stores: GuidanceStores) => string;
  visible: (stores: GuidanceStores) => boolean;
  // For a target inside the setup panel: the step to open or move the panel to for a step on it.
  panelStep?: (stores: GuidanceStores) => TerrainPanelStepValue;
  // Popover placement; defaults to top. The panel is tall and centered, so its bubble sits to its right.
  side?: "top" | "right";
  // A click on the target completes its step whatever the step's advance: using this control removes it.
  clickCompletes?: true;
}

const always = () => true;
// The step the open panel shows, through the same clamp the panel uses.
export const shownPanelStep = ({ ui, simulation }: GuidanceStores) => shownTerrainPanelStep(ui.terrainPanelStep, simulation.config);
const panelOpenAt = (...steps: TerrainPanelStepValue[]) => (stores: GuidanceStores) =>
  stores.ui.showTerrainUI && steps.includes(shownPanelStep(stores));
const fixed = (text: string) => () => text;

// Typed by AnchorTestId, so adding an anchor without a target entry does not compile.
export const guidanceTargetSpecs: Record<AnchorTestId, ITargetSpec> = {
  "restart-button": { label: fixed(bottomBarLabels.restart), visible: always },
  "clear-all-button": { label: fixed(bottomBarLabels.clearAll), visible: always },
  "terrain-button": { label: fixed(bottomBarLabels.setup), visible: always },
  "spark-button": { label: fixed(bottomBarLabels.spark), visible: always },
  "start-button": {
    label: ({ simulation }) => simulation.simulationRunning ? bottomBarLabels.pause : bottomBarLabels.start,
    visible: always,
  },
  "fireline-button": { label: fixed(bottomBarLabels.fireline), visible: always },
  "helitack-button": { label: fixed(bottomBarLabels.helitack), visible: always },
  "terrain-panel-container": {
    label: fixed("Setup panel"),
    visible: ({ ui }) => ui.showTerrainUI,
    panelStep: stores =>
      stores.ui.showTerrainUI ? shownPanelStep(stores) : firstTerrainPanelStep(stores.simulation.config),
    side: "right",
  },
  "terrain-next": {
    label: fixed("Next"),
    visible: panelOpenAt(TerrainPanelStep.Zones, TerrainPanelStep.Conditions),
    panelStep: stores => {
      if (!stores.ui.showTerrainUI) return firstTerrainPanelStep(stores.simulation.config);
      const shown = shownPanelStep(stores);
      return shown === TerrainPanelStep.Wind ? TerrainPanelStep.Conditions : shown;
    },
    clickCompletes: true,
  },
  "terrain-wind": {
    label: fixed("Wind"),
    visible: panelOpenAt(TerrainPanelStep.Wind),
    panelStep: () => TerrainPanelStep.Wind,
  },
};

export const isGuidanceTargetId = (id: string): id is AnchorTestId =>
  (ANCHOR_TESTIDS as readonly string[]).includes(id);

export const buildGuidanceTargets = (stores: GuidanceStores): IGuidanceTarget[] =>
  ANCHOR_TESTIDS.map(id => ({
    id, label: guidanceTargetSpecs[id].label(stores), visible: guidanceTargetSpecs[id].visible(stores)
  }));
```

`terrain-next`'s `panelStep` opens a closed panel at its first step (zones or conditions both hold Next) and moves an open panel off the wind step to conditions.

Tests (each names what it catches):
- `buildGuidanceTargets` returns ten entries in `ANCHOR_TESTIDS` order, with ids equal to `ANCHOR_TESTIDS` (catches a dropped or reordered target; asserts the length before any per-entry check).
- Rendering `BottomBar` and reading each bottom-bar target's button text equals that target's label, Start included before a run and Pause while `simulationRunning` (catches a label that drifted from the button).
- With the panel closed: the seven bottom-bar targets visible, the three panel targets not (catches panel targets reported visible).
- With `zonesCount: 2`, the panel open and `ui.terrainPanelStep` still Zones: `terrain-next` visible and `panelStep` for `terrain-panel-container` is conditions (catches the table reading the raw store step).
- With the panel open at each step: `terrain-panel-container` visible at all three, `terrain-next` at zones and conditions only, `terrain-wind` at wind only (catches the visibility table being swapped between steps; each step a separate case so one wrong row fails alone).
- `panelStep` for `terrain-next` with the panel open at wind is conditions, and with it closed is the first step for both `zonesCount` cases (catches opening at wind, where Next is absent).
- `isGuidanceTargetId("fire-intensity-scale")` is false (catches accepting any testid).

---

### Let guidance close Hazbot's coach mark and log it

**Summary**: R16's first bullet and R19. A guidance step closes Hazbot's coach mark through the same flag a run start uses, naming itself so the rules bubble's teardown logs `HazbotCoachMarkReplaced` instead of nothing, and a tour anchor lost to the step's panel move is not logged as the student's dismissal.

**Files affected**:
- `src/models/ui.ts`: `hazbotReplacedByStepId` and `replaceHazbotCoachMark(stepId)`
- `src/components/hazbot-button.tsx`: the teardown's log and the fresh-open reset; the tour's dismissal log skipped during a replace
- `src/components/hazbot-button.test.tsx`: tests

**Estimated diff size**: ~105 lines

`src/models/ui.ts`:

```ts
  // Set while a guidance step is closing Hazbot's coach mark, so the coach mark's teardown can log why.
  public hazbotReplacedByStepId: string | undefined = undefined;

  // Closes Hazbot's coach mark for a guidance step. Lowering showHazbotFeedback is the whole teardown,
  // as for a run start; the flag write is a no-op when nothing is open.
  public replaceHazbotCoachMark(stepId: string) {
    if (!this.showHazbotFeedback) return;
    this.hazbotReplacedByStepId = stepId;
    this.showHazbotFeedback = false;
  }
```

`hazbot-button.tsx`, in the effect's cleanup, replacing the run-start block at `:265-274`:

```ts
      const replacedByStepId = ui.hazbotReplacedByStepId;
      if (intro || tourEngine) {
        const shown = {
          ruleSetId, categoryId: matched, phase: tourEngine ? "tour" : "intro",
          lastStepIndex, skippedSteps, feedbackLevel: selected?.level ?? null,
        };
        if (replacedByStepId) log("HazbotCoachMarkReplaced", { ...shown, stepId: replacedByStepId });
        else if (simulation.runInProgress) log("HazbotCoachMarkHiddenByRun", shown);
      }
```

The existing comment above the block (why `intro || tourEngine` is needed) stays. The run-start effect (`:288-291`) is unchanged.

In the same effect, beside the fresh-open reset of `ui.hazbotTourActive` (`:123`):

```ts
    ui.hazbotReplacedByStepId = undefined;
```

This is the one place the field is cleared. Every rules bubble opens through it, so a value left by an earlier replace, including one that ran before this effect did or during the deferred open, never reaches a later teardown.

The tour's `onCancelRequested` (`:189-196`) logs `HazbotTourDismissed` only when no replace is pending:

```ts
        onCancelRequested: () => {
          tourCancelled = true;
          // A guidance step that moves the setup panel can remove this tour's anchor before the effect
          // cleanup runs; that cleanup logs the replace, so this is not the student's close.
          if (!ui.hazbotReplacedByStepId) {
            log("HazbotTourDismissed", {
              ruleSetId, categoryId: matched, lastStepIndex, skippedSteps,
              feedbackLevel: selected?.level ?? null,
            });
          }
          tourEngine?.destroy();
        },
```

WM-72's chat bubble (`useHazbotChat`) needs no change: a step that arrives over it waits until Hazbot closes (R16), so `replaceHazbotCoachMark` never runs while it is open.

Hazbot's tours anchor to `terrain-next` (`tour-map.tsx:79-81`), and a `terrain-wind` step moves the panel off the step that holds it. When that render outlasts React's scheduler slice, the tour's target watcher (a `MutationObserver`) fires before the passive cleanup (Verification).

Tests (each names what it catches):
- With the tour driving, `ui.replaceHazbotCoachMark("s1")` destroys the tour engine and logs `HazbotCoachMarkReplaced` with `phase: "tour"`, `stepId: "s1"` and the tour's `lastStepIndex`, and no `HazbotTourDismissed` or `HazbotTourCompleted` (catches logging nothing, or the cleanup misreading the teardown as the student's).
- The same on the intro logs `phase: "intro"`, `lastStepIndex: null`.
- Replacing inside the 400 ms deferred-open window logs nothing, and a later run start that hides a newly opened coach mark logs `HazbotCoachMarkHiddenByRun`, not `Replaced` (catches dropping the fresh-open reset).
- Opening the rules and calling `ui.replaceHazbotCoachMark("s1")` before the rules effect runs, then opening Hazbot again and closing the intro as the student does, logs no `HazbotCoachMarkReplaced` (catches dropping the fresh-open reset).
- `replaceHazbotCoachMark` with `showHazbotFeedback` false (no Hazbot coach mark open) leaves `hazbotReplacedByStepId` undefined (catches setting the field when there is no teardown to clear it).
- With the tour driving, `ui.replaceHazbotCoachMark("s1")` and then the tour engine's `onCancelRequested`, called before the cleanup is flushed, log `HazbotCoachMarkReplaced` and no `HazbotTourDismissed` (catches a panel move's lost anchor logged as the student's close).
- The existing `HazbotCoachMarkHiddenByRun` tests pass unchanged.

---

### Add the guidance controller

**Summary**: R6 to R8 and R10 to R16 (second to fourth bullets), R18, R22. One class that declares the targets, takes steps, opens the panel, draws each step in its own coach-marks engine, reports statuses, holds a step behind Hazbot's chat bubble and yields to Hazbot. It depends on Wildfire's stores and an injected port for the interactive API and the engine factory, never on AI or on a rule set.

**Files affected**:
- `src/guidance/guidance-controller.ts` (new)
- `src/components/hazbot-button.scss`: the description rule's comment
- `src/guidance/guidance-controller.test.tsx` (new)

**Estimated diff size**: ~460 lines (about 210 code, 250 tests)

```ts
// src/guidance/guidance-controller.ts
import { comparer, IReactionDisposer, reaction } from "mobx";
import {
  addEndGuidanceStepListener, addGuidanceStepListener, IEndGuidanceStepMessage, IGuidanceStepStatusMessage,
  IGuidanceTarget, IShowGuidanceStepMessage, removeEndGuidanceStepListener, removeGuidanceStepListener,
  reportGuidanceStepStatus, setGuidanceTargets
} from "@concord-consortium/lara-interactive-api";
import { createCoachmarksEngine, CreateCoachmarksEngineArgs, EngineHandle, EngineStep } from "@concord-consortium/coachmarks";
import { terrainPanelStepNames, TerrainPanelStepValue } from "../models/terrain-panel-steps";
import { HAZBOT_ARROW, HAZBOT_TOUR_POPOVER_OFFSET } from "../hazbot/wildfire/coach-mark-style";
import { log } from "../log";
import {
  buildGuidanceTargets, GuidanceStores, guidanceTargetSpecs, isGuidanceTargetId, ITargetSpec, shownPanelStep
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
  onEndStep: listener => { addEndGuidanceStepListener(listener); return () => removeEndGuidanceStepListener(listener); },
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
  // A step that arrived over Hazbot's chat bubble, shown when Hazbot closes.
  private waiting: IShowGuidanceStepMessage | null = null;
  private disposers: Array<() => void> = [];

  constructor(private stores: GuidanceStores, private port: IGuidancePort) {}

  public start() {
    const targetsReaction: IReactionDisposer = reaction(
      () => buildGuidanceTargets(this.stores),
      targets => this.port.setTargets(targets),
      { equals: comparer.structural, fireImmediately: true }
    );
    // Hazbot opening takes the guidance step down: the newer coach mark replaces the older.
    // A step that arrived over the chat bubble shows once Hazbot closes, so the student reads Hazbot's
    // answer first, the rules feedback included when the tutor fails. The release is a task of its own:
    // Clear All closes Hazbot before it resets the model, and the closed setup panel copies the model's
    // settings when React next renders it, so a panel opened any sooner would hold the old settings.
    const hazbotReaction = reaction(
      () => this.stores.ui.showHazbotFeedback,
      open => {
        if (open) this.finish("dismissed", "replaced");
        else if (this.waiting) setTimeout(() => this.releaseWaiting());
      }
    );
    this.disposers.push(targetsReaction, hazbotReaction,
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
    if (!isGuidanceTargetId(targetId)) {
      this.port.report({ stepId, status: "cannotShow", reason: "unknownTarget" });
      return;
    }
    if (this.stores.ui.readOnly) {
      this.port.report({ stepId, status: "cannotShow", reason: "readOnly" });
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
      this.waiting = step;
      this.port.report({ stepId, status: "waiting" });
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

  private chatBubbleOpen() {
    const { ui } = this.stores;
    return ui.showHazbotFeedback && ui.hazbotBubble === "chat";
  }

  // Shows the waiting step, checked again as if it had just arrived. If Hazbot has opened again since the
  // release was scheduled, the step keeps waiting for the next close.
  private releaseWaiting() {
    if (this.stores.ui.showHazbotFeedback) return;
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
    // Moving on would apply the count and reset the student's zones.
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
      popover: { side, align: "center", title: step.title?.replace(/\*\*/g, "").replace(/\n/g, " "), description: step.text },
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
        const targetGone = active.anchor ? !active.anchor.isConnected : !document.querySelector(active.targetSelector);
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

  // Takes the active step down without reporting anything.
  private takeDown() {
    const active = this.active;
    if (!active) return;
    active.finished = true;
    this.active = null;
    active.engine?.destroy();
  }
}
```

Line breaks (R11) need nothing here: the global rule on `.coachmarks-popover-description` in `hazbot-button.scss:141-146` already sets `white-space: pre-line`, with a `40vh` cap and scrolling for long text. Its comment names only tutor replies; make it "Tutor replies and guidance steps use \n for line breaks, and a long one scrolls inside the bubble."

Notes on the shape:
- `finish("completed")` from `onDeselected` runs only while `this.active === active`; `takeDown` clears `this.active` before calling `destroy()`, so the destroy's own `onDeselected` reports nothing. That ordering is what keeps a host end, a replace or a new step from being reported as `completed`.
- A `dismissed` from `onCancelRequested` marks the step finished before `takeDown` destroys it, so its `onDeselected` is ignored.
- Hazbot's reaction calls `finish`, which is a no-op when no step is up.
- R13's single-final-status rule holds because a refused step never becomes `active`, and `finish` reports once per active step.
- `takeDown` leaves an opened setup panel open (requirements.md, R15).
- A waiting step has no engine and is not `active`: Hazbot's reaction and `takeDown` never see it, and `showStep` runs in full when it is released, so the refusals and the panel move happen then. `releaseWaiting` clears the field before calling `showStep`, so a released step does not report itself replaced. A step that is ended, replaced or disposed of between the close and the release leaves `waiting` empty or holding the newer step, so the timer needs no canceling. Hazbot is closed when a step is released, so the released step neither waits again nor replaces anything.

Tests that lower `showHazbotFeedback` while a step waits run the release's timer (`jest.useFakeTimers()`, `jest.runAllTimers()`) before asserting. They use a fake port (recording `setTargets` and `report`, capturing the two listeners) and a fake engine factory that records its args and exposes the callbacks, as `hazbot-button.test.tsx` does with its mocked `createCoachmarksEngine`. Each names what it catches:
- `start()` sends the ten targets once; opening the panel sends a second list with `terrain-panel-container` visible; then moving the open panel from zones to conditions, which reruns the reaction and leaves the list unchanged, sends nothing (catches re-sending on every reaction, or never re-sending).
- An unknown `targetId` reports exactly `[{stepId, status: "cannotShow", reason: "unknownTarget"}]` and creates no engine.
- A panel step with `ui.readOnly`, with a run in progress (started, not ended), and after a run ended each report `cannotShow` with `readOnly`, `busy` and `locked`, and leave `showTerrainUI` false (catches the reasons out of order, or the panel opened before refusing; each case its own test).
- A bottom-bar step (`spark-button`) with `ui.readOnly` reports exactly `[{stepId, status: "cannotShow", reason: "readOnly"}]` and creates no engine (catches the read-only refusal applied only to panel targets, R8).
- A `terrain-wind` step with the panel closed calls `openTerrainPanel(Wind)`, logs `GuidancePanelOpened {stepId, targetId: "terrain-wind", panel: "wind"}` and drives one step targeting `[data-testid="terrain-wind"]`; the same step with the panel already at wind logs nothing (catches logging a move that did not happen).
- A bottom-bar step with a run in progress is drawn (catches applying the panel refusal to every target).
- `advance: "button"` drives one step; `"targetAction"` drives two with `advanceOn` on the first (catches the sentinel on the wrong mode).
- An `advance: "button"` step creates its engine with `initialFocus: "none"` (catches a highlight taking the keyboard from a student typing in the host page).
- `advance: "button"` on `terrain-next` drives one step with `advanceOn` set, and on `terrain-wind` one step without it (catches the exception missing, or applied to every panel target). With the real coach marks and `TerrainPanel` rendered, pressing the panel's Next under a `terrain-next` step reports exactly `[shown, completed]`, and pressing the bubble's button instead reports the same (catches `targetLost` ending the tour, or a second final status; each its own test).
- `tour {index: 1, count: 3}` sets `showProgress`, `progressText: "Step 2 of 3"` and button text Next; `{index: 2, count: 3}` gives Done; `{index: 0, count: 1}` and no `tour` each give no progress and Done (catches off-by-one in the position, or progress on a one-step tour).
- `title: "Use the **Wind**"`, `text: "Set the **wind**"` reach the engine as title `Use the Wind` and the text unchanged (catches literal asterisks in the title, or bold stripped from the text); `title: "Wind\nspeed"` reaches it as `Wind speed`.
- `onHighlightStarted` twice reports `shown` once.
- Setting `ui.showHazbotFeedback = true` after `showStep` and before `onHighlightStarted` reports exactly `[{stepId, status: "cannotShow", reason: "replaced"}]`, and a late `onHighlightStarted` then reports nothing (catches a `shown` sent after the final status, or an undrawn step reported `dismissed`, which the host counts as shown, R13).
- With the panel open at zones and `ui.terrainZonesCountPending` true, a `terrain-wind` step reports exactly `cannotShow` `zonesCountPending`, leaves the panel at zones and logs no `GuidancePanelOpened`; a `terrain-next` step in the same state is drawn (catches applying the student's unconfirmed count, or refusing a step that moves nothing; each its own test).
- `onDeselected` after `shown` reports `completed` once; a later `onDeselected` (the destroy) reports nothing more (catches a second final status).
- `onCancelRequested` with the anchor passed to `onHighlightStarted` still in the document reports `dismissed` with no reason; with it removed reports `dismissed` with `reason: "targetLost"`; with it removed and a new element carrying the same `data-testid` added reports `targetLost` too (catches checking the selector, which finds the replacement; each its own test).
- `endGuidanceStep` for the active step destroys the engine and reports nothing; for another `stepId` does nothing (catches the destroy's `onDeselected` being reported as `completed`).
- A second `showGuidanceStep` destroys the first engine without a status for the first step (same catch, for replacement).
- Setting `ui.showHazbotFeedback = true` after `shown` reports `dismissed` with `reason: "replaced"` and destroys the engine; with no step up reports nothing.
- `showStep` with Hazbot's coach mark open on the rules (`hazbotBubble: "rules"`) calls `replaceHazbotCoachMark` with the step's id before creating the engine and reports no `waiting` (catches drawing over Hazbot, or holding a step behind a rules bubble).
- With Hazbot open on the chat bubble, a `spark-button` step reports exactly `[{stepId, status: "waiting"}]`, creates no engine and leaves `showHazbotFeedback` true (catches replacing the chat bubble, or deferring without telling the host, whose timeout would end the step).
- The same with a `terrain-wind` step leaves `showTerrainUI` false and logs no `GuidancePanelOpened` (catches opening the panel under the bubble).
- Lowering `showHazbotFeedback` then creates the engine, and `onHighlightStarted` makes the reports `[waiting, shown]` (catches never releasing the step).
- With `BottomBar` and `TerrainPanel` rendered, saved settings that differ from the defaults and a `terrain-wind` step waiting, clicking Clear All opens the panel at wind, and OK! leaves the model at its default zones and wind (catches releasing the step before the reset reaches the panel). Click with the element's own `click()`, real timers and `IS_REACT_ACT_ENVIRONMENT` off: inside `act`, a microtask release passes too, though it fails outside it.
- Lowering `showHazbotFeedback` and calling `openHazbot("chat")` before the timer runs creates no engine and adds no report; lowering it again then shows the step (catches drawing over a reopened Hazbot, or a second `waiting`).
- Setting `hazbotBubble` to `"rules"` with the flag still up (a failed turn) creates no engine, reports nothing more and leaves `showHazbotFeedback` true; lowering the flag then creates the engine (catches the step replacing the fallback feedback before the student reads it).
- `endGuidanceStep` for the waiting step, then closing the bubble, creates no engine and reports nothing more (catches showing a step the host ended).
- A second step while the first waits reports `[waiting s1, cannotShow s1 replaced, waiting s2]`, and closing the bubble draws only `s2` (catches two steps queued, or the older dropped without a final status).
- After a run has ended, a panel step with the chat bubble open reports `cannotShow` `locked` and no `waiting` (catches deferring a step that would be refused).
- A waiting `terrain-wind` step released after a run has started reports `[waiting, cannotShow busy]` and opens no panel (catches skipping the checks on release).
- Closing the bubble while a step waits, then `dispose()`, then running the timers creates no engine and reports nothing more (catches `dispose()` leaving the step for a release already scheduled).
- With a feedback level recorded for a category, `hazbotPulseArmed` true and `questionsUnlocked` false, a guidance step shown over Hazbot's open coach mark and then completed leaves all three as they were (catches a replace that resets or advances Hazbot's ladder, R17).
- `dispose()` removes both listeners (the fake port's unsubscribe functions are called) and stops target updates.

---

### Start guidance at init with one supportedFeatures message

**Summary**: R1, R2. `initInteractiveState` declares every supported feature in one `setSupportedFeatures` call and starts the controller when the host offers guidance.

**Files affected**:
- `src/interactive-state.ts`: `guidance` added to the one features object, in runtime and report mode; controller start
- `src/interactive-state.test.tsx`: tests; the lara mock gains the guidance helpers

**Estimated diff size**: ~105 lines

`src/interactive-state.ts`:

```ts
type InitMessage = IRuntimeInitInteractive<unknown> | IReportInitInteractive<unknown>;

// Every feature Wildfire supports, in one message: the host reads each supportedFeatures message whole,
// so a second message without a flag would withdraw it. Without the Hazbot button nothing can unlock, so
// the host must not be told Wildfire gates; the tutor is asked for context only in Hazbot's chat mode.
const supportedFeatures = (ui: UIModel, { mode, hostFeatures }: InitMessage): ISupportedFeatures => {
  const hazbot = mode === "runtime" && hazbotAvailable(getAnalysisEngine(), ui.readOnly);
  const aiConversation = hazbot && hazbotChatMode() && !!hostFeatures?.aiConversation;
  return {
    ...(hazbot ? { questionGating: true } : {}),
    ...(aiConversation ? { aiConversation: true } : {}),
    ...(hostFeatures?.guidance ? { guidance: true } : {}),
  };
};

const declareFeatures = (stores: IStores, initMessage: InitMessage) => {
  const features = supportedFeatures(stores.ui, initMessage);
  if (Object.keys(features).length > 0) setSupportedFeatures(features);
  if (features.guidance) new GuidanceController(stores, hostGuidancePort).start();
  return features;
};
```

`supportedFeatures` replaces `runtimeFeatures`, keeping its comment and its two flags. In `initInteractiveState`:
- The runtime branch's two lines that build and send the features become `const features = declareFeatures(stores, initMessage);`. The run tracker before them, and the question-gating restore and `setAiContextHandler` after them, stay.
- The report branch calls `declareFeatures(stores, initMessage)` after `ui.readOnly = true` and the reset of anything started before init, and before the early return for a missing saved state, so `ui.readOnly` is set before the controller can take a step and a report with no saved run still declares.

Tests (each names what it catches):
- Runtime, Hazbot available, `hostFeatures.guidance` present: `setSupportedFeatures` called once with `{questionGating: true, guidance: true}` (catches two messages, the second withdrawing the first's flag).
- Runtime in chat mode with both host features: called once with `{questionGating: true, aiConversation: true, guidance: true}`, and `setAiContextHandler` is still called (catches guidance displacing chat mode's flag).
- Runtime without `hostFeatures.guidance`: called once with `{questionGating: true}` and `setGuidanceTargets` never called (catches declaring to a host that offers no guidance).
- Runtime, no Hazbot, guidance offered: `{guidance: true}` only, and `questionGatingDeclared` stays false.
- Report mode with guidance and no saved state: `{guidance: true}` only, with a rule set loaded too, and `ui.readOnly` already true when `setGuidanceTargets` is first called (catches starting the controller before the read-only switch, declaring after the early return, or declaring question gating in a report).
- Outside an iframe and in authoring mode: no `setSupportedFeatures`, no targets.
- The existing question-gating tests pass with their `setSupportedFeatures` expectations unchanged in content.

---

### Document the events, pin them as no-ops, and update CLAUDE.md

**Summary**: R21, R23.

**Files affected**:
- `LOGGED-EVENTS.md`: `GuidancePanelOpened` under Terrain & Settings, `HazbotCoachMarkReplaced` under Hazbot
- `src/hazbot/wildfire/translate.test.ts`: the two events map to no-op
- `CLAUDE.md`: the panel step in `UIModel`
- `docs/hazbot-chat-mode.md`: "Declaring support" lists `guidance`, in report mode too; "With other stories" describes WM-73's wait as built, in the present tense

**Estimated diff size**: ~50 lines

`LOGGED-EVENTS.md` rows:
- `GuidancePanelOpened` | `{ stepId, targetId, panel: "zones" | "conditions" | "wind" }` | A guidance step (from the tutor or a tour the host runs) opened the setup panel, or moved an open one, so its target is on screen. Not the student's action: the Setup button's `TerrainPanelButtonClicked` is not logged for it. `stepId` joins it to the host's step-status log. The `TerrainPanelClosed` that ends the visit counts the steps it showed (`reachedWind`), however it reached them. Deliberate engine no-op.
- `HazbotCoachMarkReplaced` | the `HazbotCoachMarkHiddenByRun` fields plus `stepId` | A guidance step arrived while a Hazbot coach mark was on screen and replaced it. Fires only when a coach mark was actually open. Read `lastStepIndex` as for `HazbotCoachMarkHiddenByRun`. Deliberate engine no-op.

The version notes under the Hazbot table name the events that carry `ruleSetId`, `categoryId` and `feedbackLevel` and say that the three chat events post-date each boundary; `HazbotCoachMarkReplaced` joins those lists.

`translate.test.ts` adds an `it.each` beside the chat events': `translate` of each of `GuidancePanelOpened` and `HazbotCoachMarkReplaced` returns `{kind: "no-op"}` (catches someone giving either a `case` that triggers a reading). `CLAUDE.md` gets one line under the Restart/Clear All notes that the setup panel's step is `ui.terrainPanelStep`.

## Verification

- **The whole plan assembled, every edit included** (throwaway copy of `master` with `1.16.0`, deleted): no type errors in `src/` beyond the two in `line-chart.tsx`, `eslint` clean, and the existing component, Hazbot and `interactive-state` tests passed. With the real coach marks, `BottomBar` and `TerrainPanel` in jsdom: a wind step opened the panel and reported `shown`, and Cancel reported `targetLost`; `targetAction` hid Done on an enabled target and showed Next on a disabled one; a picked zone count refused a wind step, still drew a Next step, and cleared once Next applied it.
- **Releasing a waiting step on Clear All** (same copy): with the release run inside the reaction, or in a microtask, the panel opened with the old zones and wind, and OK! wrote them back over the reset; with `setTimeout` the model kept its defaults.
- **Assembled again on the merged `master` with `lara-interactive-api` `1.16.0`** (throwaway copy, deleted; the terrain-panel, bottom-bar and `hazbot-button.tsx` edits left out): `terrain-panel-steps.ts`, `bottom-bar-labels.ts`, `targets.ts`, `guidance-controller.ts`, the `UIModel` additions and the `interactive-state.ts` change type-check against the package's real types (only the two `line-chart.tsx` errors already on `master`), `eslint` is clean on them, and the existing `interactive-state`, `hazbot-button` and `use-hazbot-chat` tests pass. Throwaway tests passed for one `{guidance: true}` message and ten targets in both modes (read-only already set in a report), and for a step waiting behind the real chat bubble (requirements.md, Verification). The guidance types are the same in `1.16.0` as in the pre-release the plan was first written against.
- **The setup panel step and the undrawn-step rule** (throwaway copy of `master` with the plan's `terrain-panel.tsx` edits and the current controller, deleted): type-check and `eslint` clean as above; the 37 existing terrain-panel tests passed; throwaway tests passed for a pending zone count refusing a wind step but not a Next step, Next and Cancel each clearing it, and `cannotShow` for an undrawn or replaced waiting step against `dismissed` for a drawn one.

- **The plan's code assembled** (stage 7, throwaway, deleted): `terrain-panel-steps.ts`, the `UIModel` fields, the `TerrainPanel` changes, `targets.ts`, `guidance-controller.ts` as then written (with a scoped scss since replaced by the global rule), with the interactive API's guidance surface stubbed by a local module. `tsc` showed no errors in `src/` beyond the two `line-chart.tsx` errors already on `master`; `eslint` was clean on every new or changed file; the 37 existing terrain-panel tests passed (after the clamp fix below); throwaway jest tests passed for the controller (targets sent once and re-sent only on a visibility change, refusal order, a host end's destroy not reported as `completed`, Hazbot opening reported as `replaced`, `targetLost` against a close) and for the panel (opening at wind logs `reachedWind: true`). The whole jest suite passed with the assembled code in place.

- **The coach-marks callbacks the controller relies on** (throwaway against the dev server, the module exposed on `window`, removed afterwards): a one-step drive's Done fires `onDeselected` then `onDestroyed`; a programmatic `destroy()` fires `onDeselected` too, which is why `takeDown` clears `this.active` first; `title` renders as the popover title, `**bold**` as `<strong>`, a literal `progressText` as given, and `\n` reaches the DOM unrendered (hence the `pre-line` rule). The sentinel and lost-target checks are in requirements' Verification.
- **Newlines in what Hazbot displays** (throwaway jest scans, deleted): 160 rule-set strings contain an embedded newline, but all are authoring columns (`visualFeedback`, `arrowText`) or the trailing button token; after `parseFeedback`, none of the 116 feedback bodies or the 10 category-100 repeats contains one, and none of the 86 generated tour steps does. A global `pre-line` therefore changes nothing Hazbot shows.
- **A lost Hazbot anchor against the effect cleanup** (throwaway jest, React 18 `createRoot`, deleted): one MobX tick that swaps a panel's `terrain-next` for `terrain-wind` and lowers a flag another component's effect depends on ran that effect's cleanup first when the render was quick, and fired the `MutationObserver` for the lost anchor first when the render took 12 ms. Coach marks' target watcher is such an observer (`use-target-watcher.ts`).
- **Releasing a waiting step** (throwaway jest, a MobX class with WM-72's `showHazbotFeedback`, `hazbotBubble` and `openHazbot`, deleted): with `enforceActions: "never"`, as Wildfire configures MobX, a reaction fires synchronously when the flag is lowered, so the controller hears of the close at once. A failed turn's `hazbotBubble = "rules"` leaves the flag up and so releases nothing.
- **Title markup** (throwaway jest, coach marks rendered in jsdom, deleted): a title `Use **Wind**` rendered with its asterisks, while the description rendered `<strong>`.

## Open Questions

### RESOLVED: Judgment call: one coach-marks engine per step, not one per tour
**Context**: The host sends a tour one step at a time and can cancel between steps.
**Options considered**:
- A) A new engine per `showGuidanceStep`, progress from `tour`
- B) One engine per `tourId`, driving each new step into it

**Decision**: A. Coach marks cannot start a drive at an arbitrary index or append a step, and the host may interleave other interactives' steps; a per-step engine maps one-to-one onto the message and its statuses. The literal `progressText` gives the same "Step N of M" Hazbot's tours show (verified).

### RESOLVED: Judgment call: only the student's Next applies the zone count
**Context**: Guidance moves the panel's step from outside the component, and leaving the zones step applies a picked zone count.
**Options considered**:
- A) One layout effect on the step, applying the count on any move past zones
- B) Lift the panel's edit state (zones, count, wind) into the store too
- C) Keep the apply in Next, and refuse a guidance move past a pending count

**Decision**: C, following Doug's decision that a step never changes settings (requirements.md, Open Questions). It needs one flag in the store. B is a far larger change with its own save and cancel semantics.

### RESOLVED: Judgment call: one global line-break rule, shared with WM-72
**Context**: R11 needs `\n` shown as a line break, and coach marks has no per-engine class.
**Options considered**:
- A) A global `pre-line` on the coach-mark description, the rule WM-72 already adds
- B) A body class while a guidance step is up, with the rule scoped under it

**Decision**: A (revised in review round 1). B was chosen first on the belief that Hazbot shows newline-bearing strings; the scan that suggested it counted the authoring columns (`visualFeedback`, `arrowText`), which are never displayed. Nothing Hazbot displays contains a newline, so A changes nothing for Hazbot and leaves one rule, not two.

### RESOLVED: Low confidence: a guidance step and Hazbot's closing coach mark may share a frame
**Context**: `replaceHazbotCoachMark` lowers the flag; Hazbot's engines are destroyed in the effect cleanup on the next React commit, while the guidance engine is created at once. R16 says the two are never on screen together.
**Options considered**:
- A) Accept: the guidance popover renders only after positioning, after Hazbot's teardown
- B) Wait for Hazbot's teardown (for example a reaction on a store flag the cleanup clears) before drawing

**Decision**: A, verified. Throwaway against the dev server (`hazbotRules=23`, intro popover open): lowering `showHazbotFeedback` and creating and driving a guidance engine in the same tick, with a `MutationObserver` and a `requestAnimationFrame` sampler counting `.coachmarks-popover` elements, never saw more than one; Hazbot's popover was gone before the guidance popover mounted.

## Self-Review

Roles: commit reviewer, test writer, senior engineer, operator. The plan's code was assembled and run (Verification) before any finding was written; each was fixed in place.

### Senior Engineer

#### RESOLVED: The store's panel step started on a step that may not exist
`UIModel.terrainPanelStep` starts at zones, but with `config.zonesCount` set the panel has no zones step, and `UIModel` cannot see the config. Today the local `useState(firstPanel)` hides this; reading the store directly, a panel mounted already open rendered the zones step and 32 of the 37 existing terrain-panel tests failed. `shownTerrainPanelStep` now clamps to the first step wherever the step is shown or compared, and all 37 pass.

### Test writer

#### RESOLVED: "Two Next clicks log `ZonesCountChanged` once" could not fail
After the first apply the local count equals `zones.length`, so a second apply logs nothing: the test stays green even if both Next and the layout effect apply. Replaced with a test that pins the clamp. Separately, the plan's zone-count test chose 3 zones, which the default model already has, so it changed nothing; it now chooses 2 (found when the throwaway version of it failed for that reason).

## Self-Review: After the Decisions in requirements.md

Roles: as in requirements.md's second self-review. The whole plan was assembled and run (Verification).

### React/MobX Specialist

#### RESOLVED: Releasing a waiting step inside the reaction reopened the panel with stale settings
MobX runs the reaction inside `resetHazbotFeedback()`, before `handleClearAll` calls `simulation.reload()`. `TerrainPanel` copies the model's settings only while it is closed (`terrain-panel.tsx:52-63`), so a panel opened in that tick never copied the reset ones, and OK! undid Clear All. The release is now a `setTimeout`, with a check that Hazbot has not reopened; a microtask still ran before React's render.

### QA Engineer

#### RESOLVED: Two test files that render components were named `.ts`
The targets test renders `BottomBar`, and the controller test now does too, so both are `.tsx`.

#### RESOLVED: Verification still described a guidance move applying the zone count
That was the earlier design; a guidance move past a pending count is refused (requirements.md, R10). The stale claim is removed.

## Self-Review: Multi-Role, Third Pass

Roles: as in requirements.md's third pass. The plan's code was assembled again on `master` with `lara-interactive-api` `1.16.0`: `tsc` shows only the two `line-chart.tsx` errors already on `master`, and the full existing jest suite passes.

### React/MobX Specialist

#### RESOLVED: `hazbotReplacedByStepId` could outlive the replace that set it
A step that arrived after the bubble switched to `"rules"` but before the rules effect ran set the field with no cleanup to clear it, so the student's next close of Hazbot was logged as `HazbotCoachMarkReplaced` (forced in a throwaway test; the real window is a few milliseconds). The rules effect now clears it on a fresh open, which removed the false log in the same test, and a Hazbot test covers it.

## Self-Review: Multi-Role, Fourth Pass

Roles: student in the Activity Player, coach-marks and browser specialist, React/MobX specialist, test writer, host author, scope guard. The whole plan was assembled as now written on `master` with `lara-interactive-api` `1.16.0`: `tsc` shows only the two `line-chart.tsx` errors already on `master`, the existing jest suite passes, and so do throwaway versions of the tests this plan describes. The build was also driven in Chromium inside a cross-origin host page. The scope guard found no requirement that lacks a source in the Jira, the host guide or a recorded decision, and requirements.md has no new issues.

### Student in the Activity Player

#### RESOLVED: A highlight took the keyboard away from a student typing in the chat
Coach marks focuses the bubble of a terminal step that shows Done, which is every `advance: "button"` step, and focusing inside Wildfire's iframe takes focus from the Activity Player's chat box. In Chromium, with a text box in a host page on another origin, a sentence being typed was cut off when the highlight arrived. The controller now passes `initialFocus: "none"`; in the same test the whole sentence arrived and the step still reported `shown`.

### Test Writer

#### RESOLVED: Three of the plan's tests passed with the code they guard removed, and one case had no test
Each was run against the mutation it should catch. The unchanged-targets test now moves the open panel between steps, since adding a spark never ran the reaction; the `dispose()` test now disposes after the release is scheduled; and a tour with a `count` of 1 has a case. The deferred-open test could not fail because `hazbotReplacedByStepId` was cleared twice, so the cleanup no longer clears it and the fresh-open reset is the only place that does.

### React/MobX Specialist

#### RESOLVED: The close-reset effect gained a lint warning
The effect now writes `ui.terrainPanelStep`, so `react-hooks/exhaustive-deps` reported a missing `ui` dependency in a file with no warnings on `master`. The step now adds `ui` to the list; `eslint` is then clean and the terrain-panel tests pass.

## Cross-Reference

Requirements against steps:

| Requirement | Step |
|---|---|
| R1, R2 (declared only with `hostFeatures.guidance`; one `supportedFeatures`) | Start guidance at init |
| R3 to R5 (ten targets, labels, visibility, re-sent on change) | Share the labels; Declare the targets; controller's targets reaction |
| R6 to R8, R10 (taking a step, unknown target, bottom bar, refusals) | Add the guidance controller |
| R9, R10's `zonesCountPending` (panel brought into view, log fields) | Hold the panel's step in UIModel; Declare the targets (`panelStep`); controller |
| R11 to R15 (drawing, advancing, statuses including `waiting`, dismissed, host end) | Add the guidance controller |
| R16 (Hazbot and guidance never overlap; a step that arrives over the chat bubble waits until Hazbot closes) | Let guidance close Hazbot's coach mark; controller's Hazbot reaction |
| R17 (Hazbot otherwise unchanged) | Add the guidance controller (its Hazbot-state test) |
| R18, R19 (new events) | Controller; Let guidance close Hazbot's coach mark |
| R20 (statuses left to the host) | Controller (logs no status) |
| R21, R23 (docs, no-ops) | Document the events |
| R22 (controller independent of AI and Hazbot) | Add the guidance controller |
| R24 (package) | None; `master` already pins it |

Steps beyond the requirements: none. Two gaps were found and resolved without needing a decision:
- **R17 had no test.** Only Hazbot's click handler and popover opening write the ladder, the pulse and the unlock (`hazbot-button.tsx:245`, `:296`; `interactive-state.ts:109-114`), and a replace only lowers `showHazbotFeedback`, so R17 holds by construction; the controller now has a test that pins it.
- **Requirements' Technical Notes omitted three modules the plan adds** (`bottom-bar-labels.ts`, `coach-mark-style.ts`, `terrain-panel-steps.ts` with its clamp), and R3 said the labels were kept in agreement by a test where the plan derives them. Requirements now list the modules, and R3 says the labels are derived from the bottom bar's own strings and checked against the rendered buttons, following the one-source-of-truth rule.

Rerun after review round 1 changed the specs: every requirement still maps to the step above (R11's line breaks come from the global rule in `hazbot-button.scss`), no step lacks a requirement, and no step depends on a later one.

## Review Round 1: Downstream Consumer (AP-157, WM-72, WM-74)

Read as AP-157 (the host running tours across AP and interactives), WM-72 (Hazbot chat mode) and WM-74 (setting changes), which share Wildfire's coach-marks engine and setup panel.

Consistent: AP-157 learns guidance support and the targets from Wildfire's own messages and needs no Wildfire knowledge; Wildfire's statuses are the ones LARA-235's runner advances and ends on; a step that reaches neither `shown` nor `waiting` is taken down because LARA-235's manager posts `endGuidanceStep` on its 5-second timeout (LARA-235 implementation spec, "Add the guidance host manager"), so a step still waiting on a panel target cannot surface later; a step held behind the chat bubble reports `waiting`, which stops that timeout (see "WM-72 Updates and the `waiting` Status").

#### RESOLVED: The scoped line-break class duplicated WM-72's rule for a problem that does not exist
WM-72 adds a global `white-space: pre-line` to the coach-mark description. This plan scoped its own copy under a body class because Hazbot was thought to show newline-bearing strings; it does not (Verification). The plan now uses one global rule, added only if WM-72 has not added it.

#### RESOLVED: R16 depends on WM-72's chat bubble opening through `ui.showHazbotFeedback`
The controller yields to Hazbot when `showHazbotFeedback` turns true and closes Hazbot by lowering it. WM-72's Jira draws the chat reply with a second `highlight()` on the intro engine, which that flag opens, but asks for chat mode in its own hook; if that hook opened the bubble another way, a tutor step and a chat reply could share the screen. Requirements' Technical Notes now state the dependency for WM-72.

#### RESOLVED: WM-74's refusals while the setup panel is open also cover a panel opened by a tutor step
WM-74 refuses setup actions while the panel is open (its panel would overwrite them). A tour step on a panel target leaves the panel open (R15), so a tutor action that follows it is refused until the student closes the panel. WM-74's confirmation is its own modal dialog, so it never ends a guidance step; a step that arrives while it is open waits until it closes, a condition WM-74 adds to `chatBubbleOpen`'s check and the release when it lands (decided with Doug). Requirements' Technical Notes say so for WM-74.

## Review Rounds 2 and 3: API Flexibility, Decision Fidelity

Nothing new; round 4 (fresh-eyes code truth) was not run, since round 2 found nothing.

- **Flexibility:** the controller takes any caller's step through the API as written; Wildfire declares its targets from its own UI and the host needs no list. Fireline and Helitack always render (only `disabled` changes, `bottom-bar.tsx`), every button target carries its testid on the real `<button>` (`icon-button.tsx:22-24`), and coach marks watches `disabled` and `aria-disabled` on the target itself, so R12's Next appears and goes away as the target's state changes. The click advance listens on the target, ahead of React's root handler, so a click on Next counts as `completed` before the panel re-renders and removes the target.
- **Fidelity:** R1 to R24 agree with WM-73's Jira (no click-gating on disabled controls, one coach mark at a time with Hazbot's, the panel step lifted), `design.md` section 20, and LARA-235's R10 to R14 (re-sending on a label change as well as a visibility change is allowed, since each list is a full replacement).

## Review Round 4: Multi-Role (post-squash)

Roles: senior engineer, commit reviewer, test writer, scope guard (story plus LARA-235's Message Shapes), operator. Each finding was checked against the code first. The scope guard found no requirement or step beyond the story, the contract and the recorded decisions; the operator found nothing.

### Senior Engineer

#### RESOLVED: `targetLost` was misread as the student's close when a panel step replaced its anchor
The zones and conditions steps render separate `terrain-next` buttons, so pressing Next swaps the element (throwaway jest: old one disconnected, the selector finds the new one), and the selector check reported a plain `dismissed`. The controller now keeps the element `onHighlightStarted` passes and checks `isConnected`; a test covers the replacement.

### Test Writer

#### RESOLVED: "With the panel closed" in the Hazbot replace test named the wrong panel
The test means no Hazbot coach mark open, not the setup panel; it now says `showHazbotFeedback` false.

### Scope Guard

#### RESOLVED: R3 said Start reads Pause for the whole run
The button reads Pause only while `simulation.simulationRunning` (`bottom-bar.tsx:212-214`) and Start when paused, while the requirements define "a run that is going" as paused included. R3 in requirements.md now says Pause while running and not paused, matching the plan's label.

## Review Round 5: Multi-Role (second pass)

Roles: coach-marks integration, MobX/React specialist, new engineer implementing from the plan, release and packaging, education researcher, scope guard (story plus LARA-235's Message Shapes). Each finding was checked against the code and, where noted, a throwaway test (Verification). Round 4's fixes (`isConnected`, `GuidanceStores`, the replace test's wording, R3's Pause label) are consistent across requirements, the plan's code and its tests. Release and packaging, the new engineer and the scope guard found nothing further.

### Coach-Marks Integration

#### RESOLVED: A step title's bold showed as literal asterisks
Coach marks parses bold only in the description (`renderMarkdown` on the description, the title rendered raw), so a title with `**bold**` broke LARA-235 R14. The controller now drops the markers from the title, as R14 allows; R11 says so and a controller test covers it.

### Education Researcher

#### RESOLVED: A panel move could log Hazbot's replaced tour as the student's dismissal
A `terrain-wind` step moving the panel off a Hazbot tour step anchored to `terrain-next` can fire the tour's target watcher before the effect cleanup, logging `HazbotTourDismissed` (documented as the student's close) beside `HazbotCoachMarkReplaced`. The tour's `onCancelRequested` now skips that log while a replace is pending; R19 and a Hazbot test cover it.

## Cross-Spec Review Against LARA-235's Spec

#### RESOLVED: A step closed before it is drawn
`finish` does not require `shown`, so Hazbot opening or a close while a panel target is awaited ends an undrawn step. It is reported `cannotShow` (R13); a controller test pins it.

#### RESOLVED: Read-only refused only panel targets
R8 drew bottom-bar steps in a report, against the decision that read-only reports cannot show steps. `showStep` now refuses every target with `readOnly` after the unknown-target check, `panelRefusal` keeps `busy` and `locked`, and a bottom-bar test covers it.

#### RESOLVED: A `\n` in a title
LARA-235 R14 allows `\n` in `title`, and coach marks shows the title raw; the controller turns it into a space, as it drops `**`. R11 and the title test say so.

## WM-72 Updates and the `waiting` Status

Changes from WM-72's spec work, approved by Doug; `docs/hazbot-chat-mode.md` describes what was built.

#### RESOLVED: `coach-mark-style.ts` exists before this story
WM-72's refactor creates it with `HAZBOT_ARROW` and `HAZBOT_BUBBLE_POPOVER_OFFSET`; the labels step now adds only `HAZBOT_TOUR_POPOVER_OFFSET`.

#### RESOLVED: No replaced log in the chat bubble's teardown
WM-72's stage 8 had `useHazbotChat`'s cleanup read and clear `hazbotReplacedByStepId` and log `phase: "chat"`. Once a step that arrives over the chat bubble waits until Hazbot closes (below), no guidance step ever replaces the chat bubble, so that code could never run; it is left out and R19 lists only `intro` and `tour`.

#### RESOLVED: A step that arrives over the chat bubble waits
A tutor reply with a highlight arrives as `aiReply` plus a guidance step (LARA-235 R20); replacing the chat bubble would abandon the turn (WM-72 R8), so the student would never read the reply. The step now waits and shows when Hazbot closes; rules bubbles are still replaced (R16). LARA-235's host would time the waiting step out after `stepTimeoutMs` (5 s), so Wildfire reports the non-final `waiting` as soon as it defers, which stops the timeout until `shown`, `cannotShow`, `dismissed` or the host's own `endGuidanceStep`; a host end drops the step (R15). Checked against LARA-235's spec (R12: `waiting` at most once and only before `shown`, then `shown` when drawn, or `cannotShow` or `dismissed` if never drawn; R23, R24, R31: the timer stops and the step stays pending until a later status or the host's `endGuidanceStep`; R24: the host drops a second `waiting`, or one sent after `shown` or after the step has settled; R33: a waiting step neither advances nor fails a tour). A released step never reports `waiting` again: it is released only once Hazbot is closed, and `showStep` checks that first.

#### RESOLVED: Judgment call: a second step while one waits
**Options considered**: A) newer replaces older, the older reported with reason `replaced`; B) queue both and show them in order; C) keep the older and refuse the newer.
**Decision**: A, Doug's suggestion and the same rule as R16. B would show a step the host has moved past, and C would leave the host's newest step unanswered. LARA-235's host ends a step before sending the next, so with it the older step is already dropped and nothing is reported; the `cannotShow` (R13) covers a host that does not, whose step would otherwise stay pending with its timeout stopped.

#### RESOLVED: Judgment call: a failed turn keeps the step waiting
**Options considered**: A) release the step when the chat bubble switches to the rules feedback, replacing it; B) keep it waiting until Hazbot closes.
**Decision**: B (Doug). The student pressed Hazbot and gets an answer, the fallback feedback included, before a highlight takes the screen, which is the reason the step waits at all. A step that arrives after the switch replaces the rules feedback as any rules bubble is replaced.
