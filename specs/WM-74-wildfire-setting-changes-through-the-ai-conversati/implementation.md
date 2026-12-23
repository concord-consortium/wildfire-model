# Implementation Plan: Wildfire Setting Changes Through the AI Conversation

**Jira**: https://concord-consortium.atlassian.net/browse/WM-74
**Requirements Spec**: [requirements.md](requirements.md)
**Status**: **In Development**

## Implementation Plan

The steps build on `master`, where WM-72 is merged: it pins `lara-interactive-api` `1.16.0`, and adds `src/ai/` (`ai-turn.ts`, `use-ai-help-turn.ts`), Hazbot's context part (`readHazbotView`, `hazbotAiContextPart`), Wildfire's single context builder `buildWildfireAiContext` in `src/ai-context.ts` (which this plan extends), the run tracker in `src/run-state.ts` that pushes LARA-235's `run`, and `useHazbotChat`. They also build on WM-73 (guidance targets), which lands first: its branch adds `src/guidance/` (the targets and `GuidanceController`), `ui.terrainPanelStep` and `ui.openTerrainPanel`, and `supportedFeatures` with `declareFeatures` in `src/interactive-state.ts`, documented in `docs/guidance.md`. WM-73 is not merged yet and may still change after ForeverLearning's staging test; the features step, the guidance step and the line numbers depend on it as it stands. Where this plan shows "before" code it is `master` with WM-73's branch. Every step through the confirmation dialog was built as throwaway code against the real `SimulationModel`, `UIModel`, `ChartStore` and the top bar's `Dialog`, type-checked, linted and run under jest (Verification); the interactive API wiring was checked against a structural stand-in for the `1.16.0-pre.0` types, and `master` now pins the `1.16.0` release, so the steps that wire it type-check against the real types.

The module's code lives in `src/ai/actions/`. Its public surface is `SettingActions` (`run`, `declarations`, `settingValues`, the observable `confirmation`, `respond`, `onOutcome`) and its own result types, which match LARA-235's `aiActionResult` and `IAiActionCancellation` structurally without importing them (R1): `window.test` and any later caller run actions without the interactive API.

---

### Extract the run controls

**Summary**: R2. Start or pause, restart and speed move out of `BottomBar` and `SpeedControl` into `src/models/run-controls.ts`, with an optional set of fields every event they log carries. With no fields the payloads are byte-identical to today's, so the student's clicks log exactly what they log now; the actions module passes `{assisted, changeId}`.

**Files affected**:
- `src/models/run-controls.ts` (new): `startOrPause`, `restartRun`, `changeSpeed`, and the `SimulationStarted` payload builder moved verbatim from `handleStart`
- `src/components/bottom-bar.tsx`: `handleStart` and `handleRestart` call them
- `src/components/speed-control.tsx`: `handleChange` calls `changeSpeed`
- `src/interactive-state.ts`: `logSimulationEnded(stores, reason, extra?)`
- `src/models/fire-line-placement.ts`: `cancelFireLinePlacement(simulation, ui, reason, extra?)`
- `src/models/run-controls.test.ts` (new)

**Estimated diff size**: ~190 lines

```ts
// src/models/run-controls.ts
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
  // body moved verbatim from BottomBar.handleStart, from `const config = simulation.config;`
  // through `configSnapshot.speedLabel = simulation.speedLabel;`, its comments included
  return configSnapshot;
};

// The Start button: pauses a running model, otherwise starts or resumes it.
export const startOrPause = ({ simulation, ui, chartStore }: IStores, extra?: LogExtra) => {
  if (simulation.simulationRunning) {
    simulation.stop();
    log("SimulationStopped", { outcome: simulation.getOutcomeData(chartStore), ...extra });
    return;
  }
  // the cancelFireLinePlacement comment moves with it
  cancelFireLinePlacement(simulation, ui, "start");
  ui.interaction = null;
  ui.showTerrainUI = false;
  // the WM-6 pulse comment moves with it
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
```

`log("SimulationRestarted", extra)` with `extra` undefined is today's `log("SimulationRestarted")`; spreading `undefined` adds nothing. `logSimulationEnded` gains `extra?: Record<string, unknown>`, spread into its `SimulationEnded` payload; `saveRun` and the first-end rule are unchanged. `cancelFireLinePlacement` gains the same `extra?`, spread into its `FireLineCanceled` data, so the runner's disarm (the runner step) flags an assisted cancel as R17 asks; its existing callers pass nothing and log as today.

`BottomBar.handleStart` becomes `startOrPause(this.stores)`, `handleRestart` becomes `restartRun(this.stores)`, and `SpeedControl.handleChange` becomes `changeSpeed(stores, value as number)` (it now reads `useStores()` whole). `SpeedControl`'s comment about logging from `onChange` stays where the slider is. `bottom-bar.tsx` drops the three label-map imports (`droughtLabels`, `terrainLabels`, `vegetationLabels`), which only the moved payload builder used; `logSimulationEnded` and `log` stay (`handleClearAll`, `toggleFullscreen` and `handleFireLine` still use them).

Tests (each names what it catches):
- The existing `log-events.test.tsx` passes unchanged: it pins the `SimulationStarted`, `SimulationStopped`, `SimulationRestarted`/`SimulationEnded` order and `SpeedChanged` payloads through the real controls, with `../log` mocked, the same module `run-controls.ts` imports (catches a payload or an order changed in the move). The `bottom-bar` and `speed-control` suites, which check button state and the bold tick, pass unchanged too.
- `startOrPause(stores, {assisted: true, changeId: "c1"})` on a fresh start logs `SimulationStarted` with both fields beside the config keys, and from running logs `SimulationStopped {outcome, assisted, changeId}` (catches `extra` dropped on one branch).
- `restartRun(stores, extra)` after a start logs `SimulationEnded` and `SimulationRestarted`, each with the fields (catches the fields missing on the event `logSimulationEnded` writes).
- `restartRun(stores)` logs `SimulationRestarted` with `undefined` data, as today (catches `{}` sent where the event had no payload).

---

### Record the last run's setup

**Summary**: R11. `SimulationModel` records the last run's setup when a run starts fresh (not a resume), in `start()` itself, so the Start button, an assisted start and `window.sim.start()` all record it. The same capture gives the setup actions their before state.

**Files affected**:
- `src/models/run-setup.ts` (new): `IRunSetup`, `captureRunSetup`
- `src/models/simulation.ts`: `lastRunSetup`, recorded in `start()`
- `src/models/run-setup.test.ts` (new), `src/models/simulation.test.ts`

**Estimated diff size**: ~70 lines

```ts
// src/models/run-setup.ts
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
```

`src/models/simulation.ts`:

```ts
  // The setup of the last run started fresh (not a resume) in this page visit; undefined until one starts.
  // Restart and Clear All keep it.
  public lastRunSetup: IRunSetup | undefined = undefined;
```

In `start()`, inside the existing `if (!this.simulationStarted)` branch, before `this.simulationStarted = true`: `this.lastRunSetup = captureRunSetup(this);`. That branch is exactly a fresh start; a resume skips it.

Tests:
- A fresh `start()` records the setup; pause and resume leave the same object in `lastRunSetup` (`toBe`) (catches recording on resume). Restart, a wind change, then `start()` records the new wind (catches keeping the first run's setup, or recording in the button rather than the model).
- `restart()` and `reload()` leave `lastRunSetup` intact (catches a reset clearing the setup `useSetupFromRun` reads).

---

### Add the action schemas, zone geometry and setup diff

**Summary**: R4, R5, R12, R17, R22. The pieces the action definitions build on: the module's result types, a validator for the subset of JSON Schema the declarations use (one set of schema objects both declares and validates), the zone point, and the setup's field-level diff, its events and its apply. `window.test`'s zone helpers move onto the shared `zoneBounds`.

**Files affected**:
- `src/ai/actions/types.ts`, `schema.ts`, `zone-geometry.ts`, `setup.ts` (new)
- WM-72's run tracker (`src/run-state.ts`): exports `runPhase` for use without a host
- `src/models/stores.ts`: the helpers call `zoneBounds` from `zone-geometry.ts`; the local copy goes
- `src/ai/actions/schema.test.ts`, `zone-geometry.test.ts`, `setup.test.ts` (new)

**Estimated diff size**: ~365 lines

```ts
// src/ai/actions/types.ts
// LARA-235's aiActionResult and IAiActionCancellation shapes, declared here so the module runs without the
// interactive API: window.test and any later caller use it the same way the AI handler does.
export interface IActionChange {
  field: string;
  from?: unknown;
  to?: unknown;
}
export type ActionStatus = "applied" | "declined" | "refused" | "failed";
export interface IActionResult {
  status: ActionStatus;
  changes?: IActionChange[];
  reason?: string;
}
export interface IActionCancellation {
  readonly canceled: boolean;
  onCancel: (listener: () => void) => void;
}

export type RefusalReason =
  "readOnly" | "panelOpen" | "busy" | "locked" | "noSparksLeft" | "notRunning" | "cooldown" | "notReady" |
  "alreadyRunning" | "notStarted" | "notAvailable" | "noRun" | "invalidParameters";

// "prompt" shows the student the confirmation; "apply" and "decline" answer it without showing it.
export type ConfirmMode = "prompt" | "apply" | "decline";
export type ActionSource = "tutor" | "test";

export interface IRunOptions {
  source: ActionSource;
  confirm?: ConfirmMode;
  turnId?: string;
  cancellation?: IActionCancellation;
}
```

```ts
// src/ai/actions/schema.ts
// The subset of JSON Schema the declared actions use. Declaring and validating read the same objects.
export type ValueSchema =
  | { type: "integer" | "number"; minimum: number; maximum: number; description?: string }
  | { type: "string"; enum: string[]; description?: string }
  | { anyOf: ValueSchema[]; description?: string };

export interface IObjectSchema {
  type: "object";
  properties: Record<string, ValueSchema>;
  required?: string[];
  // At least one of these alternatives must be given.
  anyOf?: Array<{ required: string[] }>;
}

const declares = (schema: IObjectSchema, name: string) => Object.prototype.hasOwnProperty.call(schema.properties, name);

// The given parameters the schema declares; the rest are ignored, in validation and in the logs.
export const declaredParameters = (schema: IObjectSchema, parameters: unknown): Record<string, unknown> => {
  const declared: Record<string, unknown> = {};
  if (typeof parameters !== "object" || parameters === null || Array.isArray(parameters)) return declared;
  Object.entries(parameters).forEach(([name, value]) => {
    if (declares(schema, name) && value !== undefined) declared[name] = value;
  });
  return declared;
};

const matches = (schema: ValueSchema, value: unknown): boolean => {
  if ("anyOf" in schema) return schema.anyOf.some(alternative => matches(alternative, value));
  if (schema.type === "string") return typeof value === "string" && schema.enum.includes(value);
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  if (schema.type === "integer" && !Number.isInteger(value)) return false;
  return value >= schema.minimum && value <= schema.maximum;
};

// The declared parameters when they satisfy the schema, otherwise undefined.
export const validateParameters = (schema: IObjectSchema, parameters: unknown) => {
  if (typeof parameters !== "object" || parameters === null || Array.isArray(parameters)) return undefined;
  const declared = declaredParameters(schema, parameters);
  const given = (name: string) => name in declared;
  if (!Object.entries(declared).every(([name, value]) => matches(schema.properties[name], value))) return undefined;
  if (schema.required && !schema.required.every(given)) return undefined;
  if (schema.anyOf && !schema.anyOf.some(alternative => alternative.required.every(given))) return undefined;
  return declared;
};
```

The project's TypeScript `lib` predates ES2019 and its `target` is `es5` without `downlevelIteration` (`tsconfig.json`), so `Object.fromEntries` and `Array.prototype.flatMap` do not type-check, nor does spreading a `Map`; the module uses `forEach` and `Array.from` instead. `hasOwnProperty` rather than `in`: `"toString" in properties` is true through the prototype, and a tutor-supplied `toString` would otherwise reach `matches` with no schema.

```ts
// src/ai/actions/zone-geometry.ts
import type { SimulationModel } from "../../models/simulation";

type ZoneCells = Pick<SimulationModel, "cells" | "config">;

// A zone's bounding box in model feet, from the cells' zone indices, or null when no cell is in the zone.
export const zoneBounds = (simulation: ZoneCells, zoneIdx: number) => {
  // body moved verbatim from createTestHelpers in stores.ts
};

// Where an action puts a spark, line or drop in a zone: its box's center, or the zone's cell nearest that
// center when the center lies in another zone (a zone map need not give convex zones).
export const zonePoint = (simulation: ZoneCells & Pick<SimulationModel, "cellAt">, zoneIdx: number) => {
  const bounds = zoneBounds(simulation, zoneIdx);
  if (!bounds) return null;
  const { centerX, centerY } = bounds;
  if (simulation.cellAt(centerX, centerY)?.zoneIdx === zoneIdx) return { x: centerX, y: centerY };
  const cs = simulation.config.cellSize;
  let best = { x: centerX, y: centerY };
  let bestDistance = Infinity;
  for (const cell of simulation.cells) {
    if (cell.zoneIdx !== zoneIdx) continue;
    const distance = (cell.x * cs - centerX) ** 2 + (cell.y * cs - centerY) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { x: cell.x * cs, y: cell.y * cs };
    }
  }
  return best;
};
```

The run state in the actions' `run` changes (R12) comes from WM-72's run tracker, the single source of run state, which already names it in LARA-235's terms. WM-72 lands first and depends on nothing defined here; this step only reads the tracker. The actions need the state while no host is connected too (`window.test.actions` outside an iframe, R23), where the tracker is not started, so this step exports the tracker's own mapping from the simulation model's flags, `runPhase`, which is module-private on `master` and which its reaction keeps using:

```ts
// src/run-state.ts (WM-72's tracker): the mapping its reaction uses, exported
export const runPhase = (simulation: SimulationModel): RunPhase =>
  // ...WM-72's mapping, unchanged
```

There is no second run-state file; `getAiRunState()` is not used here, since outside an iframe the tracker never starts and it stays `idle`. `src/run-state.ts` and `setup.ts` import nothing that reaches `run-controls`, so the definitions can import the first and the context builder the second without the import cycle described under the singleton judgment call.

`stores.ts` keeps `zoneBounds` on `window.test` and the three helpers' bodies, each calling the shared `zoneBounds(simulation, zoneIdx)`; their plain-center placement is unchanged (R22). `zone-geometry.ts` imports `SimulationModel` as a type only, so `stores.ts` gains no runtime dependency.

```ts
// src/ai/actions/setup.ts
import type { SimulationModel } from "../../models/simulation";
import { Zone } from "../../models/zone";
import { captureRunSetup, IRunSetup } from "../../models/run-setup";
import { droughtLabels, terrainDisplayLabels, terrainLabels, vegetationDisplayLabels, vegetationLabels } from "../../types";
import { degToCompass } from "../../components/wind-dial";
import { log } from "../../log";
import type { IActionChange } from "./types";

type ZoneSetup = IRunSetup["zones"][number];

// MPH as the wind control shows it, rounded so a float product of windScaleFactor compares equal.
export const windMph = (simulation: SimulationModel, speed: number) =>
  Math.round(speed / simulation.config.windScaleFactor * 10) / 10;

const sameZone = (a: ZoneSetup | undefined, b: ZoneSetup | undefined) =>
  !!a && !!b && a.terrainType === b.terrainType && a.vegetation === b.vegetation && a.droughtLevel === b.droughtLevel;

// Every setting the target changes, in the student's words (R12).
export const setupChanges = (simulation: SimulationModel, before: IRunSetup, after: IRunSetup): IActionChange[] => {
  const changes: IActionChange[] = [];
  const add = (field: string, from: unknown, to: unknown) => {
    if (from !== to) changes.push({ field, from, to });
  };
  add("windSpeed", windMph(simulation, before.windSpeed), windMph(simulation, after.windSpeed));
  add("windDirection", before.windDirection, after.windDirection);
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

// The events the student's own controls log for the same change (R17): the wind control's, then the zone
// count step's, then the conditions step's for each zone that differs from what the count step left.
const logSetupEvents = (simulation: SimulationModel, before: IRunSetup, after: IRunSetup, extra: Record<string, unknown>) => {
  if (windMph(simulation, before.windSpeed) !== windMph(simulation, after.windSpeed)) {
    log("WindUpdated", { speed: windMph(simulation, after.windSpeed), ...extra });
  }
  if (before.windDirection !== after.windDirection) {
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
  simulation.setWindSpeed(target.windSpeed);
  simulation.setWindDirection(target.windDirection);
  const zonesChange = before.zones.length !== target.zones.length || target.zoneIndex !== simulation.zoneIndex ||
    before.zones.some((zone, i) => !sameZone(zone, target.zones[i]));
  if (zonesChange) simulation.updateZones(target.zones.map(z => new Zone(z)), target.zoneIndex);
  simulation.setSetupChanged(true);
  logSetupEvents(simulation, before, target, extra);
  await simulation.dataReadyPromise;
};
```

`captureRunSetup` (the run-setup step) is the setup both sides of the diff use, rather than the panel's `captureSimulationSnapshot`: that snapshot has no zone map, which a setup change keeps (R5) and `useSetupFromRun` restores (R11), and the panel's own diff stays as it is. `updateZones(zones, zoneIndex)` with the model's own map keeps it (R5; requirements Verification, "Zone map"), and `undefined` is the default split, as the panel's save gives. `updateZones` truncates the sparks beyond a smaller zone count itself, so `applySetup` leaves sparks alone and `setupChanges` reports the total that truncation leaves.

Tests:
- `validateParameters`: `{speed: 20}` passes; `20.5`, `31`, `"north"`, `{}` (none of the alternatives), `null` and an array fail; `{direction: "NNE", foo: 1}` passes as `{direction: "NNE"}`; `{toString: 3}` fails (catches `in` reading the prototype). `declaredParameters` keeps only declared names (catches logging a tutor's whole object).
- `zonePoint` on a map where zone 0 surrounds zone 1 (`[[0,0,0],[0,1,0],[0,0,0]]`): the box center lies in zone 1 and the point returned lies in zone 0 (checked: the center cell's zone was 1, the point's 0).
- `setupChanges` names wind in MPH, zones from 1 with display labels (`Hills`, `Forest with Suppression`), a zone that exists only after (`from` undefined), and `sparks` as a total.
- `applySetup` of a vegetation change logs one `ZoneUpdated {zone: 0, vegetation: "Forest With Suppression"}` with the data label, `dataReady` is true when it resolves, and `setupChanged` is true (catches display labels logged, or resolving before the cells are re-populated).
- `applySetup` of 3 zones to 2 logs `ZonesCountChanged` and no `ZoneUpdated` when the zones are the config defaults; back to 3 with a changed zone logs `ZonesCountChanged` then one `ZoneUpdated` (catches logging the count step's reset as student edits).
- A wind-only `applySetup` leaves `dataReady` true throughout (catches re-populating the cells for wind).

The jsdom suite cannot derive a heightmap from zones (`getElevationData` never resolves without an image decoder). Tests that set terrain mock `getElevationData` in `models/utils/data-loaders` to resolve `undefined`, which keeps `config.elevation` unset and terrain settable; every other test in this plan builds its model with `elevation: [[0]]`, `unburntIslands: [[0]]` and `riverData: null`, which loads without a mock (the throwaway dialog test did). The mock cannot live in a shared helper: `jest.mock` registers for the file it is written in.

---

### Define the actions

**Summary**: R3 to R7, R12, R14, R15, R17, R21. One definition per action: its declaration (narrowed by the config and the current setup, or none while the action is not offered), whether a later request can change it back, its parameter-free state rules, for a setting its current value, and a plan that reads the parameters against the current state and returns the changes and the effect. Each setting is its own action, named by its setting id and taking one `value`.

**Files affected**:
- `src/ai/actions/definitions.ts` (new)
- `src/ai/actions/definitions.test.ts` (new)

**Estimated diff size**: ~425 lines (about 260 of them the definitions)

```ts
// src/ai/actions/definitions.ts
import type { IStores } from "../../models/stores";
import { SPEEDS, SimulationModel } from "../../models/simulation";
import { Zone } from "../../models/zone";
import { DroughtLevel, droughtLabels, TerrainType, terrainDisplayLabels, Vegetation, vegetationDisplayLabels } from "../../types";
import { fireLineData } from "../../models/fire-line-placement";
import { changeSpeed, restartRun, startOrPause } from "../../models/run-controls";
import { captureRunSetup, IRunSetup } from "../../models/run-setup";
import { log } from "../../log";
import { IObjectSchema, ValueSchema } from "./schema";
import { applySetup, setupChanges, windMph } from "./setup";
import { zoneBounds, zonePoint } from "./zone-geometry";
import { runPhase } from "../../run-state";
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
  // A later request can change it back (R14); the confirmation says when it cannot (R15).
  undoable: boolean;
  // State rules that need no parameters (R6), after those every request meets.
  check: (stores: IStores) => RefusalReason | undefined;
  // A setting's current value, reported in the context under the action's name (R21); commands have none.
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

// The rules every request meets: refused while the student is part way through something (R6).
export const commonCheck = ({ ui }: IStores): RefusalReason | undefined => {
  if (ui.readOnly) return "readOnly";
  if (ui.showTerrainUI) return "panelOpen";
  if (ui.fireLinePlacementInProgress) return "busy";
  return undefined;
};

const setupCheck = ({ simulation }: IStores): RefusalReason | undefined => {
  if (simulation.runInProgress) return "busy";
  if (!simulation.setupEnabled) return "locked";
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

// A setup change applies a target setup.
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
    // The dial sets fractional degrees; the student reads whole ones.
    current: ({ simulation }) => Math.round(simulation.wind.direction) % 360,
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
      // The panel's zone count step makes the same reset, so a preset with no default for the zone cannot.
      if (!simulation.config.zones[n - 1]) return "notAvailable";
      const zones = simulation.config.zones.slice(0, n).map(options => new Zone(options));
      return setupPlan(simulation, { ...before, zones, zoneIndex: undefined });
    },
  },
  {
    name: "useSetupFromRun",
    label: "Use the last run's setup",
    description: "Restores the zones and the wind the last run started with. Sparks, fire lines and speed stay " +
      "as they are. Only before a run, or after Restart.",
    parameters: noParameters,
    declare: () => noParameters,
    undoable: true,
    check: setupCheck,
    plan: ({ simulation }) => {
      const setup = simulation.lastRunSetup;
      if (!setup) return "noRun";
      // A setup change that keeps the zone count keeps the current map (R5); the run's map comes back with its count.
      const keepMap = setup.zones.length === simulation.zonesCount;
      return setupPlan(simulation, { ...setup, zoneIndex: keepMap ? simulation.zoneIndex : setup.zoneIndex });
    },
  },
  {
    name: "placeSpark",
    label: "Place a spark",
    description: "Places a spark at the center of a zone. One spark per zone in all. Only before a run, or after " +
      "Restart. It cannot be undone; the student's Clear All removes every spark.",
    parameters: zoneOnly(),
    declare: ({ simulation }) => zoneOnly(simulation.zonesCount),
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
    declare: ({ simulation }) => simulation.config.fireLineAvailable ? zoneOnly(simulation.zonesCount) : null,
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
    declare: ({ simulation }) => simulation.config.helitackAvailable ? zoneOnly(simulation.zonesCount) : null,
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
    description: "Ends the run and returns to the setup before it, keeping zones, wind and sparks. It cannot be undone.",
    parameters: noParameters,
    declare: () => noParameters,
    undoable: false,
    check: ({ simulation }) => simulation.simulationStarted ? undefined : "notStarted",
    plan: stores => ({
      changes: [{ field: "run", from: runPhase(stores.simulation), to: "idle" }],
      apply: fields => restartRun(stores, fields),
    }),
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
```

Notes:
- The full `parameters` schema validates (R4); `declare` only narrows what is announced. A value the author turned off therefore reaches the plan and is refused `notAvailable` (R6), and a vegetation the zone's terrain does not allow `invalidParameters`, which tells a `window.test` caller, or a request that arrived before the list changed, more than the host's `undeclared` would.
- `declare` reads observable state only (`zonesCount`, each zone's `terrainType`, the config), so the declaring step's reaction re-sends the list exactly when it changes (R3).
- Zone actions are defined for three zones and declared only for the zones the model has; their names are fixed, so a request is matched by name whatever the list holds now.
- `zone-count` asks for the default split (`zoneIndex: undefined`), as the panel's zone count step leaves it, so changing the count back does not bring back a preset's own map (R14).
- `undoable` is true for the setting actions and `useSetupFromRun`, which later requests change back with the `from` values of the result (R14), and false for the rest (R15).

Tests (each names what it catches):
- Declarations: the default config leaves the zone count to the student and starts with three zones, so the test applies `zone-count` 2 first; then it declares `wind-speed`, `wind-direction`, `zone-count`, `zone1-*` and `zone2-*` (terrain, vegetation and drought), `speed` and the six commands: 10 setting actions. After `zone-count` 3 is applied, `zone3-vegetation` and `zone3-drought` are declared and no `zoneN-terrain` is (catches a list that does not follow the zone count). `elevation` set, `zonesCount: 2` and every author flag off leaves no `zone-count`, no terrain, no `Forest with Suppression`, no `Severe Drought`, `placeSpark`'s `zone` capped at 2, and no `placeFireLine` or `dropHelitack`. With `droughtIndexLocked`, no `zoneN-drought` is declared.
- `zone1-vegetation`'s declared values on a Plains zone are `Grass`, `Shrub`, `Forest`; after `zone1-terrain` `Mountains` they are `Shrub`, `Forest`, `Forest with Suppression` with the author flag on (catches values that do not follow the terrain, R3).
- `zone1-terrain {value: "Mountains"}` on a Plains grass zone: changes `zone1.terrain` Plains to Mountains and `zone1.vegetation` Grass to Shrub; one `ZoneUpdated {zone: 0, terrain: "Mountains", vegetation: "Shrub", assisted, changeId}`; a preset map `[[1, 0]]` is still the model's map and cell 0 is still zone 1.
- `zone1-vegetation {value: "Grass"}` on Mountains and `zone3-drought` with two zones: `invalidParameters`; `zone1-terrain` with three zones: `notAvailable`; `zone2-vegetation {value: "Forest with Suppression"}` with the flag off: `notAvailable`.
- `zone-count {value: 3}` from 2 lists `zoneCount` and every reset zone field; 3 to 2 with three sparks lists `sparks` 3 to 2.
- `current`: `wind-speed` is 20 for a model speed of 4 with `windScaleFactor` 0.2, and `wind-direction` 90 for a dial-set 89.7° (catches model units or fractional degrees in the context); the zone settings and `speed` give display labels.
- `placeSpark {zone: 1}` on the surrounding-zone map lands in zone 0.
- `placeFireLine {zone: 2}` while running: changes `run` running to paused and `zone2.fireLine` placed; the model is paused; the markers are 15,000 ft apart (the default `maxFireLineLength`) and centered on `zonePoint`'s point for the zone (on the default three-zone config, 52,750 to 67,750 ft); a second request is `cooldown`.
- `dropHelitack` logs `Helitack` with the fields, so `translate()` applies its modifier (catches an assisted drop Hazbot cannot see).
- `start` without a spark: `notReady`; `restart` before a start: `notStarted`; `speed` to the current speed: no changes.
- `useSetupFromRun` before any run: `noRun`; after a run, Restart and an applied `wind-speed`, it lists `windSpeed` back to the run's value (catches restoring the current setup rather than the recorded one).
- `useSetupFromRun` on a preset map `[[1, 0]]` with the zone count left open: after a run, the panel's save (which resets the map to the default split) and a vegetation change, it lists only the vegetation and leaves the default split; after a run with three zones and `zone-count` 2, it restores the run's count with its map (catches moving zone boundaries without listing a change, R5, R11).

---

### Run requests one at a time, with confirmation

**Summary**: R1, R3, R6 to R10, R13, R18, R21's setting values. `SettingActions` validates and checks each request on arrival, then runs it in one queue: checks it again as its turn comes, plans it, answers a no-change request at once, asks for confirmation, checks again on Apply, applies, and logs `AssistedChange` last, with the `from` values of an applied change that can be changed back as top-level scalars (R18). It also gives the declarations the current setup offers and each declared setting's current value. One instance per page, created by `createStores` and read through `getSettingActions()`.

**Files affected**:
- `src/ai/actions/setting-actions.ts` (new)
- `src/ai/actions/instance.ts` (new): `setSettingActions`, `getSettingActions`
- `src/ai/actions/change-text.ts` (new): the `from` fields of the summary event
- `src/ai/actions/setting-actions.test.ts`, `change-text.test.ts` (new)

**Estimated diff size**: ~395 lines

```ts
// src/ai/actions/change-text.ts
import { degToCompass } from "../../components/wind-dial";
import type { IActionChange } from "./types";

// The dial sets fractional degrees; the student reads whole ones.
export const compassText = (degrees: number) => {
  const deg = Math.round(degrees);
  return `from ${degToCompass(deg)} (${deg}°)`;
};

const ZONE_SETTING = /^zone(\d)\.(terrain|vegetation|drought)$/;
const REVERSIBLE = /^(zone\d\.(terrain|vegetation|drought)|zoneCount|windSpeed|windDirection|speed)$/;

interface IGroupedValues {
  zoneCount?: unknown;
  zones: Map<string, string[]>;
  wind?: string;
  speed?: unknown;
}

// One side of the changes a later request can set back, grouped by zone. Terrain, vegetation and drought labels
// never share a word, so a zone's values need no field names.
const grouped = (changes: IActionChange[], side: "from" | "to"): IGroupedValues => {
  const result: IGroupedValues = { zones: new Map() };
  let mph: unknown, degrees: number | undefined;
  for (const c of changes) {
    const value = c[side];
    // A zone that exists only after a zone count change has no earlier value to set back.
    if (value === undefined) continue;
    const zone = ZONE_SETTING.exec(c.field);
    if (zone) result.zones.set(zone[1], [...(result.zones.get(zone[1]) ?? []), String(value)]);
    else if (c.field === "zoneCount") result.zoneCount = value;
    else if (c.field === "windSpeed") mph = value;
    else if (c.field === "windDirection") degrees = value as number;
    else if (c.field === "speed") result.speed = value;
  }
  const wind = [mph !== undefined && `${mph} MPH`, degrees !== undefined && compassText(degrees)].filter(Boolean);
  if (wind.length > 0) result.wind = wind.join(" ");
  return result;
};

// The values a later request sets back to reverse an applied change (R14), one top-level scalar per zone, wind,
// speed and zone count, because a forwarded log keeps its data's own scalars before nested values (REPORT-216).
// The longest, a zone's three labels, is 50 characters.
export const fromFields = (changes: IActionChange[]) => {
  const { zoneCount, zones, wind, speed } = grouped(changes.filter(c => REVERSIBLE.test(c.field)), "from");
  const fields: Record<string, unknown> = {};
  if (zoneCount !== undefined) fields.zoneCountFrom = zoneCount;
  zones.forEach((values, n) => { fields[`zone${n}From`] = values.join(", "); });
  if (wind) fields.windFrom = wind;
  if (speed !== undefined) fields.speedFrom = speed;
  return fields;
};
```

```ts
// src/ai/actions/setting-actions.ts
import { action, makeObservable, observable, reaction } from "mobx";
import type { IStores } from "../../models/stores";
import { Interaction } from "../../models/ui";
import { cancelFireLinePlacement } from "../../models/fire-line-placement";
import { log } from "../../log";
import { declaredParameters, IObjectSchema, validateParameters } from "./schema";
import { actionDefinitions, commonCheck, IActionDefinition, noParameters } from "./definitions";
import { fromFields } from "./change-text";
import type { IActionChange, IActionResult, IRunOptions, RefusalReason } from "./types";

// LARA-235's IAiActionDeclaration, with this module's schema type for its parameters.
export interface IActionDeclaration {
  name: string;
  label: string;
  description: string;
  parameters: IObjectSchema;
}

export interface IConfirmation {
  changeId: string;
  action: string;
  changes: IActionChange[];
  undoable: boolean;
}

type Answer = "apply" | "decline" | "canceled" | { refused: RefusalReason };

// Runs Wildfire's setting actions for any caller: the tutor's requests, window.test.actions and any later
// caller. One request is handled at a time, in arrival order.
export class SettingActions {
  @observable.ref public confirmation: IConfirmation | null = null;
  private answer: ((answer: Answer) => void) | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private count = 0;
  private outcomeListeners: Array<() => void> = [];

  constructor(private stores: IStores) {
    makeObservable(this);
  }

  // What the config and the current setup offer now (R3); it reads only observable state, so a reaction can follow it.
  public declarations(): IActionDeclaration[] {
    const declared: IActionDeclaration[] = [];
    actionDefinitions.forEach(({ name, label, description, declare }) => {
      const parameters = declare(this.stores);
      if (parameters) declared.push({ name, label, description, parameters });
    });
    return declared;
  }

  // Each declared setting's current value under its action's name, for the context (R21).
  public settingValues(): Record<string, string | number> {
    const values: Record<string, string | number> = {};
    actionDefinitions.forEach(({ name, declare, current }) => {
      if (current && declare(this.stores)) values[name] = current(this.stores);
    });
    return values;
  }

  public onOutcome(listener: () => void) {
    this.outcomeListeners.push(listener);
  }

  // The student's answer to the open confirmation.
  public respond(answer: "apply" | "decline") {
    this.answer?.(answer);
  }

  public run(name: string, parameters: unknown, options: IRunOptions): Promise<IActionResult> {
    const changeId = `${Date.now().toString(36)}-${++this.count}`;
    const definition = this.definition(name);
    const finish = (result: IActionResult, status: string = result.status, changes = result.changes ?? []) => {
      const reversible = status === "applied" && !!definition?.undoable;
      log("AssistedChange", {
        changeId, action: name, parameters: declaredParameters(definition?.parameters ?? noParameters, parameters),
        source: options.source, ...(options.turnId ? { turnId: options.turnId } : {}), status,
        ...(result.reason ? { reason: result.reason } : {}),
        changes, ...(reversible ? fromFields(changes) : {}),
      });
      this.outcomeListeners.forEach(listener => listener());
      return result;
    };
    const refused = (reason: RefusalReason) => finish({ status: "refused", reason });
    const valid = definition && validateParameters(definition.parameters, parameters ?? {});
    if (!definition || !valid) return Promise.resolve(refused("invalidParameters"));
    const early = this.stateRefusal(name);
    if (early) return Promise.resolve(refused(early));
    const turn = this.queue.then(async (): Promise<IActionResult> => {
      try {
        if (options.cancellation?.canceled) return finish({ status: "declined" }, "canceled");
        const now = this.stateRefusal(name);
        if (now) return refused(now);
        const planned = definition.plan(this.stores, valid);
        if (typeof planned === "string") return refused(planned);
        if (planned.changes.length === 0) return finish({ status: "applied", changes: [] });
        const answer = await this.confirm(changeId, definition, planned.changes, options);
        // The summary keeps what the student was shown, applied or not.
        if (answer === "canceled") return finish({ status: "declined" }, "canceled", planned.changes);
        if (answer === "decline") return finish({ status: "declined" }, "declined", planned.changes);
        if (typeof answer === "object") {
          return finish({ status: "refused", reason: answer.refused }, "refused", planned.changes);
        }
        const last = this.stateRefusal(name);
        if (last) return refused(last);
        const plan = definition.plan(this.stores, valid);
        if (typeof plan === "string") return refused(plan);
        const fields = { assisted: true, changeId };
        this.disarmTools(name, fields);
        await plan.apply(fields);
        return finish({ status: "applied", changes: plan.changes });
      } catch (e) {
        return finish({ status: "failed", reason: e instanceof Error ? e.message : String(e) });
      }
    });
    this.queue = turn;
    return turn;
  }

  private definition(name: string): IActionDefinition | undefined {
    return actionDefinitions.find(d => d.name === name);
  }

  // The rules that need no parameters: the common ones, then the action's.
  private stateRefusal(name: string): RefusalReason | undefined {
    return commonCheck(this.stores) ?? this.definition(name)?.check(this.stores);
  }

  // As the Setup and Start buttons do; a fire line already part placed has refused the request (busy). An armed
  // Fire Line tool goes through cancelFireLinePlacement, which logs FireLineCanceled as the buttons' own cancel does.
  private disarmTools(name: string, fields: Record<string, unknown>) {
    const { simulation, ui } = this.stores;
    if (ui.interaction === Interaction.DrawFireLine) {
      const reason = name === "start" ? "start" : name === "restart" ? "restart" : "toolSwitch";
      cancelFireLinePlacement(simulation, ui, reason, fields);
    } else if (ui.interaction === Interaction.PlaceSpark || ui.interaction === Interaction.Helitack) {
      ui.interaction = null;
    }
  }

  private confirm(changeId: string, definition: IActionDefinition, changes: IActionChange[],
    options: IRunOptions): Promise<Answer> {
    const mode = options.confirm ?? "prompt";
    if (mode !== "prompt") return Promise.resolve(mode);
    const { name, undoable } = definition;
    return new Promise<Answer>(resolve => {
      let settled = false;
      const close = action((answer: Answer) => {
        if (settled) return;
        settled = true;
        this.answer = null;
        dispose();
        this.confirmation = null;
        resolve(answer);
      });
      // The confirmation never outlives its conditions (R10).
      const dispose = reaction(() => this.stateRefusal(name), reason => { if (reason) close({ refused: reason }); });
      this.answer = close;
      options.cancellation?.onCancel(() => close("canceled"));
      action(() => { this.confirmation = { changeId, action: name, changes, undoable }; })();
    });
  }
}
```

```ts
// src/ai/actions/instance.ts
import type { SettingActions } from "./setting-actions";

// The page's one SettingActions, created by createStores. A module rather than an IStores member: the
// actions reach interactive-state through run-controls, so interactive-state importing them would cycle.
let instance: SettingActions | undefined;

// Tests that stand in for the instance pass undefined to clear it.
export const setSettingActions = (actions: SettingActions | undefined) => {
  instance = actions;
};

export const getSettingActions = () => instance;
```

Notes:
- `close` keeps its own `settled` flag rather than testing `this.answer`: a host cancel for an already-closed confirmation, arriving while the next one is open, would otherwise see the next one's handler, clear its dialog and resolve nothing.
- A canceled request returns `{status: "declined"}` to its caller; LARA-235's client discards a canceled handler's result, so only `AssistedChange` (`status: "canceled"`) records it.
- `changeId` is the time in base 36 plus a per-page counter: unique within a visit and unlikely to repeat across reloads in one session's log.

Tests (each names what it catches; the ones marked "checked" were assembled in the throwaway and passed):
- `wind-direction {value: 90}` with `confirm: "apply"`: one `WindUpdated` `{angle: 90, direction: "E"}` with `assisted: true` and the `changeId`, then `AssistedChange` last with `parameters` `{value: 90}`, `source: "test"` and `windFrom` holding the direction before (catches the summary logged before the changes).
- An applied `useSetupFromRun` that changes all three zones and the wind: `AssistedChange` carries `zone1From`, `zone2From` and `zone3From` (each the zone's earlier labels, for example `"Mountains, Forest with Suppression, Severe Drought"`) and `windFrom`; one that changes the zone count from 3 to 2, both remaining zones and the wind carries `zoneCountFrom: 3`, `zone1From`, `zone2From` and `windFrom`. Either way its top-level scalar fields (strings, numbers, booleans and `null`), which a forwarded log's flattening keeps before its nested values (REPORT-216), are at most 9, and every string is at most 64 characters (catches `from` values a reversing request needs that ForeverLearning would never receive, R14, R18). A declined request and an applied `placeSpark` carry no `*From` field (catches offering a reversal of a change that did not apply or cannot be undone).
- `change-text.ts`: `fromFields` for `zone2-vegetation` gives `{zone2From: "Grass"}`; for `speed`, `{speedFrom: "1x"}`; for a fractional dial direction, `windFrom` names whole degrees; for a zone count change from 2 to 3 it has `zoneCountFrom: 2` and no `zone3From` (catches `"undefined, undefined, undefined"` for a zone that did not exist before).
- The same direction again with the default `prompt`: `applied` with `[]`, `confirmation` stays null, one `AssistedChange` (checked; catches asking the student to confirm nothing).
- Two prompted requests: the second's confirmation opens only after the first is answered; the first declined logs `declined` with the changes it showed and the `turnId` (checked).
- `ui.showTerrainUI = true` while the second is open: it closes and resolves `refused`, `panelOpen` (checked; R10).
- A cancellation tripped while open: `confirmation` null, `AssistedChange` `canceled` (checked).
- A cancellation tripped while queued behind an open confirmation: when its turn comes it is `canceled` without ever opening (catches a withdrawn request shown to the student).
- A request with the setup panel open is refused on arrival without queueing behind an open confirmation (checked: `panelOpen` at once).
- With the Fire Line tool armed on a paused run, an applied `start` logs `FireLineCanceled {reason: "start", assisted: true, changeId}` before `SimulationStarted`, and an applied `speed` logs it with `toolSwitch` (catches disarming by clearing `ui.interaction`, which makes the run control's own cancel log nothing, and a cancel logged as the student's own, R17).
- A definition that throws in `apply` resolves `failed` with the message and logs `AssistedChange` `failed` (catches an exception escaping `run`).
- An unknown action name: `invalidParameters`, and `AssistedChange.parameters` is `{}` (catches logging a tutor's object for a name the module does not know).

---

### Show the confirmation, and expose window.test.actions

**Summary**: R8, R15, R23. The confirmation renders `confirmation` in the top bar's `Dialog`. `createStores` creates the instance; `window.test.actions` runs it with `source: "test"`.

**Files affected**:
- `src/ai/actions/describe-change.ts` (new): one line per change in the student's words
- `src/components/assist/assist-confirmation.tsx`, `assist.scss` (new)
- `src/components/top-bar/dialog.tsx`: `children?: React.ReactNode`
- `src/components/app.tsx`: mounts the confirmation
- `src/models/stores.ts`: creates and registers the instance; `window.test.actions`
- `src/ai/actions/describe-change.test.ts`, `src/components/assist/assist-confirmation.test.tsx` (new)

**Estimated diff size**: ~210 lines

```ts
// src/ai/actions/describe-change.ts
import { degToCompass } from "../../components/wind-dial";
import type { IActionChange } from "./types";

const RUN_LINES: Record<string, string> = {
  "idle>running": "Start the model", "paused>running": "Resume the model", "running>paused": "Pause the model",
};

// One line of the confirmation, in the student's words (R8).
export const describeChange = ({ field, from, to }: IActionChange): string => {
  const zone = /^zone(\d)\.(\w+)$/.exec(field);
  if (zone) {
    const [, n, setting] = zone;
    if (setting === "fireLine") return `Zone ${n}: place a fire line`;
    if (setting === "helitack") return `Zone ${n}: drop a helitack`;
    return `Zone ${n} ${setting}: ${from ?? "none"} → ${to}`;
  }
  switch (field) {
    case "windSpeed": return `Wind speed: ${from} → ${to} MPH`;
    case "windDirection": {
      // The dial sets fractional degrees; the student reads whole ones.
      const [a, b] = [Math.round(from as number), Math.round(to as number)];
      return `Wind direction: from ${degToCompass(a)} (${a}°) → from ${degToCompass(b)} (${b}°)`;
    }
    case "zoneCount": return `Zones: ${from} → ${to}`;
    case "sparks": return `Sparks: ${from} → ${to}`;
    case "speed": return `Speed: ${from} → ${to}`;
    case "run": return to === "idle" ? "Restart the model" : RUN_LINES[`${from}>${to}`] ?? `Model: ${from} → ${to}`;
    default: return `${field}: ${from} → ${to}`;
  }
};
```

```tsx
// src/components/assist/assist-confirmation.tsx
import React, { useRef } from "react";
import { observer } from "mobx-react";
import Button from "@mui/material/Button";
import { Dialog } from "../top-bar/dialog";
import type { IConfirmation, SettingActions } from "../../ai/actions/setting-actions";
import { describeChange } from "../../ai/actions/describe-change";
import css from "./assist.scss";

export const ASSIST_CONFIRMATION_TITLE = "Your tutor suggests a change";

// The student's confirmation of one requested change (R8). Close, Escape and a click outside decline it.
export const AssistConfirmation = observer(function AssistConfirmation({ actions }: { actions: SettingActions }) {
  const { confirmation } = actions;
  // MUI keeps the dialog mounted through its exit transition; showing the last confirmation keeps it from
  // emptying while it fades.
  const shown = useRef<IConfirmation | null>(null);
  if (confirmation) shown.current = confirmation;
  const decline = () => actions.respond("decline");
  return (
    <Dialog open={!!confirmation} onClose={decline} title={ASSIST_CONFIRMATION_TITLE}>
      <ul className={css.changes} data-testid="assist-changes">
        {shown.current?.changes.map(change => <li key={change.field}>{describeChange(change)}</li>)}
      </ul>
      {shown.current && !shown.current.undoable && <p>This change cannot be undone.</p>}
      <div className={css.buttons}>
        <Button variant="contained" onClick={() => actions.respond("apply")} data-testid="assist-apply">Apply</Button>
        <Button onClick={decline} data-testid="assist-decline">Not now</Button>
      </div>
    </Dialog>
  );
});
```

`Dialog`'s `children` type widens from `JSX.Element | JSX.Element[]` to `React.ReactNode`: a conditional child is `false` when absent, which the old type rejects, and wrapping it in a fragment instead fails `react/jsx-no-useless-fragment`. The About and Share dialogs are unaffected.

`assist.scss`: the changes list without bullets and a small gap, and the buttons right-aligned. No new colors: `common.scss` variables only.

`app.tsx` renders `<AssistConfirmation actions={actions} />` beside the existing `TopBar`, with `const actions = getSettingActions();`, and skips it when that is undefined (component tests that build their own stores).

`stores.ts`:

```ts
export const createStores = (): IStores => {
  // the existing comment block, window globals and UIModel seeding, unchanged
  const stores: IStores = { simulation, ui, chartStore: new ChartStore() };
  const actions = new SettingActions(stores);
  setSettingActions(actions);
  (window as any).test = createTestHelpers(simulation, ui, actions);
  return stores;
};
```

`createTestHelpers` gains:

```ts
    // Runs a setting action as the tutor's requests do, with the same checks, dialog and logs (source "test").
    actions: {
      run: (name: string, parameters: unknown = {}, { confirm = "prompt" }: { confirm?: ConfirmMode } = {}) =>
        actions.run(name, parameters, { source: "test", confirm }),
      list: () => actions.declarations(),
    },
```

Tests:
- `describeChange` for each field kind, including `windDirection` 0 to 90 as "Wind direction: from N (0°) → from E (90°)", a dial-set 133.66 to 90 as "from SE (134°)" (catches fractional degrees shown to the student), and `run` idle to running as "Start the model" (catches a raw field name shown to the student).
- Confirmation, with real stores: a prompted `wind-speed {value: 20}` shows "Wind speed: 0 → 20 MPH" and no "cannot be undone"; Apply resolves `applied` and the wind is 4 (20 × 0.2); a prompted `start` shows "Start the model" and "This change cannot be undone.", and so does a prompted `placeSpark` (catches a spark offered as undoable, R15); Escape resolves `declined`; the Close button resolves `declined`; `ui.readOnly = true` while open resolves `refused`, `readOnly` (all checked in the throwaway, Escape through `userEvent.keyboard`).
- After Apply the list still shows the applied lines while `open` is false (catches the dialog emptying during its exit transition).
- `window.test.actions.list()` equals `actions.declarations()`, and `run("placeSpark", {zone: 1}, {confirm: "apply"})` logs `AssistedChange` with `source: "test"` (catches the helper using the tutor's source).

---

### Declare the actions to the host and answer context

**Summary**: R3, R20, R21. In runtime mode with `hostFeatures.aiConversation`, the single features object carries `aiConversation: true` whatever `hazbotMode` is; Wildfire sends `aiActions` and sends them again whenever the list changes, registers one action handler, and pushes the context after each outcome. The context comes from WM-72's single Wildfire context builder, `buildWildfireAiContext(stores, run = getAiRunState())` (`src/ai-context.ts`), which returns `{context, run}` and which this step extends with each declared setting's value and `simulation.state` in `context`, so `getAiContext` answers, Hazbot's turn context and WM-72's run-change pushes all carry it.

**Files affected**:
- `src/ai/simulation-ai-context.ts` (new): `simulationState`
- `src/ai-context.ts` (WM-72's builder): adds the setting values and `simulation.state`
- `src/ai/connect-ai.ts` (new): `connectAiConversation`
- `src/interactive-state.ts`: the `aiConversation` condition, `connectAiConversation`
- `src/ai/simulation-ai-context.test.ts`, `src/ai/connect-ai.test.ts` (new); `src/ai-context.test.ts`; `src/interactive-state.test.tsx`; `src/components/use-hazbot-chat.test.tsx` (the turn's expected context gains the setting values and `simulation.state`)

**Estimated diff size**: ~230 lines

```ts
// src/ai/simulation-ai-context.ts
import type { IStores } from "../models/stores";

// What the tutor needs beside the setting values (R21): whether the setup panel is open, which refuses every setup
// change, and each zone's sparks. At most 36 characters, within ForeverLearning's 64.
export const simulationState = ({ simulation, ui }: IStores) => {
  const sparks = simulation.zones.map((_, idx) =>
    simulation.sparks.filter(s => simulation.cellAt(s.x, s.y)?.zoneIdx === idx).length);
  return `Setup panel ${ui.showTerrainUI ? "open" : "closed"}. Sparks: ${sparks.join(", ")}`;
};
```

WM-72's builder (`src/ai-context.ts`) keeps its body and signature and gains the setting values at the top of `context` and one nested value, `simulation.state`. The settings come first and Hazbot's part after them, but the order of keys does not decide what ForeverLearning keeps: its flattening ranks by depth, so the settings (depth 1) come before `hazbot.*` and `simulation.state` (depth 2), which are kept alphabetically as room allows. Hazbot's part stays as WM-72 builds it: its `values` spread to the top, so `hazbot.ruleSetId` and `hazbot.categoryId` stay at depth 2, and its feedback items under `AI_FEEDBACK_ITEMS_KEY`, which REPORT-216 turns into feedback items rather than snapshot values. Spreading `hazbotAiContextPart(...)` itself would put `values` and `feedbackItems` in the context as keys and break both. WM-72's `run` is unchanged:

```ts
import { getSettingActions } from "./ai/actions/instance";
import { simulationState } from "./ai/simulation-ai-context";

export const buildWildfireAiContext = (stores: IStores, run: IAiRunState = getAiRunState()): IWildfireAiContext => {
  const hazbot = hazbotAiContextPart(readHazbotView(getAnalysisEngine(), stores.ui.hazbotFeedbackLevels));
  const actions = getSettingActions();
  return {
    context: {
      ...(actions ? actions.settingValues() : {}),
      ...hazbot.values,
      [AI_FEEDBACK_ITEMS_KEY]: hazbot.feedbackItems,
      ...(actions ? { simulation: { state: simulationState(stores) } } : {}),
    },
    run,
  };
};
```

```ts
// src/ai/connect-ai.ts
import { comparer, reaction } from "mobx";
import { setAiActionHandler, setAiActions, setAiContext } from "@concord-consortium/lara-interactive-api";
import type { IStores } from "../models/stores";
import type { SettingActions } from "./actions/setting-actions";
import { buildWildfireAiContext } from "../ai-context";

// Offers the setting actions to the host's AI conversation and answers its requests through the module. The host
// replaces its list on each `aiActions` message, so the list is sent again whenever the setup changes what is
// offered (R3), and only then.
export const connectAiConversation = (stores: IStores, actions: SettingActions) => {
  reaction(() => actions.declarations(), declarations => setAiActions(declarations),
    { fireImmediately: true, equals: comparer.structural });
  setAiActionHandler(({ name, parameters, turnId }, cancellation) =>
    actions.run(name, parameters, { source: "tutor", turnId, cancellation }));
  actions.onOutcome(() => setAiContext(buildWildfireAiContext(stores).context));
};
```

The outcome push carries no `run`: the host keeps the latest one WM-72's tracker reported (LARA-235 R35), and an assisted start or restart reaches the tracker through the model's flags as the buttons' do, so `pushWildfireAiContext` (which always sends `run`) is not used here.

`interactive-state.ts`, where `supportedFeatures` builds the one features message in runtime and report mode alike (`declareFeatures` calls it from both branches) and already carries WM-73's `guidance`:

```ts
const supportedFeatures = (ui: UIModel, { mode, hostFeatures }: InitMessage): ISupportedFeatures => {
  const hazbot = mode === "runtime" && hazbotAvailable(getAnalysisEngine(), ui.readOnly);
  const aiConversation = mode === "runtime" && !!hostFeatures?.aiConversation;
  return {
    ...(hazbot ? { questionGating: true } : {}),
    ...(aiConversation ? { aiConversation: true } : {}),
    ...(hostFeatures?.guidance ? { guidance: true } : {}),
  };
};

  // in initInteractiveState's runtime branch
    if (features.aiConversation) {
      setAiContextHandler(() => buildWildfireAiContext(stores).context);
      const actions = getSettingActions();
      if (actions) connectAiConversation(stores, actions);
    }
    return;
```

WM-72's `hazbot && hazbotChatMode()` terms leave the `aiConversation` condition (R20 widens it), so its `setAiContextHandler` registration follows the widened condition unchanged. The runtime-only rule that `hazbot` used to carry into `aiConversation` is kept as its own `mode === "runtime"` term: `supportedFeatures` also runs in report mode, so without it a report in a host offering `aiConversation` would declare it. The comment above `supportedFeatures` loses its last clause ("the tutor is asked for context only in Hazbot's chat mode"), which no longer holds. `interactive-state.ts` drops its `hazbotChatMode` import; `hazbot-button.tsx` keeps using it to decide whether a Hazbot press opens the chat bubble or the rules. `use-hazbot-chat.ts` already takes its turn context from the builder and does not change.

`setAiActions` takes LARA-235's `IAiActionDeclaration[]`, whose `parameters` is `JsonObject` (`Record<string, any>`); `IActionDeclaration[]` with `parameters: IObjectSchema` assigned to that shape in the throwaway without a cast. The handler's `IActionResult` and the client's `AiActionResult` are structurally the same, and `IActionCancellation` is the client's `IAiActionCancellation` field for field.

Tests:
- WM-72's three "Hazbot chat mode's AI declaration" cases and WM-73's "keeps chat mode's flag and context handler beside guidance" assert the chat-mode condition R20 removes, and are rewritten to the cases below.
- Runtime with `hostFeatures.aiConversation`, rules mode, Hazbot available: `setSupportedFeatures` once with `{questionGating: true, aiConversation: true}` (catches WM-72's chat-mode condition left in place); with no rule set, `{aiConversation: true}` (catches the Hazbot condition left in place), `setAiActions` once with `declarations()`, `setAiActionHandler` and `setAiContextHandler` once each.
- After `initInteractive` on the default config with `zone-count` 2 applied, an applied `zone-count` 3 sends `setAiActions` again with `zone3-vegetation` and no `zoneN-terrain`; a `wind-speed` change and a spark placed send nothing (catches a list that does not follow the setup, and one re-sent on every change); the student's panel changing zone 1 to Mountains sends it once, with `zone1-vegetation` offering no `Grass` (catches following only assisted changes).
- Runtime without the host flag: no `aiConversation`, no `setAiActions` (catches declaring to a host that cannot answer).
- Report mode with the host flag: no `aiConversation` in `setSupportedFeatures` and no handler (catches dropping the `mode === "runtime"` term, which would offer changes on a read-only page).
- The registered handler, called with `{name: "speed", parameters: {value: "2x"}, turnId: "t1"}` and a cancellation, calls `actions.run` with `source: "tutor"`, the `turnId` and that cancellation.
- An outcome calls `setAiContext` with `buildWildfireAiContext(stores).context` and no `run` (catches the tutor reasoning over stale context).
- `buildWildfireAiContext`, in rules mode and in chat mode, carries the setting values and `simulation.state` (catches a run-change push or Hazbot's turn context dropping them, R21); WM-72's run-change push after an assisted start carries them and `run` `running`.
- Setting values: on `plainsTwoZone` with a model wind of 4 (`windScaleFactor` 0.2) from a dial-set 89.7°, `wind-speed` is 20 and `wind-direction` 90 (catches model units or fractional degrees), `zone2-vegetation` is a display label such as `"Forest"` (catches enum or data labels), and there is no `zone-count`, `zone3-*` or `run` key (catches values for settings that are not declared, and a second run state beside LARA-235's). `simulation.state` is `"Setup panel closed. Sparks: 1, 0"` with one spark in zone 1, and says `open` while `ui.showTerrainUI` is true.
- The flattened count, with a test copy of REPORT-216's F1 to F4 leaf walk (which skips the top-level `aiFeedbackItems`) over `buildWildfireAiContext(stores).context`, `readHazbotView` mocked to rule set `"23"`, category 4 and two feedback strings: `context.hazbot` is `{ruleSetId: "23", categoryId: 4}` and `context.aiFeedbackItems` the two strings (catches Hazbot's part spread whole). With the zone count fixed at 3 there are 9 settings, Hazbot's 2 and `simulation.state`: 12 kept, none dropped. With the zone count left open and two zones (the default config after `zone-count` 2), 10 settings and Hazbot's 2 are kept and `simulation.state` is dropped; after `zone-count` 3, still 10 settings (terrain goes, zone 3 comes) and Hazbot's 2 kept (catches a declaration that pushes Hazbot's values past ForeverLearning's cut, R3, R21). Every string is at most 64 characters.
- `start` from a fresh model lists `run` from `idle` to `running`, and `restart` after a pause from `paused` to `idle`, with no host connected (catches a `from` read from a tracker that was never started, or a run name outside LARA-235's).

---

### Hold a guidance step while the confirmation is open

**Summary**: R16. WM-73's `GuidanceController` (`src/guidance/guidance-controller.ts`; behavior in `docs/guidance.md`, "Statuses") holds a step that arrives over Hazbot's chat bubble, reports it `waiting`, and releases it a task after Hazbot closes (a `setTimeout`, so that after Clear All the panel opens on the reset model), checked again as if it had just arrived. The same wait covers an open confirmation. A step that arrives while `getSettingActions()?.confirmation` is set reports `waiting`, and the close of either the confirmation or Hazbot schedules the same delayed release. The release does nothing while anything that held the step is up again: a confirmation (the queue's next request opens its dialog a microtask after the last one closes, before the release runs), Hazbot for a step that met the chat bubble (a failed turn's rules feedback included, as WM-73 has it), or the chat bubble itself. So a step is never drawn under the dialog's backdrop, and a released step never meets the wait again, so it never reports a second `waiting`.

**Files affected**:
- `src/guidance/guidance-controller.ts`: the wait check, a release when the confirmation closes, the release's guards
- `src/guidance/guidance-controller.test.tsx`: eight cases in a new `describe`
- `docs/guidance.md`: the "Statuses" bullet on the wait names the confirmation in place of its forward reference

**Estimated diff size**: ~120 lines

The changes to `src/guidance/guidance-controller.ts`, as a diff against WM-73's code:

```diff
 import { log } from "../log";
+import { getSettingActions } from "../ai/actions/instance";
@@ class GuidanceController
-  // A step that arrived over Hazbot's chat bubble, shown when Hazbot closes.
+  // A step that arrived over Hazbot's chat bubble or a setting-change confirmation, shown when it closes.
   private waiting: IShowGuidanceStepMessage | null = null;
+  // True when the waiting step met Hazbot's chat bubble: it then waits until Hazbot closes, whatever Hazbot shows.
+  private waitingBehindHazbot = false;
@@ start()
         else if (this.waiting) setTimeout(() => this.releaseWaiting());
       }
     );
-    this.disposers.push(targetsReaction, hazbotReaction,
+    // A step that arrived while the student was deciding on a setting change shows once they have answered.
+    const confirmationReaction = reaction(
+      () => this.confirmationOpen(),
+      open => { if (!open && this.waiting) setTimeout(() => this.releaseWaiting()); }
+    );
+    this.disposers.push(targetsReaction, hazbotReaction, confirmationReaction,
@@ showStep()
-    if (this.chatBubbleOpen()) {
+    if (this.chatBubbleOpen() || this.confirmationOpen()) {
       this.waiting = step;
+      this.waitingBehindHazbot = this.chatBubbleOpen();
       this.port.report({ stepId, status: "waiting" });
       return;
     }
@@
+  private confirmationOpen() {
+    return !!getSettingActions()?.confirmation;
+  }
+
-  // Shows the waiting step, checked again as if it had just arrived. If Hazbot has opened again since the
-  // release was scheduled, the step keeps waiting for the next close.
+  // Shows the waiting step, checked again as if it had just arrived. If what held it is up again by the time the
+  // release runs (a confirmation, Hazbot for a step that met its chat bubble, or the chat bubble itself), the step
+  // keeps waiting for the next close.
   private releaseWaiting() {
-    if (this.stores.ui.showHazbotFeedback) return;
+    const { ui } = this.stores;
+    if (this.confirmationOpen()) return;
+    if (ui.showHazbotFeedback && (this.waitingBehindHazbot || this.chatBubbleOpen())) {
+      this.waitingBehindHazbot = true;
+      return;
+    }
     const step = this.waiting;
```

`waitingBehindHazbot` is set every time `waiting` is, and read only while a step waits, so nothing else clears it. A step held only by the confirmation, released while Hazbot shows its rules coach mark (not the chat bubble), is drawn and replaces the coach mark, as any newer step does (`docs/guidance.md`, "Statuses"). `getSettingActions()` returns a plain module value, but `confirmation` is observable, so the reaction tracks it once the instance exists; `createStores` sets the instance before `initInteractiveState` starts the controller. In component tests that build their own stores there is no instance, and the controller behaves as WM-73 left it. `instance.ts` has only a type import, so the controller gains no import cycle.

In `docs/guidance.md`, "Statuses", the sentence "Any other dialog a step must not cover (WM-74's setting-change confirmation) belongs in the same wait check." becomes: "A step that arrives while a setting-change confirmation is open waits the same way and is released a task after the confirmation closes; a release does nothing while a confirmation, the chat bubble, or (for a step that met the chat bubble) Hazbot is up again, so a step waits behind the confirmation queue and reports `waiting` only once."

Tests, in a new `describe` in `guidance-controller.test.tsx` using its `makePort`, `step` and `panelOpenedLogs`, with fake timers, `setSettingActions` given `observable({ confirmation: {...} })` cast to `SettingActions`, and `setSettingActions(undefined)` after each (each names what it catches; each was run as throwaway code against WM-73's controller, and the mutation named failed it):
- With a confirmation open, a `spark-button` step reports exactly `[waiting]` and creates no engine; closing the confirmation creates none until the timers run, then one, and `onHighlightStarted` makes the reports `[waiting, shown]` (catches drawing under the backdrop, and a synchronous release).
- With a confirmation open, a `terrain-wind` step leaves `showTerrainUI` false and logs no `GuidancePanelOpened` (catches the panel opening under a pending change, which R10 would refuse as `panelOpen`).
- Closing the confirmation and opening the next one before the timers run creates no engine and keeps the reports at `[waiting]`; closing that one draws it (catches a release with no confirmation guard, and a synchronous release).
- With the chat bubble and a confirmation both open, closing the confirmation creates no engine and closing Hazbot then creates it; the reports hold exactly one `waiting` (catches releasing behind an open bubble).
- The same in the other order: closing Hazbot creates none and closing the confirmation creates it (catches the release's missing confirmation guard).
- With both open, switching `hazbotBubble` to `"rules"` (a failed turn) and closing the confirmation creates no engine; closing Hazbot creates it (catches dropping `waitingBehindHazbot`, against WM-73's rule for a failed turn).
- A step held only by a confirmation, with the chat bubble opened before the confirmation closes, then the turn failing and another confirmation opening and closing, creates no engine until Hazbot closes, with one `waiting` (catches not marking the step as behind Hazbot when the release meets the bubble).
- With no instance (`setSettingActions(undefined)`), a step is drawn at once (catches the wait depending on WM-74's module being present).

---

### Document the events and pin the summary as a no-op

**Summary**: R18, R19, R24.

**Files affected**:
- `LOGGED-EVENTS.md`: a new "Assisted changes" section
- `src/hazbot/wildfire/translate.test.ts`: one case
- `CLAUDE.md`: `window.test.actions`

**Estimated diff size**: ~65 lines

`LOGGED-EVENTS.md` gains an "Assisted changes" section with one row, `AssistedChange` `{ changeId, action, parameters, source, turnId?, status, reason?, changes, zoneCountFrom?, zone1From?, zone2From?, zone3From?, windFrom?, speedFrom? }`, describing each field as R18 does (including that `changes` on a declined request is what the confirmation showed, and that the `*From` fields appear only on an applied change that can be changed back), a note that two `AssistedChange` events inside 3 s coalesce in the Activity Player, so ForeverLearning sees only the later one while each action result stays complete, and a paragraph: an applied assisted change also logs the student-control events for the same change (the list in R17) with `assisted: true` and `changeId`, so a query for the student's own actions filters `assisted`; Hazbot counts an assisted `SimulationStarted` as the student's run and an assisted `Helitack` as a drop. A tutor's request that changes a setting back is an ordinary assisted change, logged the same way (R14).

`translate.test.ts`, beside the `HazbotButtonClicked` case: `translate(ev("AssistedChange", {data: {...}}), "s").kind` is `"no-op"` (catches a future `case` turning the summary into a reading).

`CLAUDE.md`, in the `window.test` block: `window.test.actions.run(name, parameters, { confirm })` (`"prompt"`, `"apply"` or `"decline"`) and `window.test.actions.list()`, with one example (`run("zone2-vegetation", { value: "Forest" }, { confirm: "apply" })`) and a note that it logs `assisted` events and an `AssistedChange`, so Hazbot validation walks keep using the zone helpers to stand in for the student. A second note: requests run one at a time, so a `run(..., { confirm: "apply" })` made while a prompted confirmation is open resolves only after that dialog is answered, so a walk answers it first (its Apply or Not now button).

## Verification

Throwaway code under `src/zz-throwaway/` (deleted), run with jest in jsdom and type-checked with `tsc` against the project's `tsconfig.json`:

- **The module against the real model** (`SimulationModel`, `UIModel`, `ChartStore`; `log` mocked; `getElevationData` mocked to resolve `undefined`; `requestAnimationFrame` stubbed; the run-setup addition patched onto the prototype): the tests passed for every row in the definitions' and runner's test lists marked "checked". Results quoted in those lists are the logged output.
- **`tsc`** reported no errors in the module once `Object.fromEntries` and `flatMap` were replaced (the `lib` predates ES2019).
- **Assignability**: `IActionDeclaration[]` assigned to an array of `{name, label, description?, parameters: Record<string, any>}` without a cast.
- **ESLint** on the throwaway found the useless fragment (fixed by widening `Dialog`'s `children`).
- **Closure narrowing** (throwaway `tsc`, deleted): a `const` narrowed by an early return (`if (!definition || !valid) return`) stays narrowed inside the queued `async` callback, which is what lets `run` call `definition.plan(this.stores, valid)` without a non-null assertion.
- **The definitions, the runner and the wiring** (a second throwaway, deleted): this plan's code for the run controls, the run setup, `types.ts`, `schema.ts`, `zone-geometry.ts`, `setup.ts`, `definitions.ts`, `change-text.ts`, `setting-actions.ts`, `instance.ts`, `describe-change.ts`, `simulation-ai-context.ts`, `connect-ai.ts` and the edits to `simulation.ts`, `run-state.ts`, `fire-line-placement.ts`, `interactive-state.ts`, `ai-context.ts` and `stores.ts`, copied from this plan, type-checked against the real `lara-interactive-api` `1.16.0` types with no errors and passed ESLint. Under jest: the default config declares 10 setting actions, two zones also 10, and three zones after `zone-count` 3 drop terrain; the declaration reaction sent nothing for a wind change or a spark and once for a terrain change made through `updateZones`, after which `zone1-vegetation` offered no `Grass`; `settingValues` gave `wind-speed` 20 and `wind-direction` 90 for a model wind of 4 from 89.7°; `Severe Drought` with `severeDroughtAvailable` off was left out of the declaration and refused `notAvailable`; `restart` from a pause reported `run` from `paused` to `idle`; and `createStores` ran with `stores.ts` or `interactive-state.ts` loaded first. The rest of the existing suite passed except the tests listed under the declaring step.
- **The dialog** rendered through the real top-bar `Dialog`: lines, the "cannot be undone" line only for `start`, Apply, Escape through `userEvent`, a backdrop click, and a state change while open all resolved as listed; after Apply the dialog stayed mounted during its exit transition with `open` false, which is why the component keeps the last confirmation.

## Open Questions

### RESOLVED: Judgment call: the page's one SettingActions is a module singleton, not an IStores member
**Context**: The confirmation, `window.test`, `interactive-state`, the context builder and WM-73's guidance controller all need the same instance.
**Options considered**:
- A) `getSettingActions()` from a leaf module, set by `createStores`
- B) A fourth `IStores` member

**Decision**: A. The actions import `run-controls`, which imports `interactive-state` (`logSimulationEnded`); `interactive-state` reaching the instance through an import would cycle, while a leaf module with a type-only import does not. The same holds for the context builder `interactive-state` reaches through `connect-ai.ts`: it imports only leaf modules of the action code (`setup.ts`, `instance.ts`), never `definitions.ts` or `setting-actions.ts`. B would also force a member into the stores literals that five test files build by hand. The pattern matches `getAnalysisEngine()`.

### RESOLVED: Judgment call: a hand-written validator over the declared schemas rather than ajv
**Context**: R4 validates the tutor's parameters against the declared JSON Schema.
**Options considered**:
- A) Validate the schema subset the declarations use (number ranges, string enums, `anyOf`, `required`)
- B) Add `ajv` as a dependency (it is in `node_modules` only as a transitive dependency)

**Decision**: A. The same schema objects declare and validate, so they cannot disagree; the subset is about thirty lines; and a new runtime dependency for eleven small schemas outweighs it. A schema feature outside the subset fails type-checking in `ValueSchema` rather than being silently ignored.

### RESOLVED: Judgment call: requests queue in the module, not in the dialog
**Context**: R9 confirms one request at a time.
**Options considered**:
- A) The module runs one request at a time, whatever its confirm mode
- B) Only prompted requests queue, in the dialog's store

**Decision**: A. A `window.test` "apply" arriving while a tutor's change waits for Apply would otherwise change the model under the open confirmation, which R10 then has to refuse. One queue keeps every caller's request ordered against the others, and arrival checks still refuse at once without waiting.

### RESOLVED: Low confidence: the interactive-state and Hazbot-chat edits depend on WM-72 and WM-73 as merged
**Context**: This plan's `interactive-state.ts` and context builder edits were first written against WM-72's and WM-73's specs. WM-72 has since merged, and WM-73 lands first (requirements.md, Open Questions); those steps now show their code.
**Options considered**:
- A) Rebase onto what landed, keeping the shape: one features object, `aiConversation` runtime and host flag only, one context builder at every call site
- B) Hold the last steps until both stories merge, and land the module first

**Decision**: A. The features step and "Hold a guidance step while the confirmation is open" are written against WM-73's code; every other step depends only on `master`.

## Self-Review

Roles: senior engineer, commit reviewer, test writer, operator (a developer driving `window.test` in Playwright), education researcher. Each finding was checked against the proposed code and the repo before it was written; all were fixed in place.

### Senior Engineer

#### RESOLVED: The context builder closed the import cycle the singleton was meant to avoid
`ai-context.ts` imported `runState` from `definitions.ts`, which imports `run-controls.ts`, which imports `interactive-state.ts`, which (through `connect-ai.ts`) imports `ai-context.ts`. Traced through the plan's own import lines; no module evaluates a cycled value at load, so it would have run, but the judgment call's reason for the singleton did not hold. The context builder now imports only leaf action modules, which the judgment call names; run state comes from WM-72's tracker.

### Commit Reviewer

No finding. Each step compiles against the ones before it: `setup.ts` needs `IRunSetup` (the run-setup step), the definitions need `lastRunSetup`, `captureRunSetup` and `run-controls` (the first two steps), and the runner, dialog and wiring each need only what precedes them. The steps that depend on WM-72 and WM-73 (declaring to the host, holding a guidance step) come after the module, so the rest can land if either story slips.

### Test Writer

#### RESOLVED: The heightmap mock was described as needed by every model test
Only terrain changes need `config.elevation` unset; the throwaway dialog test loaded a model with `elevation: [[0]]` and no mock. The setup step now says which tests mock `data-loaders`, and that the mock cannot be shared through a helper module.

### Operator

#### RESOLVED: An "apply" call can wait behind an open dialog
`window.test.actions.run(..., {confirm: "apply"})` joins the same queue as a prompted request, so in a Playwright walk it does not resolve while an earlier confirmation is open. Intended (Judgment call: requests queue in the module), but a walk that does not expect it hangs; the `CLAUDE.md` note now says so.

### Review round 2

Roles: senior engineer, student, spec reader (the next engineer). Requirements-level findings and the scope review are in requirements.md's Self-Review, Review round 2; the code changes they made are listed here.

### Senior Engineer

#### RESOLVED: The Fire Line disarm
`disarmTools(name)` cancels an armed Fire Line tool through `cancelFireLinePlacement` with `start`, `restart` or `toolSwitch`, so `FireLineCanceled` logs as the buttons log it (requirements R5). It has a test in the runner's list.

### Student

#### RESOLVED: Whole degrees in the confirmation
`describeChange` rounds the wind direction it shows, with a test for a dial-set value.

### Spec reader

#### RESOLVED: Notes that recorded how the plan was built
Three notes explained a choice by an earlier draft ("the first draft failed `tsc`", "found while building the queue test", "the throwaway hit" a lint rule). Each now states the technical reason alone.

### Review round 3

Roles: senior engineer, test writer, education researcher. Each finding was checked against the code and a throwaway `tsc` and jest run of `change-text.ts` (deleted); all were fixed in place. Requirements-level findings are in requirements.md's Self-Review, Review round 3.

#### RESOLVED: `change-text.ts` and the context builder did not type-check
`fromFields` and the context builder used `Object.fromEntries` (TS2550 under the `es2017` lib) and spread a `Map` (TS2802 under the `es5` target), against this plan's own note. Both now build their objects with `forEach` and `Array.from`.

#### RESOLVED: A zone added by a zone count change had `"undefined"` as its earlier value
`setupChanges` gives a zone that exists only after the change `from: undefined`, and `grouped` stringified it, so a 2 to 3 change logged `zone3From: "undefined, undefined, undefined"`. Undefined values are now skipped. The runner's test expected a `zone3From` for a 3 to 2 change, which `setupChanges` never reports (it lists only the zones after); the test now names the two largest cases, at most 4 `from` fields each.

#### RESOLVED: An assisted Fire Line cancel was logged as the student's
`cancelFireLinePlacement` logs `FireLineCanceled` with only its reason, so the runner's disarm logged an unflagged event, against R17. It gains an optional `extra`, which the runner passes.

#### RESOLVED: A comment in `interactive-state.ts` went stale
The comment above `supportedFeatures` says the tutor is asked for context only in Hazbot's chat mode, which R20 ends; the declaring step now removes that clause.

### Review round 4

Roles: senior engineer, test writer, product manager (scope against WM-74's Jira text). Each finding was checked by building the plan's code as throwaway code (Verification, "The definitions, the runner and the wiring"). The scope check found no requirement without a source in the Jira text, LARA-235's contract or a recorded decision.

### Senior Engineer

#### RESOLVED: R4 said an author-disabled value was `invalidParameters`
R4 refused a value missing from the declaration as `invalidParameters`, but the runner validates against each action's full schema and the plan answers a value the author turned off `notAvailable` (R6; checked with `Severe Drought` and `severeDroughtAvailable` off). R4 now names the full schema and leaves author-disabled values and three-zone terrain to `notAvailable`.

#### RESOLVED: `useSetupFromRun` cannot restore a zone map on its own
R11 restores the last run's zone map, but `setupChanges` reports no map field, so when only the map differs `useSetupFromRun` answers `applied` with no changes and leaves the map (checked: a preset map `[[1, 0]]`, a run, then the panel's save, which always calls `updateZones(zones)` and resets the map to `[[0, 1]]`). When the zones or wind differ too, it moves the map without listing it, which R12's changes and R14's reversal cannot show or undo. Presets with their own map and the zone count left open (`basic`, `basicWithWind` and others) reach this.
- A) Follow R5: `useSetupFromRun` keeps the current map when the zone count is unchanged, and restores the run's map only with the count; R11 says so
- B) Report the map as a change (a `zoneMap` field and a confirmation line), so a map-only difference is confirmed and applied
- C) Leave it, and say in R11 that a map-only difference is not restored

**Decision**: A. WM-74's Jira already decides it ("Panel rules": a setup change that keeps the zone count keeps the current zone map), the rule every other setup change follows (requirements, "An assisted setup change keeps a preset's own zone map"), and it adds no field to the result contract. R11 and `useSetupFromRun`'s plan say so; the definitions' tests gain a case: a preset map `[[1, 0]]`, a run, the panel's save (map reset to the default split), a vegetation change, then `useSetupFromRun` lists only the vegetation and leaves the default split.

### Test Writer

#### RESOLVED: Tests that start from two zones on the default config
The default config leaves the zone count open but starts with three zones (`config.zones` has three entries), so the definitions' and the declaring step's two-zone cases would have tested three. They now apply `zone-count` 2 first.

#### RESOLVED: The fire line test's coordinates were wrong
The expected markers, 50,000 to 65,000 ft around 57,500, match no zone of either default split; the throwaway placed them at 52,750 to 67,750 ft on the default three-zone config. The test now checks the length and that the line is centered on `zonePoint`'s point.

#### RESOLVED: Existing tests the widened declaration breaks were not listed
With the plan applied, WM-72's three chat-mode declaration cases and WM-73's guidance case in `interactive-state.test.tsx`, and `use-hazbot-chat.test.tsx`'s expected turn context, fail. The declaring step now lists `use-hazbot-chat.test.tsx` and says which existing cases are rewritten.
