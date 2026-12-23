import React, { useRef } from "react";
import { observer } from "mobx-react";
import Button from "@mui/material/Button";
import { Dialog } from "../top-bar/dialog";
import type { IConfirmation, SettingActions } from "../../ai/actions/setting-actions";
import { describeChange } from "../../ai/actions/describe-change";
import css from "./assist.scss";

export const ASSIST_CONFIRMATION_TITLE = "Your tutor suggests a change";

// Close, Escape and a click outside decline the change.
export const AssistConfirmation = observer(function AssistConfirmation({ actions }: { actions: SettingActions }) {
  const { confirmation } = actions;
  // Keeps the last confirmation on screen through MUI's exit transition.
  const shown = useRef<IConfirmation | null>(null);
  if (confirmation) shown.current = confirmation;
  const decline = () => actions.respond("decline");
  return (
    <Dialog open={!!confirmation} onClose={decline} title={shown.current?.label ?? ASSIST_CONFIRMATION_TITLE}>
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
