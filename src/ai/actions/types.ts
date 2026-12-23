// The module's own result and cancellation types, field for field the interactive API's aiActionResult and
// IAiActionCancellation, so the AI handler, window.test and any later caller share one shape.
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
