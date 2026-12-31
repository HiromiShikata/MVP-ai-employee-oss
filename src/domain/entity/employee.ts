export type Employee = {
  id: string;
  tenantId: string;
  name: string;
  occupationId: string;
  photoKey: string | null;
  createdAt: string;
};

export const EMPLOYEE_NAME_MAX_LENGTH = 50;
export const EMPLOYEE_PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const EMPLOYEE_PHOTO_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;
