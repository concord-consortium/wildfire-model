# Wildfire Setting Changes Through the AI Conversation

**Jira**: https://concord-consortium.atlassian.net/browse/WM-74
**Repo**: https://github.com/concord-consortium/wildfire-model
**Status**: **In Development**
**Implementation Spec**: [implementation.md](implementation.md)

## Overview

Wildfire offers its simulation settings as actions the tutor in the Activity Player can ask to change: wind, zone conditions, zone count, sparks, fire lines, helitack drops, start, restart, speed, and "use my last setup". The student confirms each change, the result says exactly what changed, a setup change can be reversed by another request back to the values the result reported, and assisted changes are logged under the same events as the student's own with an `assisted` flag.

## Project Owner Overview

A student working with the tutor should be able to say "use my last setup, but change the wind to 20 miles per hour" and have it happen, instead of walking back through the setup panel. Wildfire lets the tutor ask for exactly the changes a student could make themselves, under the same rules the setup panel enforces, and nothing happens until the student presses Apply. Afterwards the tutor is told what changed (or why the change was refused), so its next answer builds on the real state of the model, and a student who wants a setting back can ask the tutor to change it back, confirmed like any other change. Sparks, fire lines, helitack drops, start and restart cannot be undone, and the confirmation says so before the student applies them.

Research keeps a clear record: every assisted change logs the same events as the student's own, marked as assisted, plus one summary event per request, and Hazbot's rules still see the change (an assisted helitack drop counts as a helitack drop). The work is not tied to ForeverLearning: the same actions run from `window.test`, so they can be tested before any tutor sends them, and any later caller can use them.

## Background

The AI messages are defined in LARA-235's spec, `specs/LARA-235-ai-guidance-and-action-messages/requirements.md` in lara, whose "Message Shapes" section is the contract this story implements (where the Jira text and that section differ, the section wins). The design is `streams/ai-server/design.md` section 20 ("Wildfire's actions") in the out-of-band global namespace. The story's decided scope is in WM-74's Jira text (acceptance criteria and implementation notes), which this spec follows. ForeverLearning's AP contract, as of its Dec 4 package (WM-74's Jira), has no setting-change directive and no `construct` tier (`ap.response.v1` directives are `highlight`, `focus` and `tour` at the `observe` tier), and "Simulation mutations remain a declared stretch, not an inherited capability".

ForeverLearning has since sent a draft contract for setting changes, `ap-setting-changes-draft-20261221` (a one-page README, a synthetic example exchange and a checker). It is Activity Player work, not a change to ForeverLearning's core tutor, and is not live: it arrives as a new release of ForeverLearning's AP contract, and nothing changes for a client until it declares the operation `"set"`. In short: the context declares each changeable setting (`capabilities.settings`, at most 12, each a `target_id` that is also an advertised guidance target, a `label`, and a `kind` of `number` with `min`, `max`, `step?`, `unit?`, `choice` with `values`, or `toggle`) with its current value in `snapshot` under its `target_id`; a reply carries at most one `set` directive (`tier: "act"`, one `target_id`, one scalar `value`, and a `label` that is the confirmation the student sees); the confirmation goes through the delivery receipts like a highlight (reserved, then rendered, or stale, unavailable or unknown); and only when the confirmation was shown, the next turn's `between_turn_activity` carries one `setting_change` event (`actor: "system"`, `initiated_by: "tutor"`, `directive_id`, `command_id`, `authorization_ref`, `outcome` `applied`, `rejected`, `failed` or `unknown`, and `details {target_id, requested, from, to}`). How it lines up with LARA-235's action messages, the Activity Player and this story is in Technical Notes ("ForeverLearning's draft against what exists"); every change it would need outside Wildfire is an open question. Until a release sends `set` directives, the actions have no tutor caller: `window.test.actions` (R23) and the declared actions (R20) are how they are exercised, and nothing here waits on a directive.

What the contract asks of an interactive (LARA-235 R7, R15, R16, R19, R25 and Message Shapes):

- Declare `supportedFeatures.aiConversation: true`; without it the host's AI manager settles every `aiAction` and `getAiContext` as `unsupported` without posting (R25).
- Declare actions with `aiActions`: the full list each time, each `{name, label, description?, parameters}` where `parameters` is a JSON Schema object for the parameters object (R15). An action not in the current declaration is refused by the host as `undeclared` without posting.
- Answer each `aiAction {name, parameters, turnId?}` with one `aiActionResult`: `applied` with `changes: [{field, from?, to?}]`, `declined` when the student declined, `refused` with a `reason` when the interactive's state does not allow it, or `failed` (R19). Confirming with the student, validating the tutor-supplied parameters (typed `Record<string, unknown>`) and logging assisted changes are the interactive's job.
- On `cancelAiAction` (sent by the host's AI manager when its 120 s action timeout passes, or by the host to withdraw a request) close any confirmation and do not apply; no result is sent (R19, R23).
- Context is a JSON object of the interactive's choosing, pushed with `aiContext` or returned from `getAiContext` (R16). A turn's own `context` also replaces the pushed context (`IStartAiTurnRequest.context`).
- Client helpers (LARA-235's implementation spec, "Add the AI client helpers"): `setAiActions`, `setAiContext`, `setAiContextHandler`, and `setAiActionHandler(handler)`, whose handler receives the request without `hostRequestId` plus an `IAiActionCancellation` (`canceled`, `onCancel`) and returns the result; a throwing handler answers `failed`. They ship in `lara-interactive-api` `1.16.0`, which `master` pins.

What the Activity Player does with them (activity-player's `docs/interactives-and-the-tutor.md`, "Actions", and `interactive-api-host` `0.15.0`'s AI manager): it forwards an action request only for an action the interactive currently declares, and refuses any other as `undeclared` without posting; it settles a request `gone` or `unsupported` for an interactive that has left or declared no `aiConversation`; it withdraws a request after `defaultAiActionTimeout` (120 s, "the interactive may wait for the student to confirm") or on its own cancel; and a result the interactive sends after that comes back through `onLateActionResult`, reported to the same asker. No backend sends action requests; only the Activity Player's fake tutor does (`/action`).

What WM-72 (Hazbot chat mode) left on `master`:

- **Features.** WM-72's features builder in `src/interactive-state.ts` (`supportedFeatures` since WM-73) builds the one `supportedFeatures` message: `questionGating` with Hazbot available, and `aiConversation` only with Hazbot available, in chat mode (`hazbotChatMode()`) and with `hostFeatures.aiConversation`. WM-72 builds it only in runtime mode. With `aiConversation` declared, `initInteractiveState` registers `setAiContextHandler(() => buildWildfireAiContext(stores).context)`. Its decision note says this story widens the `aiConversation` declaration when it adds actions.
- **Context.** `buildWildfireAiContext(stores, run = getAiRunState())` (`src/ai-context.ts`) is Wildfire's single context builder (Doug, 2026-12-04): it returns `{context, run}`, where `context` is Hazbot's part (`hazbotAiContextPart(readHazbotView(...))`, its `values` spread to the top as `hazbot.ruleSetId` and `hazbot.categoryId`, and its feedback items under `AI_FEEDBACK_ITEMS_KEY`, `"aiFeedbackItems"`). `pushWildfireAiContext(stores, run)` sends it with `setAiContext(context, run)`; Hazbot's chat turns take their context from the same builder.
- **Run state.** WM-72's run tracker, `startRunTracker` in `src/run-state.ts`, is the single source of run state. Its module-private `runPhase(simulation)` maps the model's flags to LARA-235's names (`idle`, `running`, `paused`, `ended`); `getAiRunState()` returns the current `IAiRunState`. The tracker is started only in runtime mode in an iframe, and each change is pushed with `pushWildfireAiContext`.
- **Hazbot** opens only through `ui.openHazbot(bubble)`, which does nothing while Hazbot is open.

WM-73 (guidance targets) lands first (Doug's decision; Open Questions, "Which of WM-73 and WM-74 lands first"), and this spec builds on its branch, which is not merged yet and may still change after ForeverLearning's staging test. Its behavior is documented in `docs/guidance.md`, its code is `src/guidance/` (`targets.ts`, `guidance-controller.ts`), and on that branch:

- **Setup panel.** The panel's step lives in `UIModel` (`ui.terrainPanelStep`, `src/models/terrain-panel-steps.ts`); `ui.openTerrainPanel(step)` opens or moves it and sets `ui.showTerrainUI`. A guidance step can open the panel and leaves it open when the step ends.
- **Features.** `supportedFeatures(ui, {mode, hostFeatures})` replaces WM-72's `runtimeFeatures` and adds `guidance` with `hostFeatures.guidance`; `declareFeatures` sends it and starts the `GuidanceController`, in runtime and in report mode (`src/interactive-state.ts:30-45`). Its `hazbot` term carries `mode === "runtime"`.
- **Targets.** Ten guidance targets, the ids in `ANCHOR_TESTIDS` (`src/hazbot/wildfire/anchor-testids.ts`): `restart-button`, `clear-all-button`, `terrain-button`, `spark-button`, `start-button`, `fireline-button`, `helitack-button`, `terrain-panel-container`, `terrain-next` and `terrain-wind`, sent with `setGuidanceTargets`. Targets beyond these ten (the speed control and zone tabs among them) are out of WM-73's scope, and a new id needs a new ForeverLearning catalog version (`docs/guidance.md`, "Declaring").
- **The wait.** A step that arrives over Hazbot's chat bubble reports `waiting` and is released a task after Hazbot closes, checked again as if it had just arrived (`docs/guidance.md`, "Statuses"). It adds nothing to `window.test`.

How Wildfire works today (`master` with WM-73's branch):

- **Globals.** `src/models/stores.ts:33-38` puts `window.sim` (the `SimulationModel`), `window.test` (zone helpers `placeSparkInZone`, `placeFireLineInZone`, `placeHelitackInZone`, `zoneBounds`, plus `resetHazbotFeedbackLevels` and a fullscreen hook) and three enums on `window`. The zone helpers drive the model directly: no state checks, and only `placeHelitackInZone` logs (the production `Helitack` event, `:86-100`, because Hazbot's helitack detection is event-based). Cypress (`cypress/e2e/bottom-bar-state-machine.cy.ts`, `bottom-bar-visuals.cy.ts`) and the Hazbot validation walks in `CLAUDE.md` call them synchronously to stand in for the student.
- **Run controls live in components.** `BottomBar.handleStart` (`src/components/bottom-bar.tsx:281-338`) pauses a running model (`SimulationStopped` with the outcome) or starts it: cancels a fire line placement, disarms tools, closes the setup panel, clears the Hazbot pulse, builds the `SimulationStarted` payload (config, sparks with TPI, fire line markers, zones as labels, wind in model units with its scale factor, towns, speed) and calls `simulation.start()`. `handleRestart` (`:340-350`) logs `SimulationEnded` through `logSimulationEnded` (which also saves the run to the host), resets the chart, cancels a fire line placement and logs `SimulationRestarted`. The speed change is `SpeedControl.handleChange` (`src/components/speed-control.tsx:28-36`), logging `SpeedChanged {previousMultiplier, multiplier, label}`.
- **Button rules.** Start: `!ui.readOnly && simulation.startEnabled && !ui.showTerrainUI` (`startEnabled` = model ready, which needs a spark, and not ended). Restart: not read-only and `simulationStarted`. Spark: not read-only, not started, panel closed, the Spark tool not already armed, a spark left (`remainingSparks` = zone count minus sparks). Speed: not read-only, `ready`, panel closed. Fire line and helitack: a run in progress (`simulationStarted && !simulationEnded`) and `canAddFireLineMarker` (author flag `fireLineAvailable`, cooldown `fireLineDelay`, at most two markers) or `canUseHelitack` (`helitackAvailable`, cooldown `helitackDelay`). Setup: not read-only and `setupEnabled` (`!simulationStarted`, so false from the first Start until Restart or Clear All). The Fire Line button pauses a running model (`SimulationStopped`) before arming; the line is built into the terrain at the next `start()` (`applyFireLineMarkers`). Helitack acts on the cells at once.
- **The setup panel's rules run at edit time** (`src/components/terrain-panel.tsx`): `handleTerrainTypeChange` (`:158-180`) turns grass into shrub when a zone becomes Mountains and forest-with-suppression into forest when it leaves Mountains, logging one `ZoneUpdated` with the terrain and any coerced vegetation; vegetation and drought log `ZoneUpdated` on commit (`:190-204`); a zone-count change applied on Next resets every zone to the config defaults and logs `ZonesCountChanged` (`:211-221`). The terrain type control shows only for two zones without `config.elevation` (`:302-306`); the vegetation slider offers grass, shrub and forest off Mountains and shrub, forest and (with `forestWithSuppressionAvailable`) forest with suppression on Mountains (`vegetation-selector.tsx`); the drought slider drops Severe without `severeDroughtAvailable` and is disabled with `droughtIndexLocked`; the zone-count step exists only when `config.zonesCount` is undefined. The wind control shows MPH as `wind.speed / windScaleFactor` on a 0 to 30 slider and logs `WindUpdated {speed}` in those UI units and `WindUpdated {angle, direction}` for direction, where direction is degrees the wind blows from (0 from the north) and `degToCompass` gives the 16-point name (`wind-circular-control.tsx`, `wind-dial.tsx:11-16`).
- **Saving the panel** (`applyAndClose`, `:111-133`) sets `setupChanged` when the setup differs from the open-time snapshot, then calls `setWindSpeed`, `setWindDirection` and `updateZones(zones)`, and logs `TerrainPanelSettingsSaved`. The setters log nothing and do not set `setupChanged`. `updateZones` (`simulation.ts:810-817`) truncates sparks beyond the zone count, replaces the zone map with the default split unless a `zoneIndex` is passed, and re-populates the cells asynchronously (`dataReady` false until `dataReadyPromise` resolves).
- **Snapshots.** `captureSimulationSnapshot` and `setupSnapshotDiffers` (`src/components/setup-snapshot.ts`) cover zone count, zones and wind; the diff returns only a boolean. The setup a run started with is logged in `SimulationStarted` as labels and not kept in the model; the setup a run ended with is saved to the host (`buildSavedState`, `saved-state.ts:114-122`). A runtime init message carries the student's last saved run (`ISavedRunState.setup`, `src/models/saved-state.ts:35-64`), which today is drawn only in report mode (runtime reads only its `questionsUnlocked` flag, `interactive-state.ts:49`).
- **Logging.** `log()` sends every event to the host and through Hazbot's `translate()` (`src/log.ts:18-26`). Hazbot sees setups only through `SimulationStarted` (`factor-variables.ts` reads run readings, not edit events) and helitack drops through the `Helitack` event (`translate.ts:50-55`); `SimulationEnded` and `SimulationStopped` close a reading and `SimulationRestarted`, `SimulationReloaded` and `TopBarReloadButtonClicked` close the run window (`:38-48`, `:56-63`), so an assisted start, restart or fire line pause reaches the rules as the buttons' do; every other event, and any extra field, is a no-op. The Activity Player forwards logs to the tutor keyed by interactive and event name and coalesces same-named events within 3 s, latest wins (`chat-log-forwarder.ts`, `kLogCoalesceMs`).
- **Dialogs.** `src/components/top-bar/dialog.tsx` wraps MUI's `Dialog` (modal, focus on open, stacked above coach marks via `--coachmarks-z-index`).

## Requirements

### The actions module

- **R1. One actions module.** All setting actions live in one module that takes Wildfire's stores and knows nothing about the interactive API, Hazbot or which tutor asks. A caller runs an action by name with a parameters object and options (how confirmation happens, the caller, the `turnId`, a cancellation) and always gets back one result in LARA-235's `aiActionResult` shape without `hostRequestId` (`applied` with `changes`, `declined`, `refused` with `reason`, `failed`); it never throws. The AI handler (R20) and `window.test.actions` (R23) both run actions through it.
- **R2. Run controls extracted.** Starting or pausing, restarting and changing speed move out of `BottomBar` and `SpeedControl` into functions the module and the components share, with what they log unchanged. The bottom bar and speed control call them, so a student's click and an assisted action do the same thing.

### The declared actions

- **R3. The action list.** In runtime mode, when the host advertises `hostFeatures.aiConversation`, Wildfire declares these actions after `initInteractive` and declares them again whenever the list changes, so the list always follows the current setup: only the zones the model has now, terrain only while it has two, and each zone's vegetation values for its current terrain (no `Grass` on Mountains; `Forest with Suppression` only on Mountains). The list changes after a zone's terrain or the zone count changes, whether by the setup panel, Clear All, an assisted change or `useSetupFromRun`, and it is sent only when it differs from the last one sent. The run state is not in the list: it is checked per request (R6). Parameter names and values use what the student sees on screen: zones numbered from 1, the display labels for terrain and vegetation, MPH as the wind control shows it.

| Action | Parameters | Declared when |
|---|---|---|
| `wind-speed` | `value` integer 0 to 30 (MPH as shown) | always |
| `wind-direction` | `value` integer 0 to 359, degrees the wind blows from (0 from the north) | always |
| `zone-count` | `value` integer 2 to 3 | only when `config.zonesCount` is undefined |
| `zone1-terrain`, `zone2-terrain` | `value` `Plains`, `Hills` or `Mountains` | only without `config.elevation`, and only while the model has two zones |
| `zone1-vegetation` to `zone3-vegetation` | `value` `Grass`, `Shrub`, `Forest`, or `Forest with Suppression` | for each zone the model has now; `Grass` only off Mountains, `Forest with Suppression` only on Mountains and with `forestWithSuppressionAvailable` |
| `zone1-drought` to `zone3-drought` | `value` `No Drought`, `Mild Drought`, `Medium Drought` or `Severe Drought` | as vegetation, and only without `droughtIndexLocked`; `Severe Drought` only with `severeDroughtAvailable` |
| `speed` | `value` `0.5x`, `1x` or `2x` | always |
| `useSetupFromRun` | none | always |
| `placeSpark` | `zone` | always |
| `placeFireLine` | `zone` | only with `fireLineAvailable` |
| `dropHelitack` | `zone` | only with `helitackAvailable` |
| `start` | none | always |
| `restart` | none | always |

  Each setting is its own action, named by the setting's id and taking exactly one parameter, `value`, whose schema is one of ForeverLearning's draft kinds: an integer with `minimum` and `maximum` (a `number`) or an `enum` of strings (a `choice`). So a `set` directive maps onto an action by its `target_id`, and the declarations give what a `settings` list needs (Open Questions, "How a `set` directive reaches Wildfire's actions"). There are at most 10 setting actions at a time, within the draft's cap of 12: wind speed, wind direction, zone count and speed, then terrain, vegetation and drought for two zones or vegetation and drought for three. The commands (`useSetupFromRun`, `placeSpark`, `placeFireLine`, `dropHelitack`, `start`, `restart`) are declared as well; they have no kind in the draft, so no `set` directive reaches them, and they serve `window.test.actions` and any caller that sends an `aiAction` (Open Questions, "Commands have no kind in the draft").
  Each declaration has a short label (the setting's name as the student sees it, such as "Wind speed" or "Zone 2 vegetation") and a description that states its limits for the tutor (for example `zone2-vegetation`: no grass on Mountains; forest with suppression only on Mountains; `zone1-terrain`: only with two zones; setup changes only before a run, or after Restart).

- **R4. Parameters are validated.** A request whose parameters do not match the action's full schema, every value Wildfire understands rather than the declaration R3 narrows (missing, wrong type, out of range, unknown enum value), or that names a vegetation the zone's terrain does not allow, or a zone action for a zone the model does not have now, is refused with reason `invalidParameters`. A value the declaration leaves out only because the author turned it off, or terrain with three zones, is `notAvailable` (R6). The host already refuses an action that is not declared now as `undeclared`; Wildfire checks again for callers that do not read the declaration, such as `window.test`, and for a request that arrived before the list changed. Unknown extra parameters are ignored.

### What each action does

- **R5. Effects, as the controls would make them.**
  - `wind-speed` sets the speed (`value × windScaleFactor`) and `wind-direction` the direction. A zone action changes that setting of its zone. Terrain is accepted only with two zones; a terrain change coerces vegetation exactly as the panel does (grass to shrub onto Mountains, forest with suppression to forest off Mountains) and reports the coerced vegetation as a change. A requested vegetation the resulting terrain does not allow (grass on Mountains, forest with suppression off Mountains) is refused as `invalidParameters`; a value the author turned off is `notAvailable` (R6).
  - `zone-count` resets every zone to the config defaults at the new count, as the panel's Next does, which drops sparks beyond the new count. A preset whose config has no default zone for the new count is `notAvailable`.
  - `useSetupFromRun` restores the zone count, zones, zone map and wind of the last run's setup (R11). It does not touch sparks, fire lines or speed.
  - A setup change keeps the model's current zone map when the zone count does not change (the panel's save replaces it with the default split; the assisted change does not), sets `simulation.setupChanged` when the setup now differs, as the panel's save does, and finishes only once the cells are re-populated (`dataReadyPromise`), so the result and a following action see the new zones.
  - A zone's point is the center of its bounding box (`zoneBounds`), moved to the nearest cell of that zone when the center falls in another zone (an irregular zone map), so a spark, line or drop always lands in the zone named. `placeSpark` adds a spark there. `placeFireLine` pauses a running model as the Fire Line button does, then places a horizontal line centered on that point, half the zone's width long or `maxFireLineLength` if that is shorter (a drawn line is clamped from its first end, so clamping a half-width line would push it off center); it is built into the terrain when the run resumes. `dropHelitack` drops there.
  - `start` starts or resumes the model and `restart` restarts it, exactly as the buttons do (R2). `speed` sets the speed.
  - An action that applies disarms an armed placement tool, as the Setup and Start buttons do. An armed Fire Line tool is canceled the way the buttons cancel it, so `FireLineCanceled` is logged with the reason the student's own Start (`start`), Restart (`restart`) or tool switch (`toolSwitch`) would give.
- **R6. State checks.** Every action is checked against the model's state when it arrives, when its confirmation opens, and again when the student presses Apply; the first failing check refuses it with that reason, and nothing is shown or changed:
  - `readOnly` while `ui.readOnly` (every action).
  - `panelOpen` while the setup panel is open, however it was opened (the Setup button or a guidance step, WM-73), for every action.
  - `busy` while the student is placing a fire line (first end placed, second not yet), for every action.
  - Setup changes (the wind, zone count and zone actions, and `useSetupFromRun`) and `placeSpark`: `busy` while a run is in progress (paused included, `simulation.runInProgress`), `locked` after a run has ended until Restart or Clear All (`setupEnabled` false).
  - `placeSpark`: `noSparksLeft` when every zone already has its spark (`remainingSparks` 0).
  - `placeFireLine`, `dropHelitack`: `notRunning` unless a run is in progress; `cooldown` while the tool's delay has not passed or two fire line markers already wait to be built.
  - `start`: `notReady` until the model is ready (cells loaded and a spark placed); `alreadyRunning` while running; `locked` after the run has ended.
  - `restart`: `notStarted` before the first Start.
  - `speed`: `notReady` until the model is ready.
  - `notAvailable` for a setting the author turned off (R3's flags, checked again here for callers that do not read the declaration, such as `window.test`) or terrain with three zones.
  - `useSetupFromRun`: `noRun` when no run has started in this visit (R11).
- **R7. Nothing to change.** An action whose effect would change nothing (the wind is already 20 MPH; the last run's setup is the current one) answers `applied` with no changes, without asking the student.

### Confirmation

- **R8. The student confirms each change.** A request that passes R6 and would change something opens a confirmation in a Wildfire dialog (the top bar's modal `Dialog`, which sits above coach marks): the title "Your tutor suggests a change", the changes listed one per line in the student's words ("Wind speed: 10 → 20 MPH", "Zone 2 vegetation: Shrub → Forest", "Start the model"), a line saying so when the change cannot be undone (R15), and the buttons **Apply** and **Not now**. Apply applies the change (after R6's last check). Not now, the dialog's close button, Escape and a click outside it decline it (`declined`).
- **R9. One confirmation at a time.** Requests that arrive while a confirmation is open wait in order and open one after another, each checked again as it opens (R6). A request the host withdraws (`cancelAiAction`, delivered as the handler's cancellation) closes its confirmation, or leaves the queue, without applying; no result is sent (LARA-235 R19).
- **R10. The confirmation never outlives its conditions.** While a confirmation is open the dialog is modal, so the student cannot change the model under it. If the model's state changes so that R6 would now refuse the request (a run burns out under a fire line request; a guidance step does not open the setup panel meanwhile, since it waits, R16), the confirmation closes and the request is refused with that reason.

### The last run's setup

- **R11. The last run's setup is kept.** Each time a run starts fresh (not a resume), Wildfire records the run's setup (zone count, zones, zone map and wind) in place of the one recorded before, and `useSetupFromRun` restores it. Like every setup change (R5), it keeps the current zone map when the zone count is unchanged and brings back the run's map only with the run's zone count, so it never moves the zone boundaries without listing a change. The recorded setup lives for the page visit: it is empty until the visit's first run starts, survives Restart and Clear All, and is not restored from the saved run, so a return visit starts empty.

### Results

- **R12. What changed.** `applied` carries one `{field, from, to}` per setting that changed, in the student's words: `windSpeed` (MPH), `windDirection` (degrees), `zoneCount`, `zoneN.terrain`, `zoneN.vegetation`, `zoneN.drought` (N from 1, display labels), `zoneN.sparks` (count), `sparks` (the total, when a zone count change drops sparks: which zone a spark lies in moves with the zone map), `zoneN.fireLine` (`to: "placed"`), `zoneN.helitack` (`to: "dropped"`), `run` (read from WM-72's run tracker, the single source of run state, in LARA-235's names `idle`, `running`, `paused` or `ended`; for example `start` from `idle` to `running`, `placeFireLine` from `running` to `paused`, `restart` to `idle`; "ready" names only the model-ready condition of R6, not a run state), and `speed` (labels). A coerced vegetation (R5), the zones a zone-count change resets, and sparks it drops are listed too.
- **R13. Refusal reasons** are the codes in R6 and R4 (`readOnly`, `panelOpen`, `busy`, `locked`, `noSparksLeft`, `notRunning`, `cooldown`, `notReady`, `alreadyRunning`, `notStarted`, `notAvailable`, `noRun`, `invalidParameters`). `failed` carries the error's message.

### Reversing a change

- **R14. Setup changes are reversed by a new request.** A setup change (the wind, zone count and zone actions, and `useSetupFromRun`) is reversed by new changes back to the `from` values its result reported (R12), one setting action per setting that changed, which the `AssistedChange` event also carries (R18). That reversal is an ordinary request, checked and confirmed like any other, and it is how this story meets the Jira criterion "the change can be undone". It sets the settings back; it does not put back what the change's own rules reset or dropped (the zones a zone count change reset to their defaults, sparks it dropped, a preset's own zone map). `speed` is reversed the same way, by another `speed`.
- **R15. What cannot be undone.** `placeSpark`, `placeFireLine`, `dropHelitack`, `start` and `restart` cannot be undone, and the confirmation says so before the student applies the change (R8). Clear All stays the student's way back from sparks and fire lines, as it is today for their own.

### A guidance step during a confirmation

- **R16. A guidance step waits for the confirmation.** A guidance step (WM-73) that arrives while a confirmation is open is reported `waiting` and shown when the confirmation closes, checked again then as if it had just arrived. The release comes a task after the close, as WM-73's release behind the chat bubble does. If Hazbot's chat bubble is open when the confirmation closes, the step keeps waiting until Hazbot closes, as a step behind the chat bubble does on WM-73's branch (`docs/guidance.md`, "Statuses"); a step held behind the chat bubble likewise stays waiting while a confirmation is open, and a step that waits behind several confirmations in a row reports `waiting` once. So a step is never drawn under the dialog's backdrop, and a panel step never opens the setup panel under a pending change (which R10 would refuse as `panelOpen`). This story adds the wait to WM-73's guidance controller, as WM-74's Jira says, and updates `docs/guidance.md` to match.

### Logging

- **R17. The same events, flagged.** An applied action logs the production events the student's controls log for the same change, with `assisted: true` and the request's `changeId` added to each payload: `WindUpdated` (`{speed}` in MPH and `{angle, direction}`, as the wind control logs them), `ZoneUpdated {zone, terrain?, vegetation?, moisture?}` (zero-based `zone` and data labels, as the panel logs them; one event per changed zone), `ZonesCountChanged {count}`, `SparkPlaced {x, y, elevation}`, `SimulationStopped` and `FireLineAdded` for a fire line, `Helitack {x, y, elevation}`, `SimulationStarted` for start (a running model refuses it, R6), `SimulationEnded` and `SimulationRestarted` for restart, `SpeedChanged`, and `FireLineCanceled` when an armed Fire Line tool is canceled (R5). No setup-panel event (`TerrainPanel*`) is logged, since no panel was used. Hazbot's engine therefore sees an assisted helitack drop and an assisted run's setup exactly as it sees the student's own.
- **R18. One summary event per request.** Every request the module receives logs one `AssistedChange` event once its outcome is known: `{changeId, action, parameters, source, turnId?, status, reason?, changes}`, plus, for an applied change that a later request can change back (R14), its `from` values as top-level scalar fields (`parameters` keeps only the action's declared parameter names, since R4 ignores the rest), where `status` is `applied`, `declined`, `refused`, `failed` or `canceled` (withdrawn by the host), `changes` is what applied or, for a request the student saw and did not apply, what the confirmation showed, `source` is `tutor` or `test` (`window.test.actions`), and the `from` fields are `zoneCountFrom` (a number), `zone1From` to `zone3From` (the zone's earlier terrain, vegetation and drought labels that changed, at most 50 characters), `windFrom` ("10 MPH from N (0°)", the parts that changed) and `speedFrom`, each present only when that setting changed and each at most 64 characters. ForeverLearning sends a change back as ordinary setting changes to these values, one setting action per setting, confirmed like any other; Wildfire has no undo path. The fields are grouped by zone and wind, not one per setting, so a `useSetupFromRun` that changes every setting still fits the event's 12 top-level values. They are top-level scalars because each log reaches ForeverLearning as one between-turn event whose `details` are the log's `value` and `data` flattened as the context is (REPORT-216's activity buffer, `eventOfLog` in report-service's `functions/src/chat/fl/activity-buffer.ts`: dotted paths, at most 12 values kept shallowest first, strings cut to 64), so `data`'s own scalars, at depth 2, are kept before the nested `changes` and `parameters`. The event's top-level scalars stay within 12: the base fields (`changeId`, `action`, `source`, `turnId`, `status`, with `reason` only on a refusal or failure, which carries no `from` fields) are 5, and the most `from` fields one change has is 4 (a run's setup changing three zones and the wind, or the zone count, the two zones left and the wind; a zone that exists only after a count change has no earlier value), so at most 9. The event carries no `undoable` flag: whether a change can be reversed follows from its action, and the `from` fields appear exactly when it can. Its distinct name keeps it out of the Activity Player's 3 s coalescing with the student's own events; two `AssistedChange` events inside 3 s still coalesce with each other, so ForeverLearning sees only the later one, while each action result still carries its own changes (Self-Review, "Two summary events within 3 seconds reach ForeverLearning as one"). It is a no-op in Hazbot's `translate()`, pinned by a test.
- **R19. Documented.** `LOGGED-EVENTS.md` documents `AssistedChange`, and the `assisted` and `changeId` fields on the production events it lists, including that an assisted `SimulationStarted` counts as the student's run for Hazbot.

### The interactive API

- **R20. Declared and answered.** In runtime mode with `hostFeatures.aiConversation`, Wildfire's single `supportedFeatures` message (`supportedFeatures`, Background) carries `aiConversation: true` whatever `hazbotMode` is and whether or not Hazbot is available, and Wildfire sends `aiActions` (R3) and registers one action handler that runs each request through the module with `source: "tutor"`, the request's `turnId` and its cancellation. Outside an iframe, in report mode or without the host flag, it declares nothing new and behaves as it does without this story; since the features message is also built in report mode, the runtime-only rule is its own condition and no longer comes with Hazbot's availability. How the declared actions map onto ForeverLearning's draft `settings` declaration is open (Open Questions, "How a `set` directive reaches Wildfire's actions").
- **R21. Context.** WM-72's `buildWildfireAiContext` is Wildfire's single context builder, which every push and answer goes through: its `getAiContext` answers, Hazbot's chat turn context, and its run-change pushes with LARA-235's `run` field. This story extends that builder rather than building its own context, in the shape ForeverLearning's draft reads (Open Questions, "The snapshot's 12 values under ForeverLearning's draft"): each declared setting action's current value at the top level under the action's name, its `target_id` (`wind-speed` and `wind-direction` as whole numbers, MPH as the wind control shows it and degrees from 0 to 359; `zone-count` as a number; the zone settings and `speed` as their display labels, for example `"zone2-vegetation": "Forest"`), beside Hazbot's part as WM-72 builds it, and one more value, `simulation.state`, a string of at most 64 characters with whether the setup panel is open and each zone's sparks (for example "Setup panel closed. Sparks: 1, 0, 1"). REPORT-216's flattening (dotted paths, at most 12 values kept by depth and then alphabetically, strings cut to 64) keeps the top-level settings first, then Hazbot's two values (`hazbot.categoryId`, `hazbot.ruleSetId`), then `simulation.state` as room allows. With the zone count fixed by the author, as every preset in use has it, that is at most 9 settings (7 with a fixed elevation), so all 12 values are kept; with the zone count left to the student, at most 10 settings are declared at a time (R3), so the settings and Hazbot's two are kept and only `simulation.state` can drop. The last applied change is not in the context: its `from` values, which ForeverLearning needs to change a setting back, travel as the `AssistedChange` event's top-level fields (R18), which reach it in the next turn's `between_turn_activity`. `getAiContext` is answered whenever `aiConversation` is declared, and after each assisted request's outcome Wildfire pushes the fresh context with `setAiContext`. The context stays free-form (D1); REPORT-216's spec defines the flattening and the feedback-item key (`aiFeedbackItems`).

### Testing and docs

- **R22. The existing zone helpers keep their behavior.** `window.test.placeSparkInZone`, `placeFireLineInZone`, `placeHelitackInZone` and `zoneBounds` keep their signatures, synchronous behavior and logs, since Cypress and the Hazbot validation walks use them to stand in for the student; they share the module's zone geometry rather than their own copy.
- **R23. `window.test.actions`.** `window.test.actions` runs any action through the module (`run(name, parameters, {confirm})` returning a promise of the result, and `list()` returning the declarations R3 would send for this config), with `source: "test"`. `confirm` is `"prompt"` (the default: the same dialog the tutor's request opens), `"apply"` or `"decline"` (answered without showing it), so Playwright exercises the tutor's path with or without the dialog. It works outside an iframe and without a host.
- **R24. Docs.** `LOGGED-EVENTS.md` (R19) and the project `CLAUDE.md` (`window.test.actions`, with an example, beside the existing helpers).

## Technical Notes

- **Files (expected):** a new `src/ai/actions/` module (definitions, schemas, zone geometry, the field-level setup diff, the runner) beside WM-72's `src/ai/ai-turn.ts`; the last run's setup on `SimulationModel` (`src/models/run-setup.ts`); `src/models/run-controls.ts` (the extracted start, restart and speed functions); `src/components/bottom-bar.tsx` and `src/components/speed-control.tsx` (call them); the confirmation dialog component, mounted in `src/components/app.tsx`; the confirmation queue held by the module's runner; WM-73's `src/guidance/guidance-controller.ts` and `docs/guidance.md` (the wait, R16); `src/interactive-state.ts` (the features message, `aiActions`, the handler); WM-72's context builder (the `simulation` part, R21); `src/models/stores.ts` (`window.test.actions`, the shared geometry); `src/hazbot/wildfire/translate.test.ts`; `LOGGED-EVENTS.md`; `CLAUDE.md`.
- **Order of the logs.** An applied request logs its production events first and its `AssistedChange` last, so a reader of the log stream sees the summary after the changes it describes.
- **The 120 s action timeout** (LARA-235's `defaultAiActionTimeout`) bounds how long a confirmation stays open for a tutor's request; the host then sends `cancelAiAction` and R9 closes it. The host's timer starts when it sends the request, so a request queued behind another (R9) has that much less time once its dialog opens.
- **Downstream:**
  - The Activity Player routes `aiAction` only for actions Wildfire declared and returns each result, a late one included, to the asker (Background); nothing in R1 to R24 needs more from it than LARA-235's contract.
  - R3's names and parameters are the contract any caller that requests actions maps onto. No backend maps a tutor's output onto them yet: ForeverLearning's `set` directive is a draft (Background), and how it would reach these actions is open (Open Questions). The descriptions tell the tutor what it may ask, and a refused request's result gives the R6 reason (R13). The schemas are plain JSON Schema (`type`, `properties`, `required`, `enum`, `minimum`/`maximum`, and a top-level `anyOf` of `required` lists meaning "at least one of these"), so a backend validator accepts them as written; a consumer that cannot use the top-level `anyOf` may drop it, since Wildfire validates again (R4). A declared `zone` maximum is the config's (3 when the student picks the count); a zone the model does not have now is refused (R4).
  - WM-72 (merged): R20 widens the `aiConversation` condition in `supportedFeatures` (WM-72's `runtimeFeatures`, renamed by WM-73) and R21 extends `buildWildfireAiContext` with the setting values and `simulation.state`; its `HazbotChat*` events read `context.hazbot` and are unaffected.
  - WM-73 (lands first): R6's `panelOpen` reads `ui.showTerrainUI`, which `ui.openTerrainPanel` sets for a guidance step as the Setup button does, so it covers a panel a guidance step opened and left open. R6's `busy` and `locked` use the same `runInProgress` and `setupEnabled` as the controller's own refusals. The confirmation is not drawn in Hazbot's bubble, so it neither opens Hazbot nor ends a guidance step. A guidance step that arrives while the confirmation is open waits until it closes (R16); this story adds that wait to WM-73's guidance controller.

### ForeverLearning's draft against what exists

How `ap-setting-changes-draft-20261221` (Background) lines up with LARA-235's action messages in `lara-interactive-api` `1.16.0`, the Activity Player's action forwarding, and this story. Every "needs" outside Wildfire is outside this story's scope and is listed under Open Questions.

| Draft | What exists | Lines up | Needs |
|---|---|---|---|
| The interactive declares `settings` (`target_id`, `label`, `kind`, range or values) | `aiActions` declarations: `{name, label, description?, parameters}`, `parameters` a JSON Schema; the Activity Player forwards only declared actions | Both are a declaration the interactive owns, sent in full each time. An action with one parameter, `value`, whose schema is an `enum` of strings, an `integer` or `number` with `minimum`/`maximum` (`multipleOf` for a step), or a `boolean`, carries exactly a `choice`, `number` or `toggle` setting | Something builds `capabilities.settings` and adds `"set"` to `operations`: today the backend copies `target_ids` and `operations` from ForeverLearning's catalog (`interactiveParts` in report-service's `interactive-packet.ts`). R3's setting actions are one per setting, named by the setting's id, so they map one to one |
| A setting's `target_id` is also in `target_ids` | `target_ids` are guidance targets: WM-73's ten, filtered by the catalog, at most 16 | | A setting target must be a guidance target; WM-73's ten targets plus 9 or 10 settings exceed 16 (Open Questions, "Setting ids must also be guidance targets") |
| Each setting's current value in `snapshot` under its `target_id`, at most 12 entries in all | The snapshot is Wildfire's context flattened (R21) | R21 puts each declared setting's value at the top level under its `target_id`, which the flattening keeps first, with Hazbot's 2 and `simulation.state`: at most 12 for every preset in use | None in Wildfire |
| One `set` directive per reply: one `target_id`, one `value`, a `label` | `aiAction {name, parameters, turnId?}`; no label | A setting action takes `{value}` and is named by the `target_id` | The Activity Player turns a `set` directive into `aiAction {name: target_id, parameters: {value}}`. LARA-235's request has no field for the tutor's `label` |
| The confirmation is reserved, then rendered, or stale, unavailable or unknown, like a highlight; change only on the student's yes, after revalidating | R8's dialog, R6's three checks, R9's queue; the Activity Player reserves and reports receipts for guidance directives (AP-157) | R6's checks at arrival, at open and at Apply are the draft's revalidation | The Activity Player cannot tell from an `aiActionResult` whether the confirmation was shown: `refused` can come before the dialog (no receipt but stale) or at Apply (shown), and a `canceled` request sends no result |
| One `setting_change` event in the next turn's `between_turn_activity`, only when the confirmation was shown | Wildfire logs `AssistedChange` (R18), which reaches ForeverLearning as a between-turn event named `AssistedChange` with `actor: "student"` (REPORT-216's activity buffer) | The fields line up: `changeId` for `command_id`, `status` for `outcome`, `changes[].from`/`to` for `details` | Something writes the `setting_change` event with the `directive_id` the Activity Player holds; `authorization_ref` has no source |
| `outcome`: `applied`, `rejected`, `failed`, `unknown` | `status`: `applied`, `declined`, `refused`, `failed`, plus the host's `timeout`/`canceled` | `applied` to `applied`, `declined` to `rejected`, `failed` to `failed` | `refused` and a withdrawn request have no direct match |
| `kind` is `number`, `choice` or `toggle` | R3 also declares commands: `placeSpark`, `placeFireLine`, `dropHelitack`, `start`, `restart`, `useSetupFromRun` | | No `set` directive can ask for a command; they stay declared (Open Questions, "Commands have no kind in the draft") |
| A `choice` has fixed `values` | R5: allowed vegetation depends on the zone's terrain (no grass on Mountains); terrain only with two zones | | Either the declared values follow the current terrain and zone count (redeclared on each change) or the tutor may propose a value Wildfire refuses (R5) |
| A change the tutor makes is always credited to the tutor's suggestion | R17 logs the production events with `assisted: true`, which Hazbot's rules count as the student's (WM-74's Jira) | Research can tell them apart by `assisted` | None in Wildfire; the two count differently by design |

## Verification

- **Setters, async zones and restore** (throwaway jest test against `SimulationModel`, deleted): after `setWindSpeed` and `updateZones`, `dataReady` is false until `dataReadyPromise` resolves, then the cells carry the new vegetation; `setupSnapshotDiffers` reports the change; restoring the snapshot's wind and zones makes it report none; `setupChanged` stays false throughout (the setters never set it). Going from three zones to two kept two sparks; a third would have been dropped by `updateZones`' truncation.
- **Zone map** (same kind of test): with a preset map `[[1, 0]]`, `updateZones(zones)` replaced it with `[[0, 1]]`; `updateZones(zones, sim.zoneIndex)` kept it and cell 0 stayed in zone 1 (R5).
- **Fire line clamp** (same): two markers at x = 10,000 ft and `setFireLineMarker(1, 110000, …)` clamped the second end to 25,000 ft (`maxFireLineLength` 15,000), from the first end, which is why R5 centers a clamped line itself.
- **Dialog stacking at the embed's size** (Playwright, 576 by 435, `?hazbotRules=23&preset=plainsTwoZone`): with Hazbot's popover open (x 288 to 568, y 157 to 328, z-index 10001) the top bar's About dialog opened at z-index 10002 over it, and a real Escape closed the dialog and left Hazbot's popover open. The About dialog's paper fills 512 by 371 px of the frame at `maxWidth="lg"`, so the confirmation sizes itself smaller.

## Out of Scope

- Pausing as an action, Clear All, the vegetation key, the chart, and sparks at a chosen point (rather than a zone's center).
- Restoring sparks, fire lines or speed with `useSetupFromRun`.
- Restoring a previous state (an undo that puts back sparks, fire lines or a snapshot) is a separate future story.
- A per-embed switch that turns assisted changes off.
- The Activity Player, the chat backend and `lara-interactive-api`: any change ForeverLearning's draft needs there (Technical Notes, "ForeverLearning's draft against what exists") is a separate story's, and is listed under Open Questions.
- Accessibility work beyond what the MUI dialog already provides (no a11y scope in this repo).

## Open Questions

### RESOLVED: Which of WM-73 and WM-74 lands first
**Context**: WM-74's Jira has this story add the confirmation wait to WM-73's guidance controller ("this story adds that condition to WM-73's guidance controller"), which assumes WM-73 is merged first.
**Options considered**:
- A) WM-74 lands first without the guidance-controller step, and WM-73 adds the wait in its own controller
- B) WM-74 waits for WM-73 to merge, as the Jira assumes
- C) WM-74 lands first and the wait is dropped (R16 goes)

**Decision**: B (Doug). WM-73 lands first, and this story adds the wait to its guidance controller (R16). The spec builds on WM-73's branch; what depends on it as it stands (R16, R20, the Background's account of the branch, and line numbers in files WM-73 changes) is rechecked if WM-73 changes before it merges.

### RESOLVED: How a `set` directive reaches Wildfire's actions (R3, R20)
**Context**: ForeverLearning's draft sends one setting and one value per directive and wants a `settings` list with a kind and range per setting (Technical Notes, "ForeverLearning's draft against what exists"). R3's actions grouped several settings (speed and direction in one wind action; zone, terrain, vegetation and drought in one zone action), so they did not map one to one. Turning a directive into an `aiAction` and building `settings` are Activity Player and backend work, outside this story.
**Options considered**:
- A) Replace R3's grouped wind, zone, zone count and speed actions with one action per setting, named by its setting id, each taking `{value}` with a schema that is exactly a `choice`, `number` or `toggle` (for example `wind-speed`: integer 0 to 30; `zone2-vegetation`: an enum). The Activity Player maps a directive to `aiAction {name: target_id, parameters: {value}}`, and the backend derives `settings` from the schemas, with no change to `lara-interactive-api`. The commands stay as R3 has them.
- B) Keep R3 and add the per-setting actions beside it (two declarations for each setting)
- C) Keep R3 and have `lara-interactive-api` add a mapping from an action's parameters to settings in `IAiActionDeclaration` (a new `lara-interactive-api` release)

**Decision**: A (Doug). One declaration the Activity Player can forward as it does today, matching the draft's per-setting ids and REPORT-216's own setting vocabulary (`wind_speed`, `zone_vegetation`, ...), with no `lara-interactive-api` change; WM-74's Jira has the action shapes follow the settled directive design. "Use my last setup, but change the wind" is two requests (`useSetupFromRun`, then `wind-speed`), which the draft's one directive per reply needs anyway. R3 to R6, R14 and R18 use the per-setting names; R12's change fields and R18's grouped `from` fields are unchanged. The Activity Player and backend mapping are separate stories. B would declare each setting twice; C needs a new `lara-interactive-api` release.

### RESOLVED: The snapshot's 12 values under ForeverLearning's draft (R21)
**Context**: The draft wants each declared setting's current value in the snapshot under its `target_id`, and the snapshot holds 12 in all. R21's earlier shape (WM-74's Jira, "AI context"; Doug, 2026-12-04) had 10 values, none under a setting id: `zoneCount`, `setupPanelOpen`, `speed`, one string per zone, a wind string and `lastChange`, with Hazbot's 2. report-service's `flattenContext`, run as throwaway code, ranks values by depth and then alphabetically and keeps 12, so top-level settings outrank Hazbot's depth-2 values. Every preset in use fixes the zone count: two zones without a fixed elevation declare 9 settings, with one 7, three zones 9; with Hazbot's 2 and one more nested value, all 12 were kept. Only a zone count left to the student, with every possible zone's settings declared, reaches 12 settings, and then Hazbot's 2 were dropped.
**Options considered**:
- A) The settings' values at the top level under their ids, with Hazbot's 2; R21's zone and wind strings (which would repeat them) and `lastChange` go, and one `simulation.state` string keeps the setup panel and sparks as room allows
- B) Keep R21 as it was and declare fewer settings (for example wind, speed and zone count only)
- C) Keep R21 and ask ForeverLearning not to count the settings' values against the 12

**Decision**: A (Doug). It fits within the cap for every preset in use with no ForeverLearning change, and Hazbot's values stay as long as only the current zones' settings are declared (Open Questions, "Choices that depend on other settings"). The tutor loses only `lastChange`'s summary; the change's `from` values travel in the `AssistedChange` event (R18). B gives up most settings; C waits on ForeverLearning.

### RESOLVED: Setting ids must also be guidance targets
**Context**: The draft requires each setting's `target_id` to be in `target_ids`, and its checker refuses two settings with the same `target_id`. `target_ids` are guidance targets: report-service keeps the ids ForeverLearning's catalog lists for the page that Wildfire also declared, in catalog order, ignoring `visible`, and cuts the list at 16 (`interactiveParts`, `MAX_ADVERTISED_TARGETS`). WM-73 declares ten (Background): `restart-button`, `clear-all-button`, `terrain-button`, `spark-button`, `start-button`, `fireline-button`, `helitack-button`, `terrain-panel-container`, `terrain-next`, `terrain-wind`. Wildfire's settings are 9 or 10 (wind speed, wind direction and speed; the zone count when the author leaves it open; and per zone 3 settings with two zones or 2 with three), so 19 or 20 ids against the 16: 3 or 4 would be dropped, and the catalog's order, not Wildfire, decides which. Each new id also needs a new catalog version before it reaches the tutor (`docs/guidance.md`, "Declaring"). No existing target stands for one setting: `terrain-wind` covers both wind settings, `terrain-panel-container` the whole panel, and the speed control and zone controls have none.
**Options considered**:
- A) Ask ForeverLearning to drop the rule, so settings need no guidance target
- B) Declare each setting as a guidance target (the panel's and speed control's controls), cut to fit 16, and add them to the catalog
- C) Point each setting at an existing WM-73 target (fails: wind speed and direction would share `terrain-wind`, and most settings have no target)

**Recommendation**: A; Doug is asking Terry about the rule. If ForeverLearning keeps it, B, with where the new targets are built left to the next question.

**Decision**: Outside WM-74 (Doug): WM-74 declares no new guidance targets whatever the answer. Asked of ForeverLearning (item 4 of Doug's batch); if the rule stays, the next question applies.

### RESOLVED: Where the setting targets are built if ForeverLearning keeps the rule
**Context**: Only if the previous question ends in B. WM-73 puts targets beyond its ten anchors out of its scope (`docs/guidance.md`, "Out of scope") and is in review, and WM-74's Jira names no guidance targets, so declaring 9 or 10 more is in neither story as written. Each needs a `data-testid` on its control, an entry in the target table (`guidanceTargetSpecs`, typed by `ANCHOR_TESTIDS`), a label, visibility (most live on one panel step) and a panel step to open, and a new catalog version; and only 6 fit beside WM-73's ten.
**Options considered**:
- A) A new story after WM-74 (WM-74 ships its actions; the settings reach ForeverLearning's draft once the targets land)
- B) WM-74, with its Jira updated to say so
- C) A follow-up change to WM-73 before it merges

**Recommendation**: A. It keeps WM-74 within its Jira and WM-73's review unchanged, and the cut to 16 and the catalog order need ForeverLearning's input first.

**Decision**: A, a new story after WM-74 (Doug), if ForeverLearning keeps the rule.

### RESOLVED: The tutor's confirmation label and whether it was shown (R8)
**Context**: Waiting on ForeverLearning: whether the setting-changes release can be live for Wildfire's pages this sprint decides whether this is needed at all. The draft is opt-in ("Your client turns it on by declaring `"set"`"), so WM-74's acceptance criteria are met without it, but a student can ask the tutor for a change only once it is wired end to end (report-service, the Activity Player and lara as well). In the draft the tutor writes the confirmation (`label`, "Set the **wind speed** to 10 mph?") and the Activity Player reports it rendered, or stale or unavailable when it was never shown, in which case no event is sent. LARA-235's `aiAction` has no label, and its `aiActionResult` does not say whether the confirmation was shown: R6 can refuse before the dialog opens or at Apply, and a withdrawn request sends no result. WM-74's Jira makes the confirmation Wildfire's own modal dialog.
**Options considered**:
- A) `lara-interactive-api` adds an optional `label` to the action request and an optional `shown` flag to the result (a new release); Wildfire's dialog shows the tutor's label as its question, above R8's own list of changes, and reports `shown`
- B) The Activity Player shows the confirmation in the chat panel and sends the `aiAction` only on the student's yes, which Wildfire applies without its dialog
- C) No change to `lara-interactive-api`: Wildfire ignores the label and the Activity Player infers `shown` from the status (`applied` or `declined`)

**Recommendation**: A. B contradicts the Jira's own dialog; C misreports a refusal at Apply and a withdrawal after the dialog opened.

**Decision**: Outside WM-74 (Doug): WM-74's dialog shows its own question and R8's list of changes. Asked of ForeverLearning (items 5 and 7); if the release comes and the label is wanted, A follows as a `lara-interactive-api` release and a small Wildfire change.

### RESOLVED: Who writes the `setting_change` event, and how outcomes map
**Context**: Waiting on ForeverLearning: whether the setting-changes release can be live for Wildfire's pages this sprint decides whether this is needed at all. The draft is opt-in ("Your client turns it on by declaring `"set"`"), so WM-74's acceptance criteria are met without it, but a student can ask the tutor for a change only once it is wired end to end (report-service, the Activity Player and lara as well). The draft's event carries the `directive_id`, which only the Activity Player holds, and an `authorization_ref` for the student's answer, which nothing produces today. Wildfire's `AssistedChange` reaches ForeverLearning as an event named `AssistedChange` with `actor: "student"` (R18). LARA-235's statuses are `applied`, `declined`, `refused` and `failed`, plus the host's `timeout` and `canceled`; the draft's are `applied`, `rejected`, `failed` and `unknown`.
**Options considered**:
- A) The Activity Player writes `setting_change` from the action result it receives: `applied` to `applied`, `declined` to `rejected`, `failed` and a refusal after the confirmation was shown to `failed` (with `to` equal to `from`), a withdrawal after it was shown to `unknown`, and nothing when it was never shown; `command_id` is Wildfire's `changeId`, and `authorization_ref` an id the Activity Player gives the result. `AssistedChange` stays a Wildfire log.
- B) The backend turns Wildfire's `AssistedChange` log into `setting_change`, which needs the `directive_id` passed down to Wildfire and back
- C) Wildfire logs `setting_change` itself in the draft's shape

**Recommendation**: A. The Activity Player already holds the directive and the receipts; Wildfire only needs to return `changeId` and the `shown` flag of the previous question.

**Decision**: Outside WM-74 (Doug): Wildfire already returns the `changeId` A needs, and writing the event is the Activity Player's. Asked of ForeverLearning (item 6).

### RESOLVED: Commands have no kind in the draft (R3)
**Context**: WM-74's Jira lists placing a spark, fire line or helitack drop, start, restart and "using the last run's setup" among the declared actions. The draft's kinds (`number`, `choice`, `toggle`) are settings only, so no `set` directive can ask for these.
**Options considered**:
- A) Declare them as R3 has them, reachable from `window.test.actions` and any caller that sends an `aiAction`; ask ForeverLearning whether a command kind is planned
- B) Drop them from this story

**Decision**: A (recommendation; no decision needed). WM-74's Jira lists them among the declared actions, and declaring them costs nothing; whether a command kind is planned is a question for ForeverLearning.

### RESOLVED: Choices that depend on other settings (R3, R5)
**Context**: A `choice` setting lists fixed `values`, but which vegetation a zone allows depends on its terrain (no grass on Mountains, forest with suppression only on Mountains), and terrain is settable only with two zones. R3 declares the list once per visit.
**Options considered**:
- A) Declare the values allowed now and send the declaration again after each change to a zone's terrain or the zone count, so the tutor never proposes a value Wildfire would refuse
- B) Declare every value the author allows and refuse the rest at arrival (R5), which the Activity Player reports as a confirmation never shown

**Decision**: A (Doug). The tutor only sees choices it can make, and the snapshot stays within 12 with the zone count left to the student (10 settings and Hazbot's 2). The host replaces an interactive's action list on each `aiActions` message and refuses an action no longer declared as `undeclared` (lara's `ai-manager.ts`, `handleActions`), and a MobX reaction with a structural comparison, as WM-73's guidance targets use, sends the list only when it changes. B would let the tutor propose values Wildfire refuses, and with the zone count left open its 12 settings push Hazbot's values out of the snapshot.

### RESOLVED: Judgment call: the confirmation is Wildfire's own dialog, not Hazbot's bubble
**Context**: WM-74's Jira says "The confirmation is Wildfire's own modal dialog and never opens Hazbot", agreeing with this decision; design.md says "in Hazbot's bubble or a small prompt".
**Options considered**:
- A) A modal Wildfire dialog (the top bar's `Dialog`)
- B) Hazbot's bubble, through `ui.openHazbot` with a new bubble value

**Decision**: A. The Hazbot button exists only with a rule set (`hazbotAvailable`), and setting changes must work without one (856 has no Hazbot). `ui.openHazbot` does nothing while Hazbot is open (WM-72), which is exactly when a tutor reply in the chat bubble is followed by its setting change, and a guidance step arriving over a non-chat bubble closes it (`ui.replaceHazbotCoachMark`, `docs/guidance.md`, "Statuses"), which would decline the change. A modal dialog sits above coach marks, leaves both alone, and keeps the student from changing the model under the confirmation (R10).

### RESOLVED: Judgment call: the existing `window.test` zone helpers stay student stand-ins
**Context**: The Jira text says `window.test` uses the same actions so Playwright exercises the tutor's path.
**Options considered**:
- A) Add `window.test.actions` over the module; keep the zone helpers' behavior, sharing the module's geometry
- B) Reimplement the zone helpers as actions

**Decision**: A. The helpers are synchronous and stand in for the student (Cypress checks button states right after `placeSparkInZone`; the validation walks need unflagged logs and no dialog); as actions they would become asynchronous, confirmable, state-checked and flagged `assisted`. `window.test.actions` gives Playwright the tutor's exact path.

### RESOLVED: Judgment call: requests that arrive together wait in a queue
**Context**: One tutor reply may carry two changes ("use my last setup, but change the wind").
**Options considered**:
- A) Queue them and confirm one after another
- B) Refuse a request while another is being confirmed
- C) Show all pending changes in one dialog

**Decision**: A. B makes the tutor's second change fail for no reason the student sees; C needs one Apply to answer several host requests, each of which needs its own result. Each queued request is checked again as it opens (R9), so the second sees the first's effect.

### RESOLVED: Low confidence: helitack drops, start and restart cannot be undone (R14)
**Context**: The Jira acceptance criteria say "the change can be undone". A helitack drop rewrites cells at once and the engine keeps no history; start begins a run that undo cannot unrun; restart discards the run. Making them undoable would need a full model snapshot (cells, engine, chart) or would redefine undo as a different action (pause for start).
**Options considered**:
- A) Not undoable; the confirmation says so before the student applies (R8, R14)
- B) Undo for start means pause, and for restart nothing; helitack stays not undoable
- C) Don't offer helitack, start and restart as actions at all

**Decision**: A (Doug, 2026-12-03). All three are offered; the confirmation says the change cannot be undone before the student applies it (R15).

The 2026-12-03 decision that undo means reversing (Undo means reversing, not restoring) extends "cannot be undone" to sparks and fire lines.

### RESOLVED: Undo means reversing, not restoring (R14)
**Context**: The Jira acceptance criteria say "the change can be undone". Restoring state (removing a spark, taking back a fire line, restoring a setup snapshot, checking that nothing has changed since, and logging restored settings that Hazbot's rules count as the student's) is a new capability for the model, not part of a 3-point story.
**Options considered**:
- A) The restore-based undo as drafted: an Undo notice, a declared `undoLastChange`, and a snapshot of what each change touched
- B) Undo means reversing: a setup change or a speed change is reversed by a new request back to the reported `from` values; sparks and fire lines, like helitack drops, start and restart, cannot be undone
- C) No undo in this story

**Decision**: B (Doug, 2026-12-03). R14 and R15 say what reverses and what cannot; restoring a previous state is a separate future story (Out of Scope).

### RESOLVED: A guidance step that arrives while the confirmation is open
**Context**: The confirmation is a modal dialog stacked above coach marks (the top bar's `Dialog`, `calc(var(--coachmarks-z-index) + 1)`; checked in Playwright: the About dialog drew at z-index 10002 over Hazbot's 10001 popover, behind MUI's dimming backdrop). WM-73's guidance controller draws a guidance step at once unless Hazbot's chat bubble is up (`docs/guidance.md`, "Statuses"). One tutor reply can carry both a highlight and a setting change, so a step arriving while the student is deciding is likely. Today it would be drawn under the backdrop, where it is dimmed and its Next button cannot be clicked, and reported `shown`. A panel step would also open the setup panel under the dialog, which refuses the pending change as `panelOpen` (R10). Every option changes WM-73's behavior, so this is Doug's call.
**Options considered**:
- A) WM-73 defers a step while a confirmation is open, as it does behind Hazbot's chat bubble: `waiting` at once, drawn (or refused) when the dialog closes. WM-74 exposes whether a confirmation is open (`getSettingActions()?.confirmation`).
- B) WM-73 answers such a step `cannotShow` with reason `busy`; the tutor can send it again.
- C) Leave both as specified: the step is drawn under the dialog, and a panel step cancels the change.

**Decision**: A (Doug's delegate, 2026-12-03). B loses the step, and the host's tour ends on `cannotShow`; C draws the step under the modal backdrop, where its Next button cannot be clicked. WM-73 lands first, so this story implements the wait (R16): WM-73's guidance controller holds a step while Hazbot's chat bubble or a confirmation is open (`getSettingActions()?.confirmation`), and releases it a task after the confirmation closes, unless the chat bubble or another confirmation is up by then, checked again as if it had just arrived. `docs/guidance.md` is updated with it.

### RESOLVED: Low confidence: assisted changes are offered wherever the host offers AI (R20)
**Context**: R20 declares the actions on every Wildfire embed whose host advertises `hostFeatures.aiConversation`, with no author switch. Hazbot's rules then count a tutor-made setup as the student's own run (by the Jira's design), which matters on pages where the rules assess the student's own exploration. No tutor sends setting changes yet: ForeverLearning's `set` directive is a draft (Background).
**Options considered**:
- A) Declare wherever the host offers AI, as drafted
- B) Declare only where the author opts in (a URL setting, authored into 855 and 856)
- C) Declare by default, with an `*Available=false` switch authors can use to turn it off

**Decision**: A. The Jira criterion is unconditional ("Wildfire declares its setting actions"), WM-72's decision note anticipates this story widening the declaration, and "Hazbot's rules still see them" is itself a criterion. No tutor produces action requests today (ForeverLearning's `set` directive is a draft, Background; OpenAI has no directive path), and nothing changes until the student presses Apply. An author switch is additive later (Out of Scope).

### RESOLVED: Which code builds the context the tutor receives (R21)
**Context**: WM-72's run-change pushes carried only Hazbot's context plus `run`, and LARA-235 R16 makes each push replace the previous context, so a run change (an assisted start included) would have dropped this story's simulation context.
**Options considered**:
- A) WM-72 creates the single Wildfire context builder every push goes through; WM-74 extends it with its `simulation` part
- B) WM-74 owns its own builder and rewires WM-72's pushes onto it

**Decision**: A (Doug, 2026-12-04). WM-72 created the builder (merged); R21 extends it.

### RESOLVED: Run state names (R12, R21)
**Context**: The `simulation` part reported its own run state as `ready`, `running`, `paused` or `ended`, while the typed `run` field in LARA-235's spec names the state before a run `idle`, so one context would have named the same state twice under different names.
**Options considered**:
- A) Keep WM-74's own run state beside LARA-235's `run`
- B) Drop the `simulation` part's run state, and use LARA-235's names in R12's `run` changes

**Decision**: B (Doug, 2026-12-04). The `simulation` part carries no run state, since LARA-235's `run` is in the same context through the shared builder. R12's `run` changes use `idle`, `running`, `paused` and `ended`; "ready" stays only for the model-ready button condition (cells loaded and a spark placed).

### RESOLVED: Where run state comes from (R12, R21)
**Context**: WM-74's plan defined its own `runState` mapping and had WM-72's run tracker take its state from it, which would make WM-72 (built first) depend on code WM-74 defines.
**Options considered**:
- A) WM-74 defines the mapping and WM-72's tracker consumes it
- B) WM-72's run tracker is the single source; WM-74 reads run state from it

**Decision**: B (Doug, 2026-12-04). WM-72 must not depend on anything WM-74 defines. The single source of run state is WM-72's run tracker, which reads the simulation model and is exposed through the shared context builder's `run`. WM-74 reads run state from that tracker rather than defining its own; if WM-74 needs detail the tracker lacks, it adds a field to WM-72's tracker in WM-74's own work, keeping LARA-235's state names.

### RESOLVED: The `simulation` context fits ForeverLearning's 12 values (R21)
**Context**: REPORT-216 flattens context to dotted paths and keeps 12 values, shallowest first. A nested `simulation` part (a list of zone maps, a wind map, `lastChange` with its list of changes) gave 19 to 27 values with Hazbot's 2, so zones 2 and 3, every zone's vegetation and the `from` values undo relies on were dropped.
**Options considered**:
- A) Keep the nested part and accept the cut
- B) One string per zone, wind as one string and the newest change as one string, beside the scalars; a change too long for 64 characters takes two values, a summary and its `from` values

**Decision**: B (Doug, 2026-12-04; WM-74's Jira, "AI context"), then refined the same day: a change's `from` values for a zone-count change or a run's setup across several zones run to about 160 characters, which no context value can hold, so they moved out of the context into the `AssistedChange` event as one top-level scalar per zone, wind, speed and zone count (R18), and `lastChange` stays a short summary. Measured with a throwaway copy of REPORT-216's leaf walk: 10 values with three zones, all at depth 2. The context's shape is since replaced by the settings' own values (Open Questions, "The snapshot's 12 values under ForeverLearning's draft"); the `from` fields in R18's event stand.

### RESOLVED: An assisted setup change keeps a preset's own zone map (R5)
**Context**: The panel's save calls `updateZones(zones)` without a `zoneIndex`, which replaces a preset's own zone map with the default split even when the zone count is unchanged (`saved-state.ts:46-48` records this). R5 has the assisted change keep the current map instead, so an assisted and a manual change of the same setting can leave different zone maps.
**Options considered**:
- A) Keep the current map when the count is unchanged (as drafted)
- B) Match the panel exactly, including the map reset

**Decision**: A (Doug, 2026-12-03; WM-74's Jira, "Panel rules": a setup change that keeps the zone count keeps the current zone map, including an authored one, and does not copy the panel's reset at `terrain-panel.tsx:131`). The map is not a setting either path asks about; changing it silently would move the zone boundaries under the student's sparks. Saved-run restore already passes the preset's map back (`saved-state.ts:229`), the precedent for keeping it. For presets without their own map (`DEFAULT_ZONE_DIVISION`, `simulation.ts:21-28`) the two paths give the same result.

### RESOLVED: "Use setup from run" reads the last run only (R11)
**Context**: The Jira asks only for the last run's setup ("using the last run's setup", "use my last setup, but change the wind"); a run number and a list of every run's setup go past the sprint goal.
**Options considered**:
- A) A list of every run's setup in the visit, with a `run` parameter choosing one
- B) The last run's setup only

**Decision**: B (Doug, 2026-12-03, goal check). `useSetupFromRun` takes no parameters; `SimulationModel` keeps one snapshot of the last run's setup (R11), and `noRun` means no run has started in this visit.

### RESOLVED: The tutor context carries no per-action availability (R21)
**Context**: R21's context reported, for each declared action, whether it was allowed now or the R6 reason it would be refused. The tutor already gets that reason in the result of each refused request (R13), and the declarations' descriptions state each action's limits.
**Options considered**:
- A) Report per action whether it is allowed now
- B) No availability, since each refused request returns its reason

**Decision**: B (Doug, 2026-12-03, goal check). R21 kept the rest of the simulation context; its shape is since replaced (Open Questions, "The snapshot's 12 values under ForeverLearning's draft"), and the last change's `from` values travel in R18's event.

## Self-Review

Roles: senior engineer, QA engineer, education researcher, student, host author (AP-157), interactive author (WM-72, WM-73). Each finding was checked against the code before it was written; all were fixed in place.

### Senior Engineer

#### RESOLVED: A zone's center can fall in another zone
`zoneBounds` (`src/models/stores.ts:48-66`) is the zone's bounding box, and the presets include an image zone map (`complexZones.png`, `presets.ts:83`) whose zones need not be convex, so a spark "in zone 2" at the box's center could land in zone 1. R5 now moves the point to the nearest cell of the named zone when the center falls outside it. The `window.test` helpers keep the plain center (R22).

### QA Engineer

#### RESOLVED: A click outside the dialog was not covered
The top bar's `Dialog` passes `onClose` straight to MUI's `Dialog` (`top-bar/dialog.tsx`), which also calls it on a backdrop click. R8 now lists that click among the ways to decline.

### Education Researcher

#### RESOLVED: The summary event would log whatever the tutor sent
R4 ignores unknown parameters, but R18 logged `parameters` as received, so an unbounded tutor-supplied object could reach the research logs. R18 now keeps only the declared parameter names.

### Host author (AP-157)

#### RESOLVED: A queued request has less time than its timeout suggests
LARA-235's AI manager starts an action's timeout when it posts the request. A request waiting behind another confirmation (R9) spends part of its 120 s in the queue. Technical Notes now say so; nothing changes in behavior, since the cancel closes it either way.

### Review round 2 (scope against the Jira story, then code)

Roles: product manager (scope against WM-74's Jira text), senior engineer, student, interactive author (WM-72, WM-73). Each finding was checked against the code or the neighboring specs before it was written. Scope findings that are judgment calls are left OPEN; the rest were fixed in place.

### Senior Engineer

#### RESOLVED: Disarming an armed Fire Line tool skipped its `FireLineCanceled` log
The runner cleared `ui.interaction` before applying, so the run controls' own `cancelFireLinePlacement(..., "start")` found the tool disarmed and logged nothing, while the student's Start on a paused run with the tool armed logs `FireLineCanceled {reason: "start"}` (`bottom-bar.tsx:291`; checked in a throwaway jest test against the real `cancelFireLinePlacement`). R5 now has the action cancel the tool as the buttons do; the runner's `disarmTools` calls `cancelFireLinePlacement` with the matching reason.

### Student

#### RESOLVED: The confirmation showed fractional degrees
The wind dial sets fractional directions (`WindDial`'s `(value * 360 + 180) % 360`), and `describeChange` printed them raw ("from SE (133.66°)"). It now rounds the degrees it shows; the result's `changes` keep the model's value.

### Product Manager (scope)

The Jira story asks for the declared actions it lists, student confirmation, an exact result, undo, refusals returned to the tutor, flagged logs plus one summary event, and `window.test` on the same path. Every requirement traces to one of those, to LARA-235's contract (R20, R21: declaring `aiConversation` outside chat mode obliges Wildfire to answer `getAiContext`), or to design.md section 20 (the zone actions wrapping the `window.test` zone helpers). The nearest-cell zone point is an implementation choice for how those actions place a spark, fire line or helitack drop "in a zone" (the Jira's zone placement) when an irregular zone map puts the zone's box center in another zone. Two pieces went beyond all three, the tutor's `undoLastChange` and seeding run setups from the saved run; both were raised as questions and both are cut (below).

#### RESOLVED: `undoLastChange` as an action the tutor can request
**Context**: The story's undo is the student's ("see what changed, and undo it"), and the Jira lists the declared actions without an undo. R3 also declares `undoLastChange`, so the tutor can undo through a confirmation (the drafted undo requirement's last sentence), and R21's context carries whether the last change can still be undone. The student's Undo button runs the same module path either way; dropping the declaration removes one row from R3, that last sentence, `undoDeclaration` from `declarations()` and its context flag, and keeps everything the button needs. A student who types "undo that" to the tutor is the case the declaration serves.
**Options considered**:
- A) Keep it: the tutor can undo on request, with a confirmation, as drafted
- B) Undo stays the student's: the Undo button only; `undoLastChange` is not declared, and the context still reports the last change without `canUndo`

**Decision**: Superseded. `undoLastChange` is not declared, because undo means reversing (Doug, 2026-12-03; Undo means reversing, not restoring): "undo that" becomes the tutor's request back to the `from` values in the last change's result, which R18's event also carries. The earlier decision, also of 2026-12-03, was A.

#### RESOLVED: Seeding run setups from the saved run on a return visit (R11)
**Context**: The Jira asks for "a structured snapshot at start" so `useSetupFromRun` has a setup to restore. The draft of R11 also seeded the recorded run setups, in runtime mode, from the saved run in `initInteractive` (validated as report mode does), so "use my last setup" would work on a return visit before any run in this visit. That added `runSetupFromSaved`, `seedRunSetup` in `interactive-state.ts` (runtime reads only `questionsUnlocked` from the saved state today, `interactive-state.ts:47-55`) and two tests. Without it, `useSetupFromRun` answers `noRun` until the student's first run in the visit.
**Options considered**:
- A) Keep the seeding, as drafted
- B) Trim it: the recorded setup starts empty each visit; the return-visit case is a later addition if a teacher or the tutor asks for it

**Decision**: B (Doug, 2026-12-03). The Jira and design.md section 20 ask only for a snapshot stored at run start; carrying setups across visits was added while drafting, and it would have made runtime init wait on the cell load and validate the saved state, which runtime mode does not do today.

### Interactive author (WM-72, WM-73)

#### RESOLVED: WM-72's and WM-73's specs still describe the confirmation in Hazbot's bubble
**Context**: This spec draws the confirmation in Wildfire's own dialog (Judgment call: the confirmation is Wildfire's own dialog). WM-72's spec (specs/WM-72-hazbot-chat-mode/requirements.md in wildfire-model, Technical Notes, Downstream; its implementation spec's Review Round 1) says WM-74's confirmations open through `ui.openHazbot` with their own bubble value, and WM-73's spec said a confirmation drawn in Hazbot's bubble ends a guidance step as `replaced` (that spec is since mined into `docs/guidance.md`, which names the confirmation as a dialog of its own). Neither builds anything only for WM-74 (`openHazbot` serves WM-72's own chat and rules opens), so no code depends on the old note; only the prose is stale. Editing either spec is outside this story.
**Options considered**:
- A) Update both downstream notes to say WM-74's confirmation is its own modal dialog and never opens Hazbot (prose only)
- B) Leave them: they are phrased as possibilities, and this spec is the authority on WM-74's confirmation

**Decision**: A (Doug, 2026-12-03). Both downstream notes were updated outside this spec; `docs/guidance.md` already names WM-74's confirmation as the dialog the wait covers (R16).

### Review round 3

Roles: product manager (scope against WM-74's Jira text), senior engineer, education researcher, tutor integrator (Activity Player and report-service). Each finding was checked against the code here and in the neighboring repos before it was written. The scope check found no requirement without a source in the Jira text, LARA-235's contract or a recorded decision. Factual errors were fixed in place: R17 listed `SimulationStopped` for `start`, which a running model refuses (`alreadyRunning`), and omitted the `FireLineCanceled` an assisted disarm logs (R5), which `cancelFireLinePlacement` logged without the `assisted` flag R17 asks for; R18 counted at most 5 `from` fields, but `setupChanges` reports only the zones after a change, so a zone that exists on one side only has no earlier value and the most is 4; two line references in Background and Review round 2 had moved. The code fixes are in implementation.md's Self-Review, Review round 3.

### Tutor integrator

#### RESOLVED: Two summary events within 3 seconds reach ForeverLearning as one
**Context**: R18 gives the summary event its own name to keep it out of the Activity Player's 3 s coalescing with the student's events, but the Activity Player coalesces by interactive and event name (`coalesceKey` in activity-player's `chat-log-forwarder.ts`, newest payload wins), so two `AssistedChange` events within 3 s also merge. The Jira's own example, "use my last setup, but change the wind", is two queued requests (R9); a student who presses Apply on both within 3 s leaves ForeverLearning only `wind-speed`'s event, so the `useSetupFromRun` change's `from` values, which R14 and R18 rely on to change it back, never reach it. The action result still carries every change's `from` values to the asker (R12).
**Options considered**:
- A) Accept and document it in R18 and `LOGGED-EVENTS.md`: of several assisted changes inside 3 s, ForeverLearning sees only the last summary; the action results stay complete
- B) Ask for the Activity Player to exempt `AssistedChange` from its coalescing (a separate Activity Player story, as its own docs suggest for run events), with A documented until then
- C) Name each summary event after its action (`AssistedChange.wind-speed` and so on), which narrows the merge to two of the same action (a change to the event the Jira names)

**Decision**: A (recommendation; no decision needed). Under ForeverLearning's draft a reply carries at most one `set` directive, so two applied tutor changes inside 3 s need two replies the student confirms within 3 s, which is unlikely; the action results stay complete, and B is Activity Player work outside this story. R18 and `LOGGED-EVENTS.md` say that of several assisted changes inside 3 s, ForeverLearning sees only the last summary.
