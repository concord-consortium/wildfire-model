import {
  addAiReplyListener, inIframe, removeAiReplyListener, reportAiReplyStatus, startAiTurn
} from "@concord-consortium/lara-interactive-api";
import { hostAiTurnPort } from "./ai-turn";

jest.mock("@concord-consortium/lara-interactive-api", () => ({
  addAiReplyListener: jest.fn(),
  inIframe: jest.fn(),
  removeAiReplyListener: jest.fn(),
  reportAiReplyStatus: jest.fn(),
  startAiTurn: jest.fn(() => Promise.resolve({ turnId: "t1" })),
}));

beforeEach(() => jest.clearAllMocks());

describe("hostAiTurnPort", () => {
  it("starts a turn whose reply comes back to the interactive", async () => {
    await expect(hostAiTurnPort.startTurn({ targetId: "x", context: { a: 1 } })).resolves.toEqual({ turnId: "t1" });
    expect((startAiTurn as jest.Mock).mock.calls).toEqual([
      [{ text: undefined, targetId: "x", replyTo: "interactive", context: { a: 1 } }],
    ]);
  });

  it("listens for replies only inside an iframe, and stops with the same listener", () => {
    const listener = jest.fn();
    (inIframe as jest.Mock).mockReturnValue(false);
    hostAiTurnPort.onReply(listener)();
    expect(addAiReplyListener).not.toHaveBeenCalled();
    expect(removeAiReplyListener).not.toHaveBeenCalled();

    (inIframe as jest.Mock).mockReturnValue(true);
    const stop = hostAiTurnPort.onReply(listener);
    expect((addAiReplyListener as jest.Mock).mock.calls).toEqual([[listener]]);
    stop();
    expect((removeAiReplyListener as jest.Mock).mock.calls).toEqual([[listener]]);
  });

  it("reports reply status to the host", () => {
    hostAiTurnPort.replyStatus("t1", true);
    expect((reportAiReplyStatus as jest.Mock).mock.calls).toEqual([["t1", true]]);
  });
});
