import type { Actor } from "../../../../domain/entity/actor";
import type { Dependencies } from "../../../../domain/usecase/dependencies";
import { organizationVisibilityOf } from "../../../../domain/usecase/organizationVisibility";

export function scopedDependencies(dependencies: Dependencies, actor: Actor) {
  return {
    ...dependencies,
    users: organizationVisibilityOf(dependencies, actor),
  };
}
