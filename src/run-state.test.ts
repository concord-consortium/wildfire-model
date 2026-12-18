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
  const stop = startRunTracker(simulation as unknown as SimulationModel, run => seen.push(run));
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

const flush = () => Promise.resolve();

describe("startRunTracker", () => {
  it("reports idle with no runId at start, and nothing more until a run starts", async () => {
    const { seen, stop } = track(createSimulation());
    expect(getAiRunState()).toEqual({ state: "idle" });
    await flush();
    expect(seen).toEqual([{ state: "idle" }]);
    stop();
  });

  it("keeps one runId through a pause, a resume and the burn-out, then goes idle on Restart", async () => {
    const sim = createSimulation();
    const { seen, stop } = track(sim);
    start(sim);
    pause(sim);
    start(sim);
    burnOut(sim);
    takeDown(sim);
    await flush();
    const runId = (seen[1] as { runId: string }).runId;
    expect(runId).toEqual(expect.any(String));
    expect(seen).toEqual([
      { state: "idle" },
      { state: "running", runId },
      { state: "paused", runId },
      { state: "running", runId },
      { state: "ended", runId, endReason: "completed" },
      { state: "idle" },
    ]);
    stop();
  });

  it("reports each change only after the code that made it has finished", async () => {
    const sim = createSimulation();
    const order: string[] = [];
    const stop = startRunTracker(sim as unknown as SimulationModel, run => order.push(run.state));
    await flush();
    start(sim);
    order.push("logged");
    await flush();
    expect(order).toEqual(["idle", "logged", "running"]);
    stop();
  });

  it.each([["running", false], ["paused", true]])(
    "reports a run taken down while %s as ended with reset, then idle, and the next run gets a new runId",
    async (_label, paused) => {
      const sim = createSimulation();
      const { seen, stop } = track(sim);
      start(sim);
      if (paused) pause(sim);
      takeDown(sim);
      start(sim);
      await flush();
      const runId = (seen[1] as { runId: string }).runId;
      expect(seen.slice(-3)).toEqual([
        { state: "ended", runId, endReason: "reset" },
        { state: "idle" },
        { state: "running", runId: expect.any(String) },
      ]);
      expect((seen[seen.length - 1] as { runId: string }).runId).not.toBe(runId);
      stop();
    });

  it("starts from idle, and reports a run already going with a new runId", async () => {
    const earlier = createSimulation();
    const first = track(earlier);
    start(earlier);
    await flush();
    first.stop();
    const earlierRunId = (first.seen[1] as { runId: string }).runId;

    const idle = track(createSimulation());
    expect(getAiRunState()).toEqual({ state: "idle" });
    idle.stop();

    const sim = createSimulation();
    start(sim);
    const { seen, stop } = track(sim);
    await flush();
    expect(seen).toEqual([{ state: "running", runId: expect.any(String) }]);
    expect((seen[0] as { runId: string }).runId).not.toBe(earlierRunId);
    stop();
  });

  it("reports nothing once stopped, including a change made just before", async () => {
    const sim = createSimulation();
    const { seen, stop } = track(sim);
    start(sim);
    stop();
    start(sim);
    await flush();
    expect(seen).toEqual([]);
  });
});
