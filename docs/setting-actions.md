# Setting actions

Wildfire offers its simulation settings as actions a tutor in the Activity Player can ask to change: the wind, each zone's terrain, vegetation and drought, the zone count where the author leaves it open, a spark, a fire line or a helitack drop in a zone, start, restart, speed, and the last run's setup. The student confirms each change in a dialog, the result says exactly what changed, and an assisted change logs the same events as the student's own with an `assisted` flag. The contract is lara's `interactive-host-guide.md`, section 7 "Guidance and AI messages", with the field shapes in `lara-interactive-api`'s types (`setAiActions`, `setAiActionHandler`, `setAiContext`, `setAiContextHandler`).

The code is `src/ai/actions/`: `definitions.ts` (one definition per action: what it declares, its state rules, its current value and its plan), `setting-actions.ts` (the runner and its queue), `schema.ts` (the parameter schemas and their validator), `setup.ts` (the field-level setup diff and applying a setup), `zone-geometry.ts`, `change-text.ts`, `describe-change.ts` and `instance.ts`. The run controls the bottom bar and the actions share are `src/models/run-controls.ts`; the dialog is `src/components/assist/`; `src/ai/connect-ai.ts` connects the runner to the host. Nothing in the runner depends on the interactive API, Hazbot or which caller asks: the host's requests and `window.test.actions` run through the same code.

## Declaring

- In runtime mode, when the host's `initInteractive` carries `hostFeatures.aiConversation`, the one `supportedFeatures` message carries `aiConversation: true`, whatever `hazbotMode` is and whether or not Hazbot is available. Wildfire then sends its declarations, registers one action handler, and answers `getAiContext`. Outside an iframe, in report mode, or without the host flag it declares nothing.
- The declarations follow the current setup and are sent again only when they change (a MobX reaction with a structural comparison): only the zones the model has now, terrain only while it has two zones and no `config.elevation`, and each zone's vegetation values for its current terrain. A change by the setup panel, Clear All, an assisted change or `useSetupFromRun` can change them. The host replaces its list on each message and refuses an action no longer declared.

| Action | Parameters | Declared when |
|---|---|---|
| `wind-speed` | `value` integer 0 to 30 (MPH as the wind control shows it) | always |
| `wind-direction` | `value` integer 0 to 359, degrees the wind blows from (0 from the north) | always |
| `zone-count` | `value` 2 or 3 | only when `config.zonesCount` is undefined |
| `zone1-terrain`, `zone2-terrain` | `value` `Plains`, `Hills` or `Mountains` | without `config.elevation`, while the model has two zones |
| `zone1-vegetation` to `zone3-vegetation` | `value` `Grass`, `Shrub`, `Forest` or `Forest with Suppression` | for each zone the model has; `Grass` only off Mountains, `Forest with Suppression` only on Mountains and with `forestWithSuppressionAvailable` |
| `zone1-drought` to `zone3-drought` | `value` `No Drought` to `Severe Drought` | as vegetation, without `droughtIndexLocked`; `Severe Drought` only with `severeDroughtAvailable` |
| `speed` | `value` `0.5x`, `1x` or `2x` | always |
| `useSetupFromRun` | none | always |
| `placeSpark` | `zone` | always |
| `placeFireLine` | `zone` | with `fireLineAvailable` |
| `dropHelitack` | `zone` | with `helitackAvailable` |
| `start`, `restart` | none | always |

- Each setting is its own action, named by the setting's id and taking one parameter, `value`, whose schema is an integer range or a list of labels: the shape of ForeverLearning's `number` and `choice` settings, so a setting directive maps onto an action by its id. At most 10 setting actions are declared at a time. Names and values are what the student sees: zones numbered from 1, display labels, MPH as shown. Each label is the setting's on-screen name and each description states its limits for the tutor.
- The schemas use a small subset of JSON Schema (integer ranges, string enums, `required`, and a top-level `anyOf` of `required` lists), validated by `schema.ts` against the same objects that are declared, so the declaration and the check cannot disagree.

## Running a request

- **Validation.** Parameters are checked against every value Wildfire understands, not only the narrowed declaration, since a caller such as `window.test` may not read it and a request may arrive just before the list changes. A wrong type, a value out of range, a vegetation the zone's terrain does not allow, or a zone the model does not have now is refused as `invalidParameters`; a value the author turned off, or terrain with three zones, is `notAvailable`. Extra parameters are ignored, and the logged `parameters` keep only the declared names.
- **State checks**, on arrival when no other request is queued or open, when the request's turn in the queue comes, and again on Apply; the first that fails refuses the request with its reason, and nothing is shown or changed:
  - every action: `readOnly`; `panelOpen` while the setup panel is open, however it was opened (the Setup button or a guidance step); `busy` while the student is part way through a fire line;
  - setup changes and `placeSpark`: `busy` during a run (paused included), `locked` after a run until Restart or Clear All, `notReady` while the cells are still loading a zone change; `placeSpark` also `noSparksLeft`;
  - `placeFireLine` and `dropHelitack`: `notRunning` outside a run, `cooldown` while the tool's delay runs or two fire line markers wait to be built;
  - `start`: `notReady` until the model is ready (cells loaded and a spark placed), `alreadyRunning`, `locked` after the run ended; `restart`: `notStarted`; `speed`: `notReady`; `useSetupFromRun`: `noRun` before the visit's first run.
- **Nothing to change.** A request whose effect would change nothing answers `applied` with no changes, without asking the student. Wind direction is compared in whole degrees, so a dial left at 89.7° and a request for 90 change nothing.
- **The confirmation** is Wildfire's own modal dialog (the top bar's `Dialog`, stacked above coach marks), titled "Your tutor suggests a change", with one line per change in the student's words, a line when the change cannot be undone, and Apply and Not now. Not now, the Close button, Escape and a click outside decline it. `window.test.actions` can answer it without showing it (`confirm: "apply"` or `"decline"`).
- **One at a time.** The runner handles one request at a time, in arrival order, whatever its confirm mode, so no caller's change lands under an open confirmation. A request that arrives with nothing ahead of it and fails a check answers at once. One that arrives behind another is checked only when its turn comes, against the effect of those ahead of it, so a tutor can send pairs that depend on each other: `placeSpark` then `start`, `restart` then a wind change.
- **Applying what was shown.** On Apply the change is planned again from the model as it is now. If the plan differs from what the confirmation showed (a Restart opened before the run changed the wind, applied after it), the confirmation opens again with the new changes, so the student applies only what they were shown, and the result reports those changes.
- **Closing early.** A confirmation closes, refusing the request, when the model's state changes so that a check would now refuse it. It also closes without applying when the host withdraws the request (its 120 s action timeout, or its own cancel); the host expects no result for it, and the summary event logs it as `canceled`. The host's timer starts when it sends the request, so a request queued behind another has less time once its dialog opens.
- **Errors.** The runner never throws: an error while applying answers `failed` with the error's message.
- **The result** is `applied` with `changes: [{field, from, to}]`, `declined`, `refused` with a `reason`, or `failed`. The fields are `windSpeed` (MPH), `windDirection` (whole degrees), `zoneCount`, `zoneN.terrain`, `zoneN.vegetation`, `zoneN.drought` (display labels, N from 1), `zoneN.sparks`, `sparks` (the total, when a zone count change drops sparks), `zoneN.fireLine` (`to: "placed"`), `zoneN.helitack` (`to: "dropped"`), `run` (`idle`, `running`, `paused` or `ended`, the run tracker's names, read from the model so they hold with no host connected) and `speed` (labels). A coerced vegetation, the zones a zone count change resets and the sparks it drops are listed too.

## What each action does

- Setup changes follow the setup panel's rules at edit time: a terrain change turns grass into shrub onto Mountains and forest with suppression into forest off Mountains; a zone count change resets every zone to the config's defaults at the new count, as the panel's zone count step does (a preset with no default zone for the new count cannot offer it), and drops sparks beyond it.
- A setup change that keeps the zone count keeps the current zone map, including a preset's own, where the panel's save resets it to the default split: the map is not a setting either path asks about, and changing it silently would move zone boundaries under the student's sparks. The map changes only with the zone count.
- A wind change replaces the model's wind object rather than changing it in place, so the setup panel, which copies the wind while it is closed, opens on the new values. A setup change sets `setupChanged` as the panel's save does and finishes only once the cells are re-populated (`dataReadyPromise`), so the result and the next request see the new zones. While it waits, the runner reports `applying`, which the guidance controller treats as part of the confirmation's wait.
- `useSetupFromRun` restores the zone count, zones, zone map and wind of the last run started fresh (not a resume). That setup lives for the page visit: empty until the first run starts, kept through Restart and Clear All, and not restored from the saved run. It leaves fire lines and speed alone, and sparks too, except that a smaller zone count removes the sparks beyond it, last placed first, as a zone count change does.
- A zone's point is the center of its bounding box, moved to the nearest cell of that zone when the center lies in another zone. `placeSpark` adds a spark there, so a second request for the same zone puts its spark on the same point; the only limit is the total, as many sparks as zones. `placeFireLine` pauses a running model, as the Fire Line button does, and places a horizontal line centered on the point, half the zone's width long or `maxFireLineLength` if shorter (the model clamps a drawn line from its first end, which would move it off center); it is built into the terrain when the run resumes. `dropHelitack` drops there.
- `start`, `restart` and `speed` call the same functions as the bottom bar and the speed control (`run-controls.ts`). When the run changed the wind (`config.changeWindOnDay`), Restart puts the student's wind back, and its result lists that wind change beside the run's. An applied action disarms an armed placement tool as the Setup and Start buttons do, logging `FireLineCanceled` with the reason the student's own Start, Restart or tool switch would give.

## Reversing a change

A setup change or a speed change is reversed by a new request back to the `from` values its result reported, one setting action per setting, confirmed like any other; the same values travel in the `AssistedChange` event's `*From` fields ([LOGGED-EVENTS.md](../LOGGED-EVENTS.md)). Wildfire has no undo path. A reversal sets the settings back; it does not bring back what the change's own rules reset or dropped. `placeSpark`, `placeFireLine`, `dropHelitack`, `start` and `restart` cannot be undone, and the confirmation says so; Clear All is the way back, as it is for the student's own. Restoring a previous state would need a snapshot of the cells, the engine and the chart, which the model does not keep.

## The context

`buildWildfireAiContext` (`src/ai-context.ts`) builds every context Wildfire sends, so `getAiContext` answers, Hazbot's chat turns and the run-change pushes all carry this part. At the top level, each declared setting action's current value under its name (`wind-speed` and `wind-direction` as whole numbers, `zone-count` as a number, the zone settings and `speed` as labels), and one nested string, `simulation.state` ("Setup panel closed. Sparks: 1, 0, 1"). ForeverLearning flattens the context to dotted paths and keeps 12 values, by depth and then alphabetically, so the settings come first, then Hazbot's two values, then `simulation.state` as room allows: with the zone count fixed by the author all of them fit, and with it left to the student only `simulation.state` can drop. After each request's outcome Wildfire pushes the fresh context, without `run`, since the host keeps the latest run state. The context carries no per-action availability: a refused request's result gives the reason.

## Logging

An applied request logs the student-control events for the same change with `assisted: true` and the request's `changeId`, then one `AssistedChange` summary last; every request logs the summary, whatever its outcome. The events and fields are in [LOGGED-EVENTS.md](../LOGGED-EVENTS.md), "Assisted changes". Hazbot's rules count an assisted run's setup and an assisted helitack drop as the student's, by design; research tells them apart by `assisted`. `AssistedChange` is a no-op in Hazbot's engine.

## Decisions

- **The confirmation is not Hazbot's bubble.** The Hazbot button exists only with a rule set, and setting changes must work without one; `ui.openHazbot` does nothing while Hazbot is open, which is when a tutor reply in the chat bubble is followed by its change; and a guidance step closes a non-chat bubble, which would decline the change. A modal dialog leaves both alone and keeps the student from changing the model under it.
- **The `window.test` zone helpers stay student stand-ins.** `placeSparkInZone` and the others stay synchronous, unflagged and unchecked, since Cypress and the Hazbot validation walks use them to act as the student; they share the actions' zone geometry. `window.test.actions` is the tutor's path.
- **One instance, held by a module.** `getSettingActions()` (`instance.ts`), set by `createStores`, rather than a member of the stores: the actions reach `interactive-state` through the run controls, so `interactive-state` importing them would cycle.
- **Declared wherever the host offers AI**, with no author switch: nothing changes until the student presses Apply. A switch can be added later.

## ForeverLearning's setting directives

ForeverLearning's draft contract for setting changes (`ap-setting-changes-draft-20261221`) sends one `set` directive per reply, naming a setting's `target_id` and a `value`, and expects each setting declared with a kind and range and its current value in the snapshot under its id. Wildfire's side lines up: a setting action is named by the setting's id and takes `{value}`, and the context carries each value under that id. What it needs elsewhere is not Wildfire's: the Activity Player turning a directive into an action request and writing the draft's `setting_change` event (Wildfire's `changeId` can serve as its `command_id`), a way to carry the tutor's own confirmation label and whether the confirmation was shown, and the draft's rule that a setting's id must also be a guidance target. The commands (`placeSpark` through `useSetupFromRun`) have no kind in the draft, so no directive reaches them.

## Testing

- jest covers the definitions, the runner and its queue, the dialog, the declarations sent to the host, the context and its flattened size, and the guidance wait.
- In a browser, `window.test.actions.run(name, parameters, { confirm })` and `window.test.actions.list()` exercise the tutor's path with or without the dialog ([CLAUDE.md](../CLAUDE.md)). They run the same code as the host's requests, so the path is testable without a tutor.

## Out of scope

Pausing as an action, Clear All, the vegetation key, the chart, and a spark at a chosen point rather than a zone's center; restoring sparks, fire lines or speed with `useSetupFromRun`; restoring a previous state; and a per-embed switch that turns assisted changes off.
