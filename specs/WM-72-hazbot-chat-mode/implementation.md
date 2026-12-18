# Implementation Plan: Hazbot Chat Mode

**Jira**: https://concord-consortium.atlassian.net/browse/WM-72
**Requirements Spec**: [requirements.md](requirements.md)
**Status**: **In Development**

## Implementation Plan

Built against the "Message Shapes" heading of LARA-235's host guide (`lara-typescript/src/interactive-api-host/interactive-host-guide.md` in lara, section 7) and its client helpers (`startAiTurn`, `addAiReplyListener`, `removeAiReplyListener`, `setAiContextHandler`, `JsonObject`, `AiTurnError`, `IAiReplyMessage`, and the `aiConversation` fields on `IHostFeatures` and `ISupportedFeatures`), which ship in `lara-interactive-api` `1.16.0-pre.0`. Every step after the first was built as throwaway code against a type shim of that surface, type-checked, linted and tested, and the chat steps were driven in the running app with a throwaway stand-in for the host (Verification). Before code, `master`.

---

### Pin the interactive API prerelease

**Summary**: R17. The AI helpers first ship in `lara-interactive-api` `1.16.0-pre.0` on `beta` (Tue Dec 15, when LARA-235 is built); pin the current `-pre.N` if LARA-235 has published a later one after the Dec 14 review.

**Files affected**:
- `package.json`, `package-lock.json`

**Estimated diff size**: ~20 lines

```bash
npm install --save-exact --legacy-peer-deps @concord-consortium/lara-interactive-api@1.16.0-pre.0
```

(`--legacy-peer-deps` as CI installs, `.github/workflows/ci.yml:13`.) Before Dec 15, link the LARA-235 build with `yalc` (`publish:interactive-api-client:yalc` in lara, then `yalc add @concord-consortium/lara-interactive-api`), and do not commit the yalc link. The existing suite passes unchanged: no helper Wildfire uses today changes.

---

### Share Hazbot's feedback helpers, bubble style and robot wait

**Summary**: A refactor with no behavior change, so the rules popover and the chat bubble read the category, parse feedback, style the bubble and wait for the robot's scale-up from one place each (the reviewers' "one source of truth"). `readCategories` and `parseFeedback` move out of the component so the pure context builder (a later step) can use them without importing a component.

**Files affected**:
- `src/hazbot/wildfire/hazbot-feedback.ts` (new): `readCategories`, `parseFeedback`, moved from `hazbot-button.tsx:22-27` and `:45-56` with their comments
- `src/hazbot/wildfire/coach-mark-style.ts` (new): `HAZBOT_ARROW` (moved from `:29-31`) and `HAZBOT_BUBBLE_POPOVER_OFFSET` (the intro's `25`, `:235`)
- `src/components/hazbot-avatar.ts` (new): `onAvatarGrown`, the `transitionend`/400 ms wait from `:256-281` and `:304-305`
- `src/components/hazbot-button.tsx`: imports them; the effect's open becomes `onAvatarGrown(avatar, () => { commit level; openIntro(); })` and its cleanup calls the returned stop
- `src/hazbot/wildfire/hazbot-feedback.test.ts` (new): the five `parseFeedback` cases moved from `hazbot-button.test.tsx:197-214`; `hazbot-button.test.tsx` drops them and its `parseFeedback` import
- `src/components/hazbot-avatar.test.ts` (new)
- `scripts/extract-impl.js`: the `parseActionToken` comment (`:230-231`) names `hazbot-feedback.ts` as `parseFeedback`'s home

**Estimated diff size**: ~150 lines

```ts
// src/hazbot/wildfire/hazbot-feedback.ts
import { CategorySelection, computeCategorySelectionForEngine, Engine } from "../engine";
import { WildfireDefaults, WildfireReading } from "./types";

// The selection rule itself lives in the substrate, since the sidebar and the
// replay-fixture generator read it too. All this adds is the no-engine case, which the
// substrate cannot express because it takes an Engine.
const NO_ENGINE: CategorySelection = { best: null, current: null, used: null };
export const readCategories = (engine: Engine<WildfireReading, WildfireDefaults> | undefined) =>
  (engine ? computeCategorySelectionForEngine(engine) : NO_ENGINE);

// Parse a category's `feedback` into the popover body + action-button label. The
// avatar is the speaker, so strip the leading "Hazbot:" prefix; the single trailing
// bracket token (e.g. `[Okay]`, `[Show me]`, `[Hooray!]`) becomes the button label.
// Rule-sets carry exactly one token, on the last line. Bold (`**…**`) is left intact
// in the body for the coachmarks library to render.
export function parseFeedback(raw: string): { body: string; label: string } {
  let text = raw.replace(/^\s*Hazbot:\s*/, "");
  const token = text.match(/\[([^\]]+)\]\s*$/);
  const label = token ? token[1].trim() : "";
  if (token) text = text.slice(0, token.index);
  return { body: text.trim(), label };
}
```

```ts
// src/hazbot/wildfire/coach-mark-style.ts
// Shared coach-mark arrow geometry for Hazbot's popovers and tours, matching the Zeplin
// design (strokeWidth 3 = the hazbot theme's 3px popover border).
export const HAZBOT_ARROW = { width: 36, height: 18, strokeWidth: 3 };
// The gap between the arrow tip and the robot, for the bubbles anchored to it.
export const HAZBOT_BUBBLE_POPOVER_OFFSET = 25;
```

```ts
// src/components/hazbot-avatar.ts
// Calls `grown` once the avatar's `.coached` scale-up has settled: a CSS transform does not fire
// floating-ui's ResizeObserver, so a bubble opened mid-grow would anchor to the un-scaled robot.
// Waits for the transform's transitionend, with a 400 ms fallback in case it never fires (the robot
// may already be enlarged). Returns the function that stops waiting.
export const onAvatarGrown = (avatar: HTMLElement, grown: () => void) => {
  let done = false;
  const fire = () => {
    if (done) return;
    done = true;
    grown();
  };
  const onTransitionEnd = (e: TransitionEvent) => {
    if (e.propertyName === "transform") fire();
  };
  avatar.addEventListener("transitionend", onTransitionEnd);
  const fallbackId = setTimeout(fire, 400);
  return () => {
    done = true;
    avatar.removeEventListener("transitionend", onTransitionEnd);
    clearTimeout(fallbackId);
  };
};
```

In `hazbot-button.tsx` the intro's `popoverOffset: 25` comment moves to the constant, the `openOnce`/`opened` pair becomes the callback (`onAvatarGrown` already fires once), and the comment that explained why the level is committed at open time stays above the call, reworded for "before the robot has grown" in place of "inside this 400ms window". The two other comments that name `openOnce` (`:145-146`, "see openOnce", and `:290-293`, "openOnce is deferred to the avatar's transitionend") name `onAvatarGrown` instead.

Tests (`hazbot-avatar.test.ts`, fake timers, a bare `div` as the avatar):
- A `transitionend` with `propertyName: "transform"` calls `grown` once, and the 400 ms timer then calls nothing (catches dropping the once guard, which would open two popovers).
- A `transitionend` for another property does not call it; the timer does, at 400 ms.
- Calling the stop function before either trigger means `grown` is never called (catches a teardown inside the wait leaving a popover to open later).

The `hazbot-button` tests pass unchanged: 58 in the throwaway refactor, which still held the five `parseFeedback` cases, so 53 there and 5 in `hazbot-feedback.test.ts` once they move.

---

### Add a reusable AI turn helper and a help-button hook

**Summary**: R13. Starting a turn whose reply comes back to the interactive and waiting for it, with every failure mapped to one fallback outcome, in a module that knows nothing about Hazbot, coach marks or which tutor answers. A port separates it from the interactive API, so tests stand in for the host without mocking the package.

**Files affected**:
- `src/ai/ai-turn.ts` (new)
- `src/ai/use-ai-help-turn.ts` (new): the help-button hook over the helper
- `src/ai/ai-turn.test.ts` (new), `src/ai/use-ai-help-turn.test.tsx` (new)

**Estimated diff size**: ~400 lines (about 160 code, 240 tests)

```ts
// src/ai/ai-turn.ts
import {
  addAiReplyListener, AiTurnError, IAiReplyMessage, inIframe, JsonObject, removeAiReplyListener, reportAiReplyStatus,
  startAiTurn
} from "@concord-consortium/lara-interactive-api";

// The interactive API calls a turn needs, behind a port so tests can stand in for the host.
export interface IAiTurnPort {
  startTurn: (request: { text?: string; targetId: string; context?: JsonObject }) => Promise<{
    turnId?: string; error?: AiTurnError;
  }>;
  // Returns the function that stops listening.
  onReply: (listener: (reply: IAiReplyMessage) => void) => () => void;
  // Tells the host whether a reply that carried text was shown to the student.
  replyStatus: (turnId: string, shown: boolean) => void;
}

export const hostAiTurnPort: IAiTurnPort = {
  startTurn: ({ text, targetId, context }) => startAiTurn({ text, targetId, replyTo: "interactive", context }),
  onReply: listener => {
    // Outside an iframe startAiTurn never accepts a turn, so there is no reply to listen for.
    if (!inIframe()) return () => undefined;
    addAiReplyListener(listener);
    return () => removeAiReplyListener(listener);
  },
  replyStatus: (turnId, shown) => reportAiReplyStatus(turnId, shown),
};

let activePort: IAiTurnPort = hostAiTurnPort;
export const setAiTurnPort = (port: IAiTurnPort = hostAiTurnPort) => { activePort = port; };

// The Activity Player chat's own reply timeout, so a turn is not given up on here while the chat still waits.
export const defaultReplyLimitMs = 75000;

export type AiTurnFallbackReason = AiTurnError | "replyFailed" | "replyTimeout" | "noReply" | "replyLimit";
export type AiTurnOutcome =
  | { kind: "reply"; turnId: string; text: string }
  | { kind: "fallback"; reason: AiTurnFallbackReason; turnId?: string }
  | { kind: "abandoned"; turnId?: string };

export interface IAiTurnRequest {
  text?: string;
  // The control the turn came from, which LARA-235 requires; it need not be a declared guidance target.
  targetId: string;
  context?: JsonObject;
  onAccepted?: (turnId: string) => void;
}

export interface IAiTurn {
  // Always resolves, exactly once.
  result: Promise<AiTurnOutcome>;
  // Reports a "reply" outcome as shown, once.
  replyShown: () => void;
  // Stops waiting: result resolves "abandoned" unless it has already resolved. A reply outcome not yet reported
  // shown is reported not shown.
  abandon: () => void;
}

/**
 * Starts a turn whose reply comes back to the caller, and waits for it. Every way a turn can fail (refused at the
 * start, an error or no-reply outcome, no reply within the limit) resolves as one "fallback" outcome, so the caller
 * shows its own answer instead. Every reply that carried text gets a status (host guide, "Message Shapes"): the caller reports a
 * drawn reply shown, and a reply that arrives after the turn was abandoned or gave up at the limit is reported not
 * shown, so an accepted turn's listener stays until its reply. Knows nothing about the caller's UI or which tutor
 * answers.
 */
export const requestAiTurn = (request: IAiTurnRequest, port: IAiTurnPort = activePort): IAiTurn => {
  let settled = false;
  let turnId: string | undefined;
  let unreported: string | undefined;
  let limit: ReturnType<typeof setTimeout> | undefined;
  let resolveResult: (outcome: AiTurnOutcome) => void = () => undefined;
  const result = new Promise<AiTurnOutcome>(resolve => { resolveResult = resolve; });
  let stopListening: () => void = () => undefined;
  const settle = (outcome: AiTurnOutcome, keepListening = false) => {
    if (settled) return;
    settled = true;
    clearTimeout(limit);
    if (!keepListening) stopListening();
    resolveResult(outcome);
  };
  const report = (id: string, shown: boolean) => {
    unreported = undefined;
    port.replyStatus(id, shown);
  };
  stopListening = port.onReply(reply => {
    if (!turnId || reply.turnId !== turnId) return;
    stopListening();
    const hasText = reply.text !== undefined && !reply.noReply && !reply.error;
    if (settled) {
      if (hasText) report(turnId, false);
    } else if (reply.noReply) {
      settle({ kind: "fallback", reason: "noReply", turnId });
    } else if (reply.error) {
      settle({ kind: "fallback", reason: reply.error === "timeout" ? "replyTimeout" : "replyFailed", turnId });
    } else if (!reply.text?.trim()) {
      if (hasText) report(turnId, false);
      settle({ kind: "fallback", reason: "replyFailed", turnId });
    } else {
      unreported = turnId;
      settle({ kind: "reply", turnId, text: reply.text });
    }
  });
  port.startTurn({ text: request.text, targetId: request.targetId, context: request.context }).then(started => {
    if (!started.turnId) {
      stopListening();
      settle({ kind: "fallback", reason: started.error ?? "failed" });
      return;
    }
    turnId = started.turnId;
    // Abandoned before the acknowledgment: the listener stays, so the reply is still reported not shown.
    if (settled) return;
    request.onAccepted?.(turnId);
    limit = setTimeout(
      () => settle({ kind: "fallback", reason: "replyLimit", turnId }, true), defaultReplyLimitMs
    );
  }, () => {
    stopListening();
    settle({ kind: "fallback", reason: "failed" });
  });
  return {
    result,
    replyShown: () => { if (unreported) report(unreported, true); },
    abandon: () => {
      if (unreported) report(unreported, false);
      settle({ kind: "abandoned", turnId }, true);
    },
  };
};
```

Every turn names its `targetId`, which LARA-235's host guide requires. An `aiReply` with `noReply: true` falls back with reason `noReply` and gets no status (R7, R20).

The host port does not register a reply listener outside an iframe: `startAiTurn` resolves `unavailable` there at once without posting (host guide, "Message Shapes"), so no reply can come, and the client would otherwise be created only to listen.

Replies are matched by `turnId` here as well as by the client's router (which already drops replies for turns it was not given, per the host guide), because one client serves every turn on the page: a reply for an abandoned earlier turn must not settle a newer one. A reply can only arrive after `startAiTurn` resolves (it is a later `postMessage`, a later task), so `turnId` is always set before its reply is checked.

Tests (`ai-turn.test.ts`; the throwaway ran 10 before the limit override was trimmed and before R20's statuses and `noReply` were added, so the cases below are planned, not yet run):

```ts
import { IAiReplyMessage } from "@concord-consortium/lara-interactive-api";
import { defaultReplyLimitMs, IAiTurnPort, requestAiTurn } from "./ai-turn";

jest.mock("@concord-consortium/lara-interactive-api", () => ({}));

const createPort = () => {
  let listeners: Array<(reply: IAiReplyMessage) => void> = [];
  let resolveStart: (started: { turnId?: string; error?: any }) => void = () => undefined;
  const port: IAiTurnPort = {
    startTurn: jest.fn(() => new Promise(resolve => { resolveStart = resolve; })),
    onReply: listener => {
      listeners.push(listener);
      return () => { listeners = listeners.filter(l => l !== listener); };
    },
    replyStatus: jest.fn(),
  };
  return {
    port,
    accept: async (turnId: string) => { resolveStart({ turnId }); await Promise.resolve(); },
    refuse: async (error: string) => { resolveStart({ error }); await Promise.resolve(); },
    reply: (reply: IAiReplyMessage) => [...listeners].forEach(l => l(reply)),
    listenerCount: () => listeners.length,
  };
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("requestAiTurn", () => {
  it("starts the turn with the text and context and resolves with the reply for its turn", async () => {
    const p = createPort();
    const onAccepted = jest.fn();
    const turn = requestAiTurn({ targetId: "help", context: { a: 1 }, onAccepted }, p.port);
    expect(p.port.startTurn).toHaveBeenCalledWith({ text: undefined, targetId: "help", context: { a: 1 } });
    await p.accept("t1");
    expect(onAccepted).toHaveBeenCalledWith("t1");
    p.reply({ turnId: "t0", text: "not mine" });
    p.reply({ turnId: "t1", text: "Try **wind**." });
    await expect(turn.result).resolves.toEqual({ kind: "reply", turnId: "t1", text: "Try **wind**." });
    expect(p.listenerCount()).toBe(0);
    expect(p.port.replyStatus).not.toHaveBeenCalled();
    turn.replyShown();
    turn.replyShown();
    turn.abandon();
    expect((p.port.replyStatus as jest.Mock).mock.calls).toEqual([["t1", true]]);
  });

  it("reports a reply that is abandoned before it is shown as not shown", async () => {
    const p = createPort();
    const turn = requestAiTurn({ targetId: "help", context: {} }, p.port);
    await p.accept("t1");
    p.reply({ turnId: "t1", text: "Hi" });
    await turn.result;
    turn.abandon();
    expect((p.port.replyStatus as jest.Mock).mock.calls).toEqual([["t1", false]]);
  });

  it.each(["unavailable", "refused", "failed"])("falls back with the start error %s", async error => {
    const p = createPort();
    const turn = requestAiTurn({ targetId: "help", context: {} }, p.port);
    await p.refuse(error);
    await expect(turn.result).resolves.toEqual({ kind: "fallback", reason: error });
    expect(p.listenerCount()).toBe(0);
  });

  it("maps reply errors, no reply and empty text to fallback reasons, reporting only the text as not shown", async () => {
    const cases: Array<[IAiReplyMessage, string, unknown[]]> = [
      [{ turnId: "t1", error: "timeout" }, "replyTimeout", []],
      [{ turnId: "t1", error: "failed" }, "replyFailed", []],
      [{ turnId: "t1", noReply: true }, "noReply", []],
      [{ turnId: "t1", text: "  " }, "replyFailed", [["t1", false]]],
    ];
    expect(cases).toHaveLength(4);
    for (const [reply, reason, statuses] of cases) {
      const p = createPort();
      const turn = requestAiTurn({ targetId: "help", context: {} }, p.port);
      await p.accept("t1");
      p.reply(reply);
      await expect(turn.result).resolves.toEqual({ kind: "fallback", reason, turnId: "t1" });
      expect((p.port.replyStatus as jest.Mock).mock.calls).toEqual(statuses);
      expect(p.listenerCount()).toBe(0);
    }
  });

  it("falls back at the reply limit, then reports its late reply as not shown", async () => {
    const p = createPort();
    const turn = requestAiTurn({ targetId: "help", context: {} }, p.port);
    await p.accept("t1");
    jest.advanceTimersByTime(defaultReplyLimitMs - 1);
    p.reply({ turnId: "t2", text: "other" });
    jest.advanceTimersByTime(1);
    await expect(turn.result).resolves.toEqual({ kind: "fallback", reason: "replyLimit", turnId: "t1" });
    expect(p.listenerCount()).toBe(1);
    p.reply({ turnId: "t1", text: "late" });
    expect((p.port.replyStatus as jest.Mock).mock.calls).toEqual([["t1", false]]);
    expect(p.listenerCount()).toBe(0);
  });


  it("abandons before and after acceptance, and nothing settles it again", async () => {
    const p = createPort();
    const early = requestAiTurn({ targetId: "help", context: {} }, p.port);
    early.abandon();
    await p.accept("t1");
    await expect(early.result).resolves.toEqual({ kind: "abandoned", turnId: undefined });
    p.reply({ turnId: "t1", text: "late" });
    expect((p.port.replyStatus as jest.Mock).mock.calls).toEqual([["t1", false]]);
    expect(p.listenerCount()).toBe(0);

    const q = createPort();
    const onAccepted = jest.fn();
    const late = requestAiTurn({ targetId: "help", context: {}, onAccepted }, q.port);
    await q.accept("t2");
    late.abandon();
    expect(q.listenerCount()).toBe(1);
    q.reply({ turnId: "t2", text: "late" });
    jest.advanceTimersByTime(defaultReplyLimitMs);
    await expect(late.result).resolves.toEqual({ kind: "abandoned", turnId: "t2" });
    expect((q.port.replyStatus as jest.Mock).mock.calls).toEqual([["t2", false]]);
    expect(q.listenerCount()).toBe(0);
  });

  it("falls back as failed when the port's start rejects", async () => {
    const port: IAiTurnPort = {
      startTurn: () => Promise.reject(new Error("x")), onReply: () => () => undefined, replyStatus: jest.fn(),
    };
    await expect(requestAiTurn({ targetId: "help", context: {} }, port).result).resolves.toEqual({ kind: "fallback", reason: "failed" });
  });
});
```

Each catches a named mutation: dropping the `turnId` check (the "not mine" reply would settle the turn), dropping `stopListening` once the reply arrives (listener count), stopping the listener at abandon or the limit (no `shown: false` for the late reply), dropping the reply limit, reporting twice or reporting a `noReply` or error reply (the status call lists), and mapping `noReply` like any error (its reason).

```ts
// src/ai/use-ai-help-turn.ts
import { useEffect, useRef, useState } from "react";
import type { JsonObject } from "@concord-consortium/lara-interactive-api";
import { AiTurnFallbackReason, IAiTurnRequest, requestAiTurn } from "./ai-turn";

export type AiHelpTurn =
  | { phase: "idle" }
  | { phase: "pending"; context?: JsonObject; startedAt: number }
  | { phase: "reply"; context?: JsonObject; startedAt: number; turnId: string; text: string; shown: () => void }
  | { phase: "fallback"; context?: JsonObject; startedAt: number; reason: AiTurnFallbackReason; turnId?: string };

/**
 * A help button's turn: each time `open` turns true, asks the tutor once with the request built at that moment,
 * and reports the turn as it goes (pending, then a reply or a fallback). The caller calls a reply's `shown` once it
 * draws it; turning `open` false abandons the turn, and an undrawn reply is reported not shown.
 * Knows nothing about the button's UI or which tutor answers; the caller draws the state and shows its own help
 * on a fallback.
 */
export const useAiHelpTurn = (
  open: boolean, buildRequest: () => Omit<IAiTurnRequest, "onAccepted">
): AiHelpTurn => {
  const [turn, setTurn] = useState<AiHelpTurn>({ phase: "idle" });
  // Read when the turn starts, so a caller can pass a new function each render without restarting the turn.
  const buildRef = useRef(buildRequest);
  buildRef.current = buildRequest;
  useEffect(() => {
    if (!open) {
      setTurn({ phase: "idle" });
      return;
    }
    const request = buildRef.current();
    const base = { context: request.context, startedAt: Date.now() };
    setTurn({ phase: "pending", ...base });
    const pending = requestAiTurn(request);
    let live = true;
    pending.result.then(outcome => {
      if (!live || outcome.kind === "abandoned") return;
      setTurn(outcome.kind === "reply"
        ? { phase: "reply", ...base, turnId: outcome.turnId, text: outcome.text, shown: pending.replyShown }
        : { phase: "fallback", ...base, reason: outcome.reason, turnId: outcome.turnId });
    });
    return () => {
      live = false;
      pending.abandon();
    };
  }, [open]);
  return turn;
};
```

The builder is read through a ref so a caller can pass a new function each render: listing it as a dependency would restart the turn on every render (checked: with it in the list the suite never settles). The hook holds no UI, so a button draws `pending`, `reply` and `fallback` however it likes; `context` and `startedAt` ride on each state so the button's events can name what was asked and how long the answer took.

Tests (`use-ai-help-turn.test.tsx`, a probe component recording each state; 3 passing in the throwaway):

```tsx
import React from "react";
import { render, act } from "@testing-library/react";
import { IAiTurnPort, setAiTurnPort } from "./ai-turn";
import { AiHelpTurn, useAiHelpTurn } from "./use-ai-help-turn";

jest.mock("@concord-consortium/lara-interactive-api", () => ({}));

let replyListeners: Array<(r: any) => void> = [];
let resolveStart: (s: any) => void = () => undefined;
let port: IAiTurnPort;
let seen: AiHelpTurn[] = [];

const Probe = ({ open, context }: { open: boolean; context: Record<string, any> }) => {
  seen.push(useAiHelpTurn(open, () => ({ targetId: "help", context })));
  return null;
};
const last = () => seen[seen.length - 1];
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => {
  seen = [];
  replyListeners = [];
  port = {
    startTurn: jest.fn(() => new Promise(r => { resolveStart = r; })),
    onReply: l => { replyListeners.push(l); return () => { replyListeners = replyListeners.filter(x => x !== l); }; },
    replyStatus: jest.fn(),
  };
  setAiTurnPort(port);
});
afterEach(() => setAiTurnPort());

describe("useAiHelpTurn", () => {
  it("starts one turn per open with the request built then, and reports pending then the reply", async () => {
    const { rerender } = render(<Probe open={false} context={{ v: 0 }} />);
    expect(port.startTurn).not.toHaveBeenCalled();
    rerender(<Probe open={true} context={{ v: 1 }} />);
    rerender(<Probe open={true} context={{ v: 2 }} />);
    expect(port.startTurn).toHaveBeenCalledTimes(1);
    expect(port.startTurn).toHaveBeenCalledWith({ text: undefined, targetId: "help", context: { v: 1 } });
    expect(last()).toMatchObject({ phase: "pending", context: { v: 1 } });
    resolveStart({ turnId: "t1" });
    await flush();
    act(() => { replyListeners.forEach(l => l({ turnId: "t1", text: "Hi" })); });
    await flush();
    expect(last()).toMatchObject({ phase: "reply", turnId: "t1", text: "Hi", context: { v: 1 } });
  });

  it("reports a fallback with its reason", async () => {
    render(<Probe open={true} context={{}} />);
    resolveStart({ error: "unavailable" });
    await flush();
    expect(last()).toMatchObject({ phase: "fallback", reason: "unavailable" });
  });

  it("closing abandons the turn, goes idle, and a reopen starts a new turn", async () => {
    const { rerender } = render(<Probe open={true} context={{}} />);
    resolveStart({ turnId: "t1" });
    await flush();
    rerender(<Probe open={false} context={{}} />);
    expect(last()).toEqual({ phase: "idle" });
    act(() => { replyListeners.forEach(l => l({ turnId: "t1", text: "late" })); });
    await flush();
    expect(last()).toEqual({ phase: "idle" });
    expect((port.replyStatus as jest.Mock).mock.calls).toEqual([["t1", false]]);
    expect(replyListeners).toHaveLength(0);
    rerender(<Probe open={true} context={{}} />);
    expect(port.startTurn).toHaveBeenCalledTimes(2);
    expect(last()).toMatchObject({ phase: "pending" });
  });
});
```

The first catches building the request on every render rather than at open (`{v: 2}` would be sent, or a second turn started), the last a close that does not abandon (removing `pending.abandon()` leaves the late reply settling the turn unreported, so no `shown: false`; checked in the throwaway before R20 against the listener count).

---

### Build Hazbot's context for the tutor

**Summary**: R5 and R22. A pure function from the analysis engine and the ladder map to Hazbot's part of the context, so reading it spends nothing, and Wildfire's one context builder over it, which every context Wildfire sends goes through (a turn's, `getAiContext` answers, run-change pushes).

**Files affected**:
- `src/hazbot/wildfire/hazbot-ai-context.ts` (new)
- `src/hazbot/wildfire/hazbot-ai-context.test.ts` (new)
- `src/ai-context.ts` (new): `buildWildfireAiContext`
- `src/ai-context.test.ts` (new)

**Estimated diff size**: ~110 lines

```ts
// src/hazbot/wildfire/hazbot-ai-context.ts
import type { Engine } from "../engine";
import { parseFeedback, readCategories } from "./hazbot-feedback";
import { selectFeedback } from "./feedback-levels";
import type { WildfireDefaults, WildfireReading } from "./types";

// What Hazbot's rules would show on a press now, read without spending the press.
export interface IHazbotView {
  ruleSetId: string | null;
  categoryId: number | null;
  // The researchers' description of what the category detects.
  studentAction: string | null;
  feedbackLevel: number | null;
  feedbackText: string | null;
}

// Pure: reading it neither advances the feedback ladder nor logs.
export const readHazbotView = (
  engine: Engine<WildfireReading, WildfireDefaults> | undefined, feedbackLevels: ReadonlyMap<number, number>
): IHazbotView => {
  const ruleSet = engine?.ruleSet;
  const { used } = readCategories(engine);
  const category = used != null ? ruleSet?.categories.find(c => c.id === used) : undefined;
  const selected = used != null ? selectFeedback(ruleSet, used, feedbackLevels.get(used) ?? 0) : null;
  const parsed = selected ? parseFeedback(selected.feedback) : null;
  return {
    ruleSetId: ruleSet?.id ?? null,
    categoryId: category?.id ?? null,
    studentAction: category?.studentAction ?? null,
    feedbackLevel: selected && parsed ? selected.level : null,
    feedbackText: parsed?.body ?? null,
  };
};

// Hazbot's part of the AI context: the rule set and category as values, and the category's studentAction and
// the feedback text as feedback items.
export const hazbotAiContextPart = (view: IHazbotView) => ({
  values: { hazbot: { ruleSetId: view.ruleSetId, categoryId: view.categoryId } },
  feedbackItems: [view.studentAction, view.feedbackText].filter((item): item is string => !!item),
});
```

Tests (a hand-built rule set as in `feedback-levels.test.ts`, `computeCategorySelectionForEngine` mocked as `hazbot-button.test.tsx` does):
- No engine: every field of the view `null`, and the part `{values: {hazbot: {ruleSetId: null, categoryId: null}}, feedbackItems: []}`.
- A matched category with Round content: the view carries `used`'s id and `studentAction`; with the map empty, `feedbackLevel` 1 and the parsed body without `Hazbot:` and the token; with the map at 1, level 2 (catches reading the level without the map). The part's values hold only the rule set and category ids, and its feedback items are exactly `[studentAction, feedbackText]`.
- `used` differs from `best` (a window match): the category and feedback are `used`'s (catches building from `best`).
- The function leaves the map, and an object passed in as `feedbackLevels`, unchanged (catches spending the press).

```ts
// src/ai-context.ts
import type { IAiRunState, JsonObject } from "@concord-consortium/lara-interactive-api";
import type { IStores } from "./models/stores";
import { getAnalysisEngine } from "./hazbot/wildfire";
import { hazbotAiContextPart, readHazbotView } from "./hazbot/wildfire/hazbot-ai-context";

// REPORT-216's reserved top-level key under which an interactive's context carries feedback items.
export const AI_FEEDBACK_ITEMS_KEY = "aiFeedbackItems";

// Wildfire's whole AI context. Every context Wildfire sends replaces the previous one, so each is built here:
// a turn's, a getAiContext answer and a run-change push. A part of the context is added here, not sent alone.
export interface IWildfireAiContext {
  context: JsonObject;
  // The run tracker's current state, Wildfire's only run state; sent only on a run-change push.
  run?: IAiRunState;
}

export const buildWildfireAiContext = (stores: IStores): IWildfireAiContext => {
  const hazbot = hazbotAiContextPart(readHazbotView(getAnalysisEngine(), stores.ui.hazbotFeedbackLevels));
  return { context: { ...hazbot.values, [AI_FEEDBACK_ITEMS_KEY]: hazbot.feedbackItems } };
};
```

Test (`ai-context.test.ts`, `getAnalysisEngine` and `readHazbotView` mocked): two calls with a different engine returned each time pass that call's engine and the stores' ladder map (catches an engine captured once), and `context` holds the Hazbot values with the feedback items under `AI_FEEDBACK_ITEMS_KEY`.

---

### Ask the tutor from Hazbot in chat mode

**Summary**: R1 to R8, R11, R12, R14, R16. The setting, what the open bubble shows, the chat bubble in its own hook, the click branch, the rules effect keyed on "open and showing rules", the three events, and the global bubble rule.

**Files affected**:
- `src/config.ts`: `hazbotMode` in `ISimulationConfig` and `getDefaultConfig()`
- `src/hazbot/wildfire/hazbot-mode.ts` (new): `hazbotChatMode()`
- `src/models/ui.ts`: `hazbotBubble`, `openHazbot`; the `resetHazbotFeedback` comment (`:69-77`)
- `src/components/use-hazbot-chat.ts` (new)
- `src/components/hazbot-button.tsx`: the click branch, `rulesOpen` and `chatOpen`, the hook call, header comments (`:58-62`, `:111-127`)
- `src/components/hazbot-button.scss`: the global description rule
- `src/components/use-hazbot-chat.test.tsx` (new), `src/hazbot/wildfire/translate.test.ts`

**Estimated diff size**: ~460 lines (about 165 code, 295 tests)

`src/config.ts`, beside `hazbotRules` and `hazbotSidebar` (`:138-139`, `:247-248`):

```ts
  // hazbotMode: "chat" asks the Activity Player's tutor when Hazbot is pressed, falling back to the
  // rules feedback whenever no conversation answers; absent or any other value shows the rules feedback.
  hazbotMode?: "rules" | "chat";
```

```ts
  hazbotMode: undefined,
```

```ts
// src/hazbot/wildfire/hazbot-mode.ts
import { getUrlConfig } from "../../config";

// Chat mode asks the tutor in place of the rules feedback; any value other than "chat" keeps the rules.
export const hazbotChatMode = () => getUrlConfig().hazbotMode === "chat";
```

`src/models/ui.ts`, after `hazbotTourActive`:

```ts
  // What Hazbot's open bubble shows: the tutor's reply (chat mode) or the rules feedback. Chosen when a
  // click opens Hazbot, and switched to rules when the tutor does not answer.
  @observable public hazbotBubble: "rules" | "chat" = "rules";
```

and beside `resetHazbotFeedback`:

```ts
  // Opens Hazbot showing `bubble`. Every opener names what the bubble shows, so an open never reuses the
  // value an earlier open left; a call while Hazbot is open changes nothing.
  public openHazbot(bubble: "rules" | "chat") {
    if (this.showHazbotFeedback) return;
    this.hazbotBubble = bubble;
    this.showHazbotFeedback = true;
  }
```

The `resetHazbotFeedback` comment's second sentence becomes: "Lowering showHazbotFeedback is load-bearing, not tidiness: it closes whichever bubble is open, and the rules bubble's effect cleanup cancels an open deferred by the avatar's scale-up." The rest stays.

```ts
import { RefObject, useEffect, useRef } from "react";
import { createCoachmarksEngine, EngineHandle, EngineStep } from "@concord-consortium/coachmarks";
import { useStores } from "../use-stores";
import { log } from "../log";
import { AiHelpTurn, useAiHelpTurn } from "../ai/use-ai-help-turn";
import { getAnalysisEngine } from "../hazbot/wildfire";
import { IHazbotView, readHazbotView } from "../hazbot/wildfire/hazbot-ai-context";
import { buildWildfireAiContext } from "../ai-context";
import { HAZBOT_ARROW, HAZBOT_BUBBLE_POPOVER_OFFSET } from "../hazbot/wildfire/coach-mark-style";
import { onAvatarGrown } from "./hazbot-avatar";

export const HAZBOT_CHAT_PENDING = "Thinking…";
// The id Hazbot's turns name as their origin; it need not be a guidance target.
export const HAZBOT_TARGET_ID = "hazbot-help-button";

// What every chat event repeats: the rule set, and the category and level the rules would have shown when the
// turn started.
const shownFor = (view: IHazbotView | null) => ({
  ruleSetId: view?.ruleSetId ?? null,
  categoryId: view?.categoryId ?? null,
  feedbackLevel: view?.feedbackLevel ?? null,
});

// Hazbot's chat bubble: while `open`, asks the tutor with Hazbot's analysis as context and shows the
// pending line, then the reply, on the robot. A fallback switches the open bubble to the rules feedback,
// which HazbotButton's own effect then shows; closing the bubble abandons the turn.
export const useHazbotChat = (
  open: boolean, avatarRef: RefObject<HTMLElement>, buttonRef: RefObject<HTMLElement>
) => {
  const stores = useStores();
  const { ui } = stores;
  const viewRef = useRef<IHazbotView | null>(null);
  const turn = useAiHelpTurn(open, () => {
    viewRef.current = readHazbotView(getAnalysisEngine(), ui.hazbotFeedbackLevels);
    log("HazbotChatTurnRequested", shownFor(viewRef.current));
    return { targetId: HAZBOT_TARGET_ID, context: buildWildfireAiContext(stores).context };
  });
  const turnRef = useRef(turn);
  turnRef.current = turn;
  const bubbleRef = useRef<EngineHandle | null>(null);
  // The reply's step and turn once it is handed to the bubble; it counts as shown when the bubble draws that step.
  const replyStepRef = useRef<{ step: EngineStep; turn: AiHelpTurn & { phase: "reply" } } | null>(null);

  const drawTurn = (bubble: EngineHandle, current: AiHelpTurn) => {
    const avatar = avatarRef.current;
    if (!avatar || current.phase === "idle" || current.phase === "fallback") return;
    if (current.phase === "reply" && replyStepRef.current) return;
    const step: EngineStep = {
      element: avatar,
      ringElement: buttonRef.current ?? undefined,
      popover: {
        side: "top", align: "center", description: current.phase === "reply" ? current.text : HAZBOT_CHAT_PENDING,
      },
    };
    if (current.phase === "reply") replyStepRef.current = { step, turn: current };
    bubble.highlight(step);
  };
  const replyDrawn = (step: EngineStep) => {
    const reply = replyStepRef.current;
    if (!reply || reply.step !== step) return;
    reply.turn.shown();
    log("HazbotChatReplyShown", {
      ...shownFor(viewRef.current), turnId: reply.turn.turnId, waitMs: Date.now() - reply.turn.startedAt,
    });
  };
  const drawTurnRef = useRef(drawTurn);
  drawTurnRef.current = drawTurn;
  const replyDrawnRef = useRef(replyDrawn);
  replyDrawnRef.current = replyDrawn;

  useEffect(() => {
    if (turn.phase === "reply" && bubbleRef.current) {
      drawTurnRef.current(bubbleRef.current, turn);
    } else if (turn.phase === "fallback") {
      log("HazbotChatFallback", { ...shownFor(viewRef.current), reason: turn.reason, turnId: turn.turnId ?? null });
      ui.hazbotBubble = "rules";
    }
  }, [turn, ui]);

  useEffect(() => {
    const avatar = avatarRef.current;
    if (!open || !avatar) return;
    let cleanup = false;
    replyStepRef.current = null;
    const stopWaiting = onAvatarGrown(avatar, () => {
      if (cleanup) return;
      const bubble = createCoachmarksEngine({
        showButtons: ["next", "close"],
        doneBtnText: "Okay",
        showOutlineRing: false,
        showAvatar: false,
        popoverOffset: HAZBOT_BUBBLE_POPOVER_OFFSET,
        arrow: HAZBOT_ARROW,
        onHighlightStarted: (_el, step) => replyDrawnRef.current(step),
        onCancelRequested: () => bubble.destroy(),
        onDestroyed: () => { if (!cleanup) ui.showHazbotFeedback = false; },
      });
      bubbleRef.current = bubble;
      drawTurnRef.current(bubble, turnRef.current);
    });
    return () => {
      cleanup = true;
      const bubble = bubbleRef.current;
      bubbleRef.current = null;
      stopWaiting();
      bubble?.destroy();
    };
  }, [open, avatarRef, buttonRef, ui]);
};
```

The turn comes from `useAiHelpTurn`; this hook adds only Hazbot's parts: the context, the three events, the fallback's switch to rules, and the bubble. The request builder logs `HazbotChatTurnRequested`, once per turn start. Two effects share the bubble through refs: one follows the turn (draws a reply once the bubble exists, logs and switches on a fallback), the other opens the bubble when the robot has grown and draws whatever the turn holds by then, so a reply that beats the robot is drawn directly. `replyStepRef` holds the reply's step, handed to the bubble once per open; coach marks' `onHighlightStarted` for that step reports it shown and logs `HazbotChatReplyShown`, so a reply the bubble never draws is reported not shown when the turn is abandoned. Both effects list every value they read from the component's scope, so neither needs an `exhaustive-deps` disable; eslint passed on them in the throwaway. Reading `ui.hazbotFeedbackLevels` in the builder is a read at open time, as the rules effect does.

`src/components/hazbot-button.tsx` (shape against the previous step):

```ts
  const avatarRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rulesOpen = ui.showHazbotFeedback && ui.hazbotBubble === "rules";
  const chatOpen = ui.showHazbotFeedback && ui.hazbotBubble === "chat";
  useEffect(() => {
    // ...the comment on hazbotTourActive is unchanged
    if (!rulesOpen) { ui.hazbotTourActive = false; return; }
    // ...unchanged
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rulesOpen]);

  useHazbotChat(chatOpen, avatarRef, buttonRef);
```

```ts
  const handleClick = () => {
    ui.openHazbot(hazbotChatMode() ? "chat" : "rules");   // the effects above render the bubble off the flag
    // ...unchanged: pulse, HazbotButtonClicked, unlockQuestionsIfEarned
  };
```

The existing disable stays on the existing effect (its dependency changes from the flag to `rulesOpen`, which is what makes a fallback run it); no new disable is added (R14). While the chat bubble is open `rulesOpen` is false, so the rules effect's closed branch keeps `hazbotTourActive` false and the robot wears `.coached`, as on the intro. A switch from chat to rules with the flag up runs the rules effect as a fresh open (Verification).

Header comments: `:58-62` says a click "opens the coach-mark feedback panel (the effect below)"; it becomes "opens Hazbot's bubble: the rules feedback (the effect below) or, in chat mode, the tutor's reply (`useHazbotChat`)". The `:111-127` block describes the rules bubble and stays, with "When ui.showHazbotFeedback flips true" reading "When the bubble opens showing the rules". Three more describe the flag as the rules popover's: the pulse comment (`:101-106`) says "intro or tour" and gains the chat bubble; the run-start teardown comment (`:312-315`) says lowering the flag "re-runs the panel effect", which in chat mode it does not (`rulesOpen` stays false), so it becomes "closes whichever bubble is open"; and the wrapper-class comment (`:338-345`) says `coached` is "intro only", which becomes "the intro and the chat bubble, which both anchor to the robot".

`src/components/hazbot-button.scss`, at the end (the stylesheet of the component that imports the coach-marks Hazbot theme, `hazbot-button.tsx:19`):

```scss
// Tutor replies and guidance steps use \n for line breaks, and a long reply scrolls inside the bubble.
:global(.coachmarks-popover-description) {
  white-space: pre-line;
  max-height: 40vh;
  overflow-y: auto;
}
```

Tests (`use-hazbot-chat.test.tsx`, the same mocks as `hazbot-button.test.tsx` plus `hazbot-mode` mocked to chat and a test port through `setAiTurnPort`; 10 passing in the throwaway):

```tsx
import React from "react";
import { createRoot } from "react-dom/client";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { Provider } from "mobx-react";
import { HazbotButton } from "./hazbot-button";
import { createStores } from "../models/stores";
import * as logModule from "../log";
import { getAnalysisEngine } from "../hazbot/wildfire";
import { computeCategorySelectionForEngine } from "../hazbot/engine";
import { createCoachmarksEngine } from "@concord-consortium/coachmarks";
import { hazbotChatMode } from "../hazbot/wildfire/hazbot-mode";
import { IAiTurnPort, setAiTurnPort } from "../ai/ai-turn";
import { HAZBOT_CHAT_PENDING, HAZBOT_TARGET_ID } from "./use-hazbot-chat";
import { AI_FEEDBACK_ITEMS_KEY } from "../ai-context";

jest.mock("@concord-consortium/coachmarks", () => ({ createCoachmarksEngine: jest.fn() }));
jest.mock("../hazbot/wildfire", () => ({ ...jest.requireActual("../hazbot/wildfire"), getAnalysisEngine: jest.fn() }));
jest.mock("../hazbot/engine", () => ({
  ...jest.requireActual("../hazbot/engine"), computeCategorySelectionForEngine: jest.fn(),
}));
jest.mock("../hazbot/wildfire/hazbot-mode", () => ({ hazbotChatMode: jest.fn() }));

const cm = { highlight: jest.fn(), drive: jest.fn(), destroy: jest.fn() };
let cmOpts: any;
let replyListeners: Array<(r: any) => void> = [];
let resolveStart: (s: any) => void = () => undefined;
let port: IAiTurnPort;
const engine = {
  ruleSet: { id: "23", categories: [
    { id: 1, studentAction: "Did not run", feedback: "Hazbot: Run it! [Okay]" },
    { id: 2, studentAction: "filler", feedback: "Hazbot: x [Okay]" },
  ] },
};

let logSpy: jest.SpyInstance;
const logged = (name: string) => logSpy.mock.calls.filter(c => c[0] === name).map(c => c[1]);

beforeEach(() => {
  jest.useFakeTimers();
  Object.values(cm).forEach(f => f.mockReset());
  (createCoachmarksEngine as jest.Mock).mockReset().mockImplementation((o: any) => { cmOpts = o; return cm; });
  (getAnalysisEngine as jest.Mock).mockReturnValue(engine);
  (computeCategorySelectionForEngine as jest.Mock).mockReturnValue({ best: 1, current: null, used: 1 });
  (hazbotChatMode as jest.Mock).mockReturnValue(true);
  replyListeners = [];
  port = {
    startTurn: jest.fn(() => new Promise(r => { resolveStart = r; })),
    onReply: l => { replyListeners.push(l); return () => { replyListeners = replyListeners.filter(x => x !== l); }; },
    replyStatus: jest.fn(),
  };
  setAiTurnPort(port);
  logSpy = jest.spyOn(logModule, "log").mockImplementation(() => undefined);
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); setAiTurnPort(); });

const setup = () => {
  const stores = createStores();
  render(<Provider stores={stores}><HazbotButton /></Provider>);
  return stores;
};
const click = () => fireEvent.click(screen.getByTestId("hazbot-button"));
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

it("asks the tutor with Hazbot's context, shows the pending line, then the reply, without spending the ladder", async () => {
  const stores = setup();
  click();
  expect(port.startTurn).toHaveBeenCalledWith({ text: undefined, targetId: HAZBOT_TARGET_ID, context: {
    hazbot: { ruleSetId: "23", categoryId: 1 }, [AI_FEEDBACK_ITEMS_KEY]: ["Did not run", "Run it!"],
  } });
  expect(logged("HazbotChatTurnRequested")).toEqual([{ ruleSetId: "23", categoryId: 1, feedbackLevel: 1 }]);
  act(() => { jest.advanceTimersByTime(400); });
  expect(cm.highlight.mock.calls.map(c => c[0].popover.description)).toEqual([HAZBOT_CHAT_PENDING]);
  resolveStart({ turnId: "t1" });
  await flush();
  act(() => { replyListeners.forEach(l => l({ turnId: "t1", text: "Try the **wind**." })); });
  await flush();
  expect(cm.highlight.mock.calls.map(c => c[0].popover.description)).toEqual([HAZBOT_CHAT_PENDING, "Try the **wind**."]);
  expect(logged("HazbotChatReplyShown")[0]).toMatchObject({ turnId: "t1", categoryId: 1 });
  expect((port.replyStatus as jest.Mock).mock.calls).toEqual([["t1", true]]);
  expect(logged("HazbotFeedbackShown")).toEqual([]);
  expect(Array.from(stores.ui.hazbotFeedbackLevels)).toEqual([]);
  expect(stores.ui.showHazbotFeedback).toBe(true);
});

it("falls back to the rules feedback in the same open when no conversation is offered", async () => {
  const stores = setup();
  click();
  resolveStart({ error: "unavailable" });
  await flush();
  act(() => { jest.advanceTimersByTime(400); });
  expect(logged("HazbotChatFallback")).toEqual([{ ruleSetId: "23", categoryId: 1, feedbackLevel: 1, reason: "unavailable", turnId: null }]);
  expect(cm.highlight.mock.calls.map(c => c[0].popover.description)).toEqual(["Run it!"]);
  expect(logged("HazbotFeedbackShown")).toHaveLength(1);
  expect(Array.from(stores.ui.hazbotFeedbackLevels)).toEqual([[1, 1]]);
  expect(stores.ui.hazbotBubble).toBe("rules");
});

it("falls back after the pending line when the reply fails", async () => {
  const stores = setup();
  click();
  act(() => { jest.advanceTimersByTime(400); });
  resolveStart({ turnId: "t1" });
  await flush();
  act(() => { replyListeners.forEach(l => l({ turnId: "t1", error: "failed" })); });
  await flush();
  expect(cm.destroy).toHaveBeenCalled();
  act(() => { jest.advanceTimersByTime(400); });
  expect(cm.highlight.mock.calls.map(c => c[0].popover.description)).toEqual([HAZBOT_CHAT_PENDING, "Run it!"]);
  expect(logged("HazbotChatFallback")[0]).toMatchObject({ reason: "replyFailed", turnId: "t1" });
  expect(stores.ui.showHazbotFeedback).toBe(true);
});

it("closing abandons the turn: a later reply draws nothing and nothing falls back", async () => {
  const stores = setup();
  click();
  act(() => { jest.advanceTimersByTime(400); });
  act(() => { cmOpts.onCancelRequested(); cmOpts.onDestroyed(); });
  expect(stores.ui.showHazbotFeedback).toBe(false);
  resolveStart({ turnId: "t1" });
  await flush();
  act(() => { replyListeners.forEach(l => l({ turnId: "t1", text: "late" })); });
  await flush();
  expect(cm.highlight).toHaveBeenCalledTimes(1);
  expect(logged("HazbotChatReplyShown")).toEqual([]);
  expect(logged("HazbotChatFallback")).toEqual([]);
});

it("a run start hides a drawn chat bubble", () => {
  const stores = setup();
  click();
  act(() => { jest.advanceTimersByTime(400); });
  act(() => {
    (stores.simulation as any).engine = { fireDidStop: false };
    stores.simulation.simulationStarted = true;
    stores.simulation.simulationRunning = true;
  });
  expect(stores.ui.showHazbotFeedback).toBe(false);
});

it("a click while the fallback shows starts no second turn", async () => {
  const stores = setup();
  click();
  resolveStart({ error: "unavailable" });
  await flush();
  click();
  expect(stores.ui.hazbotBubble).toBe("rules");
  expect(port.startTurn).toHaveBeenCalledTimes(1);
  expect(logged("HazbotButtonClicked")).toHaveLength(2);
});

it("draws a reply that arrives before the robot has grown directly, with no pending line", async () => {
  setup();
  click();
  resolveStart({ turnId: "t1" });
  await flush();
  act(() => { replyListeners.forEach(l => l({ turnId: "t1", text: "Early." })); });
  await flush();
  expect(cm.highlight).not.toHaveBeenCalled();
  act(() => { jest.advanceTimersByTime(400); });
  expect(cm.highlight.mock.calls.map(c => c[0].popover.description)).toEqual(["Early."]);
  expect(logged("HazbotChatReplyShown")).toHaveLength(1);
});

it("Clear All while the chat bubble is open closes it and abandons the turn", async () => {
  const stores = setup();
  click();
  act(() => { jest.advanceTimersByTime(400); });
  act(() => { stores.ui.resetHazbotFeedback(); });
  expect(stores.ui.showHazbotFeedback).toBe(false);
  expect(cm.destroy).toHaveBeenCalled();
  resolveStart({ turnId: "t1" });
  await flush();
  act(() => { replyListeners.forEach(l => l({ turnId: "t1", text: "late" })); });
  await flush();
  expect(cm.highlight).toHaveBeenCalledTimes(1);
  expect((port.replyStatus as jest.Mock).mock.calls).toEqual([["t1", false]]);
  expect(replyListeners).toHaveLength(0);
  expect(logged("HazbotChatReplyShown")).toEqual([]);
  expect(logged("HazbotChatFallback")).toEqual([]);
});

it("rules mode asks no tutor", () => {
  (hazbotChatMode as jest.Mock).mockReturnValue(false);
  const stores = setup();
  click();
  expect(port.startTurn).not.toHaveBeenCalled();
  expect(stores.ui.hazbotBubble).toBe("rules");
  expect(logged("HazbotChatTurnRequested")).toEqual([]);
});

it("logs the request for a turn that falls back before its pending state renders", async () => {
  // Browser scheduling rather than act(), which renders the pending state before the turn can settle.
  jest.useRealTimers();
  (port.startTurn as jest.Mock).mockImplementation(() => Promise.resolve({ error: "unavailable" }));
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = false;
  const div = document.body.appendChild(document.createElement("div"));
  const root = createRoot(div);
  try {
    root.render(<Provider stores={createStores()}><HazbotButton /></Provider>);
    await new Promise(r => setTimeout(r, 50));
    screen.getByTestId("hazbot-button").click();
    await new Promise(r => setTimeout(r, 50));
    expect(logSpy.mock.calls.map(c => c[0]).filter(n => n.startsWith("HazbotChat")))
      .toEqual(["HazbotChatTurnRequested", "HazbotChatFallback"]);
  } finally {
    root.unmount();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  }
});
```

Each names what it catches: the first, spending the ladder or logging `HazbotFeedbackShown` in chat mode, and a reply drawn by a new engine rather than a second `highlight()`; the fallbacks, a fallback that closes Hazbot instead of switching it, or one that skips the rules path; closing, a late reply drawn after close; the run, losing the hide record; the click while the fallback shows, removing the open guard (checked: the test fails without it); the early reply, drawing the pending line over a reply that has already arrived; Clear All, a reset that leaves the turn running (its late reply would be drawn) or stops listening before the reply (no `shown: false`, R20); rules mode, a turn started on every press; the last, logging the request only from the `pending` phase (checked: it fails that way, with no `HazbotChatTurnRequested`).

`translate.test.ts`, beside the `HazbotButtonClicked` case (`:86`): `HazbotChatTurnRequested`, `HazbotChatReplyShown` and `HazbotChatFallback` each translate to `no-op`.

---

### Declare AI support and answer context requests

**Summary**: R9, R10. One `supportedFeatures` message built by one function, with `aiConversation` in chat mode on a host that offers it, and `getAiContext` answered with the whole context from `buildWildfireAiContext` (R22). The question-gating restore is split out unchanged. WM-73 reshapes this block to send `guidance` in report mode as well, keeping one features object and one `setSupportedFeatures` call, with `aiConversation` still runtime-only.

**Files affected**:
- `src/interactive-state.ts`
- `src/interactive-state.test.tsx`: the lara mock gains `setAiContextHandler`; `hazbot-mode` and `ai-context` mocked; new cases

**Estimated diff size**: ~90 lines

```diff
diff --git a/src/interactive-state.ts b/src/interactive-state.ts
--- a/src/interactive-state.ts
+++ b/src/interactive-state.ts
@@ -1,5 +1,6 @@
 import {
-  flushStateUpdates, getInitInteractiveMessage, inIframe, setInteractiveState, setSupportedFeatures, unlockQuestions
+  flushStateUpdates, getInitInteractiveMessage, inIframe, IRuntimeInitInteractive, ISupportedFeatures,
+  setAiContextHandler, setInteractiveState, setSupportedFeatures, unlockQuestions
 } from "@concord-consortium/lara-interactive-api";
 import type { IStores } from "./models/stores";
 import type { UIModel } from "./models/ui";
@@ -8,6 +9,8 @@ import {
 } from "./models/saved-state";
 import { getAnalysisEngine } from "./hazbot/wildfire";
 import { hazbotAvailable } from "./hazbot/wildfire/hazbot-available";
+import { buildWildfireAiContext } from "./ai-context";
+import { hazbotChatMode } from "./hazbot/wildfire/hazbot-mode";
 import { log } from "./log";
 
 // Sent at once rather than after the API's debounce, so a reload or tab close cannot lose it.
@@ -17,10 +20,16 @@ const sendState = (ui: UIModel, state: ISavedRunState) => {
   flushStateUpdates();
 };
 
-// Without the Hazbot button nothing can unlock, so the host must not be told Wildfire gates.
-const initQuestionGating = (ui: UIModel, interactiveState: unknown) => {
-  if (!hazbotAvailable(getAnalysisEngine(), ui.readOnly)) return;
-  setSupportedFeatures({ questionGating: true });
+// Every feature Wildfire supports, in one message: the host reads each supportedFeatures message whole,
+// so a second message without a flag would withdraw it. Without the Hazbot button nothing can unlock, so
+// the host must not be told Wildfire gates; the tutor is asked for context only in Hazbot's chat mode.
+const runtimeFeatures = (ui: UIModel, initMessage: IRuntimeInitInteractive<unknown>): ISupportedFeatures => {
+  const hazbot = hazbotAvailable(getAnalysisEngine(), ui.readOnly);
+  const aiConversation = hazbot && hazbotChatMode() && !!initMessage.hostFeatures?.aiConversation;
+  return { ...(hazbot ? { questionGating: true } : {}), ...(aiConversation ? { aiConversation: true } : {}) };
+};
+
+const restoreQuestionGating = (ui: UIModel, interactiveState: unknown) => {
   ui.questionGatingDeclared = true;
   if (savedStateUnlocked(interactiveState)) {
     ui.questionsUnlocked = true;
@@ -37,7 +46,12 @@ export const initInteractiveState = async (stores: IStores) => {
   if (!inIframe()) return;
   const initMessage = await getInitInteractiveMessage<unknown>();
   if (initMessage?.mode === "runtime") {
-    initQuestionGating(ui, initMessage.interactiveState);
+    const features = runtimeFeatures(ui, initMessage);
+    if (Object.keys(features).length > 0) setSupportedFeatures(features);
+    if (features.questionGating) restoreQuestionGating(ui, initMessage.interactiveState);
+    if (features.aiConversation) {
+      setAiContextHandler(() => buildWildfireAiContext(stores).context);
+    }
     return;
   }
   if (initMessage?.mode !== "report") return;
```

`IRuntimeInitInteractive.hostFeatures` is typed for every runtime init message, and `?.` covers a host that sends none (LARA-235 fixed its own helper for the same case).

Tests (3 added in the throwaway, 36 passing with the existing 33):

```diff
diff --git a/src/interactive-state.test.tsx b/src/interactive-state.test.tsx
--- a/src/interactive-state.test.tsx
+++ b/src/interactive-state.test.tsx
@@ -4,7 +4,8 @@ import userEvent from "@testing-library/user-event";
 import { Provider } from "mobx-react";
 import { Vector2 } from "three";
 import {
-  flushStateUpdates, getInitInteractiveMessage, inIframe, setInteractiveState, setSupportedFeatures, unlockQuestions
+  flushStateUpdates, getInitInteractiveMessage, inIframe, setAiContextHandler, setInteractiveState, setSupportedFeatures,
+  unlockQuestions
 } from "@concord-consortium/lara-interactive-api";
 import { initInteractiveState, logSimulationEnded, unlockQuestionsIfEarned } from "./interactive-state";
 import { SimulationModel } from "./models/simulation";
@@ -17,6 +18,8 @@ import { BottomBar } from "./components/bottom-bar";
 import { TopBar } from "./components/top-bar/top-bar";
 import { DroughtLevel, TerrainType, Vegetation } from "./types";
 import { getAnalysisEngine } from "./hazbot/wildfire";
+import { hazbotChatMode } from "./hazbot/wildfire/hazbot-mode";
+import { buildWildfireAiContext } from "./ai-context";
 
 jest.mock("@concord-consortium/lara-interactive-api", () => ({
   log: jest.fn(),
@@ -25,8 +28,11 @@ jest.mock("@concord-consortium/lara-interactive-api", () => ({
   setInteractiveState: jest.fn(),
   flushStateUpdates: jest.fn(),
   setSupportedFeatures: jest.fn(),
+  setAiContextHandler: jest.fn(),
   unlockQuestions: jest.fn()
 }));
+jest.mock("./hazbot/wildfire/hazbot-mode", () => ({ hazbotChatMode: jest.fn(() => false) }));
+jest.mock("./ai-context", () => ({ buildWildfireAiContext: jest.fn(() => ({ context: { hazbot: "context" } })) }));
 // Undefined by default, since log.ts hands every event to the engine; rule-set cases use withRuleSetOnce.
 jest.mock("./hazbot/wildfire", () => ({
   ...jest.requireActual("./hazbot/wildfire"),
@@ -503,3 +509,30 @@ describe("question gating", () => {
     expect(mockUnlock).toHaveBeenCalledTimes(1);
   });
 });
+
+describe("Hazbot chat mode's AI declaration", () => {
+  const run = async (chat: boolean, aiConversation: boolean) => {
+    jest.clearAllMocks();
+    (hazbotChatMode as jest.Mock).mockReturnValue(chat);
+    mockInIframe.mockReturnValue(true);
+    mockGetInit.mockResolvedValue({ mode: "runtime", hostFeatures: aiConversation ? { aiConversation: { version: "1.0.0" } } : {} });
+    withRuleSetOnce();
+    const stores = await createTestStores();
+    await initInteractiveState(stores);
+    return stores;
+  };
+  it("sends one message with questionGating and aiConversation, and answers context requests, in chat mode on a host that offers it", async () => {
+    const stores = await run(true, true);
+    expect(mockSetFeatures.mock.calls).toEqual([[{ questionGating: true, aiConversation: true }]]);
+    expect((setAiContextHandler as jest.Mock)).toHaveBeenCalledTimes(1);
+    expect(buildWildfireAiContext).not.toHaveBeenCalled();
+    expect((setAiContextHandler as jest.Mock).mock.calls[0][0]()).toEqual({ hazbot: "context" });
+    expect(buildWildfireAiContext).toHaveBeenCalledWith(stores);
+  });
+  it.each([[true, false], [false, true]])("declares only questionGating when chat mode is %s and the host offers AI is %s", async (chat, ai) => {
+    await run(chat, ai);
+    expect(mockSetFeatures.mock.calls).toEqual([[{ questionGating: true }]]);
+    expect((setAiContextHandler as jest.Mock)).not.toHaveBeenCalled();
+  });
+});
```

The first case catches a handler that builds its context from the engine read at init rather than at each request (checked: it fails with the engine captured at init), the second dropping either condition from `aiConversation`. The existing "declares only questionGating in runtime mode with a rule set" case passes unchanged.

---

### Report run state

**Summary**: R21, against LARA-235's host guide (`setAiContext(context, run?)` and its `run` shape, `idle` without a `runId`). Reply status (R20) is in the turn helper and the chat hook.

**Files affected**:
- `src/run-state.ts` (new; Wildfire's, so outside the tutor-agnostic `src/ai/`): the run tracker, Wildfire's single source of run state. `startRunTracker(simulation, changed)` runs a MobX reaction over the run's phase, read from `simulationStarted`, `simulationRunning` and `simulationEnded`, and keeps the current `run`, read through `getAiRunState()`: `{state: "idle"}` with no `runId` (host guide) at start; a new `runId` minted when a run starts from idle or after an end, kept through its pauses, resumes and end. A burn-out reports `ended` with `"completed"`; a run taken down before it ends (Restart and Clear All, `bottom-bar.tsx:342`, `:354`, both clear `simulationStarted`) reports `ended` with `endReason: "reset"` and then `{state: "idle"}`; a Restart after a burn-out reports only `idle`, since that run already ended. `changed` is called with the current `run` at start (so the host gets `idle` before the first run, R21) and with each change, each call in a microtask carrying the `run` it reports, so a push is built after the code that changed the run has logged its event (`SimulationStopped` after `stop()`, `bottom-bar.tsx:283`; `SimulationEnded` from `app.tsx`'s burn-out reaction) and the Hazbot part reflects it. The tracker takes a callback rather than importing the builder, so `run-state.ts` and `ai-context.ts` do not import each other (`import/no-cycle`)
- `src/ai-context.ts`: `buildWildfireAiContext` returns `run`, always present, the tracker's current state, which WM-74 reads rather than keeping its own; `buildWildfireAiContext(stores, run?)` takes the run to carry, defaulting to the tracker's current state, and `pushWildfireAiContext(stores, run)` sends the builder's `context` and `run`, built with the run the tracker reported, through `setAiContext(context, run)`
- `src/interactive-state.ts`: at runtime init, in both Hazbot modes (pushes need no declaration), `startRunTracker(stores.simulation, run => pushWildfireAiContext(stores, run))`; `getAiContext` answers stay plain context (the host keeps the latest `run`)
- tests beside each: `run-state.test.ts` over a fake observable simulation (one `runId` through pause, resume and burn-out; reset then idle when taken down running or paused, and a new `runId` after; `idle` at start and nothing more before a run; each report after the code that made the change; nothing after stopping; a run already going reported at start), `ai-context.test.ts` (the run read at each build; the push sends the run it is given), `interactive-state.test.tsx` (`idle` at init and each run change pushed at runtime in both modes, and nothing in report mode)

**Estimated diff size**: ~200 lines (about 70 code, 130 tests)

---

### Document chat mode

**Summary**: R18. The events and the setting are documented.

**Files affected**:
- `LOGGED-EVENTS.md`
- `CLAUDE.md`

**Estimated diff size**: ~40 lines

`LOGGED-EVENTS.md`, in the Hazbot table:

| Event | Data | When |
|---|---|---|
| `HazbotChatTurnRequested` | `{ ruleSetId: string \| null, categoryId: number \| null, feedbackLevel: number \| null }` | Hazbot was pressed in chat mode (`?hazbotMode=chat`) and asked the Activity Player's tutor. `categoryId` and `feedbackLevel` are what the rules would have shown; the rule set and category (not the level) are sent to the tutor as context, and the ladder is not advanced. Deliberate engine no-op. |
| `HazbotChatReplyShown` | `{ ruleSetId, categoryId, feedbackLevel, turnId: string, waitMs: number }` | The tutor's reply was drawn in Hazbot's bubble. `turnId` joins the turn in the Activity Player's conversation; `waitMs` is from the press. Deliberate engine no-op. |
| `HazbotChatFallback` | `{ ruleSetId, categoryId, feedbackLevel, reason: "unavailable" \| "refused" \| "failed" \| "replyFailed" \| "replyTimeout" \| "noReply" \| "replyLimit", turnId: string \| null }` | The tutor did not answer, so Hazbot showed its rules feedback, whose `HazbotFeedbackShown` follows. `unavailable` covers no conversation offered, outside the Activity Player and no acknowledgment within 10 s; `replyTimeout` is the host's reply timeout, `replyLimit` Hazbot's own 75 s. `turnId` is set when the turn had been accepted. Deliberate engine no-op. |

The `SimulationStarted` row's key list gains `hazbotMode` (present only when set). The `HazbotButtonClicked` row's "`categoryUsed` ... the category the student was actually shown" gains "in rules mode". The notes that list which events carry a field add the three chat events, which post-date each boundary: `feedbackLevel` (`:108-112`, "all five events that carry the field"), `ruleSetId` as a join key (`:133-135`) and `categoryId` as `categoryUsed` (`:150-153`). A note under the table: in chat mode a press that the tutor answers logs no `HazbotFeedbackShown` and does not advance the ladder, so ladder analyses count only rules feedback. The "`HazbotButtonClicked` versus `HazbotFeedbackShown`" section, which names three causes of the gap between the two series, gains a fourth: a chat-mode press the tutor answered, identified by its `HazbotChatReplyShown` (and a press closed while `Thinking…` showed, which logs `HazbotChatTurnRequested` and nothing after it).

`CLAUDE.md`: a `hazbotMode=chat` row in the URL parameter table ("Hazbot asks the Activity Player's tutor, falling back to the rules feedback; needs `hazbotRules`. Outside the Activity Player it always falls back; to see a reply, run Wildfire inside a local Activity Player with its fake assistant, `?chatDebug=fake`").

---

### Author sequence 855 in chat mode

**Summary**: R19. A production authoring change, made only on Doug's go once all the ForeverLearning work is complete, never as a step after this story merges (855 loads Wildfire from `branch/master`, so the parameter takes effect as soon as it is authored). Staging copies, such as sequence 767, can be authored for testing before then.

**Files affected**: none in the repo.

When Doug gives the go, in production LARA authoring, append `&hazbotMode=chat` to the URL of the ten `MwInteractive` embeds listed in requirements' Technical Notes (activities 14384 to 14386), leaving 164347 (`hazbotRules=54`) alone. Check afterwards that `https://authoring.concord.org/api/v1/activities/<id>.json` for 14384 to 14386 shows the parameter on exactly those ten URLs, and that the 855 demo launch (staging portal, `?chat=true`) shows the pending line and a reply on one simulation page.

## Verification

- **Throwaway build of every code step** against a type shim of LARA-235's planned client surface (`src/__tw_lara.d.ts`, deleted): `tsc --noEmit` reported nothing in the new or changed files (the only `src/` errors were the shim's own and pre-existing `line-chart.tsx` typings); `eslint` passed on all of them, the chat hook with no `exhaustive-deps` disable.
- **Tests in the throwaway:** `ai-turn.test.ts` 10 passing, before the limit override and `busy` were trimmed and R20's statuses and `noReply` were added (the planned file is not yet run); `hazbot-button.test.tsx` 58 passing after the refactor, the `rulesOpen` key and `openHazbot`, with the `parseFeedback` cases not yet moved; `use-ai-help-turn.test.tsx` 3 passing (before R20 changed its close case); `use-hazbot-chat.test.tsx` 10 passing on the hook built over `useAiHelpTurn` (the first six unchanged from the version without it), its open-guard case failing with the guard removed, and its fast-fallback case failing with the request logged only from `pending` (Review Round 5); `src/components` and `src/ai` 320 passing in all before Review Round 5 added one case; `interactive-state.test.tsx` 36 passing (33 existing, 3 new).
- **In the running app**, before the hook was split (the jest cases above cover the split; the drawing code is unchanged) (`?hazbotRules=23&preset=plainsTwoZone&hazbotMode=chat`, a throwaway stand-in port swapped in from the console): `startError: "unavailable"` showed only the rules feedback, never the pending line; a reply after 1 s showed `Thinking…` at 700 ms, then the reply in the same popover (one on screen) with one `<strong>`, its line breaks, and a scrolling description between 346 and 773 px above the robot at 824 px; a reply error after 800 ms and `reply: "none"` with a 1 s limit each showed `Thinking…`, then no popover briefly, then the rules feedback. With the host port the 1.15 package has no `startAiTurn` and the click threw, which is why the pin comes first.

- **In-app check (R15), run on the build day once AP-157's branch is built.** No bundled Activity Player sample embeds an interactive that speaks LARA-235's messages (AP-157 R31), so the check needs a local activity:
  1. Wildfire, on this branch with the prerelease pinned: `npm start` (port 8080).
  2. The activity JSON: copy the Activity Player's `src/data/sample-activity-1.json` (two content pages and a completion page, so the chat is allowed) to `wm72-local.json` in an empty folder, and replace the first embeddable of its first page with `{"embeddable": {"type": "MwInteractive", "ref_id": "1-MwInteractive", "name": "Wildfire", "url": "http://localhost:8080/?hazbotRules=23&hazbotMode=chat", "native_width": 1000, "native_height": 700, "aspect_ratio_method": "DEFAULT", "enable_learner_state": true, "is_full_width": true, "is_hidden": false, "authored_state": null, "click_to_play": false, "full_window": false, "has_report_url": false, "no_snapshots": false, "show_delete_data_button": false, "show_in_featured_question_report": true, "linked_interactives": []}, "section": null}`. Serve the folder with CORS, since the Activity Player fetches it from another origin: `npx http-server -p 8082 --cors`.
  3. The Activity Player, in the activity-player AP-157 worktree with the same prerelease: `npx webpack-dev-server --port 8081` (its `npm start` also wants 8080).
  4. Open `http://localhost:8081/?activity=http://localhost:8082/wm72-local.json&page=1&chat=true&chatDebug=fake&runKey=wm72-local-check-0001`. Leave out `preview`: a preview run's run key is "preview" and gets no chat, and the chat needs an anonymous run key over 10 characters (`chat-eligibility.ts`); without `runKey` the Activity Player makes a UUID one. `page=1` skips the intro page, which has no chat. The fake registers its own turn handler, so the anonymous path's `unavailable` (AP-157 R7) does not apply; without `chatDebug=fake` the same page answers `unavailable` and Hazbot shows the rules feedback, which checks R7's fallback.
  5. Check against AP-157 R28: after a run, a Hazbot click adds an "Asked for help" turn to the transcript, and the fake's canned Help reply appears in Hazbot's bubble; the receipt debug row reports it shown (R20). The fake replies in the next task, too soon to close Hazbot first, so the not-shown status stays with jest, and a textless turn never gets the fake's `/noreply`, so the `noReply` fallback does too.
  On Dec 14, against AP-157's spec commit before its build, steps 2 to 4 loaded Wildfire inside page 1 and showed the "Open activity tutor chat" launcher; the replies need AP-157's and LARA-235's code.

## Open Questions

### RESOLVED: Judgment call: the rules effect is re-keyed rather than duplicated or re-entered
**Context**: R7 shows the rules feedback in the same open after a chat attempt. The rules effect runs only when its dependency changes.
**Options considered**:
- A) Key the existing effect on "open and showing rules", so switching what the bubble shows runs it
- B) Close the bubble and reopen it in rules mode a tick later
- C) Copy the rules opening (ladder, log, popover, tour) into the chat hook

**Decision**: A. B flickers the robot and races anything else that reopens; C duplicates the ladder and tour logic the story's notes say not to grow. A changes one dependency of an effect that already carries its disable, and the throwaway showed the swap works.

### RESOLVED: Judgment call: a port in front of the interactive API
**Context**: The turn helper could call `startAiTurn` and the reply listeners directly, with tests mocking the package.
**Options considered**:
- A) A small port (`IAiTurnPort`) with the host's implementation as the default
- B) Call the package directly and mock it in tests

**Decision**: A. The tests stand in for the host through it without mocking the package, and the same seam served the throwaway checks in the running app (WM-73's guidance controller takes the same shape, `IGuidancePort`).

### RESOLVED: Judgment call: `parseFeedback` and `readCategories` move out of the component
**Context**: The context builder needs both; it could import them from `hazbot-button.tsx`.
**Options considered**:
- A) Move them to `src/hazbot/wildfire/hazbot-feedback.ts`
- B) Export `readCategories` from the component and import both from there

**Decision**: A. A pure module under `hazbot/wildfire` importing a React component file inverts the dependency and pulls MUI and coach marks into anything that builds context.

## Self-Review

### Education Researcher

#### RESOLVED: The click-versus-shown section of LOGGED-EVENTS.md would go stale
`LOGGED-EVENTS.md`'s "`HazbotButtonClicked` versus `HazbotFeedbackShown`" section says three things produce the gap between the two series. A chat-mode press the tutor answers is a fourth, and a reader counting the gap would misread it as repeated pressing. Fixed in place: the docs step updates that section, naming `HazbotChatReplyShown` and the press closed while pending as the way to tell them apart.

---

### Test Writer

#### RESOLVED: The context-handler test could not tell a stale engine from a live one
The drafted assertion compared the handler's result with the no-engine context, which a handler built from the engine read at init also returns. Fixed in place: the test mocks `readHazbotView`, returns a different engine at request time, and asserts the handler passes that engine and the stores' ladder map. Checked in a throwaway: 36 passing, and the case fails when the handler captures the engine at init. With one context builder (R22) that check moves to `ai-context.test.ts`, and the handler test asserts the builder runs at request time with the stores.

## Review Round 1: Downstream Consumer (WM-73, WM-74, AP-157)

#### RESOLVED: A non-click opener could start a chat turn with the last open's value
`hazbotBubble` keeps its value after Hazbot closes, and only the click set it, so any other opener would inherit a chat-mode press's value and start a turn. Fixed in place: `UIModel.openHazbot(bubble)` sets the bubble and the flag together and is the only way Hazbot opens; the click calls it, and the open-while-open guard moves into it. WM-74 draws its setting-change confirmations in its own modal dialog and never opens Hazbot (requirements, Downstream), so today the click is the only caller.

#### RESOLVED: The plan said WM-73 adds `guidance` to `runtimeFeatures`
WM-73's plan sends `guidance` in report mode too, so it reshapes the block rather than adding to the runtime-only function. Reworded; nothing WM-73 relies on changes (one features object, one call).

#### RESOLVED: WM-73's spec needs two updates from this story
WM-73's plan creates `src/hazbot/wildfire/coach-mark-style.ts` with `HAZBOT_ARROW` (its implementation, "Files affected" of the bottom-bar labels step), which this story's refactor now creates first; WM-73 adds `HAZBOT_TOUR_POPOVER_OFFSET` to it instead. The stage 8 decision on `hazbotReplacedByStepId` (requirements Self-Review) was later made moot by Round 5's deferral. Both are WM-73's spec, which is outside this story.
- A) Edit WM-73's spec now, as an uncommitted change for its author to review
- B) Hand both to WM-73's author to apply
- C) Leave them to WM-73's implementer, who reads this story's downstream notes

**Decision**: B (Doug). Handed to WM-73's author to apply and re-verify.

## Review Round 2: API Flexibility

Checked against LARA-235's host guide ("Message Shapes") and its client helpers: the helper calls `startAiTurn` as written, with the default acknowledgment timeout; it keys nothing on the tutor (the context is Hazbot's own JSON, the reply plain text with bold), and every way no conversation answers ends in one fallback outcome. `setAiContextHandler` takes a sync handler, which R10's is.

#### RESOLVED: The turn helper required a context the API makes optional
LARA-235's `IStartAiTurnRequest.context` is optional; `IAiTurnRequest` and the port required it, so a help button with nothing to add would have had to send `{}`. Fixed in place: both take `context?`.

#### RESOLVED: The chat hook is Hazbot's, not a hook any help button can use
Doug's lens for this story is that the chat-mode hook stays reusable for any help button. As planned, the reusable layer is `requestAiTurn` and its port (`src/ai/`, no UI, no Hazbot, no tutor), while `useHazbotChat` mixes the turn's lifecycle (start on open, abandon on close, the outcome) with Hazbot's bubble, context and events. A second help button would reuse the helper and write its own hook of about 60 lines.
- A) Keep it: the helper and port are the reusable seam, and each button's hook is its own UI. The lifecycle part a generic hook would hold is about ten lines, while the bubble timing (the robot's grow wait) is Hazbot's.
- B) Extract `useAiHelpTurn(open, buildRequest)` into `src/ai/`, returning the turn's state (`pending`, `reply` with its text and turnId, `fallback` with its reason), and have `useHazbotChat` render that state into its bubble and log its events. The reply then draws on the render after it arrives rather than in the callback.

**Decision**: B (Doug). Built and checked in a throwaway: `useAiHelpTurn` in `src/ai/` (the helper step), `useHazbotChat` rebuilt over it with the six existing chat cases passing unchanged and three more added; R13 now names the hook.

## Review Round 3: Decision Fidelity

Checked against the Sprint 32 plan's decisions (one turn per press in the run's conversation, the 855 demo on dev with `?chat=true`), the AI server design's section 20 (Hazbot as one consumer of the AI API with its rules as the default, its category one field of the context, help buttons among the callers), the sprint review's proposed text for this story, the host guide's "Message Shapes", and WM-73's three downstream notes. No drift found.

## Review Round 4: Code Truth (fresh eyes)

A reviewer given only the specs and the repo rechecked every file:line, identifier, test count and coach-marks claim. Three were stale, each fixed in place: `getDefaultConfig()` spans `src/config.ts:162-252`, not `:238-252`; the bottom bar's Hazbot gate renders at `bottom-bar.tsx:260-266`, not `:250-258` (that is its comment); and the 58 `hazbot-button` tests counted in the throwaway include the five `parseFeedback` cases this plan moves, so the file keeps 53. Everything else held, including the coach-marks swap, escaping and `__` bold at `0.0.1-pre.11`, and the installed interactive API `1.15.0`.


## Review Round 5: Multi-role (scope and drift)

Roles: senior engineer (React scheduling), education researcher (logs), product manager (scope against the Jira story), interactive author (WM-73). Scope baseline: the Jira acceptance criteria and implementation bullets. Each finding was checked against the code and LARA-235's client helpers; the first in a throwaway build of the chat steps (removed).

### Senior Engineer / Education Researcher

#### RESOLVED: `HazbotChatTurnRequested` was lost when a turn fails at once
The hook logged the request only on a render whose phase was `pending`. `startAiTurn` resolves `unavailable` within microtasks outside an iframe and on a host without `hostFeatures.aiConversation` (LARA-235's `startAiTurn`), and React 18 batches the effect's `setTurn(pending)` (default priority) with the microtask's `setTurn(fallback)` into one render. Checked with a throwaway in browser-like scheduling (`IS_REACT_ACT_ENVIRONMENT` off, a native click): the hook's states went `idle`, `fallback`, and the full button logged `HazbotChatFallback` and `HazbotFeedbackShown` with no `HazbotChatTurnRequested`; a host round trip (a later task) did render `pending`. The jest suite missed it because `act()` renders the pending state first. Fixed: the request is logged where the turn starts, in the request builder `useAiHelpTurn` calls once per open, with the same Hazbot read as the turn's context, and a test runs outside `act()` and fails without the fix. A reply counts as shown when coach marks reports drawing its step (`onHighlightStarted`), not when `highlight()` is called, since coach marks can defer a step a frame and cancel it.

### Product Manager

#### RESOLVED: The `window.test` fake tutor (R15) is beyond the Jira story and duplicates AP-157's fake assistant
The Jira story does not ask for a Wildfire-side stand-in for the host. AP-157, which blocks this story, has as an acceptance criterion that the Activity Player's fake ForeverLearning assistant (AP-156's `?chatDebug=fake`) "covers interactive turns, tours and actions, so interactive stories can be tested without the backend". R15 costs `fake-tutor.ts` and its tests, the `window.test.hazbotChat` entry, a `CLAUDE.md` entry, and the port's `replyLimitMs` override (used only by the stand-in and its one `ai-turn` test), about 100 of the plan's 1310 estimated lines at the time. The port itself stays either way: jest uses it.
- A) Keep R15: Playwright and the console exercise chat mode without the Activity Player, matching the repo's `window.test` habit.
- B) Trim R15: drop `fake-tutor.ts`, `window.test.hazbotChat`, the `CLAUDE.md` entry and `replyLimitMs`; validate in the running app through AP-157's fake assistant, and every fallback in jest.
- C) Keep the fake tutor as a jest helper only (no `window.test`, no `CLAUDE.md` entry), dropping `replyLimitMs`.

**Decision**: B (Doug). Trimmed: `fake-tutor.ts`, its tests, `window.test.hazbotChat`, the port's `replyLimitMs` and its `ai-turn` case are gone; R15 now says how chat mode is checked. The port stays as the tests' seam. If AP-157 slips, a stand-in like the deleted one is a short throwaway, not shipped code.

### Interactive author (WM-73)

#### RESOLVED: A tutor reply that carries a highlight loses its text in Hazbot's bubble
LARA-235's host guide ("Message Shapes") delivers a reply's highlights as guidance steps, and the sprint's demo wants Hazbot in chat mode plus a highlight on a Wildfire control. WM-73's R16 (WM-73's spec, specs/WM-73-wildfire-guidance-targets-for-ai-highlights-and-to/requirements.md in wildfire-model) has a guidance step close any open Hazbot bubble, chat included, by lowering `showHazbotFeedback`, and this story's R8 abandons the turn on close. So if AP sends the step before the `aiReply`, the reply is ignored; if after, the reply is replaced as soon as it draws. Either way a student pressing Hazbot never reads a reply that comes with a highlight. Every fix changes WM-73's spec, AP-157's ordering or this story's R8.
- A) Accept for this sprint: note the limitation in Technical Notes and ask AP-157 to send a Hazbot-initiated turn's highlights only for replies to `replyTo: "chat"`, or not at all.
- B) WM-73's R16 gains an exception: a guidance step that arrives while Hazbot shows a chat bubble (pending or reply) waits and shows when the bubble closes. **Recommended:** the student reads the reply, then sees the highlight, whatever order AP sends them in.
- C) This story's R8 gains an exception: a chat bubble closed by a guidance step keeps its turn and reopens with the reply when the step finishes.

**Decision**: B (Doug), widened by Doug afterward: a guidance step that arrives while `showHazbotFeedback` is up and `ui.hazbotBubble === "chat"` reports `waiting` (host guide, "Message Shapes") and waits until Hazbot closes, so a fallback to rules is read before the highlight too; a step that arrives over a rules bubble keeps WM-73's newer-replaces-older rule. Handed to WM-73's author to apply. This story changes nothing: `hazbotBubble` and the open flag are already on `UIModel`.

## Review Round 6: Multi-role (prose, logs, scope)

Roles: senior engineer (comments and docs the change invalidates), education researcher (`LOGGED-EVENTS.md`), product manager (scope against the Jira story, and what a coworker reading the specs can follow). Each finding was checked against the cited file and line. Scope: no requirement or step goes beyond the Jira acceptance criteria and implementation bullets other than those already decided in earlier rounds.

### Senior Engineer

#### RESOLVED: Comments that describe the open flag as the rules popover's were not all listed
Besides `:58-62` and `:111-127`, `hazbot-button.tsx:101-106` ("intro or tour"), `:312-315` (lowering the flag "re-runs the panel effect", false in chat mode since `rulesOpen` stays false) and `:338-345` (`coached` "intro only") go stale. Fixed in place in the chat step and requirements' Technical Notes.

#### RESOLVED: The refactor orphans two `openOnce` mentions and a cross-file citation
`hazbot-button.tsx:145-146` and `:290-293` name `openOnce`, which the refactor removes, and `scripts/extract-impl.js:230-231` says `parseFeedback` lives in `hazbot-button.tsx`. Fixed in place in the refactor step.

### Education Researcher

#### RESOLVED: Notes in `LOGGED-EVENTS.md` that list which events carry a field go stale
`LOGGED-EVENTS.md:108-112` ("all five events that carry" `feedbackLevel`), `:133-135` (`ruleSetId` join keys) and `:150-153` (`categoryId` as `categoryUsed`) omit the chat events, which carry all three, and the `HazbotButtonClicked` row calls `categoryUsed` "the category the student was actually shown", true only in rules mode. Fixed in place in the docs step.

### Product Manager

#### RESOLVED: The specs cited private notes and process a coworker cannot follow
Requirements' Background and an Open Question cited files outside the repo by path (one of them private meeting notes), and Rounds 1 and 5 recorded hand-offs in process terms. Reworded to name the source or the author handed to; the decisions are unchanged. Requirements' Technical Notes also listed fewer files than the plan touches; now complete.
