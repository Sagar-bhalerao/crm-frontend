/**
 * Permission catalogue.
 *
 * The UI only ever checks permissions (never role names), so roles can be
 * edited later from the database without touching components.
 *
 * Lead visibility scope:
 *   lead.view            -> can open the leads module (sees leads assigned to them)
 *   lead.view.outlet     -> sees every lead in the outlets they belong to
 *   lead.view.all        -> sees every lead in the brands they belong to
 */
export const P = {
  LEAD_VIEW: "lead.view",
  LEAD_VIEW_OUTLET: "lead.view.outlet",
  LEAD_VIEW_ALL: "lead.view.all",
  LEAD_CREATE: "lead.create",
  LEAD_UPDATE: "lead.update",
  LEAD_ASSIGN: "lead.assign",
  LEAD_DELETE: "lead.delete",
  LEAD_FINALIZE: "lead.finalize",
  DASHBOARD_VIEW: "dashboard.view",
  FOLLOWUP_VIEW: "followup.view",
  FOLLOWUP_CREATE: "followup.create",
  QUOTATION_VIEW: "quotation.view",
  QUOTATION_CREATE: "quotation.create",
  INVOICE_VIEW: "invoice.view",
  INVOICE_CREATE: "invoice.create",
  MAIL_VIEW: "mail.view",
  MAIL_SEND: "mail.send",
  REPORT_VIEW: "report.view",
  BRAND_VIEW: "brand.view",
  BRAND_CREATE: "brand.create",
  BRAND_UPDATE: "brand.update",
  BRAND_DELETE: "brand.delete",
  LOCATION_VIEW: "location.view",
  LOCATION_CREATE: "location.create",
  LOCATION_UPDATE: "location.update",
  LOCATION_DELETE: "location.delete",
  USER_VIEW: "user.view",
  USER_CREATE: "user.create",
  USER_UPDATE: "user.update",
  USER_DELETE: "user.delete",
  ROLE_VIEW: "role.view",
  ROLE_CREATE: "role.create",
  ROLE_UPDATE: "role.update",
  ROLE_DELETE: "role.delete",
  SETTINGS_VIEW: "settings.view",
  SETTINGS_MANAGE: "settings.manage",
  RATECARD_VIEW: "ratecard.view",
  RATECARD_MANAGE: "ratecard.manage",
  BUSINESSUNIT_VIEW: "businessunit.view",
  BUSINESSUNIT_MANAGE: "businessunit.manage",
  BILLING_VIEW: "billing.view",
  BILLING_MANAGE: "billing.manage",
  DEMO_SIMULATE: "demo.simulate",
};

/** Any one of these opens the Configuration page; each tab then checks its own. */
export const CONFIGURATION_VIEW = [P.SETTINGS_VIEW, P.RATECARD_VIEW, P.BUSINESSUNIT_VIEW, P.BILLING_VIEW];

/** Grouped list used by the Roles & permissions screen. */
export const PERMISSION_GROUPS = [
  {
    label: "Leads",
    items: [
      { key: P.LEAD_VIEW, label: "View assigned leads" },
      { key: P.LEAD_VIEW_OUTLET, label: "View all leads in own outlets" },
      { key: P.LEAD_VIEW_ALL, label: "View all leads in own brands" },
      { key: P.LEAD_CREATE, label: "Create leads" },
      { key: P.LEAD_UPDATE, label: "Update leads and status" },
      { key: P.LEAD_ASSIGN, label: "Assign and reassign leads" },
      { key: P.LEAD_FINALIZE, label: "Finalize bookings" },
      { key: P.LEAD_DELETE, label: "Delete leads" },
      { key: P.DASHBOARD_VIEW, label: "View dashboard" },
      { key: P.FOLLOWUP_VIEW, label: "View follow-ups" },
      { key: P.FOLLOWUP_CREATE, label: "Log follow-ups" },
    ],
  },
  {
    label: "Quotations & invoices",
    items: [
      { key: P.QUOTATION_VIEW, label: "View quotations" },
      { key: P.QUOTATION_CREATE, label: "Create and share quotations" },
      { key: P.INVOICE_VIEW, label: "View proforma invoices" },
      { key: P.INVOICE_CREATE, label: "Generate proforma invoices" },
    ],
  },
  {
    label: "Email",
    items: [
      { key: P.MAIL_VIEW, label: "View lead emails" },
      { key: P.MAIL_SEND, label: "Send emails from own mailbox" },
    ],
  },
  {
    label: "Configuration",
    items: [
      { key: P.BRAND_VIEW, label: "View brands" },
      { key: P.BRAND_CREATE, label: "Create brands" },
      { key: P.BRAND_UPDATE, label: "Update brands and their status" },
      { key: P.BRAND_DELETE, label: "Delete brands" },
      { key: P.LOCATION_VIEW, label: "View locations" },
      { key: P.LOCATION_CREATE, label: "Create locations" },
      { key: P.LOCATION_UPDATE, label: "Update locations and their status" },
      { key: P.LOCATION_DELETE, label: "Delete locations" },
      { key: P.SETTINGS_VIEW, label: "View WhatsApp and mail configuration" },
      { key: P.SETTINGS_MANAGE, label: "Manage WhatsApp and mail configuration" },
      { key: P.RATECARD_VIEW, label: "View rate cards and packages" },
      { key: P.RATECARD_MANAGE, label: "Manage rate cards and packages" },
      { key: P.BUSINESSUNIT_VIEW, label: "View business units" },
      { key: P.BUSINESSUNIT_MANAGE, label: "Manage business units" },
      { key: P.BILLING_VIEW, label: "View billing details" },
      { key: P.BILLING_MANAGE, label: "Manage billing details" },
    ],
  },
  {
    label: "Administration",
    items: [
      { key: P.USER_VIEW, label: "View users" },
      { key: P.USER_CREATE, label: "Create users" },
      { key: P.USER_UPDATE, label: "Update users and set passwords" },
      { key: P.USER_DELETE, label: "Delete users" },
      { key: P.ROLE_VIEW, label: "View roles" },
      { key: P.ROLE_CREATE, label: "Create roles" },
      { key: P.ROLE_UPDATE, label: "Update roles and permissions" },
      { key: P.ROLE_DELETE, label: "Delete roles" },
      { key: P.REPORT_VIEW, label: "View reports" },
      { key: P.DEMO_SIMULATE, label: "Simulate website enquiries (prototype)" },
    ],
  },
];
