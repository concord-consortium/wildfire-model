# Logged Events Reference

All events are logged via `@concord-consortium/lara-interactive-api` `log()` function.
Events are only sent when the simulation is embedded in LARA/Activity Player.

All model coordinates are in feet. Normalized coordinates (x, y) are relative to model width/height (0-1 range).

## Simulation Lifecycle

| Event | Parameters | When |
|-------|-----------|------|
| `SimulationStarted` | `{ preset, modelWidth, modelHeight, gridWidth, cellSize, gridHeight, elevation, unburntIslands, zoneIndex, maxTimeStep, modelDayInSeconds, windSpeed, windDirection, neighborsDist, minCellBurnTime, heightmapMaxElevation, tpiBands, tpiMarginFraction, tpiDebug, zonesCount, fillTerrainEdges, riverData, windScaleFactor, showModelDimensions, fireLineDelay, helitackDelay, maxFireLineLength, helitackDropRadius, showBurnIndex, showCoordsOnClick, unburntIslandProbability, fireSurvivalProbability, droughtIndexLocked, severeDroughtAvailable, riverColor, fireLineAvailable, helitackAvailable, forestWithSuppressionAvailable, changeWindOnDay, newWindDirection, newWindSpeed, logMonitor, hazbotMode?, sparks: [{ x, y, zoneIdx, tpi?: [number \| null] }], zones: [{ vegetation, terrainType, droughtLevel }], wind: { speed, direction, scaleFactor }, towns, fireLineMarkers: [{ x, y, elevation }], speedMultiplier, speedLabel }` | User clicks Start. Large array fields (elevation, unburntIslands, zoneIndex) are logged as metadata strings or URLs, not raw data. Each spark's `tpi` is its multi-scale Topographic Position Index (one entry per `tpiBands` concentric band; negative = valley, positive = ridge/peak; `null` for a band with no usable cell; omitted for a spark on an excluded terrain-edge cell) — used by the Hazbot SparksAtTopAndBottom predicate. **`speedMultiplier` and `speedLabel` may disagree**, and on the outer two ticks they do: they run at `0.25` and `4` while reading "0.5x" and "2x". Read the label for what the student saw and the multiplier for converting model time to wall clock; a payload pairing `speedMultiplier: 4` with `speedLabel: "2x"` is correct rather than a defect. Same rule as `SpeedChanged` below. `hazbotMode` is present only when the page sets `?hazbotMode` (`"chat"` for Hazbot's chat mode). |
| `SimulationStopped` | `{ outcome: { durationMinutes, durationHours, zones: [{ zoneIndex, burnPercentage, burnedAcres, burnRates: [number], maxBurnRate, timeOfMaxBurnRate }], towns: [{ name, burned }] } }` | Simulation is stopped — either by user clicking Stop/Pause or by entering Fire Line mode. Includes outcome snapshot so data is available even if the student closes the browser without restarting. `burnRates` is an array of numbers (thousands of acres/hour) where index 0 = hour 1, index 1 = hour 2, etc. |
| `SimulationEnded` | `{ reason: "ByItself" \| "SimulationRestarted" \| "SimulationReloaded" \| "TopBarReloadButtonClicked", outcome: { durationMinutes, durationHours, zones: [{ zoneIndex, burnPercentage, burnedAcres, burnRates: [number], maxBurnRate, timeOfMaxBurnRate }], towns: [{ name, burned }] } }` | Fire burns out naturally, or user restarts/reloads. `burnRates` is an array of numbers (thousands of acres/hour) where index 0 = hour 1, index 1 = hour 2, etc. The outcome includes the hour the run ended in even when the graph has not sampled it yet, which happens when a burn-out crosses an hour boundary; sessions logged before the release that added saved runs (WM-64) drop that final hour, so their `burnRates` can be one entry shorter and their `maxBurnRate` and `timeOfMaxBurnRate` can differ for the same run. |
| `SimulationRestarted` | — | User clicks Restart (bottom bar) |
| `SimulationReloaded` | — | User clicks Clear All (bottom bar) |
| `TopBarReloadButtonClicked` | — | User clicks Reload (top bar) |

## Mouse Interaction

| Event | Parameters | When |
|-------|-----------|------|
| `SimulationMouseEnter` | `{ clientX, clientY, percentX, percentY }` | Mouse enters the simulation container |
| `SimulationMouseLeave` | `{ clientX, clientY, percentX, percentY }` | Mouse leaves the simulation container |
| `SimulationClicked` | `{ hit3d, clientX, clientY, percentX, percentY, modelX?, modelY?, elevation? }` | Click within the 3D canvas. `hit3d: true` includes model coordinates when the terrain mesh is hit; `hit3d: false` for canvas clicks that miss the terrain (missed raycasts) |

## Fire Tools

| Event | Parameters | When |
|-------|-----------|------|
| `SparkButtonClicked` | — | User clicks Spark button |
| `SparkPlaced` | `{ x, y, elevation }` | User places a spark on the terrain |
| `FireLineButtonClicked` | — | User clicks Fire Line button to arm the tool. Not logged when the click cancels an already-armed tool, so this counts attempts rather than button presses; that click logs `FireLineCanceled` with `reason: "toggle"` instead. |
| `FireLineFirstEndPlaced` | `{ x, y, elevation }` | User clicks the first end of a fire line. The tool stays armed and a length-clamped preview follows the cursor until the second click. |
| `FireLineAdded` | `{ x1, y1, elevation1, x2, y2, elevation2 }` | User clicks the second end, completing the fire line. Records where the line was *first* drawn, not its final geometry: later endpoint drags log `FireLineUpdated`, and the line actually built into the terrain is `fireLineMarkers` in the `SimulationStarted` payload. |
| `FireLineCanceled` | `{ reason: "escape" \| "toggle" \| "toolSwitch" \| "start" \| "restart" \| "reload" \| "other", x?, y?, elevation? }` | User abandons a fire line before the second click, or disarms the tool without placing anything. `reason` names the route out: the Escape key, a second click on the Fire Line button, switching to Helitack, or pressing Start, Restart or Clear All. Coordinates are the discarded first endpoint, omitted when the tool was armed but no end was placed. `"other"` is a backstop for a route with no explicit call site and should be read as a gap to investigate rather than an expected value. |
| `FireLineUpdated` | `{ x1, y1, elevation1, x2, y2, elevation2 }` | User drags a fire line endpoint |
| `HelitackButtonClicked` | — | User clicks Helitack button |
| `Helitack` | `{ x, y, elevation }` | User drops helitack on the terrain |

## Terrain & Settings

| Event | Parameters | When |
|-------|-----------|------|
| `TerrainPanelButtonClicked` | — | User clicks the Setup button: opens Terrain Setup, or no-ops when it is already open. Not an open count: a click on the already-open button logs too. |
| `GuidancePanelOpened` | `{ stepId: string, targetId: string, panel: "zones" \| "conditions" \| "wind" }` | A guidance step (from the tutor or a tour the host runs) opened the setup panel, or moved an open one, so its target is on screen. Not the student's action: the Setup button's `TerrainPanelButtonClicked` is not logged for it. `stepId` joins it to the host's step-status log. The `TerrainPanelClosed` that ends the visit counts the steps it showed (`reachedWind`), however it reached them. Deliberate engine no-op. |
| `TerrainPanelClosed` | `{ reason: "cancel", changed: boolean, panel: "zones" \| "conditions" \| "wind", reachedWind: boolean }` | User leaves Terrain Setup without saving, via the Cancel button. `changed` is true when the wizard held an edit that was discarded. `panel` is the panel they left **from**, not the step number shown on screen, which differs between the master model and the activities. `reachedWind` is whether they ever got to the wind panel during this visit, which is not the same question: Previous walks a student back off it, so `panel: "conditions"` with `reachedWind: true` is a normal reading. With the bottom bar's model controls locked while the wizard is open, this is the only close-without-commit route, so a `reason` other than `"cancel"` does not occur today; the parameter marks the boundary against older logs, which carry no parameters at all. |
| `TerrainPanelSettingsSaved` | — | User clicks OK! in Terrain Setup |
| `TerrainPanelZoneChanged` | `{ zone }` | User switches zone tab in Terrain Setup |
| `TerrainPanelNextButtonClicked` | — | User clicks Next in Terrain Setup |
| `TerrainPanelPreviousButtonClicked` | — | User clicks Previous in Terrain Setup |
| `ZoneUpdated` | `{ zone, terrain?, vegetation?, moisture? }` | User changes a zone property |
| `ZonesCountChanged` | `{ count }` | User changes number of zones |
| `WindUpdated` | `{ angle, direction }` (direction change) or `{ speed }` (speed change) | User changes wind direction or speed in Terrain Setup |

### `ZoneButtonClicked` stopped firing (WM-49)

The zone labels on the main view used to open Terrain Setup on the zone that was clicked, and
`ZoneButtonClicked` recorded that click. WM-49 made the labels displays: there is no click, so
the event has no trigger and the series ends. It stopped firing with the release deployed on
**<deploy date, filled in at release>**, tagged **<release tag>**. Sessions after that date carry
none, and that absence is the removal rather than a gap in collection or a deploy fault.

**No payload field marks the boundary**, so it has to be read from timestamps. The four notes
under the Hazbot table anchor on `appRulesVersion`, which is a rules counter that does not apply
here; `ZoneButtonClicked` fired on every page, Hazbot-enabled or not, and no other version-like
field reaches the payload.

## Graph

| Event | Parameters | When |
|-------|-----------|------|
| `ChartTabShown` | — | User opens the chart panel, or a report view restores a saved run whose graph was open (report views drop log messages) |
| `ChartTabHidden` | — | User closes the chart panel |
| `GraphDataRangeToggled` | `{ showAll }` | User toggles between Show All Data / Show Recent Data |

## Dialogs & UI

| Event | Parameters | When |
|-------|-----------|------|
| `ShareDialogOpened` | — | User opens Share dialog |
| `AboutDialogOpened` | — | User opens About dialog |
| `FullscreenEnabled` | — | User enters fullscreen mode |
| `FullscreenDisabled` | — | User exits fullscreen mode |
| `VegetationKeyShown` | — | User switches the Vegetation Key on |
| `VegetationKeyHidden` | — | User switches the Vegetation Key off |
| `SpeedChanged` | `{ previousMultiplier, multiplier, label }` | User moves the bottom bar's Speed control. `multiplier` is the model's pace relative to its authored `modelDayInSeconds`; `label` is the tick's drawn text. The two are stored separately and are allowed to diverge, so read `label` for what the student saw and `multiplier` for converting model time to wall clock. **They do diverge on the outer two ticks**, which run at `0.25` and `4` while reading "0.5x" and "2x": the activity wants the student to know only that they picked slower or faster, so a payload pairing `multiplier: 4` with `label: "2x"` is correct rather than a defect. One gesture can emit more than one event: a click emits one, a drag emits one per tick it crosses, and a click on the already-selected tick emits none. Each records a pace the model genuinely ran at, so fold consecutive events rather than counting them as decisions. |

## Assisted changes

| Event | Parameters | When |
|-------|-----------|------|
| `AssistedChange` | `{ changeId, confirmationId?, action, parameters, source: "tutor" \| "test", turnId?, status: "applied" \| "declined" \| "refused" \| "failed" \| "canceled", reason?, changes: [{ field, from?, to }], zoneCountFrom?, zone1From?, zone2From?, zone3From?, windFrom?, speedFrom? }` | Once per setting-change request, when its outcome is known: requested by the Activity Player's tutor (`source: "tutor"`, with the conversation's `turnId`) or by `window.test.actions` (`source: "test"`). `confirmationId` names the confirmation the student last saw (`<changeId>-c1`, `-c2` when a changed plan opened it again), present only when one opened; the result sent to the host carries the same `changeId` and `confirmationId`. `action` is the requested action's name and `parameters` keeps only the names that action declares. `status` is `applied`, `declined` (the student chose Not now, Close, Escape or a click outside, or a `window.test.actions` call passed `confirm: "decline"`), `refused` (the request was invalid or the model's state did not allow it; `reason` names why), `failed` (applying threw; `reason` is the error message) or `canceled` (the host withdrew the request). `changes` is what was applied, or for a request declined, refused, failed or withdrawn after it reached its confirmation, what the confirmation showed or would have shown (an applied request whose model already held the change lists each field with `from` equal to `to`). The `*From` fields appear only on an applied change that a later request can set back: `zoneCountFrom` is a number, `zone1From` to `zone3From` the zone's earlier terrain, vegetation and drought labels that changed, joined with commas, `windFrom` the earlier wind ("10 MPH from N (0°)", the parts that changed), and `speedFrom` the earlier speed label. Logged last, after the events below. Deliberate engine no-op. |

An applied assisted change also logs the events the student's own controls log for the same change, with `assisted: true` and the request's `changeId` added to each payload: `WindUpdated`, `ZoneUpdated`, `ZonesCountChanged`, `SparkPlaced`, `SimulationStopped` and `FireLineAdded` for a fire line, `Helitack`, `SimulationStarted`, `SimulationEnded` and `SimulationRestarted` for a restart, `SpeedChanged`, and `FireLineCanceled` when an armed Fire Line tool is disarmed. No `TerrainPanel*` event is logged, since no panel was used. A query for the student's own actions filters out `assisted`. Hazbot counts an assisted `SimulationStarted` as the student's run and an assisted `Helitack` as a drop. A tutor's request that sets a setting back is an ordinary assisted change, logged the same way.

The Activity Player coalesces two events with the same name inside 3 s, so when two `AssistedChange` events fall that close together ForeverLearning sees only the later one; each request's action result still carries its own changes.

## Hazbot

| Event | Parameters | When |
|-------|-----------|------|
| `AnalysisEngineActivated` | `{ engineVersion: string, appRulesVersion: string \| number, ruleSetId: string, rangeCc: number }` | Once per page load, only when the Hazbot analysis engine is active (the URL provides `?hazbotRules=<id>` AND that id resolves to a known rule set AND load-time validation passes). Payload identifies the engine and rule-set version pair the session ran against. No `sessionId` in the payload — the engine surfaces its own session id via `engine.sessionId` for sidebar display only (per Req 20). `rangeCc` is the activity's derived window size: how many trailing canonical runs `categoryCurrent` is evaluated over. It is the disambiguator for a null `categoryCurrent` on `HazbotButtonClicked`, which has two causes that otherwise log identically: `rangeCc: 0` means the activity has no window at all (tab 24 is the only one today), and any positive value means the window matched no category. The value is derived from the rule set's expressions rather than authored, so it cannot be recovered after the fact. Sessions from `appRulesVersion` 6 onward carry it. |
| `HazbotButtonClicked` | `{ matchedCategory: number \| null, categoryUsed: number \| null, categoryCurrent: number \| null }` | User clicks the Hazbot Analysis button (rendered only on Hazbot-enabled pages with a loaded rule-set). **`matchedCategory` keeps its original meaning**: the monotone floor over the whole session, i.e. the best the student ever did. It is unchanged by `appRulesVersion` 6, so the series is comparable across the boundary. `categoryCurrent` is the highest category true at the end of the last `rangeCc` canonical runs, and `categoryUsed` is `categoryCurrent ?? matchedCategory`: the category the student was actually shown in rules mode. All three carry `null` explicitly when nothing matches; `categoryCurrent` is additionally null when the activity has no window (see `rangeCc` on `AnalysisEngineActivated`). The click is a deliberate no-op inside the engine (unhandled in `translate.ts`), so it does not mutate the categories it reports (per WM-6). |
| `HazbotFeedbackShown` | `{ ruleSetId: string \| null, categoryId: number \| null, feedbackLevel: number, source: "level1" \| "level1Repeat" \| "round2" \| "round3" \| "category100" }` | The Hazbot popover actually opened, carrying the string it displayed. `feedbackLevel` runs from 1 to 4, capped at the number of rungs in the category's ladder, which from `appRulesVersion` 9 is one more than the number of strings on a category with Round content, since its Round 1 advice is shown twice. `source` names which string that is, which the level alone cannot: level 2 is Round 1 shown a second time (`level1Repeat`) on a category with Round content, and the rule-set's category-100 repeat feedback on a tab's top category. Emitted once per opened rules popover, never for a press that opened nothing. Deliberate engine no-op. See the notes below the table. |
| `HazbotShowMeClicked` | `{ ruleSetId: string \| null, categoryId: number \| null, stepCount: number, skippedSteps: number, feedbackLevel: number \| null }` | User activates the `[Show me]` button on a coaching category's intro popover, launching the visual-feedback walk-through (WM-17). `stepCount` is the number of steps in the **driven** tour, which is not always the authored one: a re-opened tour drops leading steps the student has already satisfied (its Restart or Clear All opener, once that control has disabled itself), and `skippedSteps` counts what it dropped, so the authored count is `stepCount + skippedSteps`. The presence of `skippedSteps` is itself the release boundary, so no release date is needed to read across it: where it is `0` the two coordinate systems coincide, and sessions from before the skip carry no field at all. `feedbackLevel` is the level of the popover the student activated from: the tour can now be re-offered from level 2, and its content is the same walk-through either way, so this is what separates a first coaching from a repeat one. Like the other Hazbot events, a deliberate engine no-op (unhandled in `translate.ts`). See the `categoryId` note below the table. |
| `HazbotTourCompleted` | `{ ruleSetId: string \| null, categoryId: number \| null, lastStepIndex: number, skippedSteps: number, feedbackLevel: number \| null }` | User finishes the walk-through via the terminal `[Got it!]` button (the tour engine's `onDestroyed` fires without a preceding cancel). `lastStepIndex` is the 0-based index of the last step shown, in the driven array; the authored index is `lastStepIndex + skippedSteps`. `skippedSteps` is repeated here rather than left to a join with `HazbotShowMeClicked`, so the row reads on its own. `feedbackLevel` is the level the tour was launched from. Deliberate engine no-op. See the `categoryId` note below the table. |
| `HazbotTourDismissed` | `{ ruleSetId: string \| null, categoryId: number \| null, lastStepIndex: number, skippedSteps: number, feedbackLevel: number \| null }` | User closes or Escapes the walk-through before the end (the tour engine's `onCancelRequested` fires). `lastStepIndex` is the 0-based index of the step shown when dismissed, in the driven array; the authored index is `lastStepIndex + skippedSteps`. `skippedSteps` is repeated here rather than left to a join with `HazbotShowMeClicked`, so the row reads on its own. `feedbackLevel` is the level the tour was launched from. Deliberate engine no-op. See the `categoryId` note below the table. |
| `HazbotCoachMarkHiddenByRun` | `{ ruleSetId: string \| null, categoryId: number \| null, phase: "intro" \| "tour", lastStepIndex: number \| null, skippedSteps: number \| null, feedbackLevel: number \| null }` | A run starts (Start pressed) while a Hazbot coach mark is on screen: the coach mark is destroyed and the button is disabled until the fire stops burning, pauses included. A resume from a pause cannot fire it: the button is unavailable for the whole of a run, so nothing can be open to hide. **Fires only when a coach mark was actually open**, so in rules mode its absence alongside a `SimulationStarted` means nothing was showing, and a run started in the gap between the Hazbot click and the popover opening logs nothing. `phase` is `"intro"` for the feedback popover and `"tour"` for the `[Show me]` walk-through; `phase: "intro"` always carries `lastStepIndex: null` and `skippedSteps: null`, since the intro has no steps. `lastStepIndex` and the `stepCount` it is compared against below are both in driven coordinates, so that comparison is unaffected by a skip; `skippedSteps` recovers the authored index as `lastStepIndex + skippedSteps`. `feedbackLevel` is the level of the coach mark that was on screen, the same value the popover's own `HazbotFeedbackShown` carries and, on the tour phase, the same one on the paired `HazbotShowMeClicked`; it is repeated here so the row reads without a join. **The event says only that a run started while a coach mark was up; it is not by itself a record of abandonment.** Which it is depends on `lastStepIndex` against the `stepCount` on the paired `HazbotShowMeClicked`: below `stepCount - 1` is abandonment-by-running, distinct from the abandonment-by-leaving that a `HazbotShowMeClicked` with no terminator at all still indicates. A **terminal** `lastStepIndex` is the opposite wherever the tour's last step asked the student to press Start, which is six of the live coaching tours. Judge that by what the step asks for, not by what it is anchored to. **41/2, 44/2, 46/2 and 46/4** ask only that ("Click **Start** to run the model!"), so a terminal index there is plain compliance. **44/3 and 46/3** end "Add both a **Fireline** and a **Helitack** while the model is running. Click **Start** to begin!", so a terminal index there is *partial* compliance: the student did the Start half, and this release removes the during-run half from the screen at the moment it becomes actionable. For all six, this event replaces `HazbotTourCompleted` **on one route only**: the terminal popover also carries a `[Got it!]` button, so a student who dismisses before pressing Start still logs `HazbotTourCompleted` as before. Completion counts for these six therefore drop from this release by however many students press Start without dismissing first, which is not recoverable from earlier sessions. In chat mode (`?hazbotMode=chat`) the tutor's bubble is not covered: closing it, whether by the student, Clear All or a run start, logs nothing, so the log cannot tell a chat bubble hidden by a run from one the student closed first. Deliberate engine no-op. See the `categoryId` note below the table. |
| `HazbotCoachMarkReplaced` | `{ ruleSetId: string \| null, categoryId: number \| null, phase: "intro" \| "tour", lastStepIndex: number \| null, skippedSteps: number \| null, feedbackLevel: number \| null, stepId: string }` | A guidance step arrived while a Hazbot coach mark was on screen and replaced it. Fires only when a coach mark was actually open. Read `lastStepIndex` as for `HazbotCoachMarkHiddenByRun`. `stepId` joins it to the host's step-status log. A tour whose anchor the step's setup-panel move removed logs this and not `HazbotTourDismissed`. Deliberate engine no-op. |
| `HazbotChatTurnRequested` | `{ ruleSetId: string \| null, categoryId: number \| null, feedbackLevel: number \| null }` | Hazbot was pressed in chat mode (`?hazbotMode=chat`) and asked the Activity Player's tutor. `categoryId` and `feedbackLevel` are what the rules would have shown; the rule set and category (not the level) are sent to the tutor as context, and the ladder is not advanced. Deliberate engine no-op. |
| `HazbotChatReplyShown` | `{ ruleSetId, categoryId, feedbackLevel, turnId: string, waitMs: number }` | The tutor's reply was drawn in Hazbot's bubble. `turnId` joins the turn in the Activity Player's conversation; `waitMs` is from the press. Deliberate engine no-op. |
| `HazbotChatFallback` | `{ ruleSetId, categoryId, feedbackLevel, reason: "unavailable" \| "refused" \| "failed" \| "replyFailed" \| "replyTimeout" \| "noReply" \| "replyLimit", turnId: string \| null }` | The tutor did not answer, so Hazbot switched its bubble to the rules feedback. `HazbotFeedbackShown` follows once that feedback is drawn, which it is not if the bubble closes first or the category has no feedback. `unavailable` covers no conversation offered, outside the Activity Player and no acknowledgment within 10 s; `replyTimeout` is the host's reply timeout, `replyLimit` Hazbot's own 75 s; `noReply` is the tutor choosing not to reply. `turnId` is set when the turn had been accepted. Its `ruleSetId`, `categoryId` and `feedbackLevel` are the ones read at the press, the same as on `HazbotChatTurnRequested`; the `HazbotFeedbackShown` that follows picks its category when the fallback runs, so the two can differ if the run state changed while the tutor was asked. Deliberate engine no-op. |

In chat mode a press that the tutor answers logs no `HazbotFeedbackShown` and does not advance the ladder, so ladder analyses count only rules feedback.

### `feedbackLevel` renumbered (`appRulesVersion` 9 onward)

Here **Round 1, 2 and 3** name the advice as authored (Round 1 is the category's main
feedback) and **level** names only the logged `feedbackLevel` number; from this version the
two no longer line up. The `source` values `level1` and `level1Repeat` both mean Round 1, and
keep their names so that existing queries on `level1` still work.

On every category with Round 2 or Round 3 content, Hazbot shows the category's Round 1 advice
twice before moving on. From `appRulesVersion` 9, `feedbackLevel` 2 on those categories is
Round 1 shown a second time rather than Round 2, and Rounds 2 and 3 are levels 3 and 4, on the
five events that carried the field at that boundary: `HazbotFeedbackShown`,
`HazbotShowMeClicked`, `HazbotTourDismissed`, `HazbotTourCompleted` and
`HazbotCoachMarkHiddenByRun`. The three chat events (`HazbotChatTurnRequested`,
`HazbotChatReplyShown`, `HazbotChatFallback`) and `HazbotCoachMarkReplaced` post-date this
boundary and use the new numbering. Categories with no Round content (category 1 on every tab)
still log level 1 on every press, and a tab's top category still logs 1, 2, 2 with `source`
`level1`, `category100`, `category100`.

On `HazbotFeedbackShown` the two numberings can be told apart by `source` alone:
`level1Repeat` never occurs before version 9, and `round2` moves from level 2 to level 3. The
four coach-mark events carry no `source`, but on most of them the numbers never overlap. A
walk-through starts only from a `[Show me]` popover, and in every released build before version
9 only level 1 carried `[Show me]`, so `HazbotShowMeClicked`, `HazbotTourCompleted`,
`HazbotTourDismissed` and `HazbotCoachMarkHiddenByRun` with `phase: "tour"` never logged a
level above 1 before it. (Per-branch test builds made just after the version 8 bump could have,
but those are not student data.) The overlap is `HazbotCoachMarkHiddenByRun` with
`phase: "intro"` on a category that is not the tab's top one: levels 2 and 3 there are Rounds 2
and 3 before version 9, and Round 1 shown again and Round 2 from it. Segment those on
`appRulesVersion`, which is logged on the session's `AnalysisEngineActivated`, not on the
coach-mark event itself. On a tab's top category level 2 is the category-100 message in both.
Because the repeated string carries Round 1's `[Show me]` token, a `HazbotShowMeClicked` with
`feedbackLevel: 2` from version 9 is a student taking the walk-through on the second offer of the
same advice.

### Rule-set ids renumbered (`appRulesVersion` 8 onward)

`ruleSetId` is a join key on `AnalysisEngineActivated`, `HazbotFeedbackShown`,
`HazbotShowMeClicked`, `HazbotTourCompleted`, `HazbotTourDismissed` and
`HazbotCoachMarkHiddenByRun`, and the same page carries a different value either side of this
boundary; the three chat events and `HazbotCoachMarkReplaced` also carry it, and post-date the
boundary. From `appRulesVersion` 8, tabs 42, 45 and 47 are **41, 44 and 46**; the pages are
unchanged, so the two series join end to end on the mapping. Sessions cannot be told apart by
payload alone, so segment on `appRulesVersion`.

**54 has no successor.** Act 5.5 is a performance assessment and its Hazbot was removed by
curriculum decision, so that series is closed as of this version rather than sparse: the
sessions already logged under 54 are the complete set, and the absence of later ones is not
missing data. The workbook still carries the tab as 55, but it is excluded from extraction,
and a page requesting an id with no rule-set renders no Hazbot button and logs no
`AnalysisEngineActivated` at all.

### `categoryId` on the coach-mark events (`appRulesVersion` 6 onward)

On `HazbotShowMeClicked`, `HazbotTourCompleted`, `HazbotTourDismissed`,
`HazbotCoachMarkHiddenByRun`, `HazbotCoachMarkReplaced` and the three chat events
(`HazbotChatTurnRequested`, `HazbotChatReplyShown`, `HazbotChatFallback`), `categoryId` is the
category the feedback was selected from, i.e. `categoryUsed`, which **may differ from
`matchedCategory` in either direction**.

Lower is the common case and the point of the change: the student is coached on the run
they just made rather than on their best run. Higher is rare. It occurs only on tab 44,
only as 2 to 3, and never reaches a celebration category; it happens when a trailing window
makes a NOT-guarded lower category true that was false over the full session. A
`categoryId` above `matchedCategory` is documented behavior, not corrupt data.

Before `appRulesVersion` 6, `categoryId` on `HazbotShowMeClicked`, `HazbotTourCompleted` and
`HazbotTourDismissed` was `matchedCategory`. `HazbotCoachMarkHiddenByRun`,
`HazbotCoachMarkReplaced` and the three chat events post-date that boundary and have never
carried anything but `categoryUsed`.

### `feedbackLevel` is not monotonic within a session (`appRulesVersion` 7 onward)

A category's level rises with each opened popover and is reset wholesale by two routes, so
a later `HazbotFeedbackShown` on the same `categoryId` can carry a *lower* `feedbackLevel`
than an earlier one. The routes are Clear All and ending the page session
(`TopBarReloadButtonClicked`, or any navigation, since the levels live in memory only).
Restart does **not** reset them. A drop with neither of those before it is a new page
session, not corrupt data.

Segment on **`SimulationReloaded`**, which Clear All logs unconditionally. It also logs
`SimulationEnded` with `reason: "SimulationReloaded"`, but only when a run was in progress,
and levels can be populated before any run at all, since category 1 (`NOT ranSimulation`)
matches from the first click of the session. A reset before the first run therefore emits
no `SimulationEnded`, and an analysis keyed on that event alone will miss it.

### `HazbotButtonClicked` versus `HazbotFeedbackShown` (`appRulesVersion` 7 onward)

The two series answer different questions and are not interchangeable.

**Presses that opened no rules popover** are the gap between them: count
`HazbotButtonClicked` minus `HazbotFeedbackShown` over a session. **Five things produce
that gap, and the log does not distinguish the first three**, so read it with the others in mind
rather than as a single behavior.

The common one is a press while the popover is already open: the button has no disabled state
and the open flag is already true, so the press registers and displays nothing. The second is a
press that resolves no feedback to show, when the rule-set failed to load or no category
matched; the component clears its own flag and returns without opening. That one is not a stray
event but a per-press condition, so it contributes a gap on *every* press of the session, which
is the shape to check for before reading a large gap as repeated pressing. The third is a press
whose open is pre-empted by teardown inside the roughly 400ms the intro waits for the robot's
grow transition, which needs the component to unmount in that window. The fourth is a chat-mode
press that ended without the rules feedback: either the tutor answered, identified by its
`HazbotChatReplyShown`, or Hazbot was closed (or hidden by a run start) before the rules
feedback was drawn. Closed before a reply, the press logs `HazbotChatTurnRequested` and nothing
after it; closed after a fallback but before the robot finished growing, it logs
`HazbotChatTurnRequested` then `HazbotChatFallback`. The fifth is a guidance step that arrives
after a rules-mode press, or after a chat fallback, but before the rules popover is drawn: it
closes Hazbot, and since no coach mark was on screen it logs no `HazbotCoachMarkReplaced`, so
the press is followed by the step's `GuidancePanelOpened` (for a setup-panel target) or by
nothing in this log; the host's step-status log has the step.

**Presses that showed the student nothing new** leave *no* gap, because a repeat click on an
exhausted category still opens a popover and still emits `HazbotFeedbackShown`. Find them as
consecutive `HazbotFeedbackShown` events on the same `categoryId` carrying the same
`feedbackLevel` and `source`. A fully populated category logs 1, 2, 3, 4, 4, so the fifth click
is a silent repeat. Levels 1 and 2 show the same string but are not a silent repeat: the second
showing is deliberate and carries its own `source`.

**Presses that spent a level without the student taking the help** are the pairs of consecutive
`HazbotFeedbackShown` events on the same `categoryId` with **no** `HazbotShowMeClicked` between
them, counted only where the **earlier event's own level offered the walk-through**. The level
advances whenever the popover opens, however it is dismissed, so a student who closes a coaching
popover with × or Escape has spent that level without seeing it.

Restrict on the level that was displayed, not on the category. Whether a walk-through is offered
is decided by the action token of the string actually shown (`[Show me]` offers it, anything else
does not), and on a coaching category that token differs by level: as the content ships at
`appRulesVersion` 9, levels 1 and 2 (Round 1, shown twice) carry `[Show me]` and levels 3 and 4
carry `[Okay]`; at version 8 only level 1 carried `[Show me]`. A query keyed on the category
alone therefore counts every pair that starts at level 3 or 4 as a dismissal, since nothing was
offered there to activate. On `[Okay]` and `[Hooray!]` categories nothing is offered at any level,
so the absence means nothing there either. Segment the pairs on the reset routes above as well: a
pair spanning a reset reads level 4 then level 1, which is a fresh escalation rather than a
dismissal.
