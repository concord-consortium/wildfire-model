import type { SimulationModel } from "../../models/simulation";
import { Zone } from "../../models/zone";
import { captureRunSetup, IRunSetup } from "../../models/run-setup";
import { droughtLabels, terrainDisplayLabels, terrainLabels, vegetationDisplayLabels, vegetationLabels } from "../../types";
import { degToCompass } from "../../components/wind-dial";
import { log } from "../../log";
import type { IActionChange } from "./types";

type ZoneSetup = IRunSetup["zones"][number];

// The dial sets fractional degrees; the student and the tutor read whole ones.
export const wholeDegrees = (direction: number) => Math.round(direction) % 360;

// MPH as the wind control shows it, rounded so a float product of windScaleFactor compares equal.
export const windMph = (simulation: SimulationModel, speed: number) =>
  Math.round(speed / simulation.config.windScaleFactor * 10) / 10;

const sameZone = (a: ZoneSetup | undefined, b: ZoneSetup | undefined) =>
  !!a && !!b && a.terrainType === b.terrainType && a.vegetation === b.vegetation && a.droughtLevel === b.droughtLevel;

// Every setting the target changes, in the student's words.
export const setupChanges = (simulation: SimulationModel, before: IRunSetup, after: IRunSetup): IActionChange[] => {
  const changes: IActionChange[] = [];
  const add = (field: string, from: unknown, to: unknown) => {
    if (from !== to) changes.push({ field, from, to });
  };
  add("windSpeed", windMph(simulation, before.windSpeed), windMph(simulation, after.windSpeed));
  add("windDirection", wholeDegrees(before.windDirection), wholeDegrees(after.windDirection));
  add("zoneCount", before.zones.length, after.zones.length);
  after.zones.forEach((zone, i) => {
    const old = before.zones[i];
    add(`zone${i + 1}.terrain`, old && terrainDisplayLabels[old.terrainType], terrainDisplayLabels[zone.terrainType]);
    add(`zone${i + 1}.vegetation`, old && vegetationDisplayLabels[old.vegetation], vegetationDisplayLabels[zone.vegetation]);
    add(`zone${i + 1}.drought`, old && droughtLabels[old.droughtLevel], droughtLabels[zone.droughtLevel]);
  });
  // updateZones drops the sparks beyond a smaller zone count; which zone each lies in moves with the map.
  const sparks = simulation.sparks.length;
  add("sparks", sparks, Math.min(sparks, after.zones.length));
  return changes;
};

// The events the student's own controls log for the same change: the wind control's, then the zone
// count step's, then the conditions step's for each zone that differs from what the count step left.
const logSetupEvents = (simulation: SimulationModel, before: IRunSetup, after: IRunSetup, extra: Record<string, unknown>) => {
  if (windMph(simulation, before.windSpeed) !== windMph(simulation, after.windSpeed)) {
    log("WindUpdated", { speed: windMph(simulation, after.windSpeed), ...extra });
  }
  if (wholeDegrees(before.windDirection) !== wholeDegrees(after.windDirection)) {
    log("WindUpdated", { angle: after.windDirection, direction: degToCompass(after.windDirection), ...extra });
  }
  let shown: ZoneSetup[] = before.zones;
  if (before.zones.length !== after.zones.length) {
    log("ZonesCountChanged", { count: after.zones.length, ...extra });
    shown = simulation.config.zones.slice(0, after.zones.length).map(options => new Zone(options));
  }
  after.zones.forEach((zone, i) => {
    const old = shown[i];
    if (sameZone(old, zone)) return;
    const data: Record<string, unknown> = { zone: i };
    if (old?.terrainType !== zone.terrainType) data.terrain = terrainLabels[zone.terrainType];
    if (old?.vegetation !== zone.vegetation) data.vegetation = vegetationLabels[zone.vegetation];
    if (old?.droughtLevel !== zone.droughtLevel) data.moisture = droughtLabels[zone.droughtLevel];
    log("ZoneUpdated", { ...data, ...extra });
  });
};

// Applies a setup and waits for the cells to carry it, so the result and the next action see the new zones.
// The zones are re-populated only when they or their map change; a wind change alone leaves the cells be.
export const applySetup = async (simulation: SimulationModel, target: IRunSetup, extra: Record<string, unknown>) => {
  const before = captureRunSetup(simulation);
  if (target.windSpeed !== before.windSpeed || target.windDirection !== before.windDirection) {
    simulation.replaceWind(target.windSpeed, target.windDirection);
  }
  const zonesChange = before.zones.length !== target.zones.length || target.zoneIndex !== simulation.zoneIndex ||
    before.zones.some((zone, i) => !sameZone(zone, target.zones[i]));
  if (zonesChange) simulation.updateZones(target.zones.map(z => new Zone(z)), target.zoneIndex);
  simulation.setSetupChanged(true);
  logSetupEvents(simulation, before, target, extra);
  await simulation.dataReadyPromise;
};
