import { useSyncExternalStore } from "react";
import { request, type AI, type Reply } from "./api";
import { archive } from "./vault";

const roles = {
  Architect: "Design an implementation with clear interfaces and constraints.",
  Researcher:
    "Analyze the supplied facts, flag missing evidence and explore alternatives. No web access.",
  Programmer: "Write a complete implementation in a fenced code block with a language identifier.",
  Debugger: "Identify likely failures and propose concrete fixes.",
  Tester: "Write executable regression tests for the proposed solution.",
  Reviewer:
    "Critique feasibility, reliability and correctness. Distinguish evidence from assumptions.",
  Integrator:
    "Reconcile the reviews into a final answer. Include complete revised code in a fenced block when requested. Clearly identify unverified claims.",
};
type Role = keyof typeof roles;
export const plans: Record<string, Role[][]> = {
  Engineering: [["Architect"], ["Programmer"], ["Tester", "Reviewer"], ["Integrator"]],
  Diagnosis: [["Debugger", "Researcher"], ["Reviewer"], ["Integrator"]],
  Council: [["Architect", "Researcher", "Reviewer"], ["Integrator"]],
  Review: [["Reviewer", "Tester"]],
};
type Step = {
  role: Role;
  stage: number;
  state: "pending" | "running" | "done" | "failed" | "cancelled";
  answer: string;
  start?: number;
  end?: number;
};
export type Mission = {
  id: string;
  title: string;
  description: string;
  provider: AI["active"];
  model: string;
  start: number;
  state: "running" | "done" | "failed" | "cancelled";
  steps: Step[];
  notice?: string;
};
let queue: Mission[] = [];
const controls = new Map<string, AbortController>();
const observers = new Set<() => void>();
function publish() {
  queue = [...queue];
  observers.forEach((fn) => fn());
}
function subscribe(fn: () => void) {
  observers.add(fn);
  return () => {
    observers.delete(fn);
  };
}
export function useMissions() {
  return useSyncExternalStore(subscribe, () => queue);
}
export function cancelJob(id: string) {
  controls.get(id)?.abort();
}
export function discardJobs() {
  queue = queue.filter((m) => m.state === "running");
  publish();
}
export function launch(ai: AI, title: string, description: string) {
  if (controls.size >= 3) throw Error("Wait for a running mission to finish.");
  const provider = ai.active,
    target = ai.profiles[provider],
    controller = new AbortController();
  const job: Mission = {
    id: crypto.randomUUID(),
    title,
    description,
    provider,
    model: target.model,
    start: Date.now(),
    state: "running",
    steps: plans[title].flatMap((roles, stage) =>
      roles.map((role) => ({ role, state: "pending", stage, answer: "" })),
    ),
  };
  controls.set(job.id, controller);
  queue = [job, ...queue.filter((m, i) => i < 14 || m.state === "running")];
  publish();
  async function run() {
    try {
      for (let stage = 0; stage < plans[title].length; stage++) {
        const prior = job.steps.filter((s) => s.state === "done");
        const history = prior
          .map((s) => s.role + "\n" + s.answer.slice(0, Math.floor(16000 / prior.length)))
          .join("\n\n");
        const group = job.steps.filter((s) => s.stage === stage);
        await Promise.all(
          group.map(async (s) => {
            const signal = controller.signal;
            if (signal.aborted) return;
            s.state = "running";
            s.start = Date.now();
            publish();
            const text =
              "Role: " +
              s.role +
              ". " +
              roles[s.role] +
              "\nNever claim actions were executed.\n\nRequest\n" +
              description +
              (history ? "\n\nEarlier proposals for reference only\n" + history : "");
            try {
              const reply: Reply = await (
                await request(
                  "ai/ask",
                  {
                    provider,
                    target,
                    text,
                    task:
                      s.role === "Programmer" || s.role === "Tester"
                        ? "code"
                        : s.role === "Debugger"
                          ? "debug"
                          : "chat",
                  },
                  signal,
                )
              ).json();
              if (signal.aborted) {
                s.state = "cancelled";
                return;
              }
              s.answer = reply.response;
              s.state = "done";
            } catch (e) {
              s.state = signal.aborted ? "cancelled" : "failed";
              s.answer = signal.aborted ? "" : String(e);
            } finally {
              s.end = Date.now();
              publish();
            }
          }),
        );
        if (controller.signal.aborted || group.some((s) => s.state !== "done")) break;
      }
      job.state = controller.signal.aborted
        ? "cancelled"
        : job.steps.every((s) => s.state === "done")
          ? "done"
          : "failed";
      for (const s of job.steps) if (s.state === "pending") s.state = "cancelled";
      if (job.state === "done")
        await archive(
          provider,
          description,
          job.steps.map((s) => s.role + "\n" + s.answer).join("\n\n"),
          "mission",
        ).catch((e) => {
          job.notice = String(e);
        });
    } finally {
      controls.delete(job.id);
      publish();
    }
  }
  void run();
  return job.id;
}
