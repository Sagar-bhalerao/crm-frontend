"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { NAV_SECTIONS } from "@/config/navigation";
import { useAuth } from "@/context/AuthContext";
import { Spinner } from "@/components/ui";
import RequirePermission from "./RequirePermission";

/**
 * Login and the logo always lead to the dashboard. For a role without it,
 * open the first page in the menu they can use instead of a dead end.
 */
export default function OpenFirstPage() {
  const { can } = useAuth();
  const router = useRouter();
  const first = NAV_SECTIONS.flatMap((s) => s.items).find((i) => can(i.permission));

  useEffect(() => {
    if (first) router.replace(first.href);
  }, [first, router]);

  // No pages at all: show the usual "no access" message
  if (!first) return <RequirePermission />;
  return <div className="page"><Spinner label="Opening CRM" /></div>;
}
