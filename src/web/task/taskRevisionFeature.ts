export function taskRevisionEnabled(): boolean {
  return import.meta.env.VITE_TASK_REVISION_ENABLED === "true";
}
