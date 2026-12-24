import type { IStores } from "./stores";
import type { SimulationModel } from "./simulation";
import { droughtLabels, terrainLabels, vegetationLabels } from "../types";
import { log } from "../log";
import { logSimulationEnded } from "../interactive-state";
import { cancelFireLinePlacement } from "./fire-line-placement";

// Fields an assisted change adds to every event it logs; undefined for the student's own clicks.
export type LogExtra = Record<string, unknown> | undefined;

// The SimulationStarted payload: the config with its large arrays summarized, plus the setup the run uses.
const simulationStartedData = (simulation: SimulationModel) => {
  const config = simulation.config;
  const configSnapshot: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(config)) {
    if (Array.isArray(value) && value.length > 0 && Array.isArray(value[0])) {
      configSnapshot[key] = `2D array [${value.length}x${(value[0] as unknown[]).length}]`;
    } else {
      configSnapshot[key] = value;
    }
  }
  if (typeof config.elevation === "string") configSnapshot.elevation = config.elevation;
  if (typeof config.unburntIslands === "string") configSnapshot.unburntIslands = config.unburntIslands;
  if (typeof config.zoneIndex === "string") configSnapshot.zoneIndex = config.zoneIndex;

  // Runtime state not in config (sparks carry their localized TPI; markers keep
  // cell.elevation). zones / wind / towns stay inline. heightmapMaxElevation and
  // tpiBands are already in configSnapshot via the generic config loop above;
  // translate() forwards both heightmapMaxElevation and tpiMarginFraction (which
  // together set the predicate's decision margin) to SparksAtTopAndBottom.
  const startData = simulation.buildStartReadingData();
  configSnapshot.sparks = startData.sparks;
  configSnapshot.fireLineMarkers = startData.fireLineMarkers;
  configSnapshot.zones = simulation.zones.map(z => ({
    vegetation: vegetationLabels[z.vegetation],
    terrainType: terrainLabels[z.terrainType],
    droughtLevel: droughtLabels[z.droughtLevel]
  }));
  configSnapshot.wind = {
    speed: simulation.wind.speed,
    direction: simulation.wind.direction,
    scaleFactor: config.windScaleFactor
  };
  configSnapshot.towns = config.towns;
  configSnapshot.speedMultiplier = simulation.speedMultiplier;
  configSnapshot.speedLabel = simulation.speedLabel;
  return configSnapshot;
};

// The Start button: pauses a running model, otherwise starts or resumes it.
export const startOrPause = ({ simulation, ui, chartStore }: IStores, extra?: LogExtra) => {
  if (simulation.simulationRunning) {
    simulation.stop();
    log("SimulationStopped", { outcome: simulation.getOutcomeData(chartStore), ...extra });
    return;
  }
  // Must precede simulationStartedData() below: that snapshot is what
  // SimulationStarted reports and what the rulesets read for fire line use, so
  // cancelling after it would log a fire line this run never builds.
  cancelFireLinePlacement(simulation, ui, "start");
  ui.interaction = null;
  ui.showTerrainUI = false;
  // Clear any stale arm before the next run so the pulse re-arms only
  // when this run completes.
  ui.hazbotPulseArmed = false;
  log("SimulationStarted", { ...simulationStartedData(simulation), ...extra });
  simulation.start();
};

export const restartRun = (stores: IStores, extra?: LogExtra) => {
  const { simulation, ui, chartStore } = stores;
  if (simulation.simulationStarted) {
    logSimulationEnded(stores, "SimulationRestarted", extra);
  }
  chartStore.reset();
  cancelFireLinePlacement(simulation, ui, "restart");
  ui.interaction = null;
  simulation.restart();
  log("SimulationRestarted", extra);
};

// Logged on every change rather than on commit: see SpeedControl.
export const changeSpeed = ({ simulation }: IStores, index: number, extra?: LogExtra) => {
  const previousMultiplier = simulation.speedMultiplier;
  simulation.setSpeedIndex(index);
  log("SpeedChanged", {
    previousMultiplier, multiplier: simulation.speedMultiplier, label: simulation.speedLabel, ...extra
  });
};
