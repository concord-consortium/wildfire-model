import type { SettingActions } from "./setting-actions";

// The page's one SettingActions, created by createStores. A module rather than an IStores member: the
// actions reach interactive-state through run-controls, so interactive-state importing them would cycle.
let instance: SettingActions | undefined;

// Tests that stand in for the instance pass undefined to clear it.
export const setSettingActions = (actions: SettingActions | undefined) => {
  instance = actions;
};

export const getSettingActions = () => instance;
