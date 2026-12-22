# Wildfire Guidance Targets for AI Highlights and Tours

**Jira**: https://concord-consortium.atlassian.net/browse/WM-73
**Repo**: https://github.com/concord-consortium/wildfire-model
**Implementation Spec**: [implementation.md](implementation.md)
**Status**: **In Development**

## Overview

Wildfire takes part in the interactive API's guidance messages: it tells the Activity Player which of its controls can be pointed at, draws the steps the Activity Player sends with the coach marks it already uses for Hazbot, and opens the setup panel at the right step when a step points inside it. Any highlight or tour works this way, whether it comes from the tutor, an authored tour or a later caller, and none of it needs an AI conversation.

## Project Owner Overview

The tutor in the Activity Player (ForeverLearning for Wildfire's sequences) can say "use the wind control" but cannot show the student where it is. With this story it can: the Activity Player asks Wildfire to highlight a control or walk through several, and Wildfire draws those steps in the same speech-bubble style as Hazbot's own tours, opening the setup panel first when the control is inside it. When a step cannot be shown (setup is locked after a run, a run is going, the page is a report, or opening the control would reset the student's zones), Wildfire says so instead of pointing at nothing, and a tour never gets stuck waiting for a click on a control that is grayed out.

The tutor and Hazbot never talk over each other: the newer replaces the older, except that a tutor step waits while Hazbot's chat bubble or a setting-change confirmation is open (the confirmation, and the wait behind it, arrive with WM-74). The work is generic: the Activity Player needs no knowledge of Wildfire's controls, the same steps serve authored onboarding tours with no AI at all, and Wildfire behaves exactly as today when the Activity Player offers no guidance.

## Background

The guidance API is the contract this story implements: lara's `lara-typescript/src/interactive-api-host/interactive-host-guide.md`, section 7 "Guidance and AI messages" (called the host guide below), with the field shapes in `lara-typescript/src/interactive-api-shared/types.ts`. Where the Jira text and the guide differ, the guide wins. LARA-235's own spec was removed when the work merged; an "LARA-235 R<n>" below names its requirement, and each one cited was checked against the merged guide and managers. How the Activity Player uses the API is its `docs/interactives-and-the-tutor.md` and `docs/chat-firestore-contract.md`. The design is `streams/ai-server/design.md` section 20 in the out-of-band global namespace. The decided scope is WM-73's Jira story, linked above.

What the contract asks of an interactive (host guide, section 7):

- Declare `supportedFeatures.guidance: true` and send `guidanceTargets`: the full list of `{id, label, visible}` after `initInteractive` arrives, and again whenever a target's visibility changes (R10).
- Answer each `showGuidanceStep` (`stepId`, `targetId`, optional `title`, `text`, optional `tour {tourId, index, count}`, `advance: "button" | "targetAction"`) by bringing the target into view if it can, drawing the step and reporting `guidanceStepStatus` `shown`; or reporting `cannotShow` with a reason (`unknownTarget`, `notVisible`, `locked`, `busy`, `readOnly`, or interactive-specific text) (R11).
- Report `completed` when the step's advance condition is met and `dismissed` when it closes without completing, with `reason` (for example `replaced`) when the interactive closed it itself. For a `targetAction` step whose target cannot be used right now, draw a Next control instead of waiting on the target. A step gets `shown` at most once, first, and at most one of `completed`, `dismissed` and `cannotShow` (R12). An interactive that accepts a step to draw later reports the non-final `waiting` at most once and only before `shown`, then `shown` when it draws the step, or `cannotShow` or `dismissed` if it never does (R12).
- On `endGuidanceStep`, take the step down and report nothing (R13).
- Step `title` and `text` are plain text with `**bold**` as the only markup and `\n` for line breaks (R14).
- The client helpers are `setGuidanceTargets`, `addGuidanceStepListener` / `removeGuidanceStepListener`, `addEndGuidanceStepListener` / `removeEndGuidanceStepListener` and `reportGuidanceStepStatus` in `lara-interactive-api` `1.16.0`, which Wildfire already pins. The host-side outcomes (`timeout`, `gone`, `unsupported`, `ended`, `sendFailed`; the timeout is the manager's `stepTimeoutMs`, 5 s, for a step with no `shown` or `cannotShow`, which the non-final status `waiting` stops: the step then stays pending with no time limit until a later status or the host's own `endGuidanceStep` (R23, R24, R31), and the host drops a second `waiting`, or one sent after `shown` or after the step has settled (R24)) and the tour runner (one tour at a time, advancing on `completed`, ending on `dismissed`, `cannotShow` or a lost step, while a waiting step neither advances nor fails the tour, R33) are the host's.

What the Activity Player and the tutor's backend do with it today (AP-157 and REPORT-216, both merged):

- **Every step is `advance: "button"`.** A ForeverLearning `highlight` or `focus` becomes one step whose `text` is the directive's label, with no `title` and no `tour`; a tour step's `text` is its caption, and its `learner_next` becomes `button`. No current caller sends `targetAction` or `title`; Wildfire supports them because the API has them.
- **A step's status becomes a delivery receipt.** `shown` is `rendered`; `cannotShow` and a timeout are `unavailable`; a step the host ended, or lost to a reload, before it was shown is `stale`. `completed` or `dismissed` with no `shown` before it counts as shown, so it is also `rendered`. `dismissed` on a tour step ends the tour with one `dismissed` receipt. `waiting` writes nothing: the receipt stays open until a later status.
- **Order.** The reply is reported `rendered` first, then each highlight or tour step is reserved, rechecked and shown, one at a time. For a reply to Hazbot's own press, that first `rendered` comes from Hazbot's `aiReplyStatus`, so a highlight the reply carries always arrives while the chat bubble is open, and waits (R16).
- **The recheck** just before a step is posted looks at the page visit, the interactive's reload epoch, its guidance support and whether the target is still declared. It does not look at `visible`.
- **Which targets the tutor hears about.** The Activity Player writes each declared `{id, label, visible}` to the turn; the backend sends ForeverLearning only the ids that ForeverLearning's catalog also lists for the page. Labels and `visible` are not sent, since its `capabilities` holds ids only.

How Wildfire works today (`master`):

- **Anchors.** `src/hazbot/wildfire/anchor-testids.ts` lists the ten `data-testid`s Hazbot's tours may anchor to. The seven bottom-bar controls (`restart-button`, `clear-all-button`, `terrain-button`, `spark-button`, `start-button`, `fireline-button`, `helitack-button`) always render and only toggle `disabled` (`src/components/bottom-bar.tsx:157-245`); their on-screen labels are Restart, Clear All, Setup, Spark, Start (Pause while running), Fireline and Helitack. The three setup-panel ids render only while the panel is open: `terrain-panel-container` on every step, `terrain-next` on the zones and conditions steps (`terrain-panel.tsx:268`, `:331`), and `terrain-wind` on the wind step (`:344`).
- **The setup panel's step is local React state.** `currentPanel` is `useState` in `src/components/terrain-panel.tsx:39`, reset to `firstPanel` when the panel closes (`:52-63`); `firstPanel` is 0 (zones) when `config.zonesCount` is undefined and 1 (conditions) otherwise (`:38`). Leaving the zones step through Next applies a changed zone count, resetting the zones to config defaults (`showNextPanel` `:136-146`, `applyZonesCountChange` `:206-216`). Nothing outside the component can open the panel at a step. The panel opens only through the Setup button (`bottom-bar.tsx:395-401`, which also disarms a placement tool and logs `TerrainPanelButtonClicked`), and the button is disabled when `ui.readOnly` or `!simulation.setupEnabled`, which is false from the first Start until Restart or Clear All (`simulation.ts:217-219`). `simulation.runInProgress` (`:213-215`) separates a run that is going (paused included) from one that has ended.
- **Read-only** means report mode: `ui.readOnly` is set only in `initInteractiveState` when `initInteractive.mode` is `report` (`src/interactive-state.ts:59-61`).
- **Hazbot's coach marks.** Hazbot opens only through `ui.openHazbot(bubble)`, which sets `ui.hazbotBubble` (`"rules"` or `"chat"`) with `ui.showHazbotFeedback`; lowering that flag closes either bubble and is the whole teardown (`hazbot-button.tsx:284-291`). For the rules, `HazbotButton`'s effect (`src/components/hazbot-button.tsx:113-280`) owns two `@concord-consortium/coachmarks` engines, the intro popover and then a gated tour. For chat mode (`?hazbotMode=chat`), `useHazbotChat` (`src/components/use-hazbot-chat.ts`) draws the pending line and the reply, and a turn that fails switches the open bubble to the rules. `docs/hazbot-chat-mode.md` describes it. Its tours are built from data at runtime (`src/hazbot/wildfire/build-tour.ts`) as selector-anchored steps in an `actionGated: true`, `onTargetLost: "close"` engine, which waits for a selector that is not yet present.
- **Coach marks already handle disabled targets.** In an `actionGated` engine the library shows Next on a non-terminal step whose anchor is `disabled` or `aria-disabled="true"`, and re-reads it as the attribute changes (coachmarks `0.0.1-pre.11`, `src/use-target-unclickable.ts`, `popover.tsx:461-476`). Wildfire pins `0.0.1-pre.11`; `pre.13` adds no option this story needs.
- **The interactive API.** Wildfire pins `lara-interactive-api` `1.16.0`. In runtime mode `runtimeFeatures` (`src/interactive-state.ts:27-31`) builds the one `supportedFeatures` message: `questionGating` when the Hazbot button is available, and `aiConversation` when it is, `hazbotMode` is `chat` and the host offers it. Report mode sends no `supportedFeatures` today. `src/run-state.ts` pushes run state in runtime mode, whatever the Hazbot mode.
- **Logging.** `log()` sends every event to the host and through the Hazbot engine's `translate()` (`src/log.ts:18-44`), whose `default` branch makes an unlisted event a no-op (`src/hazbot/wildfire/translate.ts:64-71`). `LOGGED-EVENTS.md` documents every event.

## Requirements

### Declaring guidance support and targets

- **R1. Declared only when the host offers guidance.** After `initInteractive` arrives, in runtime or report mode, Wildfire declares guidance (R2) and its targets (R3) only when `initInteractive.hostFeatures.guidance` is present. Outside an iframe, or in a host without the flag, Wildfire sends none of the new messages, shows no guidance step and behaves exactly as today.
- **R2. One `supportedFeatures` message carries every feature.** AP reads each `supportedFeatures` message whole: it forwards `focusProtocol`, `guidance` and `aiConversation` from whichever message came last, so a later message without a flag withdraws it. Wildfire therefore sends one `supportedFeatures` message holding everything it supports (`questionGating` and `aiConversation` in runtime mode under today's conditions, and `guidance: true` under R1), built in one place, rather than one message per feature.
- **R3. The ten targets.** Wildfire declares exactly the ten ids in `ANCHOR_TESTIDS`, each with the control's on-screen name as its label: Restart, Clear All, Setup, Spark, Start (Pause while the model is running and not paused, matching the button), Fireline, Helitack, Setup panel, Next and Wind. The label for each bottom-bar target comes from the same constant the button draws its text from, and a test checks it against the rendered button. A new id added to `ANCHOR_TESTIDS` cannot compile without a label.
- **R4. Visibility.** `visible` says whether the control is on screen right now: true for the seven bottom-bar targets (disabled or not); for `terrain-panel-container` while the setup panel is open; for `terrain-next` while it is open at the zones or conditions step; for `terrain-wind` while it is open at the wind step.
- **R5. Re-sent on change.** The full list is sent again whenever a target's `visible` or `label` changes, and not otherwise.

### Showing a step

- **R6. Taking the step.** When a `showGuidanceStep` arrives, Wildfire takes down any guidance step it is still showing (the host normally ends it first, LARA-235 R13; an unended one is treated as ended, with no status), then shows the new one under R7 to R12 or reports `cannotShow`.
- **R7. Unknown target.** A `targetId` that is not one of the ten is answered with `cannotShow`, reason `unknownTarget`.
- **R8. Bottom-bar targets** are shown whatever the model's state, except read-only: the step is drawn on the control, enabled or not, and R11 decides how it advances. While `ui.readOnly` is set (a report), a step on any of the ten targets is answered with `cannotShow`, reason `readOnly`, and nothing is drawn.
- **R9. Setup-panel targets bring the panel into view.** A step on `terrain-panel-container`, `terrain-next` or `terrain-wind` opens the setup panel, or moves an already-open panel, to the step that holds the target, then draws the step once the target is on screen:
  - `terrain-panel-container`: the panel's current step if it is open, else its first step.
  - `terrain-next`: the panel's first step if it is closed; if it is open, the current step when it holds a Next button (zones or conditions), else the conditions step.
  - `terrain-wind`: the wind step.
  - Bringing a target into view only changes what is on screen: it applies no setting and discards none of the student's unsaved panel edits (R10 refuses the one move that would). Opening the panel disarms an armed placement tool, as the Setup button does.
  - The panel's own log fields follow a move made for a step: `TerrainPanelClosed`'s `panel` names the step the student left from and `reachedWind` is true once the panel has shown the wind step during the visit, however it got there.
- **R10. When the panel cannot be opened,** the step is answered with `cannotShow` and nothing is opened or moved: reason `readOnly` when `ui.readOnly` (R8, which applies to every target); `busy` while a run is in progress (`simulation.runInProgress`, paused included); `locked` after a run has ended, until Restart or Clear All (`simulation.setupEnabled` false and no run in progress); `zonesCountPending` when the step would move an open panel forward from the zones step while the student has picked a different zone count and not pressed Next, since that move applies the count and resets the zones to their defaults. The checks run in that order.

### Drawing, advancing and closing

- **R11. Drawn with coach marks, gated.** Each step is drawn with `@concord-consortium/coachmarks` in Wildfire's Hazbot theme, in its own engine, anchored to the target's `data-testid` with the outline ring, `title` as the popover title and `text` as its description (bold rendered, `\n` shown as a line break). Coach marks renders a title as plain text, so a title is shown without its `**` markers, as LARA-235 R14 allows an interactive that cannot render bold, and a `\n` in a title shows as a space. A tour step shows "Step N of M" from `tour.index + 1` and `tour.count` when `count` is more than 1; a single highlight shows no progress. Its button reads Next on a tour step before the last and Done on the last tour step or a single highlight. The robot avatar badge is not shown, since the step is not Hazbot's.
- **R12. Advancing.**
  - `advance: "button"`: the step shows its Next or Done button and reports `completed` when the student presses it. A step on `terrain-next` also reports `completed` when the student clicks the panel's Next itself, since that click removes the target and would otherwise end the step as `targetLost`.
  - `advance: "targetAction"`: the step reports `completed` when the student clicks the target (a click anywhere inside it, as Hazbot's tours count it) and shows no Next or Done button while the target can be used. While the target is `disabled` (or `aria-disabled="true"`) the step shows its Next or Done button instead, which reports `completed`; the button goes away again if the target becomes usable. A tour step never waits on a click on a disabled control.
- **R13. Status reporting.** Wildfire reports `shown` once the step is drawn and positioned, then exactly one of `completed` or `dismissed`; or `cannotShow` instead of `shown`. A step it defers behind Hazbot's chat bubble (R16) is reported `waiting` as soon as it is deferred, at most once and only before `shown` (LARA-235 R12); `waiting` is not a final status. The step then reports `shown` when it is drawn and continues as above, or `cannotShow` if it is never drawn (refused on release, or replaced by a newer step while waiting, both `cannotShow`); a step the host ends while it waits gets nothing more (R15). The host drops a second `waiting`, or one sent after `shown` or after the step has settled (LARA-235 R24), so Wildfire never sends one: a released step is shown or refused, never deferred again. A step closed before it is drawn (Hazbot opens, or the target goes away, while a panel target is still being waited on) is reported `cannotShow`, with the reason R14 would give, never `dismissed`: the host counts a `dismissed` with no `shown` as shown, and the student never saw it. It never reports more than one final status for a step, nothing after a final status, and nothing for a step the host ended.
- **R14. Dismissed.** A step that was drawn is reported `dismissed` with no reason when the student closes it (its close button or Escape), and with a reason when Wildfire closes it: `replaced` when Hazbot's coach marks take over (R16), `targetLost` when the target leaves the screen while the step is up (for example the student closes the setup panel under a panel step).
- **R15. Ended by the host.** On `endGuidanceStep` for the step being shown, Wildfire takes it down and reports nothing; for a waiting step (R16), it drops the step and never shows it. An `endGuidanceStep` for any other `stepId` is ignored. A setup panel that Wildfire opened for the step stays open: the student may be mid-edit.

### Hazbot and guidance never overlap

- **R16. The newer replaces the older, except over a chat bubble.** A guidance step and Hazbot's coach marks (its intro popover, its tour, and WM-72's chat bubble) are never on screen together:
  - A guidance step that arrives while Hazbot shows the rules (its intro popover or tour) closes Hazbot's coach mark first, exactly as a run start does today, and Hazbot logs `HazbotCoachMarkReplaced` (R19).
  - A guidance step that arrives while Hazbot shows its chat bubble (`ui.showHazbotFeedback` up and `ui.hazbotBubble === "chat"`, WM-72) waits: Wildfire reports it `waiting` at once, opens no panel and draws nothing, and shows it once Hazbot closes (the student closes it, Clear All closes it, or a run starts) and the click that closed it has taken full effect, so the student reads Hazbot's answer and then sees the highlight, whichever order the host sends them in. When the tutor fails and the bubble switches to the rules feedback, Hazbot stays open and the step keeps waiting: the student still gets an answer to their press before the highlight. A step that arrives once the bubble already shows the rules is handled as in the first bullet. The step is checked as if it had just arrived, both when it arrives (a step that would be refused is answered `cannotShow` without waiting) and when it is released (a run started since then refuses a panel step as `busy`).
  - Only one step waits. A newer step that arrives while one is waiting takes its place, and the older one, never drawn, is reported `cannotShow` with reason `replaced` unless the host has already ended it. LARA-235's host ends a step before sending the next, so with it nothing is reported for the older step.
  - Hazbot opening (the student presses the Hazbot button) while a guidance step is up takes the guidance step down and reports it with reason `replaced`: `dismissed`, or `cannotShow` if it was not drawn yet (R13).
- **R17. Hazbot is otherwise unchanged.** Its feedback ladder, question unlocking, pulse and existing log events behave as today; a guidance step does not advance or reset the ladder.

### Logging

- **R18. Opening the panel for a step** logs `GuidancePanelOpened` with `{ stepId, targetId, panel }` (`panel` one of `"zones"`, `"conditions"`, `"wind"`, as `TerrainPanelClosed` names them) whenever a step opens or moves the setup panel, instead of the `TerrainPanelButtonClicked` the Setup button logs.
- **R19. Hazbot replaced** logs `HazbotCoachMarkReplaced` with the same fields as `HazbotCoachMarkHiddenByRun` (`ruleSetId`, `categoryId`, `phase`, `lastStepIndex`, `skippedSteps`, `feedbackLevel`) plus the replacing step's `stepId`, only when a Hazbot coach mark was actually on screen. `phase` is `"intro"` or `"tour"`: a guidance step never replaces the chat bubble, since a step that arrives over it waits until Hazbot closes (R16). A Hazbot tour whose anchor the step's panel move removes logs this and not `HazbotTourDismissed`, which records the student's close.
- **R20. Step statuses are the host's to log.** Wildfire does not log `shown`, `completed`, `dismissed` or `cannotShow` itself; the Activity Player logs each status it receives, and each end it decided itself, as `TutorGuidanceStep`, so each is recorded once.
- **R21. No effect on Hazbot's rules.** Both new events are documented in `LOGGED-EVENTS.md` and are no-ops in `translate.ts`, as `HazbotButtonClicked` is, with a test that pins it.

### Reuse, testing and release

- **R22. A guidance controller independent of AI and Hazbot.** The step handling lives in its own controller (not `HazbotButton`'s effect), driven only by guidance messages: it works with no AI conversation, with no Hazbot rule set loaded (Hazbot's arbitration simply never triggers), and for any caller's step (tutor, authored tour, later teacher tours), since nothing in it depends on where a step came from.
- **R23. Docs.** `LOGGED-EVENTS.md` (R21), the project `CLAUDE.md` (how the setup panel's step is now held), and `docs/hazbot-chat-mode.md`, whose description of the features message and of WM-73 this story makes out of date. Guidance is tested by hand through the Activity Player's fake assistant (`?chatDebug=fake`, whose highlights and tours use the targets Wildfire declares), so Wildfire adds no `window.test` helper for it.
- **R24. Package.** No change: `master` already pins the final `lara-interactive-api` `1.16.0`, which has every guidance message, type and helper named here.

## Technical Notes

- **Files:** a new guidance module (controller and target table) under `src/`; `src/components/bottom-bar-labels.ts` (the bottom bar's control names, shared by the bar and the targets); `src/hazbot/wildfire/coach-mark-style.ts` (holds Hazbot's arrow and bubble offset; this story adds the tour offset, still a literal 27 in `hazbot-button.tsx:184`, shared by Hazbot's tour and guidance steps); `src/models/terrain-panel-steps.ts` (the panel's step names and first step, with the clamp that keeps a store-held step off a zones step the author removed); `src/models/ui.ts` (the setup panel's step, lifted from `terrain-panel.tsx`, and whether a picked zone count is still unapplied); `src/components/terrain-panel.tsx`; `src/components/hazbot-button.tsx` (the replaced log in the rules bubble's teardown); `src/interactive-state.ts` (init and the single `supportedFeatures`); `LOGGED-EVENTS.md`; `CLAUDE.md`; `docs/hazbot-chat-mode.md`.
- **The sentinel step.** Coach marks treats the last step of a drive as terminal and always shows its Done button, so a one-step drive cannot hide Next on a usable `targetAction` target. Driving the real step followed by an unreachable second step makes the real step non-terminal: the library then shows Next only when the target is disabled, and the step's advance (target click or Next) is caught as it leaves the real step, before the second one draws. Verified against the running app (see Verification).
- **Selector anchoring.** Steps anchor by `[data-testid="…"]` selector, so a panel target is awaited until the panel has rendered it (coachmarks' wait-for-target). With `onTargetLost: "close"`, a lost target reaches the same `onCancelRequested` callback as the student's close or Escape; the two are told apart by whether the element the step was drawn on is still in the document when the callback runs (R14). The drawn element, not the selector: moving between the zones and conditions steps replaces `terrain-next` with a new element under the same testid.
- **Downstream:**
  - The Activity Player logs the step statuses it receives (R20) and turns them into receipts (Background).
  - WM-72 (Hazbot chat mode, merged) left the global coach-mark description rule R11 needs (`hazbot-button.scss:141-146`): `white-space: pre-line`, and a `40vh` cap with scrolling, so a long step caption scrolls inside its bubble. R16 relies on its open state (Background). It ships no `window.test` fake tutor: a reply that comes with a highlight is checked in the Activity Player with AP-157's fake assistant (`?chatDebug=fake`), and R16's deferral in jest.
  - WM-74 (setting changes) refuses setup changes while the panel is open and reads the panel's step from `UIModel`, which this story's lift makes possible. Its refusal also applies to a panel a tutor step opened and left open (R15). Its confirmation is its own modal dialog, not Hazbot's bubble, so it neither opens Hazbot nor ends a guidance step; a step that arrives while the confirmation is open waits, as one does behind the chat bubble (R16), and shows when the confirmation closes. WM-74 lands after this story and adds that condition to the guidance controller's wait check itself (WM-74's spec, specs/WM-74-wildfire-setting-changes-through-the-ai-conversati/requirements.md in wildfire-model).

## Verification

- **Coach marks with the sentinel step** (throwaway, against the dev server with the coachmarks module exposed on `window`, removed afterwards), anchored to the Setup button (enabled) and the Fireline button (disabled before a run), in an `actionGated` engine with `showButtons: ["next", "close"]`:
  - A one-step drive on the enabled Setup button showed Done and close, so a single step cannot hide Done on a usable target. A literal `progressText: "Step 2 of 4"` with `showProgress` rendered as given.
  - The two-step drive on the enabled Setup button showed only close; clicking Setup fired `onDeselected` once (caught there as completed, with a guard so the destroy it calls does not re-enter) and the second step never rendered.
  - The same drive on the disabled Fireline button showed Next and close; Next completed the step the same way.
  - Close fired `onCancelRequested` (dismissed), and no completed.
- **The panel step held in `UIModel`** (throwaway: an observable step on `UIModel` that `TerrainPanel` read in place of its local state, reverted): setting it to the wind step and `showTerrainUI` true in one tick rendered the panel straight at the wind step, with `terrain-wind` present and no `terrain-next`; setting it to the conditions step then swapped them.
- **Lost target versus close** (same throwaway): a step on `terrain-wind` with the panel then canceled fired `onCancelRequested` with the target already gone from the document; a real Escape key on a step anchored to the Setup button closed it through the same callback with the target present.

- **Against the merged chat mode** (throwaway jest on the plan's assembled code, with the real Hazbot button, coach marks and `1.16.0`; deleted): a step that arrived over the open "Thinking…" bubble reported `waiting`; closing the bubble with its close button drew the step and reported `shown`, with never more than one popover in the document; pressing Hazbot again reported `dismissed`, `replaced`.

## Out of Scope

- The host side (AP-157): which tours start, sequencing, AP's own steps and the frame fallback, logging step statuses.
- Interactives asking the host to start a tour (`requestGuidanceTour`, later work per LARA-235).
- Targets beyond the ten anchors (the vegetation key switch, speed control, zone tabs, map positions), and dynamic targets.
- A Back control on steps, images in steps, and richer text than bold (LARA-235 Out of Scope).
- Hazbot chat mode (WM-72) and setting changes (WM-74).
- Accessibility work beyond what coach marks already provides (no a11y scope in this repo).

## Open Questions

### RESOLVED: Opening the setup panel is presentation-only, except past a pending zone count
**Context**: ForeverLearning's proposed default (`ap-week-one-integration`, questions 16, 18 and 19) lets the host reveal a closed-panel target when that is purely presentation, and asks for the unavailable path when it would change settings or discard work. Opening the panel changes nothing, but moving it forward from the zones step applies a zone count the student picked and has not confirmed, resetting the zones.
**Options considered**:
- A) Always open or move the panel
- B) Open or move it, except past a pending zone count, which is answered `cannotShow`
- C) Never open it for a step

**Decision**: B (Doug). It keeps the Jira's behavior and ForeverLearning's rule. C would drop a Jira acceptance criterion.

### RESOLVED: Wildfire enforces no cap on targets or tour steps
**Context**: The guidance API sets none. ForeverLearning's schemas allow 16 target ids per turn (`ap.context.v1`), and 8 steps per tour and 4 directives per reply (`ap.response.v1`).
**Options considered**:
- A) Leave the caps to the backend and ForeverLearning
- B) Wildfire also refuses a tour over some length

**Decision**: A (Doug). Ten targets fit, and Wildfire is sent one step at a time.

### RESOLVED: Changing a target id is assumed to need a new ForeverLearning catalog version
**Context**: ForeverLearning's guides do not say. The backend sends only declared ids that its catalog also lists for the page, so an id the catalog lacks never reaches the tutor, with no error.
**Options considered**:
- A) Assume yes for any later id change, and ask ForeverLearning to confirm
- B) Hold this story until ForeverLearning answers

**Decision**: A (Doug). The catalog captured from ForeverLearning's API (the backend's test fixture) already lists these ids on its Wildfire pages, without `fireline-button` and `helitack-button` on some, so this story does not wait on the answer.

### RESOLVED: A hidden target stays advertised
**Context**: The panel targets are declared with `visible: false` while the panel is closed. ForeverLearning is not sent `visible`, so the tutor can choose one, including during a run or after it, when it cannot be shown.
**Options considered**:
- A) Advertise all ten always, and refuse a step whose target cannot be brought on screen when it arrives
- B) Leave the panel targets out while the panel cannot be opened
- C) Declare only what is on screen

**Decision**: A (Doug). ForeverLearning's guides ask for a recheck at draw time, which R10 is. C would leave no way for a step to open the panel, against the Jira.

### RESOLVED: A step that was never drawn is reported `cannotShow`
**Context**: The host counts a `dismissed` with no `shown` before it as shown, so the Activity Player's receipt would tell ForeverLearning the step was `rendered`.
**Options considered**:
- A) `cannotShow` with the same reason, which gives an `unavailable` receipt
- B) `dismissed`

**Decision**: A (Doug). It replaces the earlier choice of `dismissed` for a waiting step that a newer one replaces, made before the receipts existed. The host guide allows `cannotShow` after `waiting`.

### RESOLVED: Judgment call: when Wildfire declares guidance
**Context**: LARA-235 lets an interactive post declarations regardless of the host's flags.
**Options considered**:
- A) Only when `hostFeatures.guidance` is present, in runtime and report modes
- B) Always, after `initInteractive`
- C) Only in runtime mode

**Decision**: A. A host without the flag sends no steps (LARA-235 R6), so declaring there only adds traffic; report mode is kept so the story's "read-only reports cannot show" holds where a report host does offer guidance.

### RESOLVED: Judgment call: Wildfire logs only what the host cannot see
**Context**: The design says step shown, completed and dismissed go through the normal log path; LARA-235 puts logging step events on AP-157.
**Options considered**:
- A) Wildfire logs only the panel opened for a step and Hazbot replaced; AP logs statuses
- B) Wildfire also logs each status

**Decision**: A. Each status would otherwise be recorded twice in the same log stream; the two new events are facts only Wildfire has.

### RESOLVED: Judgment call: no Hazbot avatar on guidance steps
**Context**: Guidance steps use Hazbot's coach-mark theme, which paints a robot badge.
**Options considered**:
- A) No badge (`showAvatar: false`)
- B) The badge, as on Hazbot's tours

**Decision**: A. Steps come from the tutor or an authored tour, not Hazbot's rules; the badge would claim them for Hazbot.

### RESOLVED: AP-157 logs the step statuses Wildfire leaves out (R20)
**Context**: R20 leaves logging `shown`, `completed`, `dismissed` and `cannotShow` to the host. If the host did not log them, research would never see whether a tutor step was followed.
**Options considered**:
- A) Keep R20: AP-157 logs the statuses it receives
- B) Wildfire logs statuses too

**Decision**: A (Doug). The Activity Player logs the guidance step statuses it receives, as `TutorGuidanceStep`. Wildfire logging them as well would record each one twice.

### RESOLVED: Low confidence: the setup panel stays open after a panel step ends (R15)
**Context**: A step that opened the panel and then ends (host ended it, the tour moved on, the student closed the bubble) leaves the panel open. Closing it could discard edits; leaving it may surprise a student who never opened it.
**Options considered**:
- A) Leave it open in every case
- B) Close it when the step ends and the student made no edit in the panel

**Decision**: A. A tour usually moves from one panel step to the next (LARA-235's runner advances on `completed` and shows the next step at once), so closing on each step's end would close and reopen the panel between steps, resetting it to its first step (`terrain-panel.tsx:52-63`). The open panel is also what the student was shown, and Cancel closes it as usual.

## Self-Review

Roles: senior engineer, QA engineer, education researcher, host author (AP-157), interactive author (WM-72, WM-74). Each finding was checked against the code or the running app before it was written; all were fixed in place.

### Education Researcher

#### RESOLVED: The new events could not be joined to the host's step logs
`GuidancePanelOpened` and `HazbotCoachMarkReplaced` named no step, while the step statuses are logged by the host (R20) keyed by `stepId`. A researcher could not tell which tutor step opened the panel or displaced Hazbot. R18 and R19 now carry the step's `stepId`.

### Senior Engineer

#### RESOLVED: `TerrainPanelClosed` would misreport a panel moved for a step
`maxPanelRef`, which feeds `reachedWind`, is raised only inside `showNextPanel` (`terrain-panel.tsx:141-144`), and `panel` reads the local `currentPanel`. A step that opens the panel at the wind step would log `reachedWind: false` on Cancel. R9 now requires both fields to follow a move made for a step.

#### RESOLVED: A lost target and the student's close arrive through one callback
Coach marks reports a lost anchor under `onTargetLost: "close"` through `onCancelRequested`, the same callback as the close button and Escape, so R14's `targetLost` had no stated source. Verified in the running app: on a lost target the anchor is already out of the document when the callback runs, and on Escape it is still there. Technical Notes records the check.

## Self-Review: After the Decisions Above

Roles: senior engineer, React/MobX specialist, QA engineer, host author (AP-157, REPORT-216), student, scope guard. The plan-level findings are in implementation.md.

### Student

#### RESOLVED: Clear All could be undone by the step it released
Clear All closes the chat bubble before it resets the model (`bottom-bar.tsx:360-363`), so a step released at that instant opened the panel with the setup from before the reset, and OK! put that setup back. R16 now shows the step only after the click that closed Hazbot has taken full effect. Reproduced and fixed in a throwaway test (implementation.md, Verification).

### Host Author

#### RESOLVED: The overview left out a refusal and credited WM-74's wait to this story
The Project Owner Overview listed three reasons a step cannot be shown, without the pending zone count, and read as if this story ships the wait behind a setting-change confirmation, which WM-74 adds (Technical Notes). Both now match R10 and Technical Notes.

### QA Engineer

#### RESOLVED: R9 did not say where `terrain-next` opens a closed panel
Read literally, "else the conditions step" also covered a closed panel, while the plan and its test open the first step. R9 now says so.

## Self-Review: Multi-Role, Third Pass

Roles: student, host author (the Activity Player and lara's tour runner), coach-marks and React/MobX specialist, QA engineer, education researcher, scope guard. Findings were checked against the code and, where noted, a throwaway copy with the whole plan assembled. The plan-level finding is in implementation.md. The scope guard found no requirement that lacks a source in the Jira, the host guide or a recorded decision.

### Student

#### RESOLVED: Following a tour step on the panel's Next button ended the tour
Pressing the setup panel's own Next, which is what a `terrain-next` step points at, removes that button, so an `advance: "button"` step (every step sent today) reported `dismissed` with `targetLost` and the host ended the tour. Reproduced in a throwaway test with the real coach marks and lara's `GuidanceTourRunner`.

**Decision**: a click on `terrain-next` also completes its step, whatever its `advance` (R12). In the same test the tour then went on to Wind, and the bubble's own button still completed the step once. The host guide ties `advance: "button"` to the step's button alone; this is a deliberate exception for the one target whose own click always removes it. Closing the panel with OK! or Cancel under a panel step still reports `targetLost` (R14).

#### RESOLVED: The overview promised more than R8 and R12 do about grayed-out controls
The overview said steps never ask the student to click a grayed-out control, but R8 draws a step on a bottom-bar control "enabled or not" (a tour of Wind, then Start draws the second step on a disabled Start, since the setup panel is still open). The overview now promises what the Jira and R12 do: a tour never waits on a click there. No behavior change.
