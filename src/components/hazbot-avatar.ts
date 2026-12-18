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
