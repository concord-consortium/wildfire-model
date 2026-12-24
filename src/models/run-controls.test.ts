import type { IStores } from "./stores";
import { SimulationModel } from "./simulation";
import { ChartStore } from "./chart-store";
import { UIModel } from "./ui";
import { changeSpeed, restartRun, startOrPause } from "./run-controls";
import { log } from "../log";

jest.mock("../log", () => ({ log: jest.fn() }));

const mockLog = log as jest.Mock;
const extra = { assisted: true, changeId: "c1" };
const logged = (name: string) => mockLog.mock.calls.filter(([event]) => event === name).map(([, data]) => data);

describe("run controls", () => {
  let stores: IStores;

  beforeEach(async () => {
    const simulation = new SimulationModel({
      modelWidth: 120000, modelHeight: 80000, gridWidth: 60, sparks: [[30000, 40000]],
      elevation: [[0]], unburntIslands: [[0]], riverData: null
    });
    await simulation.dataReadyPromise;
    stores = { simulation, chartStore: new ChartStore(), ui: new UIModel() };
    mockLog.mockClear();
  });

  it("adds the fields to SimulationStarted on a start and to SimulationStopped on a pause", () => {
    startOrPause(stores, extra);
    const [started] = logged("SimulationStarted");
    expect(started).toMatchObject({ ...extra, modelWidth: stores.simulation.config.modelWidth });
    expect(started).toHaveProperty("zones");
    expect(stores.simulation.simulationRunning).toBe(true);

    startOrPause(stores, extra);
    expect(logged("SimulationStopped")).toEqual([{ outcome: expect.any(Object), ...extra }]);
    expect(stores.simulation.simulationRunning).toBe(false);
  });

  it("adds the fields to SimulationEnded and SimulationRestarted on a restart after a start", () => {
    startOrPause(stores);
    mockLog.mockClear();
    restartRun(stores, extra);
    expect(logged("SimulationEnded")).toEqual([expect.objectContaining({ reason: "SimulationRestarted", ...extra })]);
    expect(logged("SimulationRestarted")).toEqual([extra]);
  });

  it("logs SimulationRestarted with no data for the student's own restart", () => {
    restartRun(stores);
    expect(mockLog).toHaveBeenCalledWith("SimulationRestarted", undefined);
  });

  it("adds the fields to SpeedChanged", () => {
    const { simulation } = stores;
    const previousMultiplier = simulation.speedMultiplier;
    const index = simulation.speedIndex === 0 ? 1 : 0;
    changeSpeed(stores, index, extra);
    expect(simulation.speedMultiplier).not.toBe(previousMultiplier);
    expect(logged("SpeedChanged")).toEqual([
      { previousMultiplier, multiplier: simulation.speedMultiplier, label: simulation.speedLabel, ...extra }
    ]);
  });
});
