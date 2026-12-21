"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { P } from "@/config/permissions";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { useAction } from "@/hooks/useAction";
import { billingProfileService, locationService } from "@/services/admin";
import { Button, ErrorState, Field, Input, Panel, Select, Skeleton, Textarea } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

const EMPTY = {
  legalName: "", gstin: "", pan: "", cin: "", serviceCategory: "",
  bankName: "", accountNumber: "", accountType: "Current", bankBranch: "", branchAddress: "", ifsc: "", micr: "",
  declaration: "", registeredOffice: "", corporateOffice: "", website: "", email: "",
};

const ACCOUNT_TYPES = ["Current", "Savings", "Cash credit", "Overdraft"].map((t) => ({ value: t, label: t }));

// Same checks as the server, so mistakes show before saving
const CHECKS = {
  gstin: [/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "15 characters, like 27AAICA2573P1Z5"],
  pan: [/^[A-Z]{5}\d{4}[A-Z]$/, "10 characters, like AAICA2573P"],
  cin: [/^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/, "21 characters, like L92490MH2010PLC199925"],
  ifsc: [/^[A-Z]{4}0[A-Z0-9]{6}$/, "11 characters, like HDFC0000463"],
  micr: [/^\d{9}$/, "9 digits"],
  accountNumber: [/^\d{6,18}$/, "6 to 18 digits"],
  email: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "a valid email address"],
};
const UPPERCASE = ["gstin", "pan", "cin", "ifsc"];

/**
 * Configuration → Billing details: the seller's side of every proforma
 * invoice for a location. Legal entity, tax numbers, bank account, offices,
 * the jurisdiction line and the signed stamp.
 */
export default function BillingDetailsTab() {
  const { can } = useAuth();
  const toast = useToast();
  const canManage = can(P.SETTINGS_MANAGE);
  const fileInput = useRef(null);

  const [locations, setLocations] = useState([]);
  const [locationId, setLocationId] = useState("");
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [loadError, setLoadError] = useState(null);
  const [stampUrl, setStampUrl] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [run, saving] = useAction();

  useEffect(() => {
    locationService.listLocations({ status: 1, pageSize: 100, sort: "name:asc" }).then((r) => {
      setLocations(r.items);
      setLocationId((current) => current || String(r.items[0]?.id || ""));
    });
  }, []);

  const showStamp = async (id, hasStamp) => {
    setStampUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
    if (hasStamp) setStampUrl(await billingProfileService.stampObjectUrl(id));
  };

  const load = async () => {
    if (!locationId) return;
    setProfile(null);
    setLoadError(null);
    setErrors({});
    try {
      const p = await billingProfileService.getBillingProfile(locationId);
      setProfile(p);
      setForm(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, p[k] || EMPTY[k]])));
      showStamp(locationId, Boolean(p.stampPath));
    } catch (err) {
      setLoadError(err);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationId]);

  const set = (key) => (e) => {
    const value = UPPERCASE.includes(key) ? e.target.value.toUpperCase() : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((p) => ({ ...p, [key]: undefined }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    for (const [key, [re, hint]] of Object.entries(CHECKS)) {
      const value = form[key].trim();
      if (value && !re.test(value)) found[key] = `Should be ${hint}.`;
    }
    setErrors(found);
    if (Object.keys(found).length) return;

    const payload = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()]));
    const saved = await run(() => billingProfileService.saveBillingProfile(locationId, payload), {
      success: "Billing details saved",
      successDescription: "New proforma invoices will use them. Regenerate a PI's PDF to update it.",
    });
    if (saved) setProfile(saved);
  };

  const upload = async (file) => {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return toast.error("Upload the stamp as a PNG or JPG image.");
    if (file.size > 2 * 1024 * 1024) return toast.error("The stamp image can be up to 2 MB.");
    setUploading(true);
    try {
      const saved = await billingProfileService.uploadStamp(locationId, file);
      setProfile(saved);
      showStamp(locationId, true);
      toast.success("Stamp uploaded");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploading(false);
    }
  };

  const removeStamp = async () => {
    const saved = await run(() => billingProfileService.removeStamp(locationId), { success: "Stamp removed" });
    if (saved) {
      setProfile(saved);
      showStamp(locationId, false);
    }
  };

  const field = (key, label, props = {}) => (
    <Field label={label} error={errors[key]} hint={props.hint}>
      {(p) =>
        props.rows ? (
          <Textarea {...p} rows={props.rows} value={form[key]} onChange={set(key)} placeholder={props.placeholder} disabled={!canManage} />
        ) : (
          <Input {...p} value={form[key]} onChange={set(key)} placeholder={props.placeholder} disabled={!canManage} maxLength={props.maxLength} />
        )
      }
    </Field>
  );

  return (
    <Panel
      title="Billing details"
      description="Printed on every proforma invoice for this location: who is billing, their tax numbers, where to pay, and the signed stamp."
      actions={
        <Select
          aria-label="Location"
          value={locationId}
          onChange={(e) => setLocationId(e.target.value)}
          options={locations.map((l) => ({ value: String(l.id), label: l.name }))}
          className="w-auto"
        />
      }
    >
      {loadError ? (
        <ErrorState error={loadError} onRetry={load} />
      ) : !profile ? (
        <div className="grid gap-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
      ) : (
        <form onSubmit={submit} noValidate className="grid gap-7">
          <Section title="Legal entity" description="Shown in the Note box and the signature line.">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">{field("legalName", "Legal name", { placeholder: "Imagicaaworld Entertainment Ltd." })}</div>
              {field("gstin", "GSTIN", { maxLength: 15 })}
              {field("pan", "PAN", { maxLength: 10 })}
              {field("cin", "CIN", { maxLength: 21 })}
              {field("serviceCategory", "Our category", { placeholder: "Business Auxiliary Service" })}
            </div>
          </Section>

          <Section title="Bank account for NEFT / RTGS" description="Where customers pay the advance.">
            <div className="grid gap-4 sm:grid-cols-2">
              {field("bankName", "Bank name", { placeholder: "HDFC Bank Limited" })}
              {field("accountNumber", "Account number", { maxLength: 18 })}
              <Field label="Account type">
                {(p) => <Select {...p} value={form.accountType} onChange={set("accountType")} options={ACCOUNT_TYPES} disabled={!canManage} />}
              </Field>
              {field("bankBranch", "Branch")}
              <div className="sm:col-span-2">{field("branchAddress", "Branch address", { rows: 2 })}</div>
              {field("ifsc", "IFSC code", { maxLength: 11 })}
              {field("micr", "MICR code", { maxLength: 9 })}
            </div>
          </Section>

          <Section title="On the invoice" description="The declaration and the company footer.">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                {field("declaration", "Declaration", { rows: 2, placeholder: "All disputes are subject to Mumbai jurisdiction." })}
              </div>
              {field("registeredOffice", "Registered office", { rows: 3 })}
              {field("corporateOffice", "Corporate office", { rows: 3 })}
              {field("website", "Website", { placeholder: "www.imagicaaworld.com" })}
              {field("email", "Email", { placeholder: "info@imagicaaworld.com" })}
            </div>
          </Section>

          <Section title="Signed stamp" description="Placed over “Authorised signatory”. A PNG with a transparent background looks best.">
            <div className="flex flex-wrap items-center gap-4">
              <div className="grid h-28 w-48 place-items-center rounded-md border border-dashed border-line bg-subtle">
                {stampUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={stampUrl} alt="Signed stamp" className="max-h-24 max-w-44 object-contain" />
                ) : (
                  <span className="meta">No stamp yet</span>
                )}
              </div>
              {canManage && (
                <div className="flex gap-2">
                  <Button size="sm" icon={ImagePlus} loading={uploading} onClick={() => fileInput.current?.click()}>
                    {profile.stampPath ? "Replace" : "Upload"}
                  </Button>
                  {profile.stampPath && (
                    <Button size="sm" variant="ghost" icon={Trash2} onClick={removeStamp}>Remove</Button>
                  )}
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      upload(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </div>
              )}
            </div>
          </Section>

          {canManage && (
            <div className="flex items-center justify-end gap-3 border-t border-line pt-4">
              {profile.updatedAt && <p className="meta mr-auto">Last saved {formatDateTime(profile.updatedAt)}</p>}
              <Button variant="primary" type="submit" loading={saving}>Save billing details</Button>
            </div>
          )}
        </form>
      )}
    </Panel>
  );
}

function Section({ title, description, children }) {
  return (
    <section className="grid gap-3">
      <div>
        <h3 className="section-title">{title}</h3>
        {description && <p className="meta">{description}</p>}
      </div>
      {children}
    </section>
  );
}
