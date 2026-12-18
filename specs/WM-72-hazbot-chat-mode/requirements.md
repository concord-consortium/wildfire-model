# Hazbot Chat Mode

**Jira**: https://concord-consortium.atlassian.net/browse/WM-72
**Repo**: https://github.com/concord-consortium/wildfire-model
**Implementation Spec**: [implementation.md](implementation.md)
**Status**: **In Development**

## Overview

A new `hazbotMode=chat` setting makes the Hazbot Analysis button ask the Activity Player's tutor instead of showing its researcher-written feedback: a click starts a turn in the student's conversation and shows the reply in Hazbot's bubble. Whenever no conversation is offered, or the turn fails, Hazbot shows its rules feedback exactly as today.

## Project Owner Overview

Students on sequence 855 will have a tutor in the Activity Player's chat panel (ForeverLearning). Hazbot is a second voice on the same page, and two voices giving separate advice is confusing. With chat mode on, pressing Hazbot asks the same tutor, through the same conversation, with Hazbot's analysis of the student's runs (the category its rules picked and the feedback they would have shown) as context, so the tutor's answer can build on it. The student sees a short "thinking" line in Hazbot's bubble, then the tutor's reply.

Chat mode is its own setting, separate from the Activity Player's chat switch, so the two can be tested together and apart. Hazbot keeps its rules feedback by default, and in chat mode whenever the Activity Player offers no conversation (outside the Activity Player, chat turned off, an activity the tutor does not cover) or the tutor fails to answer in time, so a student always gets an answer and question unlocking works as today. The turn-and-reply piece is written so any help button in Wildfire could use it, and it does not depend on which tutor answers.

## Background

The interactive API's AI messages are defined in LARA-235's host guide, `lara-typescript/src/interactive-api-host/interactive-host-guide.md` in lara, section 7 "Guidance and AI messages", whose "Message Shapes" heading is the contract this story builds on (where the Jira text and that heading differ, the heading wins). Field-level shapes are in `lara-typescript/src/interactive-api-shared/types.ts`, and the release and prerelease policy in `lara-typescript/README.md`, "Publishing LARA Interactive API package to NPM". The AI server design (section 20, "Hazbot is not the integration point" and "Hazbot's chat mode is its own Wildfire setting") and the FY27 Sprint 32 plan and review, which checked this story's assumptions against the code, are kept outside the repo; the Jira story links the shared background. WM-73 (guidance targets, the day after) builds on what this story leaves; its spec is `specs/WM-73-wildfire-guidance-targets-for-ai-highlights-and-to/requirements.md` in wildfire-model.

What the contract gives an interactive (the host guide's section 7, "Message Shapes"):

- `hostFeatures.aiConversation` says the host speaks the AI messages, not that a conversation is available; availability is answered per turn (R8).
- `startAiTurn({text?, targetId, replyTo, context?}, timeoutMs?)` always resolves, never rejects: `{turnId}` when accepted, or `{error}` with `unavailable`, `refused` or `failed`. It resolves `unavailable` at once outside an iframe, outside runtime mode, or when the host lacks `hostFeatures.aiConversation`, and after its timeout (default 10 s) when the host never answers (R9, R17). `targetId` is required on every turn and need not be a registered guidance target (R17; ForeverLearning's API probe of 2026-12-04).
- For a turn accepted with `replyTo: "interactive"` the host later sends exactly one `aiReply` with the same `turnId`: `text`, `noReply: true` when the tutor stays silent, or an error (`failed`, `timeout`). The host's `timeout` is best effort: an interactive showing a pending state keeps its own limit and falls back when it passes (R18). `addAiReplyListener` delivers only replies for turns this client started and was given a `turnId` for, once each.
- `supportedFeatures.aiConversation: true` means the interactive answers `getAiContext` (with `setAiContextHandler`) and, if it declared actions, `aiAction` (R7). `startAiTurn` itself does not need the flag (the host manager answers turns from any interactive).
- Reply text is plain text with `**bold**` as the only markup and `\n` for line breaks (R14). Context is a JSON object of the interactive's choosing (`JsonObject = Record<string, any>`, so an interface-typed value passes as is).
- The helpers ship in `lara-interactive-api` `1.16.0-pre.0` on `beta` (Tue Dec 15, when LARA-235 is built); Wildfire pins `1.15.0` today.
- The host guide also has `aiReplyStatus {turnId, shown}` reported after every `aiReply` that carried text, through `reportAiReplyStatus(turnId, shown)` (R34), and `aiContext`'s optional `run` through `setAiContext(context, run?)` (R35): `{state: "idle"}`, `{state: "running" | "paused", runId}` or `{state: "ended", runId, endReason?: "completed" | "reset"}`. The host keeps each interactive's latest `run` until the interactive reloads, so `run` goes only on run-change pushes, and `setAiContextHandler` still returns plain context. Context stays free-form; REPORT-216 flattens it into ForeverLearning's snapshot.

How Wildfire works today (`master`, v1.8.0):

- **Settings.** URL parameters are read for every key of `getDefaultConfig()` (`src/config.ts:162-252`, read by `getUrlConfig` at `:280-306`); a key whose default is `undefined` is still read (`hazbotRules` is). `SimulationStarted` logs every config key with a value (`src/components/bottom-bar.tsx:298-334`), so a new setting that is set appears in that event's payload.
- **The button exists only with a rule set** and outside report mode (`hazbotAvailable`, `src/hazbot/wildfire/hazbot-available.ts:6-8`; `bottom-bar.tsx:260-266`). Rule sets `23, 24, 25, 32, 33, 34, 35, 41, 44, 46` exist (`src/hazbot/rule-sets/index.ts`).
- **One open flag.** `HazbotButton` (`src/components/hazbot-button.tsx`) sets `ui.showHazbotFeedback = true` on click, with the pulse cleared, `HazbotButtonClicked` logged and questions unlocked if earned (`:321-336`). One effect keyed on that flag (`:130-310`, carrying an `eslint-disable-next-line react-hooks/exhaustive-deps` at `:309`) reads the category, picks the feedback, waits for the robot's scale-up (`transitionend` on the avatar, 400 ms fallback, `:256-281`), commits the ladder level and logs `HazbotFeedbackShown` in `openOnce` (`:261-276`), and opens an intro popover on the robot, then a tour on `[Show me]`. Lowering the flag is the whole teardown (`:312-319`): a run start, Clear All (`ui.resetHazbotFeedback`, `src/models/ui.ts:78-82`) and the popover's own close all lower it.
- **The category without side effects.** `computeCategorySelectionForEngine` (`src/hazbot/engine/evaluator.ts:387-394`) and `selectFeedback` (`src/hazbot/wildfire/feedback-levels.ts:47-56`) are pure; `parseFeedback` (`hazbot-button.tsx:50-56`) strips the `Hazbot:` prefix and the trailing `[Okay]`-style token. Each category also carries `studentAction`, the researchers' description of the behavior it names (`src/hazbot/engine/types.ts:45-54`).
- **Question unlocking** happens on the click, whatever the bubble shows (`unlockQuestionsIfEarned`, `src/interactive-state.ts:93-98`), and Wildfire declares `supportedFeatures.questionGating` from `initQuestionGating` (`:21-31`).
- **Logging.** `log()` sends every event to the host and through the Hazbot engine's `translate()` (`src/log.ts:18-44`), whose `default` branch makes an unlisted event a no-op (`src/hazbot/wildfire/translate.ts:64-71`). `LOGGED-EVENTS.md` documents every event.
- **The coach-marks bubble** (`@concord-consortium/coachmarks` `0.0.1-pre.11`) escapes HTML, renders `**bold**` (and `__bold__`) as `<strong>`, and collapses `\n` (the Hazbot theme's `.coachmarks-popover-description` has no `white-space` rule). A second `highlight()` on the same engine replaces the step in place (engine `src/engine.tsx:423-450` in coachmarks).
- **Sequence 855** (production authoring, checked 2026-12-03): activities 14384 to 14387 embed Wildfire on eleven pages as `MwInteractive`s loading `https://wildfire.concord.org/branch/master/index.html?...&hazbotRules=<id>&...`, with question gating on. Ten carry a rule set that exists (23, 24, 25 on 14384; 32 to 35 on 14385; 41, 44, 46 on 14386); the eleventh (page 164347, activity 14387) asks for `hazbotRules=54`, which has no rule set, so it renders no Hazbot button.

## Requirements

### The setting

- **R1. `hazbotMode`.** A new URL setting `hazbotMode` takes `"rules"` (today's behavior) or `"chat"`. Absent, or any other value, means rules. It is independent of the Activity Player's chat switch. It does nothing without a loaded rule set or in report mode, since the Hazbot button does not exist there (`hazbotAvailable`).

### Opening Hazbot in chat mode

- **R2. One open state.** In chat mode, a click on a closed Hazbot opens it through the same `ui.showHazbotFeedback` flag as rules mode, with what it shows (chat or rules) held beside the flag and set together with it by whatever opens Hazbot, so an open never inherits an earlier open's choice. Everything that closes Hazbot today (its close button, Escape, its action button, a run start, Clear All) closes a chat bubble the same way. WM-73's guidance steps close a rules bubble the same way, but wait while Hazbot is open over a chat bubble (implementation Review Round 5). The click's other effects are unchanged in both modes: the pulse clears, `HazbotButtonClicked` is logged with the same payload, and questions unlock if earned. A click while Hazbot is already open starts no turn and does not change what the bubble shows; it logs `HazbotButtonClicked` again, as today.
- **R3. The turn.** The click starts a turn with `startAiTurn`: no `text` (a help-button turn), `replyTo: "interactive"`, and the whole context from R22's builder, whose Hazbot part is R5 (a turn's context also replaces the pushed context). It names `targetId: "hazbot-help-button"`, which LARA-235's `startAiTurn` requires. Hazbot's button is not a guidance target, and the id stays out of Wildfire's declared guidance targets: ForeverLearning refuses an interactive-origin turn with no target and, since its Dec 4 evening fix, accepts one naming an unregistered target and replies on the interactive surface (API probe phase 7, 2026-12-04). The acknowledgment wait is the helper's default (10 s).
- **R4. Pending line.** Once the robot's scale-up settles (the same `transitionend`/400 ms wait as the rules popover), the bubble opens on the robot with a fixed pending line (`Thinking…`), whether or not the turn has been acknowledged yet. A fallback that arrives before then opens the rules feedback without the pending line ever drawing.
- **R5. Context, without side effects.** Hazbot's part of the context is read when the turn starts and computed with the same pure functions the rules use: the rule set id and the category the rules would use (`used`) as context values, and as feedback items the category's `studentAction` (the researchers' description of what the category detects) and the feedback text the rules would show now; a value is `null`, and an item left out, when there is none. Feedback items go as a list of strings (REPORT-216 takes strings only, each cut at 512 characters) under REPORT-216's reserved top-level key `aiFeedbackItems` and the rest as context values, following REPORT-216's flattening convention (Decision D1, Doug 2026-12-04); within REPORT-216's limits (12 values of up to 64 characters, 4 items), Hazbot sends 2 values (`hazbot.ruleSetId`, at most 2 characters, and `hazbot.categoryId`) and at most 2 items (a `studentAction` is at most 156 characters and a feedback text at most 162, measured over every rule set); the context carries no feedback level, source or action label. Computing it does not advance the feedback ladder, set `hazbotLastFeedbackShown`, log `HazbotFeedbackShown`, or feed the Hazbot engine. The chat events (R11) log the would-show level from the same reading.
- **R6. The reply.** When the `aiReply` for the turn arrives with `text` while the bubble is still open, the bubble's text is replaced by the reply in place (the same popover, re-anchored). Reply text follows the host guide's "Message Shapes": shown as plain text with bold, each `\n` as a line break. A reply taller than the space allows scrolls inside the bubble, which stays anchored to the robot. The bubble keeps its close button and an `Okay` button, both of which close it.
- **R7. Fallback.** Hazbot shows its rules feedback in the same open, as if the student had pressed Hazbot in rules mode (the ladder advances, `HazbotFeedbackShown` is logged, a `[Show me]` tour is offered), when:
  - `startAiTurn` resolves with any error (`unavailable`, which covers outside an iframe, a host without `hostFeatures.aiConversation`, no conversation offered and the acknowledgment timeout; `refused`; `failed`);
  - the `aiReply` carries an error (`failed`, `timeout`);
  - the `aiReply` carries `noReply: true` (the tutor chose not to reply), at once;
  - no `aiReply` arrives within Hazbot's own reply limit, 75 s after the turn was accepted (the Activity Player chat's own reply timeout), after which a late reply is ignored.
- **R8. Closing early.** Closing the bubble before the reply abandons the turn: nothing more is shown for it, a reply that arrives later is not drawn (and is reported not shown, R20), and no fallback runs. Each later click on a closed Hazbot starts a new turn.

### Declaring support

- **R9. One `supportedFeatures` message.** Wildfire sends one `supportedFeatures` message holding every feature it supports, built in one function: `questionGating` as today, and `aiConversation: true` when in runtime mode the host advertises `hostFeatures.aiConversation`, `hazbotMode` is `chat` and the Hazbot button is available. (The Activity Player reads each message whole, so a second message without a flag would withdraw it; WM-73 adds `guidance` to the same single features message.)
- **R10. Context on request.** When Wildfire declares `aiConversation`, it answers the host's `getAiContext` with the whole context from R22's builder, read at the time of the request.

### Logging

- **R11. Three new events**, each carrying `ruleSetId`, `categoryId` (the `used` category) and `feedbackLevel` (the would-show level, without advancing it), so a row reads without a join:
  - `HazbotChatTurnRequested` when the turn is started, adding nothing else.
  - `HazbotChatReplyShown` when a reply is drawn, adding `turnId` and `waitMs` (from the click).
  - `HazbotChatFallback` when Hazbot falls back under R7, adding `reason` (the turn error, `replyFailed`, `replyTimeout` for the host's `timeout`, `noReply` when the tutor chose not to reply, or `replyLimit` for Hazbot's own limit) and `turnId` when the turn was accepted. The `HazbotFeedbackShown` that follows is logged as in rules mode.
- **R12. No effect on Hazbot's rules.** The three events are documented in `LOGGED-EVENTS.md` and are no-ops in `translate.ts`, as `HazbotButtonClicked` is, with a test that pins it. `hazbotMode` appears in `SimulationStarted`'s config snapshot when it is set, which `LOGGED-EVENTS.md` notes.

### Reuse and structure

- **R13. A reusable turn helper.** Starting a turn and waiting for its reply (the acknowledgment, the reply listener, the reply limit, abandoning on close, and mapping every failure to one fallback outcome) lives in a module with no Hazbot, rule-set or coach-marks dependency and nothing specific to a tutor, so any help button in Wildfire can use it with its own context and surface. A React hook over it does the same for a button's open state: it starts one turn each time the button opens, reports the turn as pending, reply or fallback, and abandons it on close, leaving the drawing and the fallback's own help to the button.
- **R14. Chat mode outside the rules effect.** The chat bubble lives in its own hook or component, not inside `HazbotButton`'s existing effect; that effect gains no new logic beyond not running while the bubble shows chat, and no new `exhaustive-deps` disable is added.
- **R15. How chat mode is checked.** Every fallback and the reply path are covered by jest through the turn helper's port. A reply in the running app is checked inside a local Activity Player built from AP-157's branch, with its fake assistant (AP-157 R28, `?chatDebug=fake`), by the recipe in the implementation spec's Verification section; Wildfire ships no stand-in tutor of its own.

### Styles, package, docs and authoring

- **R16. Bubble styles, global.** One global rule on the coach-mark description adds `white-space: pre-line` and a maximum height with vertical scrolling. It changes nothing Hazbot's rules show today: no displayed feedback string contains a newline (WM-73's scan) and the longest is 162 characters, far below the cap. WM-73's guidance steps rely on the same rule.
- **R17. Package.** Wildfire pins `lara-interactive-api` `1.16.0-pre.0` exactly, or the `-pre.N` LARA-235 publishes after the Dec 14 review (yalc for local work before Dec 15); moving to the final version is LARA-235's follow-up pull request.
- **R18. Docs.** `LOGGED-EVENTS.md` (R11, R12), the project `CLAUDE.md` (the `hazbotMode` URL parameter, and that a reply needs the Activity Player).
- **R19. Sequence 855.** The ten Wildfire embeds in sequence 855 that load a rule set (pages listed in Technical Notes) are authored with `&hazbotMode=chat` added to their URL in production authoring. The page asking for the missing rule set 54 is left alone. This is not a step that follows the merge: no ForeverLearning work goes to production until all of it is done, so production is re-authored only on Doug's go once every ForeverLearning story is complete. Staging copies, such as sequence 767, may be authored with the parameter for testing at any time.

### Reply status and run state

- **R20. Reply status.** After every `aiReply` for one of its turns that carried text, Hazbot sends `aiReplyStatus` (host guide, "Message Shapes"): `shown: true` when the reply is drawn in the bubble (R6), `shown: false` when it is not (it arrived after the bubble closed, or after Hazbot had already fallen back on its own reply limit). So the turn helper keeps listening for an accepted turn's reply after the turn is abandoned or falls back on the limit, until that reply arrives; a `noReply` or error reply gets no status.
- **R21. Run state.** Wildfire pushes its AI context on each run change, with LARA-235's `run` field read from the simulation model (`simulationRunning`, `simulationStarted`, the `simulationEnded` computed, `src/models/simulation.ts:205`): `{state: "idle"}` with no `runId` before the first run; a new `runId` minted when a run starts fresh (not on a resume) and carried by its `running`, `paused` and `ended` pushes; `ended` with `endReason: "completed"` when the fire burns out and `"reset"` on Restart or Clear All (pending ForeverLearning's answer on Restart), followed by `{state: "idle"}` again. Run state is pushed in runtime mode whatever `hazbotMode` is (the host guide asks it of any interactive with simulation runs, and a one-way push needs no `supportedFeatures` declaration, R9); `aiConversation` is still declared only in chat mode. Since each push replaces the previous context (host guide, "Message Shapes"), a run-change push carries the whole context from R22's builder with `run` (`setAiContext(context, run)`); `getAiContext` answers (R10) stay plain context, since the host keeps the latest `run`. `run` is the context's only run state, and its pre-run state is `idle`: no part of the context carries a run state of its own (Doug, 2026-12-04). The run tracker, reading the simulation model, is Wildfire's single source of run state, and R22's builder exposes its current `run`; WM-74 reads it there and may add fields to it in its own story, keeping LARA-235's names (Doug, 2026-12-04). It feeds ForeverLearning's event help through AP-157.
- **R22. One context builder.** One Wildfire function assembles the whole AI context, with the run tracker's current `run` (R21), every time, and it is the only way Wildfire sends context: a turn's context (R3), `getAiContext` answers (R10) and run-change pushes (R21) all go through it. In this story it holds Hazbot's part (R5); later stories extend it with their own parts (WM-74 adds the simulation's), so no push drops another story's context (Doug, 2026-12-04).

## Technical Notes

- **Files:** `src/config.ts` and `src/hazbot/wildfire/hazbot-mode.ts` (the setting); `src/models/ui.ts` (what the open bubble shows, `openHazbot`); `src/ai/ai-turn.ts` and `src/ai/use-ai-help-turn.ts` (R13); `src/hazbot/wildfire/hazbot-ai-context.ts` (R5); `src/components/use-hazbot-chat.ts` (R14), beside `src/components/hazbot-button.tsx`, which gains the click branch and keys its rules effect on "open and showing rules"; the shared helpers both bubbles read (`src/hazbot/wildfire/hazbot-feedback.ts`, `src/hazbot/wildfire/coach-mark-style.ts`, `src/components/hazbot-avatar.ts`); `src/components/hazbot-button.scss` (R16); `src/interactive-state.ts` (R9, R10); `src/hazbot/wildfire/translate.test.ts` (R12); `LOGGED-EVENTS.md`; `CLAUDE.md`; `package.json`.
- **Prose this change touches:** `ui.ts:69-77` says lowering `showHazbotFeedback` matters because it is "the sole dependency of the Hazbot button's effect"; it stays true that lowering it tears down whatever is open, but the comment has to describe both bubbles. In `hazbot-button.tsx`, the header comment (`:58-62`, `:111-127`), the pulse comment (`:101-106`, "intro or tour"), the run-start teardown comment (`:312-315`, "it re-runs the panel effect", which in chat mode it does not) and the wrapper-class comment (`:338-345`, `coached` "intro only") all describe the open flag as the rules popover's. The refactor also removes `openOnce`, which `:145-146` and `:290-293` name, and moves `parseFeedback`, whose location `scripts/extract-impl.js:230-231` cites.
- **The fallback reuses the rules path rather than copying it.** Switching what the open bubble shows from chat to rules while the flag stays up is what makes the rules effect run, so ladder, `HazbotFeedbackShown`, tours and their logs come from the one place they live. The robot is already enlarged by then, so the rules popover opens on the effect's 400 ms fallback timer rather than on `transitionend`.
- **Reply text is escaped.** Coach marks escapes HTML in the description and turns only the bold markers into `<strong>` (checked: a reply's description held no element but one `<strong>`), so tutor text cannot inject markup.
- **`__bold__`.** Coach marks also renders `__text__` as bold, which the host guide does not define; a reply containing double underscores would show bold. Wildfire's topics make this unlikely, and it is left as is.
- **Sequence 855's Wildfire pages** (production authoring, 2026-12-03), embed `ref_id`, rule set: 164319 `106719-MwInteractive` 23; 164320 `106720-MwInteractive` 24; 164321 `106721-MwInteractive` 25; 164327 `106722-MwInteractive` 32; 164328 `106723-MwInteractive` 33; 164329 `106724-MwInteractive` 34; 164330 `106725-MwInteractive` 35; 164335 `106726-MwInteractive` 41; 164338 `106727-MwInteractive` 44; 164340 `106728-MwInteractive` 46. Not changed: 164347 `106729-MwInteractive` (`hazbotRules=54`, no rule set). Authoring before the merge would also be harmless: Wildfire reads only the keys of `getDefaultConfig()`, so an unknown parameter is ignored.
- **Who answers.** Nothing in Wildfire knows the tutor. On the production chat backend (OpenAI, no ForeverLearning entries) REPORT-216 refuses a turn with no text, so 855 in production falls back to the rules; on `report-service-dev` with `?chat=true` ForeverLearning answers.
- **Downstream:**
  - WM-73 adds `guidance` to R9's single features message (in report mode too), creates nothing in `coach-mark-style.ts` that this story already made (it adds its tour offset there), holds a guidance step that arrives over the chat bubble until Hazbot closes, reporting `waiting` meanwhile (host guide, "Message Shapes"), so a reply that carries a highlight, or the rules fallback that replaced it, is read first (implementation Review Round 5), relies on R2 (its R16: a guidance step closes a rules bubble by lowering `showHazbotFeedback`, and Hazbot opening dismisses a guidance step), and needs R16's rule for its step text. A guidance step never replaces the chat bubble, so `useHazbotChat`'s cleanup logs no `HazbotCoachMarkReplaced`.
  - WM-74 draws its setting-change confirmations in its own modal dialog, not in Hazbot's bubble, so it never calls `ui.openHazbot` (WM-74's spec, specs/WM-74-wildfire-setting-changes-through-the-ai-conversati/requirements.md in wildfire-model).
  - AP-157 answers `startAiTurn` and routes the reply; this story needs nothing from it beyond LARA-235's contract, and falls back when it is absent.

## Verification

- **A second `highlight()` swaps the bubble in place** (throwaway, against the dev server with the coach-marks module exposed on `window`, removed afterwards): an engine with the intro's options, anchored to the robot, highlighted `Thinking…` and then a long reply. Callbacks ran `onHighlightStarted`, `onDeselected`, `onHighlightStarted`, with no `onDestroyed`; the `.coachmarks-popover` element was the same node, one popover on screen; `**bold**` rendered as one `<strong>`, and `\n` reached the DOM unrendered with `white-space: normal`.
- **A long reply needs the height cap** (same throwaway, 880 px viewport): without it the popover's top was at -524 px (1323 px tall). With `white-space: pre-line; max-height: 40vh; overflow-y: auto` on `.coachmarks-popover-description` and `refresh()`, the popover sat 372 to 799 px, above the robot (823 px), the description scrolled (352 of 1440 px visible), and scrolling it left the popover in place.
- **The cap at the embed's size** (same throwaway, viewport 576 by 435 px, the 855 embeds' native size): with `40vh` the popover sat 105 to 354 px, above the robot (378 px), with a 174 px scrolling description; `calc(100vh - 220px)` gave 215 px and also fit.
- **The fallback swap** (throwaway: `UIModel` gained what the open bubble shows, and `HazbotButton`'s effect was keyed on "open and showing rules" in place of the flag, reverted): with the flag up and the bubble showing chat, no popover opened, the robot wore its enlarged `coached` state and the ladder stayed empty; switching to rules 700 ms later opened the rules popover after 452 ms (the effect's 400 ms timer) and committed level 1 once. Switching in the same tick as the open opened it after 300 ms, on the scale-up's `transitionend`, so a fast fallback costs nothing.
- **Longest rules feedback** (throwaway jest test over every rule set's `feedback`, Round 2, Round 3 and category-100 strings after `parseFeedback`, deleted): 126 strings, longest 162 characters (`24/4` Round 2).

## Out of Scope

- The host side (AP-157): answering `startAiTurn`, routing the reply, what the Activity Player's chat panel shows for a turn started in Hazbot.
- The backend (REPORT-216): textless turns, what the tutor is told about Hazbot's context.
- Typed questions to Hazbot, streaming or several replies per turn, replies into the chat panel (`replyTo: "chat"`), and the tutor's highlights and tours (WM-73) or setting changes (WM-74).
- Declaring actions (WM-74).
- Rich text beyond bold, and images, in the bubble.
- Accessibility work beyond what coach marks already provides (no a11y scope in this repo).

## Open Questions

### RESOLVED: REPORT-216's reserved key for feedback items (R5)
**Decision**: Per REPORT-216's spec (Decision D1): feedback items go under the top-level key `aiFeedbackItems`, a list of strings only (REPORT-216 dropped a map form, Doug 2026-12-04), each cut at 512 characters, with the first 4 kept; other values flatten to dotted paths (`hazbot.categoryId`), shallowest first then in path order, 12 kept, strings cut to 64 characters. Hazbot's 2 values and at most 2 items fit (R5). Its values sit at depth 2, so if a later story's context brings the total past 12, shallower values are kept first.

### RESOLVED: What `aiReplyStatus` reports for a reply Hazbot does not draw (R20)
**Decision**: B, settled by LARA-235's host guide: the interactive reports after every `aiReply` that carried text, so the turn helper keeps listening for an accepted turn's reply after it is abandoned or falls back on the limit, and reports a reply it does not draw as `shown: false`.

### RESOLVED: Pushing run state in rules mode (R21 against "declare `aiConversation` only in chat mode")
**Decision**: C, settled by LARA-235's host guide: any interactive with simulation runs reports `run` on each run change, and a one-way `aiContext` push is posted without a `supportedFeatures` declaration, so Wildfire pushes in both modes and still declares `aiConversation` only in chat mode.

### RESOLVED: Run ids outside a run, and what follows `ended` with `endReason: "reset"` (R21)
**Decision**: Doug, 2026-12-04, carried by LARA-235's host guide: `run` is `{state: "idle"}`, `{state: "running" | "paused", runId}` or `{state: "ended", runId, endReason?}`. Wildfire pushes `{state: "idle"}` before the first run and after the `ended`/`reset` push of a Restart or Clear All, and mints a new `runId` when a run starts fresh.

### RESOLVED: One context builder for every push (R22)
**Context**: Each context Wildfire sends replaces the whole previous one (host guide, "Message Shapes"), so run-change pushes carrying only Hazbot's part and `run` would drop the simulation context WM-74 adds.
**Decision**: Doug, 2026-12-04: WM-72 creates a single Wildfire context builder that every push goes through (turns, `getAiContext` answers and run-change pushes alike), assembling the whole context each time; later stories extend it.

### RESOLVED: One name for run state (R21)
**Decision**: Doug, 2026-12-04: `run`, LARA-235's typed field, is the context's only run state, and its pre-run state is `idle`.

### RESOLVED: Authoring scope: sequence 855 only
**Decision**: 855 only. Chat mode goes where Hazbot is: 855 is "ForeverLearning: Wildfire Module with Hazbot", and 856, "Wildfire Risks & Impacts Module", has no Hazbot (its activities 14389 to 14392 carry no `hazbotRules` embed).

### RESOLVED: Judgment call: when the pending line appears
**Context**: The pending line could wait for the host's acknowledgment, or show as soon as the bubble opens.
**Options considered**:
- A) As soon as the bubble opens, whatever the acknowledgment
- B) Only after `aiTurnStarted` accepts the turn

**Decision**: A (R4). With B a slow acknowledgment (up to the 10 s helper timeout) leaves an enlarged robot with no bubble. The cases that fall back fast (outside an iframe, a host without the flag) resolve before the 250 ms scale-up ends, so A does not flash the pending line before the rules feedback there.

### RESOLVED: Judgment call: declare `aiConversation` only in chat mode
**Context**: Declaring `supportedFeatures.aiConversation` lets the host ask Wildfire for context for any turn, including typed chat messages, which would help the tutor in rules mode too.
**Options considered**:
- A) Only when `hazbotMode` is `chat` (R9)
- B) Whenever the host offers `aiConversation` and Hazbot is available

**Decision**: A. Design section 20 keeps chat mode a separate Wildfire setting so the two can be tested apart, and B would change what the tutor sees on rules-mode pages; WM-74 widens the declaration when it adds actions.

### RESOLVED: Low confidence: Hazbot's own reply limit of 75 s (R7)
**Context**: R7 waits 75 s after acceptance, matching the Activity Player chat's reply timeout. A student watching `Thinking…` for over a minute before getting the rules feedback may give up first; a shorter limit may cut off slow tutor replies.
**Options considered**:
- A) 75 s, the chat panel's timeout
- B) A shorter limit, such as 30 s

**Decision**: A. Hazbot gives up no sooner than the chat panel would on the same conversation (AP-156's spec, `kReplyTimeoutMs`, 75 s), so a turn the tutor is still answering is not cut off in one surface and kept in the other; the pending line is there to say the wait is expected. A tutor whose replies take that long is a backend problem a shorter limit would only hide.

### RESOLVED: Low confidence: what the student sees when a pending turn falls back (R7)
**Context**: A fallback after the pending line is drawn closes the chat bubble and opens the rules popover on the effect's 400 ms timer, so the bubble disappears briefly before the rules feedback appears, with no word that the tutor did not answer.
**Options considered**:
- A) As described: the chat bubble closes and the rules feedback opens
- B) Prefix the rules feedback with a line saying the tutor could not answer

**Decision**: A. The story's criteria say Hazbot falls back to its rules feedback, which is written to stand on its own; a prefix would edit researcher-authored text and show students an error they cannot act on. The robot stays enlarged across the swap (the open flag never drops), so the gap reads as Hazbot changing its answer rather than closing, and `HazbotChatFallback` records why for researchers.

### RESOLVED: Low confidence: the height cap is `40vh` (R16)
**Context**: The cap was checked at an 880 px viewport. In the Activity Player the Wildfire iframe's height follows its aspect ratio (native 576 by 435), so the viewport may be under 500 px, giving a cap under 200 px.
**Options considered**:
- A) `40vh`
- B) A cap from the space above the robot, such as `calc(100vh - <bottom bar and margins>)`

**Decision**: A, verified at the embed's native size (Verification): at 576 by 435 px the capped bubble showed about seven lines and sat wholly between the top of the frame and the robot. B gains about two lines there and ties the rule to the bottom bar's height, and the same global rule also caps guidance steps that open elsewhere on screen (WM-73).

## Self-Review

Roles: senior engineer, interactive author (WM-73 and WM-74, which share Hazbot's open state), education researcher, student, QA engineer. Each finding was checked against the code or the running app before it was written.

### Senior Engineer

#### RESOLVED: A second click on an open Hazbot is not a no-op
R2 said a click while Hazbot is open "changes nothing". The button stays clickable under its popover (checked in the running app: `elementFromPoint` at the button lands on its label while the intro is up, and a real click left one popover, the flag up and the ladder unchanged), and `handleClick` (`hazbot-button.tsx:321-336`) runs unconditionally, so it logs `HazbotButtonClicked` again. R2 now says the click starts no turn and changes nothing shown, and logs as today.

### Interactive author (WM-73)

#### RESOLVED: WM-73's replace bookkeeping is read only in the rules effect's cleanup
WM-73's plan ("Let guidance close Hazbot's coach mark and log it") sets `ui.hazbotReplacedByStepId` in `replaceHazbotCoachMark` whenever `showHazbotFeedback` is up, and reads and clears it only in `HazbotButton`'s rules effect cleanup, logging `HazbotCoachMarkReplaced` with `phase` `"intro"` or `"tour"`. Under R14 the chat bubble is not that effect, so a guidance step that replaces a chat bubble logs nothing and leaves the field set; the next run start that hides a rules popover then logs `HazbotCoachMarkReplaced` with a stale `stepId` instead of `HazbotCoachMarkHiddenByRun`. WM-72 lands first and cannot name a field WM-73 adds, so the fix is in WM-73's spec, which is Doug's call.
- A) WM-73's step also reads and clears the field in the chat bubble's teardown, logging `HazbotCoachMarkReplaced` with `phase: "chat"` and R11's nulls, and its R19 lists `"chat"` as a phase. **Recommended:** one line in each teardown, and the event keeps one meaning across both bubbles.
- B) WM-72 adds a teardown-reason field on `UIModel` now (`hazbotCloseReason`), read by both teardowns, which WM-73 sets instead of its own field.
- C) WM-73's `replaceHazbotCoachMark` sets the field only while the rules bubble shows, and a replaced chat bubble is not logged.

**Decision**: The case can't arise. Under WM-73's deferral (implementation Review Round 5) a guidance step that arrives over the chat bubble waits until Hazbot closes completely, so it never replaces the chat bubble: WM-73 does not touch `useHazbotChat`, and logs `HazbotCoachMarkReplaced` only for `intro` and `tour`. WM-72 changes nothing for it.
