import type { ISimulationConfig } from "../config";

export const TerrainPanelStep = { Zones: 0, Conditions: 1, Wind: 2 } as const;
export type TerrainPanelStepValue = typeof TerrainPanelStep[keyof typeof TerrainPanelStep];

// The names TerrainPanelClosed and GuidancePanelOpened log for each step.
export const terrainPanelStepNames = ["zones", "conditions", "wind"] as const;

// The zones step exists only when the author left the zone count to the student.
export const firstTerrainPanelStep = (config: Pick<ISimulationConfig, "zonesCount">): TerrainPanelStepValue =>
  config.zonesCount === undefined ? TerrainPanelStep.Zones : TerrainPanelStep.Conditions;

// The step the panel shows: a step before the first (the zones step when the author fixed the count) is the first.
export const shownTerrainPanelStep = (
  step: TerrainPanelStepValue, config: Pick<ISimulationConfig, "zonesCount">
): TerrainPanelStepValue => Math.max(step, firstTerrainPanelStep(config)) as TerrainPanelStepValue;
