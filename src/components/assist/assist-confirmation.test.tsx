import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SimulationModel } from "../../models/simulation";
import { ChartStore } from "../../models/chart-store";
import { UIModel } from "../../models/ui";
import type { IStores } from "../../models/stores";
import { SettingActions } from "../../ai/actions/setting-actions";
import { AssistConfirmation } from "./assist-confirmation";

jest.mock("../../log", () => ({ log: jest.fn() }));

const createActions = async (sparks: number[][] = [[10000, 40000]]) => {
  const simulation = new SimulationModel({
    modelWidth: 120000, modelHeight: 80000, gridWidth: 60, sparks, zonesCount: 2,
    elevation: [[0]], unburntIslands: [[0]], riverData: null,
  });
  await simulation.dataReadyPromise;
  const stores: IStores = { simulation, chartStore: new ChartStore(), ui: new UIModel() };
  const actions = new SettingActions(stores);
  render(<AssistConfirmation actions={actions} />);
  return { stores, actions };
};

const changesList = () => screen.getByTestId("assist-changes");

describe("AssistConfirmation", () => {
  it("lists a setup change, applies it on Apply, and keeps its lines while it closes", async () => {
    const { stores, actions } = await createActions();
    const result = actions.run("wind-speed", { value: 20 }, { source: "tutor" });
    expect(await screen.findByRole("dialog", { name: "Your tutor suggests a change" })).toBeInTheDocument();
    expect(changesList()).toHaveTextContent("Wind speed: 0 → 20 MPH");
    expect(screen.queryByText("This change cannot be undone.")).not.toBeInTheDocument();

    await userEvent.click(screen.getByTestId("assist-apply"));
    expect(await result).toMatchObject({ status: "applied" });
    expect(stores.simulation.wind.speed).toBe(4);
    expect(actions.confirmation).toBeNull();
    expect(changesList()).toHaveTextContent("Wind speed: 0 → 20 MPH");
  });

  it("says a start and a spark cannot be undone", async () => {
    const { actions } = await createActions();
    const start = actions.run("start", {}, { source: "tutor" });
    await screen.findByText("Start the model");
    expect(screen.getByText("This change cannot be undone.")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("assist-decline"));
    expect(await start).toMatchObject({ status: "declined", confirmationId: expect.any(String) });

    const spark = actions.run("placeSpark", { zone: 2 }, { source: "tutor" });
    await waitFor(() => expect(changesList()).toHaveTextContent("Zone 2 sparks: 0 → 1"));
    expect(screen.getByText("This change cannot be undone.")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("assist-decline"));
    expect(await spark).toMatchObject({ status: "declined" });
  });

  it("declines on Escape, on the Close button and on a click outside", async () => {
    const { actions } = await createActions();
    const first = actions.run("wind-speed", { value: 20 }, { source: "tutor" });
    await screen.findByRole("dialog");
    await userEvent.keyboard("{Escape}");
    expect(await first).toMatchObject({ status: "declined" });

    const second = actions.run("wind-speed", { value: 20 }, { source: "tutor" });
    await waitFor(() => expect(actions.confirmation).not.toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(await second).toMatchObject({ status: "declined" });

    const third = actions.run("wind-speed", { value: 20 }, { source: "tutor" });
    await waitFor(() => expect(actions.confirmation).not.toBeNull());
    const [, container] = screen.getAllByRole("presentation");
    await userEvent.click(container);
    expect(await third).toMatchObject({ status: "declined" });
  });

  it("closes, refused, when the model turns read-only", async () => {
    const { stores, actions } = await createActions();
    const result = actions.run("wind-speed", { value: 20 }, { source: "tutor" });
    await screen.findByRole("dialog");
    act(() => { stores.ui.readOnly = true; });
    expect(await result).toMatchObject({ status: "refused", reason: "readOnly" });
  });

  it("keeps its title and asks the tutor's label under it, with no question line without one", async () => {
    const { actions } = await createActions();
    const labeled = actions.run("wind-speed", { value: 20 }, { source: "tutor", label: "Try a stronger wind?" });
    expect(await screen.findByRole("dialog", { name: "Your tutor suggests a change" })).toBeInTheDocument();
    expect(screen.getByTestId("assist-question")).toHaveTextContent("Try a stronger wind?");
    await userEvent.click(screen.getByTestId("assist-decline"));
    await labeled;

    const plain = actions.run("wind-speed", { value: 20 }, { source: "tutor" });
    await waitFor(() => expect(actions.confirmation).not.toBeNull());
    await waitFor(() => expect(screen.queryByTestId("assist-question")).not.toBeInTheDocument());
    await userEvent.click(screen.getByTestId("assist-decline"));
    await plain;
  });
});
