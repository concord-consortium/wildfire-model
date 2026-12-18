import { observable, runInAction } from "mobx";
import type { IAiRunState } from "@concord-consortium/lara-interactive-api";
import type { SimulationModel } from "./models/simulation";
import { getAiRunState, startRunTracker } from "./run-state";

const createSimulation = () => observable({
  simulationStarted: false,
  simulationRunning: false,
  engine: { fireDidStop: false },
  get simulationEnded() {
    return this.simulationStarted && !this.simulationRunning && this.engine.fireDidStop;
  },
});
type FakeSimulation = ReturnType<typeof createSimulation>;

const track = (simulation: FakeSimulation) => {
  const seen: IAiRunState[] = [];
  const stop = startRunTracker(simulation as unknown as SimulationModel, () => seen.push(getAiRunState()));
  return { seen, stop };
};
const start = (s: FakeSimulation) => runInAction(() => { s.simulationStarted = true; s.simulationRunning = true; });
const pause = (s: FakeSimulation) => runInAction(() => { s.simulationRunning = false; });
const burnOut = (s: FakeSimulation) => runInAction(() => { s.engine.fireDidStop = true; s.simulationRunning = false; });
const takeDown = (s: FakeSimulation) => runInAction(() => {
  s.simulationRunning = false;
  s.simulationStarted = false;
  s.engine.fireDidStop = false;
});

describe("startRunTracker", () => {
  it("is idle with no runId until a run starts, and reports nothing before then", () => {
    const { seen, stop } = track(createSimulation());
    expect(getAiRunState()).toEqual({ state: "idle" });
    expect(seen).toEqual([]);
    stop();
  });

  it("keeps one runId through a pause, a resume and the burn-out, then goes idle on Restart", () => {
    const sim = createSimulation();
    const { seen, stop } = track(sim);
    start(sim);
    pause(sim);
    start(sim);
    burnOut(sim);
    takeDown(sim);
    expect(seen).toHaveLength(5);
    const runId = (seen[0] as { runId: string }).runId;
    expect(runId).toEqual(expect.any(String));
    expect(seen).toEqual([
      { state: "running", runId },
      { state: "paused", runId },
      { state: "running", runId },
      { state: "ended", runId, endReason: "completed" },
      { state: "idle" },
    ]);
    stop();
  });

  it.each([["running", false], ["paused", true]])(
    "reports a run taken down while %s as ended with reset, then idle, and the next run gets a new runId",
    (_label, paused) => {
      const sim = createSimulation();
      const { seen, stop } = track(sim);
      start(sim);
      if (paused) pause(sim);
      takeDown(sim);
      start(sim);
      const runId = (seen[0] as { runId: string }).runId;
      expect(seen.slice(-3)).toEqual([
        { state: "ended", runId, endReason: "reset" },
        { state: "idle" },
        { state: "running", runId: expect.any(String) },
      ]);
      expect((seen[seen.length - 1] as { runId: string }).runId).not.toBe(runId);
      stop();
    });

  it("starts from idle, and reports a run already going with a new runId", () => {
    const earlier = createSimulation();
    const first = track(earlier);
    start(earlier);
    first.stop();
    const earlierRunId = (first.seen[0] as { runId: string }).runId;

    const idle = track(createSimulation());
    expect(getAiRunState()).toEqual({ state: "idle" });
    idle.stop();

    const sim = createSimulation();
    start(sim);
    const { seen, stop } = track(sim);
    expect(seen).toEqual([{ state: "running", runId: expect.any(String) }]);
    expect((seen[0] as { runId: string }).runId).not.toBe(earlierRunId);
    stop();
  });

  it("reports nothing once stopped", () => {
    const sim = createSimulation();
    const { seen, stop } = track(sim);
    stop();
    start(sim);
    expect(seen).toEqual([]);
  });
});
