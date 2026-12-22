import React, { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import Button from "@mui/material/Button";
import { useStores } from "../use-stores";
import { log } from "../log";
import { unlockQuestionsIfEarned } from "../interactive-state";
import { getAnalysisEngine, selectFeedback } from "../hazbot/wildfire";
import { buildTour } from "../hazbot/wildfire/build-tour";
import { tourData } from "../hazbot/wildfire/tour-data.generated";
import { TourContext } from "../hazbot/wildfire/tour-map";
import { dropSatisfiedLeadingSteps } from "../hazbot/wildfire/satisfied-steps";
import { parseFeedback, readCategories } from "../hazbot/wildfire/hazbot-feedback";
import {
  HAZBOT_ARROW, HAZBOT_BUBBLE_POPOVER_OFFSET, HAZBOT_TOUR_POPOVER_OFFSET
} from "../hazbot/wildfire/coach-mark-style";
import { hazbotChatMode } from "../hazbot/wildfire/hazbot-mode";
import { onAvatarGrown } from "./hazbot-avatar";
import { useHazbotChat } from "./use-hazbot-chat";
import { createCoachmarksEngine, EngineHandle, EngineStep } from "@concord-consortium/coachmarks";
import { SimulationModel } from "../models/simulation";
import HazbotBack from "../assets/bottom-bar/hazbot-back.svg";
import HazbotEyes from "../assets/bottom-bar/hazbot-eyes.svg";
import HazbotBlinks from "../assets/bottom-bar/hazbot-blinks.svg";

import "@concord-consortium/coachmarks/styles/hazbot";
import css from "./hazbot-button.scss";

// Distinct zones currently holding a spark, read at open time for the conditional
// spark tours (23/4, 33/4, 35/6). sparks are bare Vector2 positions, so map each to
// its cell's zoneIdx.
function countSparkZones(simulation: SimulationModel): number {
  const zones = new Set<number>();
  for (const s of simulation.sparks) {
    const cell = simulation.cells.length > 0 ? simulation.cellAt(s.x, s.y) : undefined;
    if (cell?.zoneIdx != null) zones.add(cell.zoneIdx);
  }
  return zones.size;
}

// The Hazbot Analysis button (bottom bar), a MobX `observer` child of BottomBar.
// Clicking it opens Hazbot's bubble: the rules feedback (the effect below) or, in chat
// mode, the tutor's reply (`useHazbotChat`), and logs the matched category. It reads
// the engine directly (getAnalysisEngine() + computeCategorySelectionForEngine())
// rather than the reactive useAnalysisEngine() hook, since the category is only
// needed at click/open time, not live while open.
export const HazbotButton = observer(function HazbotButton() {
  const { ui, simulation } = useStores();

  // The button is unavailable for the whole of a run, pauses included: Hazbot's feedback
  // is about what a run produced, and a paused run is still in progress.
  const runInProgress = simulation.runInProgress;

  // Random blink (AP-79): local presentation state, no store/engine coupling. A
  // recursive setTimeout cycle; the `blinkActive` ref stops a queued step from calling
  // setBlink once the cycle is over, whether that is an unmount or a run start.
  // Suspended for the duration of a run, restarting from the top of the loop
  // afterwards. setBlink(false) on the way in holds the eyes open rather than
  // freezing on whatever frame the run began in.
  const [blink, setBlink] = useState(false);
  const blinkActive = useRef(true);
  useEffect(() => {
    if (runInProgress) {
      setBlink(false);
      return;
    }
    blinkActive.current = true;
    let timeout: ReturnType<typeof setTimeout>;
    const loop = () => {
      if (!blinkActive.current) return;
      timeout = setTimeout(() => {
        if (!blinkActive.current) return;
        setBlink(true);                    // eyes closed
        timeout = setTimeout(() => {
          if (!blinkActive.current) return;
          setBlink(false);                 // eyes open, then a short pause before the next blink
          timeout = setTimeout(loop, 80);
        }, 180);
      }, 1000 + Math.random() * 2500);     // random idle before next blink
    };
    loop();
    return () => { blinkActive.current = false; clearTimeout(timeout); };
  }, [runInProgress]);

  // Ready/pulse predicate. The simulationStarted term keeps the pulse off in the
  // pre-run / terrain-setup state and auto-hides a stale arm after Restart/Clear All
  // (both clear simulationStarted without routing through start()). The
  // !showHazbotFeedback term suppresses the pulse while a bubble is open (intro,
  // tour or chat) — a run ending mid-coach-mark re-arms the pulse, which would
  // otherwise throb under the open panel; it resumes once the panel closes.
  const pulsing =
    ui.hazbotPulseArmed && simulation.simulationStarted && !runInProgress &&
    !ui.showHazbotFeedback;

  // Coach-mark feedback panel, a two-engine lifecycle. When the bubble opens
  // showing the rules:
  //  1. INTRO: open the matched category's `feedback` popover anchored to the robot
  //     face (avatarRef), with the robot-avatar badge SUPPRESSED (showAvatar:false) —
  //     the intro already points at the robot, so the badge would be redundant. The
  //     action button is the parsed trailing token (`[Show me]` / `[Okay]` / `[Hooray!]`).
  //  2. TOUR: for a COACHING category (the token is `[Show me]`, so `buildTour` returns
  //     a tour), activating that button destroys the intro engine and creates a GATED
  //     tour engine (actionGated + showProgress + the avatar badge) that drives the
  //     zipped walk-through. Non-coaching categories (`[Okay]`/`[Hooray!]`, no tour)
  //     keep today's behavior: the intro popover is the whole interaction.
  //
  // `cleanup`/`introCancelled`/`tourCancelled` distinguish the real user routes
  // (Show-me activation, terminal Done, ×/Escape) from a programmatic teardown
  // (effect cleanup / unmount), since onDestroyed fires for every destroy route —
  // without them the cleanup path would spuriously launch a tour or mis-log a
  // Completed/Dismissed event.
  const avatarRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rulesOpen = ui.showHazbotFeedback && ui.hazbotBubble === "rules";
  const chatOpen = ui.showHazbotFeedback && ui.hazbotBubble === "chat";
  useEffect(() => {
    // Four places clear `hazbotTourActive`, each owning a different moment: this closed
    // branch, the fresh-open reset just below, the tour's own onDestroyed, and the effect
    // cleanup. None is redundant, because the store outlives the component. The cleanup
    // is the one that runs first when an open panel is taken down from outside the
    // component (a run start, Clear All); this branch then holds the invariant on every
    // later render, which is what keeps `.noHazbot` off the render that reopens the
    // panel.
    if (!rulesOpen) { ui.hazbotTourActive = false; return; }
    if (!avatarRef.current) return;
    ui.hazbotTourActive = false; // fresh open starts in the intro (enlarged-robot) state
    ui.hazbotReplacedByStepId = undefined;
    const engine = getAnalysisEngine();
    const { used: matched } = readCategories(engine);
    const ruleSetId = engine?.ruleSet?.id ?? null;
    // Which rung of the category's feedback ladder this press shows. The level is READ
    // here (the string it names drives parseFeedback / buildTour / the tour's done label
    // below) but only COMMITTED when the popover actually opens: see onAvatarGrown below.
    const shownLevel = matched != null ? (ui.hazbotFeedbackLevels.get(matched) ?? 0) : 0;
    const selected = selectFeedback(engine?.ruleSet, matched, shownLevel);
    const feedback = selected?.feedback ?? "";
    if (!feedback) {
      // Nothing to show (no engine / no matched category / empty feedback). Clear
      // the flag so the button doesn't stay stuck in its "Large" coached state and
      // a later click can re-trigger the effect.
      ui.showHazbotFeedback = false;
      return;
    }
    const { body, label } = parseFeedback(feedback);
    // The level's own action token decides whether it re-offers the walk-through, so an
    // author can say "this level coaches again" by typing [Show me] into the cell.
    const offersTour = label.trim().toLowerCase() === "show me";
    const avatar = avatarRef.current;

    // Build the tour up front (read live sim state once). null → non-coaching category.
    const ctx: TourContext = { sparkZoneCount: countSparkZones(simulation) };
    const tour = (ruleSetId && matched != null) ? buildTour(ruleSetId, matched, ctx) : null;
    const tourDoneLabel = (tour && ruleSetId && matched != null)
      ? tourData[ruleSetId][matched].doneLabel
      : "Got it!";

    let phase: "intro" | "tour" | "done" = "intro";
    let intro: EngineHandle | null = null;
    let tourEngine: EngineHandle | null = null;
    let introCancelled = false;
    let tourCancelled = false;
    let cleanup = false;
    // 0-based index of the tour step on screen. Null until a tour is launched, which is
    // what makes it null on the intro in the run-start log below.
    let lastStepIndex: number | null = null;
    // Leading steps the skip dropped, in the same null-on-intro coordinate system as
    // lastStepIndex: authored index = lastStepIndex + skippedSteps.
    let skippedSteps: number | null = null;

    const openTour = (fullSteps: EngineStep[]) => {
      const steps = dropSatisfiedLeadingSteps(fullSteps, simulation);
      skippedSteps = fullSteps.length - steps.length;
      log("HazbotShowMeClicked", {
        ruleSetId, categoryId: matched, stepCount: steps.length, skippedSteps,
        feedbackLevel: selected?.level ?? null,
      });
      ui.hazbotTourActive = true;
      lastStepIndex = 0;
      tourEngine = createCoachmarksEngine({
        actionGated: true,                       // gated nav/keyboard/focus + wait-for-target
        onTargetLost: "close",                   // close the tour if a step's anchor unmounts (vs degrade-to-centered)
        showProgress: steps.length > 1,          // a collapsed one-step tour must not read "Step 1 of 1"
        progressText: "Step {{current}} of {{total}}",
        arrow: HAZBOT_ARROW,
        popoverOffset: HAZBOT_TOUR_POPOVER_OFFSET,
        showButtons: ["next", "close"],
        doneBtnText: tourDoneLabel,
        nextBtnText: "Continue",                 // only rendered when a gated step's anchor is dead
        onHighlightStarted: (_el, _step, { state }) => { lastStepIndex = state.activeIndex; },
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
        onDestroyed: () => {
          // Completed ONLY on a terminal Done click: not cancelled (×/Escape), not cleanup.
          if (!tourCancelled && !cleanup) {
            log("HazbotTourCompleted", {
              ruleSetId, categoryId: matched, lastStepIndex, skippedSteps,
              feedbackLevel: selected?.level ?? null,
            });
          }
          if (!cleanup) { phase = "done"; ui.showHazbotFeedback = false; ui.hazbotTourActive = false; }
        },
      });
      tourEngine.drive(steps);
    };

    const openIntro = () => {
      if (cleanup) return;
      intro = createCoachmarksEngine({
        showButtons: ["next", "close"],
        doneBtnText: label || undefined,         // "Show me" / "Okay" / "Hooray!"
        showOutlineRing: false,
        showAvatar: false,                       // intro already points at the robot button
        popoverOffset: HAZBOT_BUBBLE_POPOVER_OFFSET,
        arrow: HAZBOT_ARROW,
        onCancelRequested: () => { introCancelled = true; intro?.destroy(); },
        onDestroyed: () => {
          // Launch the tour ONLY on a real Show-me activation (not ×/Escape, not cleanup).
          if (phase === "intro" && !introCancelled && !cleanup && tour && offersTour) {
            phase = "tour";
            openTour(tour);
          } else if (!cleanup) {
            phase = "done";
            ui.showHazbotFeedback = false;
          }
        },
      });
      intro.highlight({
        element: avatar,
        ringElement: buttonRef.current ?? undefined, // ring target (inert; ring disabled)
        popover: { side: "top", align: "center", description: body },
      });
    };

    // Commit the level once the robot has grown, not at the top of the effect: the effect
    // body also runs for presses that never open a popover (teardown before the robot has
    // grown, or a category with no feedback), and a level spent on nothing shown is the
    // same defect a click-site counter has.
    const stopWaiting = onAvatarGrown(avatar, () => {
      if (matched != null && selected) {
        ui.hazbotFeedbackLevels.set(matched, selected.level);
        ui.hazbotLastFeedbackShown = { level: selected.level, source: selected.source };
        log("HazbotFeedbackShown", {
          ruleSetId, categoryId: matched, feedbackLevel: selected.level, source: selected.source,
        });
      }
      openIntro();
    });
    return () => {
      // Programmatic teardown: set `cleanup` BEFORE destroying so neither engine's
      // onDestroyed launches a tour or logs a Completed/Dismissed event.
      cleanup = true;
      // hazbotTourActive must be false whenever no tour is driving: it gates both
      // resetHazbotFeedback() and the `.noHazbot` class, and the store outlives this
      // component.
      ui.hazbotTourActive = false;
      // The `intro || tourEngine` term is not redundant with the run gate: this
      // cleanup is registered BEFORE the popover opens (onAvatarGrown defers it to the
      // avatar's transitionend, with a 400ms fallback), so a run started in that window
      // would otherwise log a coach mark that was never displayed.
      const replacedByStepId = ui.hazbotReplacedByStepId;
      if (intro || tourEngine) {
        const shown = {
          ruleSetId, categoryId: matched, phase: tourEngine ? "tour" : "intro",
          lastStepIndex, skippedSteps, feedbackLevel: selected?.level ?? null,
        };
        if (replacedByStepId) log("HazbotCoachMarkReplaced", { ...shown, stepId: replacedByStepId });
        else if (simulation.runInProgress) log("HazbotCoachMarkHiddenByRun", shown);
      }
      stopWaiting();
      intro?.destroy();
      tourEngine?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rulesOpen]);

  useHazbotChat(chatOpen, avatarRef, buttonRef);

  // Writing the flag rather than destroying the engines keeps this a no-op when nothing
  // is open, since MobX suppresses a same-value assignment: no reaction, no re-render and
  // no log. Lowering the flag is the whole teardown: it closes whichever bubble is open,
  // and the rules effect's cleanup destroys its engines and clears `hazbotTourActive`.
  useEffect(() => {
    if (!runInProgress) return;
    ui.showHazbotFeedback = false;
  }, [runInProgress, ui]);

  const handleClick = () => {
    ui.openHazbot(hazbotChatMode() ? "chat" : "rules");   // the effects above render the bubble off the flag
    // Acknowledge the run — stop pulsing until the next run completes.
    ui.hazbotPulseArmed = false;
    // Log the request with the matched category, consistent with the other bottom-bar
    // *ButtonClicked events. NOTE: log() routes EVERY event through engine.consume()
    // (log.ts), so HazbotButtonClicked must stay a deliberate no-op in translate.ts —
    // otherwise the click would mutate the matched category it just reported. We read
    // matchedCategory BEFORE log() so the payload reflects pre-click state.
    const engine = getAnalysisEngine();
    const { best, current, used } = readCategories(engine);
    // matchedCategory keeps meaning `best`, so the longitudinal series is unbroken;
    // categoryUsed is the category the student was actually shown.
    log("HazbotButtonClicked", { matchedCategory: best, categoryUsed: used, categoryCurrent: current });
    unlockQuestionsIfEarned(ui);
  };

  // Wrapper state classes: `ready` (pulse halo), `coached` (the enlarged robot, worn by
  // the intro and the chat bubble, which both anchor to the robot), `noHazbot` (the
  // Zeplin "No Hazbot Default" state, worn while the tour runs: the button fades to 35%
  // and the robot avatar is hidden, since the robot shows inside the coach mark
  // instead), `runDisabled` (faded button while a run is in progress). coached and
  // noHazbot are mutually exclusive (see the effect). `noHazbot` is conjoined with the
  // panel flag so the state cannot be reached while the panel is closed: it carries
  // pointer-events:none and no `disabled` attribute, so a stale hazbotTourActive would
  // leave the button unclickable.
  const wrapClassName = [
    css.hazbotButtonWrap,
    pulsing ? css.ready : "",
    (ui.showHazbotFeedback && !ui.hazbotTourActive) ? css.coached : "",
    (ui.showHazbotFeedback && ui.hazbotTourActive) ? css.noHazbot : "",
    runInProgress ? css.runDisabled : "",
  ].filter(Boolean).join(" ");

  return (
    // The `ready` class on the wrapper gates the pulse — a box-shadow halo on the
    // button, matching the behavior + width of the MODA "Update Code" button's
    // pulse-shadow (question-interactives/packages/agent-simulation).
    <div
      className={wrapClassName}
      data-testid="hazbot-button-wrap"
    >
      <Button
        ref={buttonRef}
        className={css.hazbotButton}
        data-testid="hazbot-button"
        onClick={handleClick}
        // Don't take focus on mouse press: when the coach mark closes the library
        // restores focus to whatever was focused on open, and a focused button
        // would show its focus-visible ring. preventDefault on mousedown blocks the
        // focus-on-click without blocking the click itself (onClick still fires) or
        // keyboard focus/activation.
        onMouseDown={(e) => e.preventDefault()}
        disableRipple={true}
        disableTouchRipple={true}
        disabled={runInProgress}
      >
        <span className={css.inner}>
          <span className={css.avatar} ref={avatarRef}>
            <HazbotBack data-testid="hazbot-back" />
            {blink
              ? <HazbotBlinks data-testid="hazbot-blinks" />
              : <HazbotEyes data-testid="hazbot-eyes" />}
          </span>
          <span className={css.label}>Hazbot<br />Analysis</span>
        </span>
      </Button>
    </div>
  );
});
