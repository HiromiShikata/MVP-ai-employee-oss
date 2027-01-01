// The task revision feature is behind a build-time flag. It stays off unless
// VITE_TASK_REVISION_ENABLED is "true" when the web app is built, and the worker
// must have TASK_REVISION_ENABLED set to "true" for requests to be accepted.
export function taskRevisionEnabled(): boolean {
  return import.meta.env.VITE_TASK_REVISION_ENABLED === "true";
}
