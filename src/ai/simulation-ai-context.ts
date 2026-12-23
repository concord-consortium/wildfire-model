import type { IStores } from "../models/stores";

// What the tutor needs beside the setting values: whether the setup panel is open, which refuses every setup
// change, and each zone's sparks. At most 35 characters, within ForeverLearning's 64.
export const simulationState = ({ simulation, ui }: IStores) => {
  const sparks = simulation.zones.map((_, idx) =>
    simulation.sparks.filter(s => simulation.cellAt(s.x, s.y)?.zoneIdx === idx).length);
  return `Setup panel ${ui.showTerrainUI ? "open" : "closed"}. Sparks: ${sparks.join(", ")}`;
};
