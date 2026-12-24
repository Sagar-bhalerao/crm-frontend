"use client";

import { useEffect, useState } from "react";
import { DEFAULT_ADVANCE_PERCENT } from "@/config/app";
import { useAction } from "@/hooks/useAction";
import { businessUnitService, invoiceService, quotationService } from "@/services/admin";
import { Button, Field, Input, Modal, Spinner, Textarea } from "@/components/ui";
import PricedItemsTable, { TotalRow, TotalsPanel, money, rowFromItem, rowToPayload, totalsOf, validateRows } from "./PricedItemsTable";
import { toDateInput } from "./QuotationBuilder";

// Same checks as the server, so a typo shows before saving
const FORMATS = {
  billingGstin: [/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "Enter a valid 15-character GSTIN"],
  customerPan: [/^[A-Z]{5}[0-9]{4}[A-Z]$/, "Enter a valid 10-character PAN, like AAACQ6566G"],
  customerCin: [/^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/, "Enter a valid 21-character CIN"],
};
const UPPERCASE = ["billingGstin", "customerPan", "customerCin"];

const HEADER_KEYS = [
  "billingName", "billingGstin", "customerPan", "customerCin", "billingAddress", "contactPerson",
  "poNumber", "yourReference", "salesPerson", "segment", "agentName", "paymentTerms", "notes",
];

/** What the printed "Payment Mode" line says when nothing is typed: the server uses the same rule. */
function defaultPaymentTerms(total, advance) {
  if (!total || advance >= total) return "100% Advance Payment";
  if (!advance) return "Payment at the venue";
  return `${Math.round((advance / total) * 100)}% Advance Payment, balance at the venue`;
}

/**
 * Creating copies the lines from the quotation on the server, so only the
 * customer details, references and advance are asked for. Editing a draft
 * opens the lines as well, with the same row inputs as the quotation builder.
 */
export default function InvoiceEditor({ open, lead, invoice, quotation, replaces, onClose, onSaved }) {
  const editing = Boolean(invoice);
  const [form, setForm] = useState(null);
  const [items, setItems] = useState([]);
  const [units, setUnits] = useState(null);
  const [rateCard, setRateCard] = useState(null);
  const [errors, setErrors] = useState({});
  const [itemErrors, setItemErrors] = useState([]);
  const [run, busy] = useAction();

  const visitDate = toDateInput(lead.eventDate) || toDateInput(new Date());

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setItemErrors([]);
    const source = invoice || quotation;
    const total = Number(source?.total || 0);

    // A new version starts from the details of the one it replaces
    const from = invoice || replaces;
    setForm({
      billingName: from?.billingName || lead.companyName || lead.name,
      billingGstin: from?.billingGstin || lead.companyGstin || "",
      customerPan: from?.customerPan || "",
      customerCin: from?.customerCin || "",
      billingAddress: from?.billingAddress || "",
      contactPerson: from?.contactPerson || "",
      poNumber: from?.poNumber || "",
      yourReference: from?.yourReference || "",
      salesPerson: from?.salesPerson || lead.assignedToName || "",
      segment: from?.segment || lead.leadType || "",
      agentName: from?.agentName || "",
      paymentTerms: from?.paymentTerms || "",
      // Whole rupees: nobody asks a customer for ₹12,345.67
      advanceDue: String(invoice ? invoice.advanceDue : Math.round((total * DEFAULT_ADVANCE_PERCENT) / 100)),
      notes: from?.notes || "",
    });
    setItems(invoice?.items?.map((i) => rowFromItem(i, invoice.taxRate)) || []);

    // The lines need the location's business units and rate card to search products and packages
    if (editing) {
      setUnits(null);
      setRateCard(null);
      businessUnitService
        .forLead(lead.id)
        .catch(() => [])
        .then((list) => {
          setUnits(list);
          // Lines copied before SAC codes existed get their unit's default
          setItems((rows) =>
            rows.map((r) => (r.sacCode || !r.businessUnit
              ? r
              : { ...r, sacCode: list.find((u) => u.name === r.businessUnit)?.defaultSacCode || "" }))
          );
        });
      quotationService
        .rateCardForLead(lead.id)
        .catch(() => ({ items: [], packagesEnabled: false }))
        .then(setRateCard);
    }
  }, [open, invoice, quotation, replaces, lead, editing]);

  if (!form) return null;

  const set = (key) => (e) => {
    const value = UPPERCASE.includes(key) ? e.target.value.toUpperCase() : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((p) => ({ ...p, [key]: undefined }));
  };

  // Display only; the API recalculates on save
  const totals = editing ? totalsOf(items) : null;
  const total = editing ? totals.total : Number(quotation?.total || 0);
  const advance = Number(form.advanceDue) || 0;
  const catalogMode = Boolean(units?.length);
  const loadingLines = editing && (units === null || rateCard === null);

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (!form.billingName.trim()) found.billingName = "Enter the name to bill";
    for (const [key, [re, message]] of Object.entries(FORMATS)) {
      if (form[key].trim() && !re.test(form[key].trim())) found[key] = message;
    }
    if (advance < 0) found.advanceDue = "The advance can't be negative";
    // total is 0 when the quotation couldn't be loaded; the API checks it then
    if (total > 0 && advance > total) found.advanceDue = `The advance can't be more than the total of ${money(total)}`;

    const lineErrors = editing ? validateRows(items, { catalogMode, withSac: true }) : [];
    setErrors(found);
    setItemErrors(lineErrors);
    if (Object.keys(found).length || lineErrors.length) return;

    const payload = Object.fromEntries(HEADER_KEYS.map((k) => [k, form[k].trim()]));
    payload.advanceDue = advance;
    // Without it the server uses the newest quotation, not the one picked
    if (!editing && quotation) payload.quotationId = quotation.id;
    if (editing) payload.items = items.map((row) => rowToPayload(row, { withSac: true }));

    const saved = await run(
      () => (editing ? invoiceService.updateInvoice(invoice.id, payload) : invoiceService.createInvoice(lead.id, payload)),
      {
        success: (inv) => (editing ? `${inv.invoiceNumber} updated` : `Proforma invoice ${inv.invoiceNumber} created`),
        successDescription: (inv) => inv.pdfError || "The PDF is ready.",
      }
    );
    if (saved) {
      onSaved?.(saved);
      onClose();
    }
  };

  const field = (key, label, extra = {}) => (
    <Field label={label} required={extra.required} error={errors[key]} hint={errors[key] ? undefined : extra.hint} className={extra.className}>
      {(p) =>
        extra.rows ? (
          <Textarea {...p} rows={extra.rows} value={form[key]} onChange={set(key)} placeholder={extra.placeholder} />
        ) : (
          <Input {...p} value={form[key]} onChange={set(key)} maxLength={extra.maxLength} placeholder={extra.placeholder} />
        )
      }
    </Field>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size={editing ? "full" : "xl"}
      title={editing ? `Edit ${invoice.invoiceNumber}` : "Create proforma invoice"}
      description={
        editing
          ? "Only drafts can be changed. Once sent, cancel and reissue instead."
          : quotation
            ? `From ${quotation.quotationCode} v${quotation.version}, total ${money(quotation.total)}. The lines are copied from it.`
            : "From the current quotation. The lines are copied from it."
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" type="submit" form="invoice-form" loading={busy}>
            {editing ? "Save changes" : "Create invoice"}
          </Button>
        </>
      }
    >
      <form id="invoice-form" onSubmit={submit} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-6">
        {!editing && replaces && (
          <p className="rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning">
            This becomes the new version. {replaces.invoiceNumber} ({replaces.status}) will be marked superseded:
            it stays on record but can no longer be emailed or paid against.
          </p>
        )}

        <section className="grid gap-4">
          <h3 className="section-title">Customer</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {field("billingName", "Bill to", { required: true, className: "sm:col-span-2" })}
            {field("billingGstin", "GSTIN", { maxLength: 15, hint: "Leave empty for individual customers." })}
            {field("customerPan", "PAN", { maxLength: 10 })}
            {field("billingAddress", "Billing address", { rows: 2, className: "sm:col-span-2" })}
            {field("customerCin", "CIN", { maxLength: 21, hint: "For companies." })}
            {field("contactPerson", "Contact person", { placeholder: "Self" })}
          </div>
        </section>

        <section className="grid gap-4">
          <h3 className="section-title">References</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {field("poNumber", "P.O. No.", { maxLength: 60 })}
            {field("yourReference", "Your ref.", { maxLength: 120 })}
            {field("salesPerson", "Sales person", { maxLength: 150 })}
            {field("segment", "Segment", { maxLength: 60, placeholder: "Corporate" })}
            {field("agentName", "Agent", { maxLength: 150 })}
          </div>
        </section>

        {editing && (
          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="section-title">Items</h3>
              <p className="meta">
                {catalogMode ? "Type a product name or PLU code to search the park's tickets." : "Type a product name to pick from this location's rate card."}
                {" "}The SAC code prints after each line on the PDF.
              </p>
            </div>
            {loadingLines ? (
              <Spinner />
            ) : (
              <PricedItemsTable
                rows={items}
                onChange={setItems}
                units={units}
                rateCard={rateCard.items}
                packagesEnabled={rateCard.packagesEnabled}
                visitDate={visitDate}
                withSac
              />
            )}
            {itemErrors.length > 0 && (
              <ul className="mt-3 grid gap-0.5 rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger" role="alert">
                {itemErrors.map((e) => <li key={e}>{e}</li>)}
              </ul>
            )}
          </section>
        )}

        <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
          <div className="grid content-start gap-4 sm:grid-cols-2">
            <Field
              label="Advance due (₹)"
              required
              error={errors.advanceDue}
              hint={!errors.advanceDue && total > 0 ? `${Math.round((advance / total) * 100)}% of the total` : undefined}
            >
              {(p) => <Input {...p} type="number" min={0} value={form.advanceDue} onChange={set("advanceDue")} />}
            </Field>
            {field("paymentTerms", "Payment mode (printed)", {
              maxLength: 200,
              placeholder: defaultPaymentTerms(total, advance),
              hint: "Leave empty to use the suggestion.",
            })}
            {field("notes", "Notes for the customer", { rows: 2, className: "sm:col-span-2" })}
          </div>

          {editing ? (
            <TotalsPanel totals={totals}>
              <TotalRow label="Advance due" value={money(advance)} />
              <TotalRow label="Balance at venue" value={money(Math.max(0, total - advance))} />
            </TotalsPanel>
          ) : (
            <dl className="grid content-start gap-1.5 rounded-md bg-subtle p-4 text-sm">
              <div className="flex justify-between font-semibold text-ink">
                <dt>Total</dt>
                <dd>{money(total)}</dd>
              </div>
              <TotalRow label="Advance due" value={money(advance)} />
              <TotalRow label="Balance at venue" value={money(Math.max(0, total - advance))} />
            </dl>
          )}
        </div>
      </form>
    </Modal>
  );
}
