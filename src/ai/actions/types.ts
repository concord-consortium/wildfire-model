// The module's own result and cancellation types: the interactive API's aiActionResult and IAiActionCancellation, so
// the AI handler, window.test and any later caller share one shape. The result adds two ids the API passes through to
// the host: changeId on every result, and confirmationId on one whose confirmation opened.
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
  changeId: string;
  // The confirmation the student last saw for this request; a changed plan opens a new one.
  confirmationId?: string;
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
  // The tutor's question for the confirmation, in place of the default title.
  label?: string;
  cancellation?: IActionCancellation;
}
