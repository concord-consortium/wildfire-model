import React from "react";
import { render, act } from "@testing-library/react";
import { IAiTurnPort, setAiTurnPort } from "./ai-turn";
import { AiHelpTurn, useAiHelpTurn } from "./use-ai-help-turn";

jest.mock("@concord-consortium/lara-interactive-api", () => ({
  defaultAiTurnTimeout: jest.requireActual("@concord-consortium/lara-interactive-api").defaultAiTurnTimeout,
}));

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
    act(() => { (last() as Extract<AiHelpTurn, { phase: "reply" }>).shown(); });
    expect((port.replyStatus as jest.Mock).mock.calls).toEqual([["t1", true]]);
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
