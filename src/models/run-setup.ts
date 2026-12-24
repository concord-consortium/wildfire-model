import type { DroughtLevel, TerrainType, Vegetation } from "../types";

// The zones, zone map and wind: what a run started with (useSetupFromRun restores it) and what a setup action changes.
export interface IRunSetup {
  zones: Array<{ terrainType: TerrainType; vegetation: Vegetation; droughtLevel: DroughtLevel }>;
  // undefined: the default split for the zone count.
  zoneIndex: number[][] | string | undefined;
  windSpeed: number;
  windDirection: number;
}

export const captureRunSetup = (simulation: {
  zones: Array<{ terrainType: TerrainType; vegetation: Vegetation; droughtLevel: DroughtLevel }>;
  zoneIndex: number[][] | string; wind: { speed: number; direction: number };
}): IRunSetup => ({
  zones: simulation.zones.map(({ terrainType, vegetation, droughtLevel }) => ({ terrainType, vegetation, droughtLevel })),
  zoneIndex: simulation.zoneIndex,
  windSpeed: simulation.wind.speed,
  windDirection: simulation.wind.direction,
});
