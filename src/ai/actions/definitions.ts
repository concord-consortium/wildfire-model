import type { IStores } from "../../models/stores";
import { SPEEDS, SimulationModel } from "../../models/simulation";
import { Zone } from "../../models/zone";
import { DroughtLevel, droughtLabels, TerrainType, terrainDisplayLabels, Vegetation, vegetationDisplayLabels } from "../../types";
import { fireLineData } from "../../models/fire-line-placement";
import { changeSpeed, restartRun, startOrPause } from "../../models/run-controls";
import { captureRunSetup, IRunSetup } from "../../models/run-setup";
import { log } from "../../log";
import { IObjectSchema, ValueSchema } from "./schema";
import { applySetup, setupChanges, wholeDegrees, windMph } from "./setup";
import { zoneBounds, zonePoint } from "./zone-geometry";
import { runPhase } from "../../run-state";
import { ruleSetUses } from "../../hazbot/wildfire";
import type { IActionChange, RefusalReason } from "./types";

export type LogFields = Record<string, unknown>;

export interface IPlan {
  changes: IActionChange[];
  apply: (fields: LogFields) => Promise<void> | void;
}

export interface IActionDefinition {
  name: string;
  label: string;
  description: string;
  // Every value the module understands; `declare` narrows it to what the config and the current setup offer, or
  // drops the action while it is not offered.
  parameters: IObjectSchema;
  declare: (stores: IStores) => IObjectSchema | null;
  // A later request can change it back; the confirmation says when it cannot.
  undoable: boolean;
  // State rules that need no parameters, checked after `commonCheck`.
  check: (stores: IStores) => RefusalReason | undefined;
  // A setting's current value, reported in the context under the action's name; commands have none.
  current?: (stores: IStores) => string | number;
  // Rules that read the parameters against the current state, then the effect.
  plan: (stores: IStores, parameters: Record<string, unknown>) => IPlan | RefusalReason;
}

const TERRAINS = [TerrainType.Plains, TerrainType.Foothills, TerrainType.Mountains];
const VEGETATIONS = [Vegetation.Grass, Vegetation.Shrub, Vegetation.Forest, Vegetation.ForestWithSuppression];
const DROUGHTS = [DroughtLevel.NoDrought, DroughtLevel.MildDrought, DroughtLevel.MediumDrought, DroughtLevel.SevereDrought];
const fromLabel = <T extends number>(values: T[], labels: Record<T, string>, label: unknown) =>
  values.find(value => labels[value] === label);

const zoneSchema = (zones: number): ValueSchema =>
  ({ type: "integer", minimum: 1, maximum: zones, description: "The zone, numbered from 1 as the student sees it" });
const zoneOnly = (zones = 3): IObjectSchema =>
  ({ type: "object", properties: { zone: zoneSchema(zones) }, required: ["zone"] });
export const noParameters: IObjectSchema = { type: "object", properties: {} };
// A setting action's one parameter, in one of ForeverLearning's setting kinds: an integer range or a list of labels.
const valueOnly = (value: ValueSchema): IObjectSchema => ({ type: "object", properties: { value }, required: ["value"] });
const windSpeedParameters = valueOnly({ type: "integer", minimum: 0, maximum: 30, description: "Wind speed in MPH" });
const windDirectionParameters = valueOnly({
  type: "integer", minimum: 0, maximum: 359, description: "Degrees the wind blows from: 0 from the north, 90 from the east",
});
const zoneCountParameters = valueOnly({ type: "integer", minimum: 2, maximum: 3 });
const speedParameters = valueOnly({ type: "string", enum: SPEEDS.map(s => s.label) });

type ZoneSetting = "terrain" | "vegetation" | "drought";
const zoneSettingLabels: Record<ZoneSetting, string[]> = {
  terrain: TERRAINS.map(t => terrainDisplayLabels[t]),
  vegetation: VEGETATIONS.map(v => vegetationDisplayLabels[v]),
  drought: DROUGHTS.map(d => droughtLabels[d]),
};
const zoneSettingSchema = (setting: ZoneSetting, values = zoneSettingLabels[setting]): IObjectSchema =>
  valueOnly({ type: "string", enum: values });

// The values a zone offers now, as the setup panel offers them (terrain-panel.tsx, vegetation-selector.tsx), or null
// while the setting is not offered.
export const zoneChoices = (simulation: SimulationModel, idx: number, setting: ZoneSetting): string[] | null => {
  const { config } = simulation;
  const zone = simulation.zones[idx];
  if (!zone) return null;
  if (setting === "terrain") return config.elevation || simulation.zonesCount !== 2 ? null : zoneSettingLabels.terrain;
  if (setting === "vegetation") {
    const mountains = zone.terrainType === TerrainType.Mountains;
    return VEGETATIONS
      .filter(v => mountains ? v !== Vegetation.Grass : v !== Vegetation.ForestWithSuppression)
      .filter(v => v !== Vegetation.ForestWithSuppression || config.forestWithSuppressionAvailable)
      .map(v => vegetationDisplayLabels[v]);
  }
  if (config.droughtIndexLocked) return null;
  return DROUGHTS.filter(d => d !== DroughtLevel.SevereDrought || config.severeDroughtAvailable).map(d => droughtLabels[d]);
};

// The rules every request meets: refused while the student is part way through something.
export const commonCheck = ({ ui }: IStores): RefusalReason | undefined => {
  if (ui.readOnly) return "readOnly";
  if (ui.showTerrainUI) return "panelOpen";
  if (ui.fireLinePlacementInProgress) return "busy";
  return undefined;
};

const setupCheck = ({ simulation }: IStores): RefusalReason | undefined => {
  if (simulation.runInProgress) return "busy";
  if (!simulation.setupEnabled) return "locked";
  // Until the cells carry the current zones, a zone's point and its sparks would be read from the old map.
  if (!simulation.dataReady) return "notReady";
  return undefined;
};

const interventionCheck = (simulation: SimulationModel, available: boolean, ready: boolean): RefusalReason | undefined => {
  if (!available) return "notAvailable";
  if (!simulation.runInProgress) return "notRunning";
  if (!ready) return "cooldown";
  return undefined;
};

// The zone named by a 1-based parameter, as a zero-based index, when the model has it now.
const zoneIndexOf = (simulation: SimulationModel, zone: unknown) =>
  typeof zone === "number" && zone >= 1 && zone <= simulation.zonesCount ? zone - 1 : undefined;

const setupPlan = (simulation: SimulationModel, target: IRunSetup): IPlan => ({
  changes: setupChanges(simulation, captureRunSetup(simulation), target),
  apply: fields => applySetup(simulation, target, fields),
});

const noChange: IPlan = { changes: [], apply: () => undefined };

const SETUP_ONLY = " Only before a run, or after Restart.";
const zoneDescriptions: Record<ZoneSetting, string> = {
  terrain: "Sets the zone's terrain. Only with two zones. Changing to Mountains turns grass into shrub; leaving " +
    "Mountains turns forest with suppression into forest.",
  vegetation: "Sets the zone's vegetation. No grass on Mountains; forest with suppression only on Mountains.",
  drought: "Sets the zone's drought level.",
};

const zoneLabel = (zone: Zone, setting: ZoneSetting) =>
  setting === "terrain" ? terrainDisplayLabels[zone.terrainType]
    : setting === "vegetation" ? vegetationDisplayLabels[zone.vegetation] : droughtLabels[zone.droughtLevel];

const zonePlan = (simulation: SimulationModel, idx: number, setting: ZoneSetting, value: unknown): IPlan | RefusalReason => {
  const { config } = simulation;
  if (idx >= simulation.zonesCount) return "invalidParameters";
  const before = captureRunSetup(simulation);
  const next = { ...before.zones[idx] };
  if (setting === "terrain") {
    const terrainType = fromLabel(TERRAINS, terrainDisplayLabels, value);
    if (terrainType === undefined) return "invalidParameters";
    if (config.elevation || simulation.zonesCount !== 2) return "notAvailable";
    // The setup panel's coercion when terrain changes (terrain-panel.tsx, handleTerrainTypeChange).
    if (terrainType !== next.terrainType) {
      if (terrainType !== TerrainType.Mountains && next.vegetation === Vegetation.ForestWithSuppression) {
        next.vegetation = Vegetation.Forest;
      } else if (terrainType === TerrainType.Mountains && next.vegetation === Vegetation.Grass) {
        next.vegetation = Vegetation.Shrub;
      }
    }
    next.terrainType = terrainType;
  } else if (setting === "vegetation") {
    const vegetation = fromLabel(VEGETATIONS, vegetationDisplayLabels, value);
    if (vegetation === undefined) return "invalidParameters";
    if (vegetation === Vegetation.ForestWithSuppression && !config.forestWithSuppressionAvailable) return "notAvailable";
    const mountains = next.terrainType === TerrainType.Mountains;
    if (mountains ? vegetation === Vegetation.Grass : vegetation === Vegetation.ForestWithSuppression) {
      return "invalidParameters";
    }
    next.vegetation = vegetation;
  } else {
    const droughtLevel = fromLabel(DROUGHTS, droughtLabels, value);
    if (droughtLevel === undefined) return "invalidParameters";
    if (config.droughtIndexLocked) return "notAvailable";
    if (droughtLevel === DroughtLevel.SevereDrought && !config.severeDroughtAvailable) return "notAvailable";
    next.droughtLevel = droughtLevel;
  }
  return setupPlan(simulation, { ...before, zones: before.zones.map((z, i) => i === idx ? next : z) });
};

const zoneAction = (idx: number, setting: ZoneSetting): IActionDefinition => ({
  name: `zone${idx + 1}-${setting}`,
  label: `Zone ${idx + 1} ${setting}`,
  description: zoneDescriptions[setting] + SETUP_ONLY,
  parameters: zoneSettingSchema(setting),
  declare: ({ simulation }) => {
    const values = zoneChoices(simulation, idx, setting);
    return values ? zoneSettingSchema(setting, values) : null;
  },
  undoable: true,
  check: setupCheck,
  current: ({ simulation }) => zoneLabel(simulation.zones[idx], setting),
  plan: ({ simulation }, { value }) => zonePlan(simulation, idx, setting, value),
});

const zoneActions: IActionDefinition[] = [];
[0, 1, 2].forEach(idx => (["terrain", "vegetation", "drought"] as ZoneSetting[])
  .forEach(setting => zoneActions.push(zoneAction(idx, setting))));

export const actionDefinitions: IActionDefinition[] = [
  {
    name: "wind-speed",
    label: "Wind speed",
    description: "Sets the wind speed in MPH, 0 to 30, as the wind control shows it." + SETUP_ONLY,
    parameters: windSpeedParameters,
    declare: () => windSpeedParameters,
    undoable: true,
    check: setupCheck,
    current: ({ simulation }) => windMph(simulation, simulation.wind.speed),
    plan: ({ simulation }, { value }) => setupPlan(simulation,
      { ...captureRunSetup(simulation), windSpeed: (value as number) * simulation.config.windScaleFactor }),
  },
  {
    name: "wind-direction",
    label: "Wind direction",
    description: "Sets the direction the wind blows from, in degrees: 0 from the north, 90 from the east." + SETUP_ONLY,
    parameters: windDirectionParameters,
    declare: () => windDirectionParameters,
    undoable: true,
    check: setupCheck,
    current: ({ simulation }) => wholeDegrees(simulation.wind.direction),
    plan: ({ simulation }, { value }) =>
      setupPlan(simulation, { ...captureRunSetup(simulation), windDirection: value as number }),
  },
  {
    name: "zone-count",
    label: "Number of zones",
    description: "Sets 2 or 3 zones. Every zone goes back to its starting terrain, vegetation and drought level, " +
      "and sparks beyond the new count are removed." + SETUP_ONLY,
    parameters: zoneCountParameters,
    declare: ({ simulation }) => simulation.config.zonesCount === undefined ? zoneCountParameters : null,
    undoable: true,
    check: stores => stores.simulation.config.zonesCount !== undefined ? "notAvailable" : setupCheck(stores),
    current: ({ simulation }) => simulation.zonesCount,
    plan: (stores, { value }) => {
      const { simulation } = stores;
      const before = captureRunSetup(simulation);
      const n = value as 2 | 3;
      if (n === before.zones.length) return noChange;
      // Each zone resets to the config's default, as the panel's zone count step does; a preset with no default for
      // the new zone cannot offer it.
      if (!simulation.config.zones[n - 1]) return "notAvailable";
      const zones = simulation.config.zones.slice(0, n).map(options => new Zone(options));
      return setupPlan(simulation, { ...before, zones, zoneIndex: undefined });
    },
  },
  {
    name: "useSetupFromRun",
    label: "Use the last run's setup",
    description: "Restores the zones and the wind the last run started with. Fire lines and speed stay as they " +
      "are, and so do sparks, except that a smaller zone count removes the sparks beyond it, last placed first. " +
      "Only before a run, or after Restart.",
    parameters: noParameters,
    declare: () => noParameters,
    undoable: true,
    check: setupCheck,
    plan: ({ simulation }) => {
      const setup = simulation.lastRunSetup;
      if (!setup) return "noRun";
      // A setup change that keeps the zone count keeps the current map; the run's map comes back with its count.
      const keepMap = setup.zones.length === simulation.zonesCount;
      return setupPlan(simulation, { ...setup, zoneIndex: keepMap ? simulation.zoneIndex : setup.zoneIndex });
    },
  },
  {
    name: "placeSpark",
    label: "Place a spark",
    description: "Places a spark at the center of a zone, the same point each time. The model holds as many " +
      "sparks as zones, in any zones. Only before a run, or after Restart. It cannot be undone; the student's " +
      "Clear All removes every spark.",
    parameters: zoneOnly(),
    // A tutor's spark goes at the zone's center, never at the peak or valley SparksAtTopAndBottom grades.
    declare: ({ simulation }) => ruleSetUses("SparksAtTopAndBottom") ? null : zoneOnly(simulation.zonesCount),
    undoable: false,
    check: stores => setupCheck(stores) ?? (stores.simulation.remainingSparks <= 0 ? "noSparksLeft" : undefined),
    plan: (stores, { zone }) => {
      const { simulation } = stores;
      const idx = zoneIndexOf(simulation, zone);
      const point = idx === undefined ? null : zonePoint(simulation, idx);
      if (idx === undefined || !point) return "invalidParameters";
      const inZone = simulation.sparks.filter(s => simulation.cellAt(s.x, s.y)?.zoneIdx === idx).length;
      return {
        changes: [{ field: `zone${idx + 1}.sparks`, from: inZone, to: inZone + 1 }],
        apply: fields => {
          simulation.addSpark(point.x, point.y);
          const { config } = simulation;
          log("SparkPlaced", {
            x: point.x / config.modelWidth, y: point.y / config.modelHeight,
            elevation: simulation.cellAt(point.x, point.y).elevation, ...fields,
          });
        },
      };
    },
  },
  {
    name: "placeFireLine",
    label: "Place a fire line",
    description: "Pauses the run and places a fire line across the middle of a zone; it is built when the run " +
      "resumes. Only during a run, after the fire line delay, with no other fire line waiting to be built. " +
      "It cannot be undone.",
    parameters: zoneOnly(),
    // Not offered to the tutor: the fire spreads while the student reads the confirmation, and the line's place is
    // fixed rather than chosen against the fire front.
    declare: () => null,
    undoable: false,
    check: ({ simulation }) =>
      interventionCheck(simulation, simulation.config.fireLineAvailable, simulation.canAddFireLineMarker),
    plan: (stores, { zone }) => {
      const { simulation, chartStore } = stores;
      const { config } = simulation;
      const idx = zoneIndexOf(simulation, zone);
      const point = idx === undefined ? null : zonePoint(simulation, idx);
      const bounds = idx === undefined ? null : zoneBounds(simulation, idx);
      if (idx === undefined || !point || !bounds) return "invalidParameters";
      // Centered on the point: the model clamps a long line from its first end, which would move it off center.
      const half = Math.min((bounds.maxX - bounds.minX) / 2, config.maxFireLineLength) / 2;
      const clampX = (x: number) => Math.max(0, Math.min(config.modelWidth - 1, x));
      const start = { x: clampX(point.x - half), y: point.y };
      const end = { x: clampX(point.x + half), y: point.y };
      return {
        changes: [
          ...(simulation.simulationRunning ? [{ field: "run", from: "running", to: "paused" }] : []),
          { field: `zone${idx + 1}.fireLine`, to: "placed" },
        ],
        apply: fields => {
          // As the Fire Line button does (bottom-bar.tsx, handleFireLine).
          if (simulation.simulationRunning) {
            simulation.stop();
            log("SimulationStopped", { outcome: simulation.getOutcomeData(chartStore), ...fields });
          }
          simulation.addFireLineMarker(start.x, start.y);
          simulation.addFireLineMarker(end.x, end.y);
          log("FireLineAdded", { ...fireLineData(simulation, start, end), ...fields });
        },
      };
    },
  },
  {
    name: "dropHelitack",
    label: "Drop a helitack",
    description: "Drops water from a helicopter at the center of a zone, at once. Only during a run, after the " +
      "helitack delay. It cannot be undone.",
    parameters: zoneOnly(),
    // Not offered to the tutor, for the same reasons as placeFireLine.
    declare: () => null,
    undoable: false,
    check: ({ simulation }) =>
      interventionCheck(simulation, simulation.config.helitackAvailable, simulation.canUseHelitack),
    plan: (stores, { zone }) => {
      const { simulation } = stores;
      const idx = zoneIndexOf(simulation, zone);
      const point = idx === undefined ? null : zonePoint(simulation, idx);
      if (idx === undefined || !point) return "invalidParameters";
      return {
        changes: [{ field: `zone${idx + 1}.helitack`, to: "dropped" }],
        apply: fields => {
          simulation.setHelitackPoint(point.x, point.y);
          const { config } = simulation;
          log("Helitack", {
            x: point.x / config.modelWidth, y: point.y / config.modelHeight,
            elevation: simulation.cellAt(point.x, point.y).elevation, ...fields,
          });
        },
      };
    },
  },
  {
    name: "start",
    label: "Start the model",
    description: "Starts the run, or resumes a paused one. Needs a spark. It cannot be undone; Restart ends the run.",
    parameters: noParameters,
    declare: () => noParameters,
    undoable: false,
    check: ({ simulation }) => {
      if (!simulation.ready) return "notReady";
      if (simulation.simulationRunning) return "alreadyRunning";
      if (simulation.simulationEnded) return "locked";
      return undefined;
    },
    plan: stores => ({
      changes: [{ field: "run", from: runPhase(stores.simulation), to: "running" }],
      apply: fields => startOrPause(stores, fields),
    }),
  },
  {
    name: "restart",
    label: "Restart the model",
    description: "Ends the run and returns to the setup before it, keeping zones and sparks. A wind the run changed " +
      "goes back to the one the student set. It cannot be undone.",
    parameters: noParameters,
    declare: () => noParameters,
    undoable: false,
    check: ({ simulation }) => simulation.simulationStarted ? undefined : "notStarted",
    plan: stores => {
      const { simulation } = stores;
      // Restart puts back the student's wind when the run changed it (config.changeWindOnDay).
      const wind = simulation.userDefinedWind;
      return {
        changes: [
          { field: "run", from: runPhase(simulation), to: "idle" },
          ...(wind ? setupChanges(simulation, captureRunSetup(simulation),
            { ...captureRunSetup(simulation), windSpeed: wind.speed, windDirection: wind.direction }) : []),
        ],
        apply: fields => restartRun(stores, fields),
      };
    },
  },
  ...zoneActions,
  {
    name: "speed",
    label: "Speed",
    description: "Sets how fast the model runs: 0.5x, 1x or 2x. Possible during a run.",
    parameters: speedParameters,
    declare: () => speedParameters,
    undoable: true,
    check: ({ simulation }) => simulation.ready ? undefined : "notReady",
    current: ({ simulation }) => simulation.speedLabel,
    plan: (stores, { value }) => {
      const { simulation } = stores;
      const index = SPEEDS.findIndex(s => s.label === value);
      const previous = simulation.speedIndex;
      if (index === previous) return noChange;
      return {
        changes: [{ field: "speed", from: SPEEDS[previous].label, to: SPEEDS[index].label }],
        apply: fields => changeSpeed(stores, index, fields),
      };
    },
  },
];
