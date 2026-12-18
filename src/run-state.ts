import { reaction } from "mobx";
import type { IAiRunState } from "@concord-consortium/lara-interactive-api";
import type { SimulationModel } from "./models/simulation";

type RunPhase = IAiRunState["state"];

const runPhase = (simulation: SimulationModel): RunPhase =>
  !simulation.simulationStarted ? "idle"
    : simulation.simulationRunning ? "running"
    : simulation.simulationEnded ? "ended"
    : "paused";

const newRunId = () => `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

let currentRun: IAiRunState = { state: "idle" };

// The current run as the tracker last reported it; idle with no runId until a run starts.
export const getAiRunState = () => currentRun;

// Follows the simulation's runs, calling `changed` after each change of run state. A run starting from idle gets a
// new runId, which its pause, resume and end keep. A run taken down before it ends (Restart, Clear All) is reported
// ended with "reset", then idle. Returns the function that stops following.
export const startRunTracker = (simulation: SimulationModel, changed: () => void) => {
  currentRun = { state: "idle" };
  const report = (run: IAiRunState) => {
    currentRun = run;
    changed();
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
  const stop = reaction(() => runPhase(simulation), follow);
  if (runPhase(simulation) !== "idle") follow(runPhase(simulation));
  return stop;
};
