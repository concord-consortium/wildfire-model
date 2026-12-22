import { IAiReplyMessage } from "@concord-consortium/lara-interactive-api";
import { defaultReplyLimitMs, IAiTurnPort, lateReplyListenMs, requestAiTurn } from "./ai-turn";

jest.mock("@concord-consortium/lara-interactive-api", () => ({
  defaultAiTurnTimeout: jest.requireActual("@concord-consortium/lara-interactive-api").defaultAiTurnTimeout,
}));

const createPort = () => {
  let listeners: Array<(reply: IAiReplyMessage) => void> = [];
  let resolveStart: (started: { turnId?: string; error?: any }) => void = () => undefined;
  let stops = 0;
  const port: IAiTurnPort = {
    startTurn: jest.fn(() => new Promise(resolve => { resolveStart = resolve; })),
    onReply: listener => {
      listeners.push(listener);
      return () => {
        stops++;
        listeners = listeners.filter(l => l !== listener);
      };
    },
    replyStatus: jest.fn(),
  };
  return {
    port,
    accept: async (turnId: string) => { resolveStart({ turnId }); await Promise.resolve(); },
    refuse: async (error: string) => { resolveStart({ error }); await Promise.resolve(); },
    reply: (reply: IAiReplyMessage) => [...listeners].forEach(l => l(reply)),
    listenerCount: () => listeners.length,
    stops: () => stops,
  };
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("requestAiTurn", () => {
  it("starts the turn with the text and context and resolves with the reply for its turn", async () => {
    const p = createPort();
    const turn = requestAiTurn({ targetId: "help", context: { a: 1 } }, p.port);
    expect(p.port.startTurn).toHaveBeenCalledWith({ text: undefined, targetId: "help", context: { a: 1 } });
    await p.accept("t1");
    p.reply({ turnId: "t0", text: "not mine" });
    p.reply({ turnId: "t1", text: "Try **wind**." });
    await expect(turn.result).resolves.toEqual({ kind: "reply", turnId: "t1", text: "Try **wind**." });
    expect(p.listenerCount()).toBe(0);
    expect(p.stops()).toBe(1);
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
    expect(p.stops()).toBe(1);
  });

  it("maps reply errors, no reply and empty text to fallback reasons, reporting only the text as not shown", async () => {
    const cases: Array<[IAiReplyMessage, string, unknown[]]> = [
      [{ turnId: "t1", error: "timeout" }, "replyTimeout", []],
      [{ turnId: "t1", error: "failed" }, "replyFailed", []],
      [{ turnId: "t1", noReply: true }, "noReply", []],
      [{ turnId: "t1", text: "  " }, "replyFailed", [["t1", false]]],
    ];
    for (const [reply, reason, statuses] of cases) {
      const p = createPort();
      const turn = requestAiTurn({ targetId: "help", context: {} }, p.port);
      await p.accept("t1");
      p.reply(reply);
      await expect(turn.result).resolves.toEqual({ kind: "fallback", reason, turnId: "t1" });
      expect((p.port.replyStatus as jest.Mock).mock.calls).toEqual(statuses);
      expect(p.listenerCount()).toBe(0);
      expect(p.stops()).toBe(1);
    }
  });

  it("falls back 75 s after acceptance, then reports its late reply as not shown", async () => {
    expect(defaultReplyLimitMs).toBe(75000);
    const p = createPort();
    const turn = requestAiTurn({ targetId: "help", context: {} }, p.port);
    let outcome: unknown;
    turn.result.then(o => { outcome = o; });
    jest.advanceTimersByTime(5000);
    await p.accept("t1");
    jest.advanceTimersByTime(74999);
    p.reply({ turnId: "t2", text: "other" });
    await Promise.resolve();
    expect(outcome).toBeUndefined();
    jest.advanceTimersByTime(1);
    await expect(turn.result).resolves.toEqual({ kind: "fallback", reason: "replyLimit", turnId: "t1" });
    expect(p.listenerCount()).toBe(1);
    p.reply({ turnId: "t1", text: "late" });
    expect((p.port.replyStatus as jest.Mock).mock.calls).toEqual([["t1", false]]);
    expect(p.listenerCount()).toBe(0);
    expect(p.stops()).toBe(1);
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
    expect(p.stops()).toBe(1);

    const q = createPort();
    const late = requestAiTurn({ targetId: "help", context: {} }, q.port);
    await q.accept("t2");
    late.abandon();
    expect(q.listenerCount()).toBe(1);
    q.reply({ turnId: "t2", text: "late" });
    jest.advanceTimersByTime(defaultReplyLimitMs);
    await expect(late.result).resolves.toEqual({ kind: "abandoned", turnId: "t2" });
    expect((q.port.replyStatus as jest.Mock).mock.calls).toEqual([["t2", false]]);
    expect(q.listenerCount()).toBe(0);
    expect(q.stops()).toBe(1);
  });

  it("stops listening for a reply that never comes, after a turn hit the limit or was abandoned", async () => {
    expect(lateReplyListenMs).toBeGreaterThan(defaultReplyLimitMs);
    const p = createPort();
    const limited = requestAiTurn({ targetId: "help", context: {} }, p.port);
    await p.accept("t1");
    jest.advanceTimersByTime(defaultReplyLimitMs);
    await expect(limited.result).resolves.toMatchObject({ kind: "fallback", reason: "replyLimit" });
    jest.advanceTimersByTime(lateReplyListenMs - 1);
    expect(p.listenerCount()).toBe(1);
    jest.advanceTimersByTime(1);
    expect(p.listenerCount()).toBe(0);

    const q = createPort();
    const abandoned = requestAiTurn({ targetId: "help", context: {} }, q.port);
    abandoned.abandon();
    await q.accept("t2");
    jest.advanceTimersByTime(lateReplyListenMs - 1);
    expect(q.listenerCount()).toBe(1);
    jest.advanceTimersByTime(1);
    expect(q.listenerCount()).toBe(0);
    expect(q.stops()).toBe(1);
  });

  it("stops listening when a turn abandoned before the acknowledgment is refused", async () => {
    const p = createPort();
    const turn = requestAiTurn({ targetId: "help", context: {} }, p.port);
    turn.abandon();
    await p.refuse("refused");
    await expect(turn.result).resolves.toEqual({ kind: "abandoned", turnId: undefined });
    expect(p.listenerCount()).toBe(0);
    expect(p.stops()).toBe(1);
  });

  it("falls back as failed when the port's start rejects", async () => {
    const port: IAiTurnPort = {
      startTurn: () => Promise.reject(new Error("x")), onReply: () => () => undefined, replyStatus: jest.fn(),
    };
    await expect(requestAiTurn({ targetId: "help", context: {} }, port).result).resolves.toEqual({ kind: "fallback", reason: "failed" });
  });
});
