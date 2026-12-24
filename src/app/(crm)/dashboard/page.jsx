import RequirePermission from "@/components/layout/RequirePermission";
import OpenFirstPage from "@/components/layout/OpenFirstPage";
import DashboardView from "@/components/dashboard/DashboardView";

export const metadata = { title: "Dashboard" };

export default function Page() {
  return (
    <RequirePermission permission="dashboard.view" fallback={<OpenFirstPage />}>
      <DashboardView />
    </RequirePermission>
  );
}
