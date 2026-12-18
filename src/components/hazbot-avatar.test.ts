import { onAvatarGrown } from "./hazbot-avatar";

const transitionEnd = (avatar: HTMLElement, propertyName: string) => {
  const e = new Event("transitionend") as TransitionEvent;
  Object.defineProperty(e, "propertyName", { value: propertyName });
  avatar.dispatchEvent(e);
};

describe("onAvatarGrown", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("calls grown once on the transform's transitionend, and the fallback timer then calls nothing", () => {
    const avatar = document.createElement("div");
    const grown = jest.fn();
    onAvatarGrown(avatar, grown);
    transitionEnd(avatar, "transform");
    expect(grown).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(400);
    expect(grown).toHaveBeenCalledTimes(1);
  });

  it("ignores another property's transitionend and calls grown at 400 ms", () => {
    const avatar = document.createElement("div");
    const grown = jest.fn();
    onAvatarGrown(avatar, grown);
    transitionEnd(avatar, "opacity");
    expect(grown).not.toHaveBeenCalled();
    jest.advanceTimersByTime(399);
    expect(grown).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(grown).toHaveBeenCalledTimes(1);
  });

  it("never calls grown once stopped", () => {
    const avatar = document.createElement("div");
    const grown = jest.fn();
    const stop = onAvatarGrown(avatar, grown);
    stop();
    transitionEnd(avatar, "transform");
    jest.advanceTimersByTime(400);
    expect(grown).not.toHaveBeenCalled();
  });
});
