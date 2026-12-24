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
import { getSettingActions } from "../ai/actions/instance";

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
  cm.highlight.mockImplementation((step: unknown) => cmOpts?.onHighlightStarted?.(undefined, step, { state: { activeIndex: 0 } }));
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
    ...getSettingActions()?.settingValues(),
    hazbot: { ruleSetId: "23", categoryId: 1 }, [AI_FEEDBACK_ITEMS_KEY]: ["Did not run", "Run it!"],
    simulation: { state: "Run: idle. Setup panel closed. Sparks: 0, 0, 0" },
  } });
  expect(getSettingActions()?.settingValues()).toHaveProperty("wind-speed", 0);
  expect(logged("HazbotChatTurnRequested")).toEqual([{ ruleSetId: "23", categoryId: 1, feedbackLevel: 1 }]);
  act(() => { jest.advanceTimersByTime(400); });
  expect(cm.highlight.mock.calls.map(c => c[0].popover.description)).toEqual([HAZBOT_CHAT_PENDING]);
  resolveStart({ turnId: "t1" });
  await flush();
  act(() => { replyListeners.forEach(l => l({ turnId: "t1", text: "Try the **wind**." })); });
  await flush();
  expect(cm.highlight.mock.calls.map(c => c[0].popover.description)).toEqual([HAZBOT_CHAT_PENDING, "Try the **wind**."]);
  expect(logged("HazbotChatReplyShown")).toEqual([
    { ruleSetId: "23", categoryId: 1, feedbackLevel: 1, turnId: "t1", waitMs: 400 },
  ]);
  expect((port.replyStatus as jest.Mock).mock.calls).toEqual([["t1", true]]);
  expect(logged("HazbotFeedbackShown")).toEqual([]);
  expect(Array.from(stores.ui.hazbotFeedbackLevels)).toEqual([]);
  expect(stores.ui.showHazbotFeedback).toBe(true);
});

it("offers only close on the pending line, then swaps in the reply's bubble without closing Hazbot", async () => {
  // Engines that fire onDestroyed from destroy(), as the coachmarks engine does.
  const engines: Array<{ opts: any; destroy: jest.Mock; highlight: jest.Mock }> = [];
  (createCoachmarksEngine as jest.Mock).mockImplementation((opts: any) => {
    const e = { opts, destroy: jest.fn(() => opts.onDestroyed()), highlight: jest.fn(), drive: jest.fn() };
    engines.push(e);
    return e;
  });
  const stores = setup();
  click();
  act(() => { jest.advanceTimersByTime(400); });
  resolveStart({ turnId: "t1" });
  await flush();
  act(() => { replyListeners.forEach(l => l({ turnId: "t1", text: "Try it." })); });
  await flush();
  expect(engines.map(e => e.opts.showButtons)).toEqual([["close"], ["next", "close"]]);
  expect(engines[1].opts.doneBtnText).toBe("Okay");
  expect(engines[0].destroy).toHaveBeenCalled();
  expect(engines[1].highlight.mock.calls[0][0].popover.description).toBe("Try it.");
  expect(stores.ui.showHazbotFeedback).toBe(true);
  act(() => { engines[1].opts.onCancelRequested(); });
  expect(stores.ui.showHazbotFeedback).toBe(false);
});

it("draws the pending line and the reply when the robot is already grown as the turn starts", async () => {
  // A browser that lists no running transform transition makes onAvatarGrown call back at once.
  (HTMLElement.prototype as any).getAnimations = () => [];
  try {
    setup();
    click();
    expect(cm.highlight.mock.calls.map(c => c[0].popover.description)).toEqual([HAZBOT_CHAT_PENDING]);
    resolveStart({ turnId: "t1" });
    await flush();
    act(() => { replyListeners.forEach(l => l({ turnId: "t1", text: "Now." })); });
    await flush();
    expect(cm.highlight.mock.calls.map(c => c[0].popover.description)).toEqual([HAZBOT_CHAT_PENDING, "Now."]);
  } finally {
    delete (HTMLElement.prototype as any).getAnimations;
  }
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

it("reports a reply the bubble never drew as not shown when Hazbot closes", async () => {
  setup();
  click();
  act(() => { jest.advanceTimersByTime(400); });
  resolveStart({ turnId: "t1" });
  await flush();
  cm.highlight.mockImplementationOnce(() => undefined);
  act(() => { replyListeners.forEach(l => l({ turnId: "t1", text: "queued" })); });
  await flush();
  expect(cm.highlight).toHaveBeenCalledTimes(2);
  act(() => { cmOpts.onCancelRequested(); cmOpts.onDestroyed(); });
  expect((port.replyStatus as jest.Mock).mock.calls).toEqual([["t1", false]]);
  expect(logged("HazbotChatReplyShown")).toEqual([]);
});

it("reports the reply shown only when its own step is drawn, not a late pending step", async () => {
  setup();
  click();
  cm.highlight.mockImplementationOnce(() => undefined);
  act(() => { jest.advanceTimersByTime(400); });
  const pendingStep = cm.highlight.mock.calls[0][0];
  resolveStart({ turnId: "t1" });
  await flush();
  cm.highlight.mockImplementationOnce(() => undefined);
  act(() => { replyListeners.forEach(l => l({ turnId: "t1", text: "Try it." })); });
  await flush();
  act(() => { cmOpts.onHighlightStarted(undefined, pendingStep, { state: { activeIndex: 0 } }); });
  expect(port.replyStatus).not.toHaveBeenCalled();
  act(() => { cmOpts.onHighlightStarted(undefined, cm.highlight.mock.calls[1][0], { state: { activeIndex: 0 } }); });
  expect((port.replyStatus as jest.Mock).mock.calls).toEqual([["t1", true]]);
  expect(logged("HazbotChatReplyShown")).toHaveLength(1);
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

it("a click after a fallback was closed asks the tutor again", async () => {
  const stores = setup();
  click();
  resolveStart({ error: "unavailable" });
  await flush();
  act(() => { jest.advanceTimersByTime(400); });
  act(() => { cmOpts.onCancelRequested(); cmOpts.onDestroyed(); });
  expect(stores.ui.showHazbotFeedback).toBe(false);
  click();
  expect(stores.ui.hazbotBubble).toBe("chat");
  expect(port.startTurn).toHaveBeenCalledTimes(2);
  expect(logged("HazbotChatTurnRequested")).toHaveLength(2);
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
