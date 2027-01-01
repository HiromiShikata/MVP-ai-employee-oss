// The task container has no route to the internet and receives no environment
// variables, so a command the AI runs inside it cannot reach an outside service
// or read a key. The AI itself is called from the employee runner, not from here.
export const TASK_CONTAINER_START_OPTIONS = {
  enableInternet: false,
  instance: "basic",
} as const;
