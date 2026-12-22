// Calls `grown` once the avatar's `.coached` scale-up has settled: a CSS transform does not fire
// floating-ui's ResizeObserver, so a bubble opened mid-grow would anchor to the un-scaled robot.
// When no transform transition is running (the robot is already enlarged, as when a chat bubble
// gives way to the rules feedback), there is nothing to wait for and `grown` is called at once.
// Otherwise waits for the transform's transitionend, with a 400 ms fallback in case it never fires.
// Where the browser cannot list running transitions, it always waits. Returns the function that
// stops waiting.
export const onAvatarGrown = (avatar: HTMLElement, grown: () => void) => {
  const transitions = avatar.getAnimations?.();
  if (transitions && !transitions.some(isTransformTransition)) {
    grown();
    return () => undefined;
  }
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

const isTransformTransition = (animation: Animation) =>
  (animation as Animation & { transitionProperty?: string }).transitionProperty === "transform";
