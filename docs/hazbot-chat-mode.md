# Hazbot's chat mode

With `?hazbotMode=chat`, the Hazbot Analysis button asks the Activity Player's tutor in place of showing its researcher-written feedback: a press starts a turn in the student's conversation, with Hazbot's analysis as context, and the reply shows in Hazbot's bubble. Whenever no conversation is offered or the turn fails, Hazbot shows its rules feedback exactly as in rules mode, so question unlocking works as before. A student gets an answer whenever the tutor replies or the rules have feedback to show; when the tutor fails and the category has no feedback, nothing shows (see Fallback below). The tutor is one voice on the page: Hazbot asks the same tutor the chat panel does, through the same conversation.

The messages are the interactive API's own, from `@concord-consortium/lara-interactive-api`: lara's `lara-typescript/src/interactive-api-host/interactive-host-guide.md`, section 7 "Guidance and AI messages", with the field shapes in `lara-typescript/src/interactive-api-shared/types.ts`. Wildfire uses them as written and knows nothing about which tutor answers. The Activity Player side (answering turns, routing replies) is AP-157, and the backend side (what the tutor is told) is REPORT-216.

## The setting

- `hazbotMode` takes `"rules"` or `"chat"`. Absent, or any other value, means rules (`hazbot-mode.ts`). It is separate from the Activity Player's chat switch, so the two can be tested together and apart.
- It needs a rule set: the Hazbot button exists only with `hazbotRules` and outside report mode (`hazbotAvailable`).
- `SimulationStarted`'s config snapshot carries `hazbotMode` when the page sets it.
- To turn it on for an activity, add `&hazbotMode=chat` to the Wildfire embed's URL in authoring. An unknown URL parameter is ignored, so authoring it ahead of a release that reads it is harmless. Sequence 855's embeds that load a rule set are on pages 164319 to 164321 (rule sets 23 to 25), 164327 to 164330 (32 to 35), 164335 (41), 164338 (44) and 164340 (46); page 164347 asks for `hazbotRules=54`, which has no rule set, and shows no Hazbot.

## A press in chat mode

- **One open state.** Hazbot opens only through `ui.openHazbot(bubble)`, which sets what the bubble shows (`ui.hazbotBubble`, `"rules"` or `"chat"`) together with `ui.showHazbotFeedback`, so an open never inherits an earlier open's choice. Everything that closes the rules bubble (its close button, Escape, its button, a run start, Clear All) closes the chat bubble the same way. A press's other effects are the same in both modes: the pulse clears, `HazbotButtonClicked` is logged, and questions unlock if earned. A press while Hazbot is open starts no turn.
- **The turn** (`startAiTurn`) has no text, `replyTo: "interactive"`, the whole context (below), and `targetId: "hazbot-help-button"`. The API requires a target on every turn; Hazbot's button is not a guidance target and is not declared as one, and ForeverLearning accepts an unregistered target and replies on the interactive's surface. The acknowledgment wait is the helper's default, 10 s.
- **The pending line.** Once the robot finishes growing (the same `transitionend` or 400 ms wait as the rules popover, `onAvatarGrown`), the bubble opens with `Thinking…`, whether or not the turn has been acknowledged. It offers only the close button: a done button there would end the turn as quietly as closing it. Waiting for the acknowledgment could leave an enlarged robot with no bubble for up to 10 s, and the fast fallbacks (outside an iframe, a host without the AI messages) resolve before the robot finishes growing, so the pending line does not flash before the rules feedback there.
- **The reply** replaces the pending line in a bubble of its own, with the usual `Okay` and close buttons. Coach marks sets buttons per engine, so the pending line's engine is destroyed and a new one draws the reply; only the bubble on screen closes Hazbot when it is destroyed. It is plain text with `**bold**` and `\n` line breaks. A long reply scrolls inside the bubble, which stays on the robot.
- **Fallback.** Hazbot shows its rules feedback in the same open, as a rules-mode press would (once it is drawn, the ladder advances, `HazbotFeedbackShown` is logged and a `[Show me]` tour is offered; none of these happen if the bubble closes first or the category has no feedback), when the turn is not accepted (`unavailable`, which covers outside an iframe, a host without `hostFeatures.aiConversation`, no conversation offered and no acknowledgment; `refused`; `failed`), when the reply is an error or `noReply`, or when no reply arrives within 75 s of acceptance. The fallback switches `ui.hazbotBubble` to `"rules"` with the open flag still up, which runs `HazbotButton`'s rules effect, so the ladder, tours and their logs stay in one place. The robot stays enlarged across the swap, so the rules feedback opens at once: `onAvatarGrown` waits only while a transform transition is running (where the browser can list them), and there is none. The rules feedback is shown as written, with no line saying the tutor did not answer: it is written to stand on its own, and an error the student can't act on would not help. `HazbotChatFallback` records why.
- **The 75 s limit** is the Activity Player chat's own reply timeout, so Hazbot never gives up on a turn the chat panel is still waiting for. A late reply is ignored.
- **Closing early** abandons the turn: nothing more is drawn for it and no fallback runs. Each later press on a closed Hazbot starts a new turn.
- **Reply status.** After every reply that carried text, Hazbot reports `aiReplyStatus`: shown once coach marks has drawn the reply's step (`onHighlightStarted`, since coach marks can defer a step a frame and cancel it), and not shown when it arrived after the bubble closed or after the 75 s fallback. So an accepted turn keeps listening for its reply after it is abandoned or hits the limit, for up to 85 s (the 10 s acknowledgment wait plus the 75 s reply limit, `lateReplyListenMs`); a reply later than that gets no status. A `noReply` or error reply gets no status.

## The context

- **One builder.** Every context Wildfire sends replaces the previous one, so each is built by `buildWildfireAiContext` (`src/ai-context.ts`): a turn's context, the answer to the host's `getAiContext`, the push on each run change, and the push after each assisted setting change. Any new part of the context is added there, never sent alone.
- **Hazbot's part** (`hazbot-ai-context.ts`) is read when it is sent, with the same pure functions the rules use, and without spending the press: it does not advance the ladder, set `hazbotLastFeedbackShown`, log `HazbotFeedbackShown` or feed the engine. It holds the rule set and the category the rules would use as values (`hazbot.ruleSetId`, `hazbot.categoryId`), and, as feedback items under the top-level `aiFeedbackItems` list, the category's `studentAction` (the researchers' description of what it detects) and the feedback the rules would show now. A missing value is `null` and a missing item is left out. No feedback level, source or button label is sent.
- **Size.** REPORT-216 flattens the context into ForeverLearning's snapshot: up to 12 values of 64 characters, as dotted paths, shallowest first, and up to 4 feedback items of 512 characters, strings only. Hazbot sends 2 values and at most 2 items; across every rule set the longest `studentAction` is 156 characters and the longest feedback 162.
- **The settings' part.** At the top level, each declared setting action's current value under the action's name (`wind-speed` and `wind-direction` as whole MPH and degrees, `zone-count` as a number, the zone settings and `speed` as their display labels), and `simulation.state`, a short string giving the run's state (idle, running, paused or ended), whether the setup panel is open and how many sparks each zone holds. The flattening keeps the top-level settings first, then Hazbot's 2 values, then `simulation.state` as room allows ([setting-actions.md](setting-actions.md#the-context)).
- **Run state.** `run-state.ts` follows the simulation model and is Wildfire's one source of run state, read through the builder. Its `run` is `{state: "idle"}` before the first run; a run that starts from idle gets a new `runId`, which its `running`, `paused` and `ended` states keep. A burn-out ends with `endReason: "completed"`; Restart or Clear All during a run ends it with `"reset"`, then `idle`; a Restart after a burn-out reports only `idle`. Each change is pushed with the whole context (`setAiContext(context, run)`) in a microtask, after the code that changed the run has logged its event, so the Hazbot part has seen it. `getAiContext` answers stay plain context, since the host keeps the latest `run`. ForeverLearning's unprompted help after a completed run depends on these pushes.

## Declaring support

- Wildfire sends one `supportedFeatures` message holding every feature, built in one place (`interactive-state.ts`): the Activity Player reads each message whole, so a later message without a flag would withdraw it. It holds `questionGating` when the Hazbot button is available in runtime mode; `aiConversation: true` in runtime mode whenever the host offers `hostFeatures.aiConversation`, whatever `hazbotMode` is and whether or not the Hazbot button is available; and `guidance: true` when the host offers `hostFeatures.guidance`. Guidance is declared in report mode too, where the message holds only that flag. When no flag applies, no message is sent. With it, Wildfire answers `getAiContext`, declares its setting actions and handles the tutor's requests to change them.
- Run state is pushed in both modes, in runtime mode only: the host guide asks it of any interactive with simulation runs, and a push needs no declaration.

## The code

- `src/ai/` is reusable by any help button and has no Hazbot, rule-set, coach-marks or tutor dependency. `requestAiTurn` (`ai-turn.ts`) starts a turn and waits for it, folding every failure into one fallback outcome, behind a small port (`IAiTurnPort`) that tests use to stand in for the host without mocking the package. `useAiHelpTurn` starts one turn each time a button opens, reports it as pending, reply or fallback, and abandons it on close; the button draws the state and shows its own help on a fallback.
- `useHazbotChat` (`src/components/use-hazbot-chat.ts`) is Hazbot's use of that hook: the bubble, the context and the chat events. It sits beside `HazbotButton`, whose rules effect runs only while Hazbot is open and showing rules.
- The helpers both bubbles read are shared: `hazbot-feedback.ts` (`parseFeedback`, `readCategories`, kept out of the component so building context does not pull in React, MUI and coach marks), `coach-mark-style.ts` and `hazbot-avatar.ts`.
- `hazbot-button.scss` adds one global rule on the coach-mark description: `white-space: pre-line`, `max-height: 40vh` and vertical scrolling. At the 855 embeds' native size (576 by 435) the capped bubble shows about seven lines between the top of the frame and the robot. The rule is global because guidance steps (`src/guidance/`) need it too, and it changes nothing the rules show, whose text has no line breaks.
- Coach marks escapes HTML in the description and renders only bold markers as `<strong>`, so a reply cannot inject markup. It also renders `__text__` as bold, which the host guide does not define; a reply with double underscores would show bold.

## Logging

`HazbotChatTurnRequested`, `HazbotChatReplyShown` and `HazbotChatFallback` are in [LOGGED-EVENTS.md](../LOGGED-EVENTS.md). Each carries the rule set, category and feedback level the rules would have shown, so a row reads without a join, and each is a no-op in the Hazbot engine (`translate.ts`). A press the tutor answers logs no `HazbotFeedbackShown` and does not advance the ladder.

## With other stories

- **WM-73** (guidance targets) declares `guidance` in the same features message. A guidance step that arrives while Hazbot shows the chat bubble reports `waiting`, is checked again once Hazbot closes and is shown if it still can be, so the student reads the reply (or the fallback) before a highlight it carries.
- **WM-74** (setting changes) adds the simulation's part to the context builder and reads `run` there. Its confirmations are in its own dialog, not Hazbot's bubble.

## Out of scope

Typed questions to Hazbot, streamed or several replies per turn, replies sent to the chat panel (`replyTo: "chat"`), actions in Hazbot's bubble, rich text beyond bold, and images in the bubble.

## Testing

- jest covers every fallback, the reply, abandoning and the reply statuses through the turn port. Wildfire ships no stand-in tutor.
- Outside the Activity Player a chat-mode press always falls back, logging `HazbotChatTurnRequested`, then `HazbotChatFallback` with `unavailable`.
- To see a reply, run Wildfire inside a local Activity Player with its fake assistant:
  1. Wildfire: `npm start` (port 8080).
  2. Copy the Activity Player's `src/data/sample-activity-1.json` to an empty folder, replace page 1's first embeddable with a `MwInteractive` whose `url` is `http://localhost:8080/?hazbotRules=23&hazbotMode=chat` (`enable_learner_state: true`), set that page's layout to `l-full-width` so the model has room, and serve the folder with CORS: `npx http-server -p 8082 --cors`.
  3. The Activity Player: `npx webpack-dev-server --port 8081`.
  4. Open `http://localhost:8081/?activity=http://localhost:8082/<file>.json&page=1&chat=true&chatDebug=fake&runKey=<a key over 10 characters>`. Leave out `preview`, which gets no chat. Without `chatDebug=fake` a press falls back to the rules.
  5. After a run, a press adds an "Asked for help" turn to the chat transcript, and the fake's reply shows in Hazbot's bubble.
- A launch from the portal carries `chat=true` when the material's chat setting is on. Testing against a deployed activity with a local Wildfire means serving it under the embed's authored origin: a redirect to localhost breaks the interactive's handshake, and Hazbot then falls back with no other sign.

## Release

Wildfire pins `@concord-consortium/lara-interactive-api` exactly. A pre-release is pinned while its stories are open, and moving to the final release is one commit once lara publishes it.
