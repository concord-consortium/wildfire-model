import { action, makeObservable, observable, reaction } from "mobx";
import type { IStores } from "../../models/stores";
import { Interaction } from "../../models/ui";
import { cancelFireLinePlacement } from "../../models/fire-line-placement";
import { log } from "../../log";
import { declaredParameters, IObjectSchema, validateParameters } from "./schema";
import { actionDefinitions, commonCheck, IActionDefinition, noParameters } from "./definitions";
import { fromFields } from "./change-text";
import type { IActionChange, IActionResult, IRunOptions, RefusalReason } from "./types";

// The interactive API's IAiActionDeclaration, with this module's schema type for its parameters, plus `kind`, which
// the API passes through: a setting has a current value in the context under its name, a command has none.
export interface IActionDeclaration {
  name: string;
  label: string;
  description: string;
  parameters: IObjectSchema;
  kind: "setting" | "command";
}

export interface IConfirmation {
  changeId: string;
  confirmationId: string;
  action: string;
  changes: IActionChange[];
  undoable: boolean;
  label?: string;
}

const sameChanges = (a: IActionChange[], b: IActionChange[]) =>
  a.length === b.length && a.every((c, i) => c.field === b[i].field && c.from === b[i].from && c.to === b[i].to);

type Answer = "apply" | "decline" | "canceled" | { refused: RefusalReason };

// Runs Wildfire's setting actions for any caller: the tutor's requests, window.test.actions and any later
// caller. One request is handled at a time, in arrival order.
export class SettingActions {
  @observable.ref public confirmation: IConfirmation | null = null;
  // True while an applied change waits for the model, before the next request in the queue can open its confirmation.
  @observable public applying = false;
  private answer: ((answer: Answer) => void) | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  // Requests queued or open; while any is, a new request is checked only when its turn comes, after their effects.
  private pending = 0;
  private count = 0;
  private outcomeListeners: Array<() => void> = [];

  constructor(private stores: IStores) {
    makeObservable(this);
  }

  // What the config and the current setup offer now; it reads only observable state, so a reaction can follow it.
  public declarations(): IActionDeclaration[] {
    const declared: IActionDeclaration[] = [];
    actionDefinitions.forEach(({ name, label, description, declare, current }) => {
      const parameters = declare(this.stores);
      if (parameters) declared.push({ name, label, description, parameters, kind: current ? "setting" : "command" });
    });
    return declared;
  }

  // Each declared setting's current value under its action's name, for the context.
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
    // Set once the request reaches its confirmation: a result after that carries the changes it showed (or, answered
    // without showing, would have shown), and the confirmation's id when it opened.
    let confirmationId: string | undefined;
    let shown: IActionChange[] | undefined;
    const finish = (result: Omit<IActionResult, "changeId">, status: string = result.status) => {
      const changes = result.changes ?? [];
      const reversible = status === "applied" && !!definition?.undoable && changes.some(c => c.from !== c.to);
      log("AssistedChange", {
        changeId, ...(confirmationId ? { confirmationId } : {}), action: name,
        parameters: declaredParameters(definition?.parameters ?? noParameters, parameters),
        source: options.source, ...(options.turnId ? { turnId: options.turnId } : {}), status,
        ...(result.reason ? { reason: result.reason } : {}),
        changes, ...(reversible ? fromFields(changes) : {}),
      });
      this.outcomeListeners.forEach(listener => listener());
      return { ...result, changeId, ...(confirmationId ? { confirmationId } : {}) };
    };
    const unanswered = (status: "declined" | "refused", reason?: RefusalReason, logged: string = status) =>
      finish({ status, ...(reason ? { reason } : {}), ...(shown ? { changes: shown } : {}) }, logged);
    const refused = (reason: RefusalReason) => unanswered("refused", reason);
    const valid = definition && validateParameters(definition.parameters, parameters ?? {});
    if (!definition || !valid) return Promise.resolve(refused("invalidParameters"));
    const early = this.pending === 0 ? this.stateRefusal(name) : undefined;
    if (early) return Promise.resolve(refused(early));
    this.pending++;
    const turn = this.queue.then(async (): Promise<IActionResult> => {
      try {
        if (options.cancellation?.canceled) return unanswered("declined", undefined, "canceled");
        const now = this.stateRefusal(name);
        if (now) return refused(now);
        let plan = definition.plan(this.stores, valid);
        if (typeof plan === "string") return refused(plan);
        if (plan.changes.length === 0) return finish({ status: "applied", changes: [] });
        // The student applies only the changes they were shown: when the model moved on under the confirmation and
        // the plan changed, it asks again with the new changes.
        for (let opened = 1; ; opened++) {
          shown = plan.changes;
          const id = `${changeId}-c${opened}`;
          if ((options.confirm ?? "prompt") === "prompt") confirmationId = id;
          const answer = await this.confirm(changeId, id, definition, shown, options);
          if (answer === "canceled") return unanswered("declined", undefined, "canceled");
          if (answer === "decline") return unanswered("declined");
          if (typeof answer === "object") return refused(answer.refused);
          const last = this.stateRefusal(name);
          if (last) return refused(last);
          plan = definition.plan(this.stores, valid);
          if (typeof plan === "string") return refused(plan);
          if (sameChanges(plan.changes, shown)) break;
          // The model already holds what was asked: each shown field is listed with the value it holds, unchanged.
          if (plan.changes.length === 0) {
            return finish({ status: "applied", changes: shown.map(({ field, to }) => ({ field, from: to, to })) });
          }
        }
        const fields = { assisted: true, changeId };
        this.disarmTools(name, fields);
        this.setApplying(true);
        try {
          await plan.apply(fields);
        } finally {
          this.setApplying(false);
        }
        return finish({ status: "applied", changes: plan.changes });
      } catch (e) {
        const reason = e instanceof Error ? e.message : String(e);
        return finish({ status: "failed", reason, ...(shown ? { changes: shown } : {}) });
      } finally {
        this.pending--;
      }
    });
    this.queue = turn;
    return turn;
  }

  @action private setApplying(applying: boolean) {
    this.applying = applying;
  }

  private definition(name: string): IActionDefinition | undefined {
    return actionDefinitions.find(d => d.name === name);
  }

  // The rules that need no parameters: the common ones, then the action's.
  private stateRefusal(name: string): RefusalReason | undefined {
    return commonCheck(this.stores) ?? this.definition(name)?.check(this.stores);
  }

  // Disarms tools as the Setup and Start buttons do; a part-placed fire line was already refused as busy.
  private disarmTools(name: string, fields: Record<string, unknown>) {
    const { simulation, ui } = this.stores;
    if (ui.interaction === Interaction.DrawFireLine) {
      const reason = name === "start" ? "start" : name === "restart" ? "restart" : "toolSwitch";
      cancelFireLinePlacement(simulation, ui, reason, fields);
    } else if (ui.interaction === Interaction.PlaceSpark || ui.interaction === Interaction.Helitack) {
      ui.interaction = null;
    }
  }

  private confirm(changeId: string, confirmationId: string, definition: IActionDefinition, changes: IActionChange[],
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
      // The confirmation never outlives its conditions.
      const dispose = reaction(() => this.stateRefusal(name), reason => { if (reason) close({ refused: reason }); });
      this.answer = close;
      options.cancellation?.onCancel(() => close("canceled"));
      const { label } = options;
      action(() => {
        this.confirmation = { changeId, confirmationId, action: name, changes, undoable, ...(label ? { label } : {}) };
      })();
    });
  }
}
