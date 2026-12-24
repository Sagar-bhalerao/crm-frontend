"use client";

import { useEffect, useState } from "react";
import { FileText, Layers, Pencil, Plus, Power, PowerOff, RefreshCw, Trash2, X } from "lucide-react";
import { P } from "@/config/permissions";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { useAction } from "@/hooks/useAction";
import { businessUnitService, locationService } from "@/services/admin";
import {
  Button, ConfirmDialog, DropdownMenu, EmptyState, ErrorState, Field,
  Input, Modal, Panel, Select, Skeleton, StatusBadge, Textarea,
} from "@/components/ui";
import { formatDate } from "@/lib/format";

const STATUS_OPTIONS = [
  { value: "1", label: "Active" },
  { value: "0", label: "Inactive" },
];

// What a park's instructions usually cover; offered when a unit has none yet
const USUAL_HEADINGS = [
  "Park timings", "Entry", "Lockers", "Costume", "Rides",
  "Ticket collection", "Parking", "Ticket usage",
];

const POINTS_HINT = "One point per line. Each line becomes a bullet.";

/**
 * Configuration → Business units: the parks or zones at each location
 * (Theme Park, Water Park…), and the instructions and policies sent with
 * every quotation for them.
 */
export default function BusinessUnitsTab() {
  const { can } = useAuth();
  const toast = useToast();
  const canManage = can(P.BUSINESSUNIT_MANAGE);

  const [locations, setLocations] = useState([]);
  const [locationId, setLocationId] = useState("");
  const [units, setUnits] = useState(null);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [run, busy] = useAction();

  useEffect(() => {
    locationService.listLocations({ status: 1, pageSize: 100, sort: "name:asc" }).then((r) => {
      setLocations(r.items);
      setLocationId((current) => current || String(r.items[0]?.id || ""));
    });
  }, []);

  const load = async () => {
    if (!locationId) return;
    setError(null);
    setUnits(null);
    try {
      setUnits(await businessUnitService.listBusinessUnits({ locationId }));
    } catch (err) {
      setError(err);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationId]);

  const openPdf = async (unit) => {
    try {
      await businessUnitService.openInstructionsPdf(unit.id);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const regenerate = async (unit) => {
    const ok = await run(() => businessUnitService.generateInstructionsPdf(unit.id), { success: "Instructions PDF regenerated" });
    if (ok) load();
  };

  const toggleStatus = async (unit) => {
    const next = unit.status === 1 ? 0 : 1;
    const ok = await run(() => businessUnitService.setBusinessUnitStatus(unit.id, next), {
      success: next === 1 ? "Business unit activated" : "Business unit deactivated",
    });
    if (ok) load();
  };

  const confirmDelete = async () => {
    const ok = await run(() => businessUnitService.deleteBusinessUnit(deleting.id), { success: "Business unit deleted" });
    setDeleting(null);
    if (ok) load();
  };

  const menu = (unit) => [
    canManage && { key: "edit", label: "Edit", icon: Pencil, onClick: () => setForm({ unit }) },
    unit.pdfPath && { key: "pdf", label: "View instructions PDF", icon: FileText, onClick: () => openPdf(unit) },
    canManage && { key: "regen", label: "Regenerate PDF", icon: RefreshCw, onClick: () => regenerate(unit) },
    canManage && {
      key: "status",
      label: unit.status === 1 ? "Deactivate" : "Activate",
      icon: unit.status === 1 ? PowerOff : Power,
      onClick: () => toggleStatus(unit),
      separator: true,
    },
    canManage && { key: "delete", label: "Delete", icon: Trash2, tone: "danger", onClick: () => setDeleting(unit) },
  ];

  return (
    <div className="grid gap-4">
      <Panel
        title="Business units"
        description="The parks at each location, and the instructions and policies sent with their quotations."
        bodyClassName="p-0"
        actions={
          <div className="flex items-center gap-2">
            <Select
              aria-label="Location"
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              options={locations.map((l) => ({ value: String(l.id), label: l.name }))}
              className="w-auto"
            />
            {canManage && (
              <Button size="sm" variant="primary" icon={Plus} onClick={() => setForm({ unit: null })}>Add unit</Button>
            )}
          </div>
        }
      >
        {error ? (
          <ErrorState error={error} onRetry={load} />
        ) : !units ? (
          <div className="grid gap-2 p-4">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : units.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="No business units at this location"
            description="Without units, quotations here are priced from the location's rate card."
            action={canManage && <Button size="sm" variant="primary" onClick={() => setForm({ unit: null })}>Add unit</Button>}
          />
        ) : (
          <ul className="divide-y divide-line">
            {units.map((unit) => (
              <li key={unit.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-ink">{unit.displayName}</span>
                    {unit.status !== 1 && <StatusBadge status={unit.status} />}
                  </p>
                  <p className="meta">
                    {unit.displayName !== unit.name && <>Booking name: {unit.name} · </>}
                    {unit.instructions.length} instruction section{unit.instructions.length === 1 ? "" : "s"}
                    {unit.advancePercent != null && <> · {unit.advancePercent}% advance</>}
                  </p>
                  <p className="meta mt-0.5">
                    {unit.pdfPath ? (
                      <button type="button" onClick={() => openPdf(unit)} className="link">
                        Instructions PDF, updated {formatDate(unit.pdfGeneratedAt)}
                      </button>
                    ) : (
                      "No instructions PDF yet"
                    )}
                  </p>
                </div>
                <DropdownMenu items={menu(unit)} label={`Actions for ${unit.displayName}`} />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <BusinessUnitDialog state={form} locationId={locationId} onClose={() => setForm(null)} onSaved={load} />

      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete ${deleting?.displayName}?`}
        description="Past quotations keep the unit's name. Deactivate instead to stop offering it in new quotations."
        confirmLabel="Delete unit"
        tone="danger"
        loading={busy}
        onConfirm={confirmDelete}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

const EMPTY = {
  name: "", displayName: "", sortOrder: "0", status: "1",
  instructions: [], advancePercent: "", paymentTerms: "", cancellationPolicy: "", terms: "",
};

function BusinessUnitDialog({ state, locationId, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [run, busy] = useAction();
  const unit = state?.unit;

  useEffect(() => {
    if (!state) return;
    setErrors({});
    setForm(
      unit
        ? {
          name: unit.name,
          displayName: unit.displayName === unit.name ? "" : unit.displayName,
          sortOrder: String(unit.sortOrder ?? 0),
          status: String(unit.status),
          instructions: unit.instructions.map((s) => ({ heading: s.heading, body: s.body })),
          advancePercent: unit.advancePercent ?? "",
          paymentTerms: unit.paymentTerms,
          cancellationPolicy: unit.cancellationPolicy,
          terms: unit.terms,
        }
        : EMPTY
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setErrors((p) => ({ ...p, [key]: undefined }));
  };

  const setSection = (index, patch) =>
    setForm((f) => ({ ...f, instructions: f.instructions.map((s, i) => (i === index ? { ...s, ...patch } : s)) }));
  const addSection = (heading = "") =>
    setForm((f) => ({ ...f, instructions: [...f.instructions, { heading, body: "" }] }));
  const removeSection = (index) =>
    setForm((f) => ({ ...f, instructions: f.instructions.filter((_, i) => i !== index) }));

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (form.name.trim().length < 2) found.name = "Enter the name the booking system uses";
    if (form.advancePercent !== "" && (Number(form.advancePercent) < 0 || Number(form.advancePercent) > 100)) {
      found.advancePercent = "Between 0 and 100";
    }
    if (form.instructions.some((s) => !s.heading.trim())) found.instructions = "Give every section a heading, or remove it.";
    setErrors(found);
    if (Object.keys(found).length) return;

    const payload = {
      name: form.name.trim(),
      displayName: form.displayName.trim() || null,
      sortOrder: Number(form.sortOrder) || 0,
      status: Number(form.status),
      instructions: form.instructions.map((s) => ({ heading: s.heading.trim(), body: s.body.trim() })),
      advancePercent: form.advancePercent === "" ? null : Number(form.advancePercent),
      paymentTerms: form.paymentTerms.trim() || null,
      cancellationPolicy: form.cancellationPolicy.trim() || null,
      terms: form.terms.trim() || null,
      defaultSacCode: form.defaultSacCode.trim() || null

    };
    if (!unit) payload.locationId = Number(locationId);

    const saved = await run(
      () => (unit ? businessUnitService.updateBusinessUnit(unit.id, payload) : businessUnitService.createBusinessUnit(payload)),
      {
        success: unit ? "Business unit updated" : "Business unit added",
        successDescription: (u) => u.pdfError || (u.pdfPath ? "The instructions PDF is up to date." : undefined),
      }
    );
    if (saved) {
      onSaved();
      onClose();
    }
  };

  return (
    <Modal
      open={Boolean(state)}
      onClose={onClose}
      size="xl"
      title={unit ? `Edit ${unit.displayName}` : "Add business unit"}
      description="Saving rebuilds the instructions PDF, so new quotations always send the latest version."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" type="submit" form="business-unit-form" loading={busy}>
            {unit ? "Save changes" : "Add unit"}
          </Button>
        </>
      }
    >
      <form id="business-unit-form" onSubmit={submit} noValidate className="grid gap-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required error={errors.name} hint="Exactly as the booking system calls it, e.g. Theme Park.">
            {(p) => <Input {...p} value={form.name} onChange={set("name")} />}
          </Field>
          <Field label="Name for customers" hint="Shown in emails and PDFs, e.g. Imagicaa Theme Park.">
            {(p) => <Input {...p} value={form.displayName} onChange={set("displayName")} placeholder={form.name} />}
          </Field>
          <Field label="Sort order" hint="Lower numbers appear first in the quotation builder.">
            {(p) => <Input {...p} type="number" min={0} value={form.sortOrder} onChange={set("sortOrder")} />}
          </Field>
          <Field label="Status">
            {(p) => <Select {...p} value={form.status} onChange={set("status")} options={STATUS_OPTIONS} />}
          </Field>
        </div>

        <section className="grid gap-3 border-t border-line pt-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="section-title">Important instructions</h3>
              <p className="meta">Park timings, lockers, costume and the like. Empty sections are left out of the PDF.</p>
            </div>
            <Button size="sm" icon={Plus} onClick={() => addSection()}>Add section</Button>
          </div>

          {form.instructions.length === 0 && (
            <div className="rounded-md border border-dashed border-line p-4 text-center">
              <p className="meta mb-2">No sections yet.</p>
              <Button size="sm" onClick={() => USUAL_HEADINGS.forEach((h) => addSection(h))}>
                Start with the usual headings
              </Button>
            </div>
          )}

          {form.instructions.map((section, index) => (
            <div key={index} className="grid gap-2 rounded-md border border-line p-3">
              <div className="flex items-center gap-2">
                <Input
                  aria-label={`Section ${index + 1} heading`}
                  value={section.heading}
                  onChange={(e) => setSection(index, { heading: e.target.value })}
                  placeholder="Heading, e.g. Park timings"
                  className="font-medium"
                />
                <Button variant="ghost" iconOnly icon={X} onClick={() => removeSection(index)}>
                  Remove section {index + 1}
                </Button>
              </div>
              <Textarea
                aria-label={`Section ${index + 1} points`}
                rows={3}
                value={section.body}
                onChange={(e) => setSection(index, { body: e.target.value })}
                placeholder={POINTS_HINT}
              />
            </div>
          ))}
          {errors.instructions && <p className="field-error">{errors.instructions}</p>}
        </section>

        <section className="grid gap-4 border-t border-line pt-5 sm:grid-cols-[180px_1fr]">
          <h3 className="section-title sm:col-span-2">Payment and cancellation</h3>
          <Field label="Advance (%)" error={errors.advancePercent} hint="Of the quotation total.">
            {(p) => <Input {...p} type="number" min={0} max={100} value={form.advancePercent} onChange={set("advancePercent")} />}
          </Field>
          <Field label="Payment terms" hint={POINTS_HINT}>
            {(p) => <Textarea {...p} rows={3} value={form.paymentTerms} onChange={set("paymentTerms")} />}
          </Field>
          <Field label="Cancellation policy" hint={POINTS_HINT} className="sm:col-span-2">
            {(p) => (
              <Textarea
                {...p}
                rows={4}
                value={form.cancellationPolicy}
                onChange={set("cancellationPolicy")}
                placeholder={"More than 15 days before the visit: 10% of the advance is retained\n7 to 15 days before: 50% of the advance is retained"}
              />
            )}
          </Field>
        </section>

        <section className="border-t border-line pt-5">
          <Field label="Terms and conditions" hint={POINTS_HINT}>
            {(p) => <Textarea {...p} rows={4} value={form.terms} onChange={set("terms")} />}
          </Field>
        </section>
      </form>
    </Modal>
  );
}
