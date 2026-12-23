import type { SimulationModel } from "../../models/simulation";

type ZoneCells = Pick<SimulationModel, "cells" | "config">;

// A zone's bounding box in model feet, from the cells' zone indices, or null when no cell is in the zone.
export const zoneBounds = (simulation: ZoneCells, zoneIdx: number) => {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, count = 0;
  for (const cell of simulation.cells) {
    if (cell.zoneIdx !== zoneIdx) continue;
    if (cell.x < minX) minX = cell.x;
    if (cell.x > maxX) maxX = cell.x;
    if (cell.y < minY) minY = cell.y;
    if (cell.y > maxY) maxY = cell.y;
    count++;
  }
  if (count === 0) return null;
  const cs = simulation.config.cellSize;
  return {
    minX: minX * cs, maxX: maxX * cs,
    minY: minY * cs, maxY: maxY * cs,
    centerX: ((minX + maxX) / 2) * cs,
    centerY: ((minY + maxY) / 2) * cs
  };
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
