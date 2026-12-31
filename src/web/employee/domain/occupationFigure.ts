export type OccupationFigure = "engineer" | "support";

export function occupationFigureOf(occupationName: string): OccupationFigure {
  return occupationName.includes("サポート") ? "support" : "engineer";
}
