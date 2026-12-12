import { Pipelines } from "./Pipelines";
import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Clock3,
  Pause,
  Play,
  Plus,
  Save,
  Sunrise,
  Trash2,
  X,
} from "lucide-react";
import type { Config, Briefing } from "../services/api";
import type { SaveConfig } from "./Tools";

type Props = { config: Config; save: SaveConfig; run: (name: string) => void; schedule: boolean };

const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const patterns = {
  Daily: [0, 1, 2, 3, 4, 5, 6],
  Weekdays: [0, 1, 2, 3, 4],
  Weekends: [5, 6],
};
function repeatLabel(selected: number[]) {
  return (
    Object.entries(patterns).find(([, list]) => String(list) === String(selected))?.[0] ??
    selected.map((index) => days[index]).join(" ")
  );
}

export function Workflows({ config, save, run, schedule }: Props) {
  const [visual, toggle] = useState(false);
  const [edit, setEdit] = useState<Briefing>();
  const [deleting, confirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  if (visual) return <Pipelines config={config} save={save} back={() => toggle(false)} />;
  const rules = config.rules.filter((r) => !r.action || r.action === "get_system_info");
  const choices = rules.filter((r) => r.enabled);
  const morning = ["date", "time", "system_status"];
  const canSuggest =
    morning.every((id) => choices.some((r) => r.id === id)) &&
    !config.workflows.some((w) => w.name.toLowerCase() === "morning briefing");
  function create(template: boolean) {
    change({
      id: crypto.randomUUID(),
      name: template ? "Morning briefing" : "",
      steps: template ? morning : [choices[0].id],
      daily: template ? "08:00" : null,
      days: patterns.Daily,
      schedule_paused: false,
    });
  }
  function change(item?: Briefing) {
    setEdit(item);
    setError("");
    confirm("");
  }
  async function commit(id: string, next?: Briefing) {
    if (pending) return;
    setPending(true);
    try {
      const workflows = config.workflows.filter((w) => w.id !== id);
      if (next) workflows.push(next);
      await save({ ...config, workflows });
      change();
    } catch (e) {
      setError(String(e));
    } finally {
      setPending(false);
    }
  }
  function swap(i: number, j: number) {
    if (!edit) return;
    const steps = edit.steps.slice();
    [steps[i], steps[j]] = [steps[j], steps[i]];
    setEdit({ ...edit, steps });
  }
  const flows = config.workflows
    .slice()
    .sort((a, b) => (a.daily ?? "99").localeCompare(b.daily ?? "99"));
  return (
    <section className="briefings">
      <p>
        {schedule
          ? "Schedules use local time. Keep J.A.R.V.I.S. open, awake and idle during the scheduled minute. Pausing a schedule keeps manual and voice runs available."
          : "Combine up to eight saved answers. Say “Jarvis, run” followed by the workflow name. Steps read replies only."}
      </p>
      {error && <p role="alert">{error}</p>}
      {edit ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void commit(edit.id, edit);
          }}
        >
          <div className="two">
            <label>
              Workflow name
              <input
                required
                maxLength={50}
                placeholder="Morning briefing"
                value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              />
            </label>
            <label>
              Daily time · optional
              <input
                type="time"
                value={edit.daily ?? ""}
                onChange={(e) => setEdit({ ...edit, daily: e.target.value || null })}
              />
            </label>
          </div>
          {edit.daily && (
            <fieldset className="repeat">
              <legend>Repeat · local time</legend>
              <div className="presets">
                {Object.entries(patterns).map(([name, list]) => (
                  <button
                    type="button"
                    key={name}
                    aria-pressed={repeatLabel(edit.days) === name}
                    onClick={() => setEdit({ ...edit, days: list })}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <div className="days">
                {days.map((label, index) => {
                  const chosen = edit.days.includes(index);
                  return (
                    <button
                      type="button"
                      key={label}
                      aria-pressed={chosen}
                      disabled={chosen && edit.days.length === 1}
                      onClick={() =>
                        setEdit({
                          ...edit,
                          days: chosen
                            ? edit.days.filter((d) => d !== index)
                            : [...edit.days, index].sort(),
                        })
                      }
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={edit.schedule_paused}
                  onChange={(e) => setEdit({ ...edit, schedule_paused: e.target.checked })}
                />{" "}
                Pause schedule
              </label>
            </fieldset>
          )}
          {edit.steps.map((id, i) => (
            <div className="tools" key={i}>
              <span>{i + 1}</span>
              <select
                aria-label={"Step " + (i + 1)}
                value={id}
                onChange={(e) =>
                  setEdit({
                    ...edit,
                    steps: edit.steps.map((key, pos) => (pos === i ? e.target.value : key)),
                  })
                }
              >
                {rules.map((r) => (
                  <option disabled={!r.enabled} key={r.id} value={r.id}>
                    {r.patterns[0]}
                    {r.enabled ? "" : " · disabled"}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="Move up"
                disabled={!i}
                onClick={() => swap(i, i - 1)}
              >
                <ArrowUp />
              </button>
              <button
                type="button"
                aria-label="Move down"
                disabled={i === edit.steps.length - 1}
                onClick={() => swap(i, i + 1)}
              >
                <ArrowDown />
              </button>
              <button
                type="button"
                aria-label="Remove step"
                disabled={edit.steps.length === 1}
                onClick={() =>
                  setEdit({ ...edit, steps: edit.steps.filter((_, pos) => pos !== i) })
                }
              >
                <X />
              </button>
            </div>
          ))}
          <div className="tools">
            <button
              type="button"
              disabled={edit.steps.length >= 8 || !choices.length}
              onClick={() =>
                setEdit({
                  ...edit,
                  steps: [
                    ...edit.steps,
                    (choices.find((r) => !edit.steps.includes(r.id)) ?? choices[0]).id,
                  ],
                })
              }
            >
              <Plus />
              Add step
            </button>
            {edit.daily && (
              <button
                type="button"
                onClick={() =>
                  setEdit({ ...edit, daily: null, schedule_paused: false, days: patterns.Daily })
                }
              >
                Clear schedule
              </button>
            )}
          </div>
          <small>
            Only plain replies and system information are available here. Disabling a query pauses
            workflows that use it.
          </small>
          <div className="tools">
            <button type="button" onClick={() => change()} disabled={pending}>
              Cancel
            </button>
            <button className="primary" disabled={pending}>
              <Save />
              Save workflow
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="tools">
            <button onClick={() => toggle(true)}>Visual automation</button>
            {canSuggest && (
              <button disabled={pending} onClick={() => create(true)}>
                <Sunrise /> Morning template
              </button>
            )}
            <button
              className="primary"
              disabled={pending || !choices.length}
              onClick={() => create(false)}
            >
              <Plus />
              New workflow
            </button>
          </div>
          {!choices.length && <p>Add a read-only query under Queries to get started.</p>}
          {!flows.length && (
            <small>Try a morning briefing with the date, time and system status.</small>
          )}
          {flows.map((flow) => {
            const paused = flow.steps.some((id) => !choices.some((r) => r.id === id));
            return (
              <div key={flow.id} className="rule">
                <Clock3 />
                <button className="ruleName" disabled={pending} onClick={() => change(flow)}>
                  {flow.name}
                  <small>
                    {paused
                      ? "Step disabled · "
                      : flow.daily && flow.schedule_paused
                        ? "Paused · "
                        : ""}
                    {flow.daily ? repeatLabel(flow.days) + " · " + flow.daily : "Manual"} /{" "}
                    {flow.steps.length} {flow.steps.length === 1 ? "step" : "steps"}
                  </small>
                </button>
                {deleting === flow.id ? (
                  <>
                    <button disabled={pending} onClick={() => void commit(flow.id)}>
                      Confirm delete
                    </button>
                    <button onClick={() => confirm("")}>Cancel</button>
                  </>
                ) : (
                  <>
                    {flow.daily && (
                      <button
                        disabled={pending}
                        aria-label={
                          (flow.schedule_paused ? "Resume schedule for " : "Pause schedule for ") +
                          flow.name
                        }
                        onClick={() =>
                          void commit(flow.id, { ...flow, schedule_paused: !flow.schedule_paused })
                        }
                      >
                        {flow.schedule_paused ? <Play /> : <Pause />}
                        {flow.schedule_paused ? "Resume" : "Pause"}
                      </button>
                    )}
                    <button disabled={pending} onClick={() => change(flow)}>
                      {schedule ? "Schedule" : "Edit"}
                    </button>
                    <button disabled={pending || paused} onClick={() => run(flow.name)}>
                      <Play />
                      Run
                    </button>
                    <button
                      disabled={pending}
                      aria-label={"Delete " + flow.name}
                      onClick={() => confirm(flow.id)}
                    >
                      <Trash2 />
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
