export const EXTERNAL_SERVICE_IDS = [
  "slack",
  "google_chat",
  "microsoft_teams",
] as const;
export type ExternalServiceId = (typeof EXTERNAL_SERVICE_IDS)[number];

export type ExternalService = {
  id: ExternalServiceId;
  name: string;
};
