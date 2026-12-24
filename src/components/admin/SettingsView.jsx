"use client";

import { useEffect, useState } from "react";
import { Mail, MessageCircle, IndianRupee, Layers, Landmark } from "lucide-react";
import { P } from "@/config/permissions";
import { useAuth } from "@/context/AuthContext";
import { PageHeader, Tabs } from "@/components/ui";
import MessagingSettings from "./MessagingSettings";
import ReadOnlyNotice from "./ReadOnlyNotice";
import RateCardTab from "./RateCardTab";
import BusinessUnitsTab from "./BusinessUnitsTab";
import BillingDetailsTab from "./BillingDetailsTab";

const TABS = [
  { key: "whatsapp", view: P.SETTINGS_VIEW, manage: P.SETTINGS_MANAGE, label: <><MessageCircle size={15} />WhatsApp</> },
  { key: "email", view: P.SETTINGS_VIEW, manage: P.SETTINGS_MANAGE, label: <><Mail size={15} />Email</> },
  { key: "rates", view: P.RATECARD_VIEW, manage: P.RATECARD_MANAGE, label: <><IndianRupee size={15} />Rate card</> },
  { key: "units", view: P.BUSINESSUNIT_VIEW, manage: P.BUSINESSUNIT_MANAGE, label: <><Layers size={15} />Business units</> },
  { key: "billing", view: P.BILLING_VIEW, manage: P.BILLING_MANAGE, label: <><Landmark size={15} />Billing details</> },
];

/**
 * Configuration: how each brand and location sends WhatsApp messages and email.
 * The open tab is kept in the URL (?tab=email) so a refresh or shared link lands on it.
 */
export default function SettingsView() {
  const { can } = useAuth();
  const tabs = TABS.filter((t) => can(t.view));
  const [tab, setTab] = useState(tabs[0]?.key);
  const current = tabs.find((t) => t.key === tab);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("tab");
    if (tabs.some((t) => t.key === fromUrl)) setTab(fromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeTab = (key) => {
    setTab(key);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", key);
    window.history.replaceState(null, "", url);
  };

  return (
    <div className="page">
      <PageHeader
        title="Configuration"
        description="Messaging, prices, business units and billing details for each location."
      />

      {current && !can(current.manage) && <ReadOnlyNotice what="the configuration" />}

      <Tabs tabs={tabs} value={tab} onChange={changeTab} className="mb-4" />

      {tab === "whatsapp" && <MessagingSettings channel="whatsapp" />}
      {tab === "email" && <MessagingSettings channel="email" />}
      {tab === "rates" && <RateCardTab />}
      {tab === "units" && <BusinessUnitsTab />}
      {tab === "billing" && <BillingDetailsTab />}
    </div>
  );
}