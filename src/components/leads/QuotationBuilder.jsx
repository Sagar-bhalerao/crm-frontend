"use client";

import { useEffect, useState } from "react";
import { businessUnitService, quotationService } from "@/services/admin";
import { useAction } from "@/hooks/useAction";
import { Button, Field, Input, Modal, Spinner, Textarea } from "@/components/ui";
import PricedItemsTable, { EMPTY_ROW, TotalsPanel, rowFromItem, rowToPayload, totalsOf, validateRows } from "./PricedItemsTable";

/**
 * "YYYY-MM-DD" in local time. Dates from the API arrive as UTC timestamps
 * ("2026-12-09T18:30:00.000Z" for 10 Dec in India), so slicing the string
 * would give the day before.
 */
export function toDateInput(v) {
  if (!v) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const formatDate = (ymd) =>
  new Date(`${ymd}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** A fortnight from today, as the default validity. */
function defaultValidUntil() {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return toDateInput(d);
}

export default function QuotationBuilder({ open, lead, previous, onClose, onSaved }) {
  // Locations with business units price from the ticketing catalogue; others
  // price from their own rate card. Packages come from the rate card for
  // either, on brands that use them. null while they load.
  const [units, setUnits] = useState(null);
  const [rateCard, setRateCard] = useState(null);
  const catalogMode = Boolean(units?.length);

  // Park prices depend on the day, so search for the event date (today if the lead has none)
  const visitDate = toDateInput(lead.eventDate) || toDateInput(new Date());

  const [items, setItems] = useState([]);
  const [validUntil, setValidUntil] = useState(defaultValidUntil());
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState([]);
  const [run, busy] = useAction();

  useEffect(() => {
    if (!open) return;
    setUnits(null);
    setRateCard(null);
    businessUnitService
      .forLead(lead.id)
      .catch(() => [])
      .then(setUnits);
    quotationService
      .rateCardForLead(lead.id)
      .catch(() => ({ items: [], packagesEnabled: false }))
      .then(setRateCard);
  }, [open, lead.id]);

  // Start from the previous version when revising, otherwise one empty row
  useEffect(() => {
    if (!open || units === null) return;
    setErrors([]);
    setItems(
      previous?.items?.length
        ? previous.items.map((i) => rowFromItem(i, previous.taxRate))
        : [{ ...EMPTY_ROW, businessUnit: units.length === 1 ? units[0].name : "" }]
    );
    setValidUntil(toDateInput(previous?.validUntil) || defaultValidUntil());
    setNotes(previous?.notes || "");
  }, [open, previous, units]);

  const totals = totalsOf(items);

  const submit = async (e) => {
    e.preventDefault();
    const found = validateRows(items, { catalogMode });
    setErrors(found);
    if (found.length) return;

    const payload = {
      items: items.map((row) => rowToPayload(row)),
      validUntil: validUntil || null,
      notes: notes.trim(),
    };

    const saved = await run(() => quotationService.createQuotation(lead.id, payload), {
      success: (q) => `Quotation ${q.quotationCode} v${q.version} created`,
      successDescription: (q) => (q.pdfError ? q.pdfError : "The PDF is ready."),
    });
    if (saved) {
      onSaved?.(saved);
      onClose();
    }
  };

  const loading = units === null || rateCard === null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="full"
      title={previous ? `Revise quotation (v${previous.version + 1})` : "Create quotation"}
      description={`${lead.name}, ${lead.guests || "?"} guests at ${lead.locationName}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" type="submit" form="quotation-form" loading={busy}>
            {previous ? "Save new version" : "Create quotation"}
          </Button>
        </>
      }
    >
      <form id="quotation-form" onSubmit={submit} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="label mb-0">Items</p>
            <p className="meta">
              {catalogMode
                ? `Type a product name or PLU code. Prices are for ${formatDate(visitDate)}${lead.eventDate ? "" : " (no event date on this lead)"}.`
                : "Type a product name to pick from this location's rate card."}
            </p>
          </div>

          {loading ? (
            <Spinner />
          ) : (
            <PricedItemsTable
              rows={items}
              onChange={setItems}
              units={units}
              rateCard={rateCard.items}
              packagesEnabled={rateCard.packagesEnabled}
              visitDate={visitDate}
            />
          )}

          {errors.length > 0 && (
            <ul className="mt-3 grid gap-0.5 rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger" role="alert">
              {errors.map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
        </div>

        {/* Terms and totals */}
        <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
          <div className="grid content-start gap-4 sm:grid-cols-[200px_1fr]">
            <Field label="Valid until">
              {(p) => <Input {...p} type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />}
            </Field>
            <Field label="Notes for the customer">
              {(p) => (
                <Textarea
                  {...p}
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Rates valid for the date and guest count shown."
                />
              )}
            </Field>
          </div>

          <TotalsPanel totals={totals} />
        </div>
      </form>
    </Modal>
  );
}
