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

// The values a later request sets back to reverse an applied change: one top-level scalar per zone, wind, speed
// and zone count, because a forwarded log keeps its data's own scalars before nested values.
export const fromFields = (changes: IActionChange[]) => {
  const { zoneCount, zones, wind, speed } = grouped(changes.filter(c => REVERSIBLE.test(c.field)), "from");
  const fields: Record<string, unknown> = {};
  if (zoneCount !== undefined) fields.zoneCountFrom = zoneCount;
  zones.forEach((values, n) => { fields[`zone${n}From`] = values.join(", "); });
  if (wind) fields.windFrom = wind;
  if (speed !== undefined) fields.speedFrom = speed;
  return fields;
};
