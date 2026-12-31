export function taskEmployeePhotoUrl(task: {
  employeeId?: string;
  employeePhotoKey?: string | null;
}): string | null {
  return task.employeeId && task.employeePhotoKey
    ? `/api/employees/${task.employeeId}/photo`
    : null;
}
