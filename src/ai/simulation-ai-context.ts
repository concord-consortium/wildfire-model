import type { IStores } from "../models/stores";
import { runPhase } from "../run-state";

// What the tutor needs beside the setting values to know what is possible now: the run's state (idle, running, paused
// or ended, as the run tracker names them), whether the setup panel is open, which refuses every setup change, and
// each zone's sparks. At most 49 characters, within ForeverLearning's 64.
export const simulationState = ({ simulation, ui }: IStores) => {
  const sparks = simulation.zones.map((_, idx) =>
    simulation.sparks.filter(s => simulation.cellAt(s.x, s.y)?.zoneIdx === idx).length);
  return `Run: ${runPhase(simulation)}. Setup panel ${ui.showTerrainUI ? "open" : "closed"}. Sparks: ${sparks.join(", ")}`;
};
