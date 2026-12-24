import { compassText } from "./change-text";
import type { IActionChange } from "./types";

const RUN_LINES: Record<string, string> = {
  "idle>running": "Start the model", "paused>running": "Resume the model", "running>paused": "Pause the model",
};

// One line of the confirmation, in the student's words.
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
    case "windDirection": return `Wind direction: ${compassText(from as number)} → ${compassText(to as number)}`;
    case "zoneCount": return `Zones: ${from} → ${to}`;
    case "sparks": return `Sparks: ${from} → ${to}`;
    case "speed": return `Speed: ${from} → ${to}`;
    case "run": return to === "idle" ? "Restart the model" : RUN_LINES[`${from}>${to}`] ?? `Model: ${from} → ${to}`;
    default: return `${field}: ${from} → ${to}`;
  }
};
