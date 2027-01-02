import { OperatorConsultationPage } from "../operatorConsultation";
import { OperatorCostPage } from "../operatorCost";
import { OperatorOccupationPage } from "../operatorOccupation";
import { OperatorTaskPage } from "../operatorTask";
import { PageHeading } from "../shared/adapter/presentation/PageHeading";
import { routeMatch } from "../shared/domain/route";
import { TenantCreatePage, TenantListPage } from "../tenant";

export function OperatorPage({ pathname }: { pathname: string }) {
  if (pathname === "/operator/tenants") return <TenantListPage />;
  if (pathname === "/operator/tenants/new") return <TenantCreatePage />;
  if (pathname === "/operator/occupations") return <OperatorOccupationPage />;
  if (pathname === "/operator/costs") return <OperatorCostPage />;
  const task = routeMatch("/operator/tasks/*", pathname);
  if (task) return <OperatorTaskPage taskId={task[0] ?? ""} />;
  if (pathname === "/operator/consultations") {
    return <OperatorConsultationPage consultationId={null} />;
  }
  const consultation = routeMatch("/operator/consultations/*", pathname);
  if (consultation) {
    return (
      <OperatorConsultationPage consultationId={consultation[0] ?? null} />
    );
  }
  return <PageHeading title="ページがありません" />;
}
