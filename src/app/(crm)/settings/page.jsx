import RequirePermission from "@/components/layout/RequirePermission";
import SettingsView from "@/components/admin/SettingsView";
import { CONFIGURATION_VIEW } from "@/config/permissions";

export const metadata = { title: "Configuration" };

export default function Page() {
  return (
    <RequirePermission permission={CONFIGURATION_VIEW}>
      <SettingsView />
    </RequirePermission>
  );
}
