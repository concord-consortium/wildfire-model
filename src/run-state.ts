import { reaction } from "mobx";
import type { IAiRunState } from "@concord-consortium/lara-interactive-api";
import type { SimulationModel } from "./models/simulation";

export type RunPhase = IAiRunState["state"];

export const runPhase = (simulation: SimulationModel): RunPhase =>
  !simulation.simulationStarted ? "idle"
    : simulation.simulationRunning ? "running"
    : simulation.simulationEnded ? "ended"
    : "paused";

const newRunId = () => `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

let currentRun: IAiRunState = { state: "idle" };

// The run's current state; idle with no runId until a run starts.
export const getAiRunState = () => currentRun;

// Follows the simulation's runs, calling `changed` with the current run at start and with each change after it.
// A run starting from idle gets a new runId, which its pause, resume and end keep. A run taken down before it ends
// (Restart, Clear All) is reported ended with "reset", then idle. `changed` runs in a microtask, after the code that
// changed the run has logged its event, so whatever it reads has seen that event. Returns the function that stops
// following.
export const startRunTracker = (simulation: SimulationModel, changed: (run: IAiRunState) => void) => {
  currentRun = { state: "idle" };
  let stopped = false;
  const report = (run: IAiRunState) => {
    currentRun = run;
    queueMicrotask(() => { if (!stopped) changed(run); });
  };
  const follow = (phase: RunPhase) => {
    const run = currentRun;
    if (phase === "idle") {
      if (run.state === "running" || run.state === "paused") {
        report({ state: "ended", runId: run.runId, endReason: "reset" });
      }
      report({ state: "idle" });
      return;
    }
    const runId = run.state === "running" || run.state === "paused" ? run.runId : newRunId();
    report(phase === "ended" ? { state: "ended", runId, endReason: "completed" } : { state: phase, runId });
  };
  const stopReaction = reaction(() => runPhase(simulation), follow);
  follow(runPhase(simulation));
  return () => {
    stopped = true;
    stopReaction();
  };
};
