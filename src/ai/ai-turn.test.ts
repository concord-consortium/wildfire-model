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

  it("stops listening when a turn abandoned before the acknowledgment is refused", async () => {
    const p = createPort();
    const turn = requestAiTurn({ targetId: "help", context: {} }, p.port);
    turn.abandon();
    await p.refuse("refused");
    await expect(turn.result).resolves.toEqual({ kind: "abandoned", turnId: undefined });
    expect(p.listenerCount()).toBe(0);
  });

  it("falls back as failed when the port's start rejects", async () => {
    const port: IAiTurnPort = {
      startTurn: () => Promise.reject(new Error("x")), onReply: () => () => undefined, replyStatus: jest.fn(),
    };
    await expect(requestAiTurn({ targetId: "help", context: {} }, port).result).resolves.toEqual({ kind: "fallback", reason: "failed" });
  });
});
