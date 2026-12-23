# Guidance targets, highlights and tours

Wildfire takes part in the interactive API's guidance messages: it tells the host which of its controls can be pointed at, draws the steps the host sends with the same coach marks Hazbot uses, and opens the setup panel at the right step when a step points inside it. The contract is lara's `interactive-host-guide.md`, section 7 "Guidance and AI messages", with the field shapes in `lara-interactive-api`'s types. Nothing here depends on AI, Hazbot's rules or where a step came from (the tutor, an authored tour, a later caller).

The code is `src/guidance/`: `targets.ts` (the target table) and `guidance-controller.ts` (the controller), started from `initInteractiveState` (`src/interactive-state.ts`).

## Declaring

- Guidance is declared only when the host's `initInteractive` carries `hostFeatures.guidance`, in runtime and report mode. Outside an iframe, or in a host without the flag, Wildfire sends no guidance message and behaves as it would without guidance.
- `guidance: true` goes in the one `supportedFeatures` message with every other feature, because the host reads each message whole and a later one without a flag would withdraw it.
- The targets are the ids in `ANCHOR_TESTIDS`, labeled with the control's on-screen name (the bottom bar's from `bottom-bar-labels.ts`, so a label cannot drift from its button). The list is sent again whenever a target's `visible` or `label` changes.
- `fireline-button` and `helitack-button` are declared only when `fireLineAvailable` and `helitackAvailable` are on, so the tutor never points a student at a tool the page has turned off. That makes ten targets with both tools on and eight with both off.
- The three setup-panel targets are declared with `visible: false` while the panel is closed and stay declared: a step on one opens the panel, so leaving them out would leave no way to point inside it. Whether a step can be shown is checked when it arrives.
- **Tell ForeverLearning before adding or renaming a target id,** so they can test the tutor with it, and keep ids clear, since the id is all the tutor sees. Whether a declared id reaches the tutor depends on the session: once the session's catalog answer lists `target_ids` under `accepts`, the tutor's backend can send ForeverLearning every declared id, up to 16, without a new catalog version. Until then the backend sends only the declared ids the catalog also lists for the page and silently drops the rest, so a new id needs a new catalog version first.
- Wildfire enforces no cap on targets or tour steps. ForeverLearning's schemas allow 16 targets per turn and 8 steps per tour; the host sends one step at a time.

## Showing a step

A step is refused with `cannotShow` and nothing is drawn, with the first reason that applies: `unknownTarget` (not one of the declared targets, which includes Fireline or Helitack while its tool is off), `readOnly` (a report, for any target), then, for a setup-panel target, `busy` (a run in progress, paused included), `locked` (after a run, until Restart or Clear All) and `zonesCountPending`.

- Opening or moving the setup panel for a step only changes what is on screen: it applies no setting and discards no unsaved edit. The one move that would, leaving the zones step while the student has picked a zone count and not pressed Next, is refused as `zonesCountPending`: the move would skip the panel's Next, which applies the picked count, so the student's choice would be lost. Only the student's own Next applies the count.
- Every step is drawn in its own coach-marks engine, in Hazbot's theme without the robot badge. A step's title shows without its `**` markers (coach marks renders a title as plain text) and a `\n` in it as a space; the description renders bold and line breaks.
- A `targetAction` step on a usable target shows no button and completes on a click on the target; on a disabled one it shows its Next or Done button instead, so a tour never waits on a grayed-out control. The Activity Player sends every ForeverLearning highlight and tour step as `advance: "button"`; no current caller sends `targetAction`. A click on the panel's own Next completes a step on `terrain-next` whatever its `advance`, because that click removes the target.

## Statuses

- `shown` once the step is drawn, then one of `completed` or `dismissed` (with `replaced` when Hazbot takes over, `targetLost` when the target leaves the screen, as when the panel is closed under a panel step).
- A step closed before it was drawn is reported `cannotShow`, never `dismissed`: the host counts a `dismissed` with no `shown` as shown, so the tutor would hear the student saw it.
- A step that arrives while Hazbot's chat bubble is open reports `waiting` and is shown after Hazbot closes, so the student reads Hazbot's answer (or its rules fallback) first. It is released a task after the close, because Clear All closes Hazbot before it resets the model and a panel opened sooner would hold the old settings, and it is checked again as if it had just arrived. Only one step waits; a newer one replaces it and the older is reported `cannotShow`, `replaced`. A step that arrives while a setting-change confirmation is open waits the same way, before the panel refusals are checked (applying the change, a Restart for one, can clear them), and is released a task after the confirmation closes and any change it applied has reached the model; a release does nothing while a confirmation, the chat bubble, or (for a step that met the chat bubble) Hazbot is up again, so a step waits behind the confirmation queue and reports `waiting` only once.
- A step the host ends is taken down with no status. That includes a step a newer one replaces: the host ends its active step before it sends the next, and ignores a status for any step but its active one. A setup panel opened for a step stays open when the step ends: the student may be mid-edit, and a tour moving between panel steps would otherwise close and reopen it.
- A guidance step and Hazbot's coach marks are never on screen together: the newer replaces the older, except that a step waits behind the chat bubble.

## Logging

Wildfire logs only what the host cannot see: `GuidancePanelOpened` and `HazbotCoachMarkReplaced` ([LOGGED-EVENTS.md](../LOGGED-EVENTS.md)), both no-ops in Hazbot's engine. The step statuses are the host's to log: the Activity Player records each as `TutorGuidanceStep`, so Wildfire logging them too would record each twice.

## Testing

- jest covers the controller with a fake port and engine, and with the real coach marks, setup panel and bottom bar.
- In a browser, run Wildfire inside a local Activity Player with its fake assistant, by the recipe in [hazbot-chat-mode.md](hazbot-chat-mode.md#testing). In the chat, `/highlight` points at the first declared targets (Restart, then Clear All), not at the setup-panel targets; drive those through the Activity Player's `guidanceManager` and `tourRunner` from its console or a debug build. Wildfire has no `window.test` helper for guidance.

## Out of scope

The host side (which tours start, sequencing, the Activity Player's own steps, logging step statuses), interactives asking the host to start a tour (`requestGuidanceTour`), targets beyond the anchors in `ANCHOR_TESTIDS` (the Vegetation Key switch, speed control, zone tabs, map positions), dynamic targets, a Back control or images in steps, and richer text than bold.
