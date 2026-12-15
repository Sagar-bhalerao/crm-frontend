"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Search, Trash2 } from "lucide-react";
import { businessUnitService, quotationService } from "@/services/admin";
import { useAction } from "@/hooks/useAction";
import { useDebounce } from "@/hooks/useDebounce";
import * as bookingService from "@/services/bookingService";
import { Button, Field, Input, Modal, Select, Spinner, Textarea } from "@/components/ui";
import { cx } from "@/lib/utils";

const money = (n) =>
  `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const num = (v) => Number(v) || 0;
const round2 = (n) => Math.round(n * 100) / 100;
const pct = (v) => Math.min(100, Math.max(0, num(v)));

/**
 * "YYYY-MM-DD" in local time. Dates from the API arrive as UTC timestamps
 * ("2026-12-09T18:30:00.000Z" for 10 Dec in India), so slicing the string
 * would give the day before.
 */
function toDateInput(v) {
  if (!v) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const formatDate = (ymd) =>
  new Date(`${ymd}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** A fortnight from today, as the default validity. */
function defaultValidUntil() {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return toDateInput(d);
}

// 18% is the usual rate for park entry; picking a catalogue product replaces it
const DEFAULT_GST = "18";

const EMPTY_ROW = {
  businessUnit: "",
  productName: "",
  sku: "",
  mrp: "",
  basePrice: "",
  discountPercent: "",
  additionalDiscountPercent: "",
  qty: "1",
  gstPercent: DEFAULT_GST,
  minimumGuarantee: "",
};

/**
 * Everything worked out from what was typed, per unit and for the row.
 *   Discount       = discount % + additional %, so 15% and 25% make 40%
 *   Offer price    = base × (1 − discount)
 *   Billed qty     = the larger of quantity and minimum guarantee
 *   Sub total      = offer price × billed qty (before GST)
 *   GST amount     = sub total × GST %
 * Display only: the API recalculates on save.
 */
export function priceRow(row) {
  const base = num(row.basePrice);
  const discount = Math.min(100, pct(row.discountPercent) + pct(row.additionalDiscountPercent));
  const offer = base * (1 - discount / 100);
  const billedQty = Math.max(num(row.qty), num(row.minimumGuarantee));
  const subTotal = round2(offer * billedQty);
  return {
    offerPrice: round2(offer),
    discountAmount: round2(base - offer),
    billedQty,
    totalDiscount: round2((base - offer) * billedQty),
    subTotal,
    gstAmount: round2((subTotal * pct(row.gstPercent)) / 100),
  };
}

export default function QuotationBuilder({ open, lead, previous, onClose, onSaved }) {
  // Parks with business units price from the ticketing catalogue; other
  // brands keep pricing from their own rate card
  // Locations with business units price from the ticketing catalogue; others
  // keep pricing from their own rate card. null while the units load.
  const [units, setUnits] = useState(null);
  const businessUnits = useMemo(() => (units || []).map((u) => u.name), [units]);
  const catalogMode = businessUnits.length > 0;

  useEffect(() => {
    if (!open) return;
    setUnits(null);
    businessUnitService.forLead(lead.id).then(setUnits).catch(() => setUnits([]));
  }, [open, lead.id]);
  // Park prices depend on the day, so search for the event date (today if the lead has none)
  const visitDate = toDateInput(lead.eventDate) || toDateInput(new Date());

  const [rateCard, setRateCard] = useState(null);
  const [items, setItems] = useState([]);
  const [validUntil, setValidUntil] = useState(defaultValidUntil());
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState([]);
  const [run, busy] = useAction();

  // Start from the previous version when revising, otherwise one empty row
  useEffect(() => {
    if (!open) return;
    setErrors([]);
    setItems(
      previous?.items?.length
        ? previous.items.map((i) => ({
          ...EMPTY_ROW,
          businessUnit: i.businessUnit || "",
          productName: i.productName || i.description,
          sku: i.sku || "",
          basePrice: String(i.basePrice ?? i.rate),
          discountPercent: i.discountPercent ? String(i.discountPercent) : "",
          additionalDiscountPercent: i.additionalDiscountPercent ? String(i.additionalDiscountPercent) : "",
          qty: String(i.quantity ?? i.qty),
          // Older versions only have one rate for the whole quotation
          gstPercent: String(Number(i.gstPercent ?? previous.taxRate ?? DEFAULT_GST)),
          minimumGuarantee: i.minimumGuarantee ? String(i.minimumGuarantee) : "",
        }))
        : [{ ...EMPTY_ROW, businessUnit: businessUnits.length === 1 ? businessUnits[0] : "" }]
    );
    setValidUntil(toDateInput(previous?.validUntil) || defaultValidUntil());
    setNotes(previous?.notes || "");

    if (!catalogMode) {
      setRateCard(null);
      quotationService.rateCardForLead(lead.id).then(setRateCard).catch(() => setRateCard([]));
    }
  }, [open, lead.id, previous, catalogMode, businessUnits]);

  const setRow = (index, patch) =>
    setItems((list) => list.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const addRow = () =>
    setItems((list) => [...list, { ...EMPTY_ROW, businessUnit: list.at(-1)?.businessUnit || "" }]);
  const removeRow = (index) => setItems((list) => list.filter((_, i) => i !== index));

  // Picking a product fills its price and GST; discounts and quantity stay as typed
  const pickProduct = (index, product) => {
    const hasGst = product.cgst != null || product.sgst != null;
    setRow(index, {
      productName: product.title,
      sku: product.sku || "",
      mrp: product.mrp ?? "",
      basePrice: String(product.sellingPrice ?? ""),
      ...(hasGst ? { gstPercent: String(num(product.cgst) + num(product.sgst)) } : {}),
      ...(product.suggestedQty ? { qty: String(product.suggestedQty) } : {}),
    });
  };

  /** Where the Product name box looks things up. */
  const searchProducts = async (q, row) => {
    if (catalogMode) {
      return bookingService.getProducts({ destination: row.businessUnit, visitDate, searchTerm: q });
    }
    const needle = q.toLowerCase();
    return (rateCard || [])
      .filter((r) => !r.blocked && r.name.toLowerCase().includes(needle))
      .slice(0, 20)
      .map((r) => ({
        sku: r.code,
        title: r.name,
        ticketType: r.unit === "per_guest" ? "Per guest" : r.category,
        sellingPrice: r.rate,
        suggestedQty: r.suggestedQty,
      }));
  };

  const priced = items.map(priceRow);
 
  const sum = (key) => round2(priced.reduce((s, p) => s + p[key], 0));
  const itemsTotal = sum("subTotal");
  const itemDiscounts = sum("totalDiscount");
  const gstTotal = sum("gstAmount");
  // Intra-state supply: GST is split equally between CGST and SGST
  const cgst = round2(gstTotal / 2);
  const sgst = round2(gstTotal - cgst);
  const total = round2(itemsTotal + gstTotal);
  // With one rate across every row the totals can name it; mixed rates show amounts only
  const rates = [...new Set(items.map((r) => pct(r.gstPercent)))];
  const halfRate = rates.length === 1 ? ` (${rates[0] / 2}%)` : "";

  function validate() {
    const found = [];
    items.forEach((row, i) => {
      const n = `Row ${i + 1}`;
      if (catalogMode && !row.businessUnit) found.push(`${n}: choose a business unit`);
      if (!row.productName.trim()) found.push(`${n}: enter a product`);
      if (!(num(row.basePrice) > 0)) found.push(`${n}: enter the base price`);
      if (!(num(row.qty) > 0)) found.push(`${n}: enter a quantity`);
      if (String(row.gstPercent).trim() === "") found.push(`${n}: enter GST % (0 if none applies)`);
      if (catalogMode && !(num(row.minimumGuarantee) > 0)) found.push(`${n}: enter the minimum guarantee`);
      if ([row.discountPercent, row.additionalDiscountPercent, row.gstPercent].some((v) => num(v) > 100)) {
        found.push(`${n}: a percentage can't be more than 100`);
      }
            if (num(row.discountPercent) + num(row.additionalDiscountPercent) > 100) {
        found.push(`${n}: the two discounts together can't be more than 100%`);
      }
    });
    if (items.length === 0) found.push("Add at least one item.");
    return found;
  }

  const submit = async (e) => {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    if (found.length) return;

    const payload = {
      items: items.map((row) => ({
        businessUnit: row.businessUnit || null,
        productName: row.productName.trim(),
        sku: row.sku || null,
        basePrice: num(row.basePrice),
        discountPercent: num(row.discountPercent),
        additionalDiscountPercent: num(row.additionalDiscountPercent),
        quantity: num(row.qty),
        minimumGuarantee: num(row.minimumGuarantee) || null,
        gstPercent: pct(row.gstPercent),
      })),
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

  const loadingRateCard = !catalogMode && rateCard === null;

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
      <form id="quotation-form" onSubmit={submit} noValidate className="grid gap-5">
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="label mb-0">Items</p>
            <p className="meta">
              {catalogMode
                ? `Type a product name or PLU code. Prices are for ${formatDate(visitDate)}${lead.eventDate ? "" : " (no event date on this lead)"}.`
                : "Type a product name to pick from this location's rate card."}
            </p>
          </div>

          {loadingRateCard ? (
            <Spinner />
          ) : (
            <div className="overflow-x-auto rounded-md border border-line">
              <table className="w-full min-w-[1340px] border-collapse text-sm">
                <thead className="bg-subtle text-left text-xs text-muted">
                  <tr>
                    <th className="w-8 px-2 py-2 font-medium">#</th>
                    {catalogMode && <th className="w-[170px] px-2 py-2 font-medium">Business unit *</th>}
                    <th className="min-w-[240px] px-2 py-2 font-medium">Product name *</th>
                    <th className="w-[110px] px-2 py-2 text-right font-medium">Base price *</th>
                    <th className="w-[90px] px-2 py-2 text-right font-medium">Discount %</th>
                    <th className="w-[100px] px-2 py-2 text-right font-medium">Additional %</th>
                    <th className="w-[105px] px-2 py-2 text-right font-medium">Discount amt.</th>
                    <th className="w-[105px] px-2 py-2 text-right font-medium">Offer price</th>
                    <th className="w-[85px] px-2 py-2 text-right font-medium">Quantity *</th>
                    <th className="w-[100px] px-2 py-2 text-right font-medium">GST % *</th>
                    <th className="w-[110px] px-2 py-2 text-right font-medium">Total discount</th>
                    <th className="w-[100px] px-2 py-2 text-right font-medium">Min. guarantee{catalogMode && " *"}</th>
                    <th className="w-[120px] px-2 py-2 text-right font-medium">Sub total</th>
                    <th className="w-10 px-2 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((row, index) => {
                    const p = priced[index];
                    return (
                      <tr key={index} className="border-t border-line align-top">
                        <td className="px-2 py-2.5 text-xs text-muted">{index + 1}</td>

                        {catalogMode && (
                          <td className="px-2 py-1.5">
                            <Select
                              aria-label={`Business unit, row ${index + 1}`}
                              value={row.businessUnit}
                              onChange={(e) => setRow(index, { businessUnit: e.target.value })}
                              placeholder="Choose"
                              options={businessUnits.map((u) => ({ value: u, label: u }))}
                            />
                          </td>
                        )}

                        <td className="px-2 py-1.5">
                          <ProductSearch
                            label={`Product name, row ${index + 1}`}
                            value={row.productName}
                            disabled={catalogMode && !row.businessUnit}
                            placeholder={catalogMode && !row.businessUnit ? "Choose a business unit first" : "Search or type"}
                            onChange={(text) => setRow(index, { productName: text, sku: "" })}
                            onPick={(product) => pickProduct(index, product)}
                            search={(q) => searchProducts(q, row)}
                          />
                          {row.mrp !== "" && num(row.mrp) > num(row.basePrice) && (
                            <p className="meta mt-1">MRP {money(row.mrp)}</p>
                          )}
                        </td>

                        <NumberCell label="Base price" value={row.basePrice} onChange={(v) => setRow(index, { basePrice: v })} />
                        <NumberCell label="Discount %" value={row.discountPercent} max={100} onChange={(v) => setRow(index, { discountPercent: v })} />
                        <NumberCell label="Additional discount %" value={row.additionalDiscountPercent} max={100} onChange={(v) => setRow(index, { additionalDiscountPercent: v })} />
                        <ReadOnlyCell value={money(p.discountAmount)} muted={!p.discountAmount} />
                        <ReadOnlyCell value={money(p.offerPrice)} />
                        <NumberCell label="Quantity" value={row.qty} step={1} onChange={(v) => setRow(index, { qty: v })} />
                        <NumberCell
                          label="GST %"
                          value={row.gstPercent}
                          max={100}
                          onChange={(v) => setRow(index, { gstPercent: v })}
                          hint={p.gstAmount > 0 ? money(p.gstAmount) : undefined}
                        />
                        <ReadOnlyCell value={money(p.totalDiscount)} muted={!p.totalDiscount} />
                        <NumberCell
                          label="Minimum guarantee"
                          value={row.minimumGuarantee}
                          step={1}
                          onChange={(v) => setRow(index, { minimumGuarantee: v })}
                          hint={p.billedQty > num(row.qty) ? `Billed for ${p.billedQty}` : undefined}
                        />
                        <ReadOnlyCell value={money(p.subTotal)} strong />

                        <td className="px-1 py-1.5">
                          <Button variant="ghost" iconOnly icon={Trash2} onClick={() => removeRow(index)} disabled={items.length === 1}>
                            Remove row {index + 1}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-2">
            <Button size="sm" icon={Plus} onClick={addRow}>Add item</Button>
          </div>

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

          <dl className="grid content-start gap-1.5 rounded-md bg-subtle p-4 text-sm">
            <Row label="Sub total (before GST)" value={money(itemsTotal)} />
            {itemDiscounts > 0 && <Row label="Discounts given" value={money(itemDiscounts)} muted />}
            <Row label={`CGST${halfRate}`} value={money(cgst)} />
            <Row label={`SGST${halfRate}`} value={money(sgst)} />
            <div className="mt-1 flex justify-between border-t border-line pt-2 text-[15px] font-semibold text-ink">
              <dt>Total</dt>
              <dd>{money(total)}</dd>
            </div>
          </dl>
        </div>
      </form>
    </Modal>
  );
}

function NumberCell({ label, value, onChange, max, step = "any", hint }) {
  return (
    <td className="px-2 py-1.5">
      <Input
        aria-label={label}
        type="number"
        inputMode="decimal"
        min={0}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="text-right"
      />
      {hint && <p className="meta mt-1 text-right">{hint}</p>}
    </td>
  );
}

/** Worked out from the row; shown like an input so the columns line up, but not editable. */
function ReadOnlyCell({ value, strong, muted }) {
  return (
    <td className="px-2 py-1.5">
      <output
        className={cx(
          "flex h-9 items-center justify-end rounded-md bg-subtle px-2 tabular-nums",
          strong ? "font-semibold text-ink" : muted ? "text-muted" : "text-ink"
        )}
      >
        {value}
      </output>
    </td>
  );
}

function Row({ label, value, muted }) {
  return (
    <div className={cx("flex justify-between", muted ? "text-muted" : "text-body")}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/**
 * Product name with search-as-you-type. Typing still works on its own, so a
 * product missing from the catalogue can be entered by hand. Results open in
 * a layer above the dialog, so the table's sideways scroll can't clip them.
 */
function ProductSearch({ label, value, onChange, onPick, search, disabled, placeholder }) {
  const inputRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [state, setState] = useState("idle"); // idle | loading | error
  const [active, setActive] = useState(-1);
  const [box, setBox] = useState(null);
  const query = useDebounce(value, 300);
  const typed = useRef(false);

  // Search only after the person types, not when a row is filled in for them
  useEffect(() => {
    if (!typed.current || query.trim().length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setState("loading");
    search(query.trim())
      .then((list) => {
        if (cancelled) return;
        setResults(list || []);
        setActive(-1);
        setState("idle");
      })
      .catch(() => !cancelled && setState("error"));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // Keep the layer under the input while the dialog or table scrolls
  useEffect(() => {
    if (!open) return undefined;
    const place = () => inputRef.current && setBox(inputRef.current.getBoundingClientRect());
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  const choose = (product) => {
    typed.current = false;
    onPick(product);
    setOpen(false);
    setResults([]);
  };

  const onKeyDown = (e) => {
    if (!open || results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault(); // pick, don't submit the form
      choose(results[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const showLayer = open && box && query.trim().length >= 2 && (state !== "idle" || results.length > 0 || typed.current);

  return (
    <>
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
        <Input
          ref={inputRef}
          aria-label={label}
          role="combobox"
          aria-expanded={showLayer}
          aria-autocomplete="list"
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          className="pl-8"
          onChange={(e) => {
            typed.current = true;
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => value && typed.current && setOpen(true)}
          // Let a click on a result land before the layer closes
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
        />
      </div>

      {showLayer &&
        createPortal(
          <ul
            role="listbox"
            className="fixed z-[70] max-h-72 overflow-y-auto rounded-md border border-line bg-surface py-1 shadow-lg"
            style={{ top: box.bottom + 4, left: box.left, width: Math.max(box.width, 380) }}
          >
            {state === "loading" && <li className="px-3 py-2 text-[13px] text-muted">Searching…</li>}
            {state === "error" && (
              <li className="px-3 py-2 text-[13px] text-danger">Search isn't available right now. Type the name and price by hand.</li>
            )}
            {state === "idle" && results.length === 0 && (
              <li className="px-3 py-2 text-[13px] text-muted">No match. Keep typing to enter it by hand.</li>
            )}
            {state === "idle" &&
              results.map((product, i) => (
                <li
                  key={`${product.sku || product.title}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(product);
                  }}
                  onMouseEnter={() => setActive(i)}
                  className={cx("flex cursor-pointer items-start justify-between gap-3 px-3 py-2", i === active && "bg-subtle")}
                >
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium text-ink">{product.title}</span>
                    <span className="meta block">
                      {[product.ticketType, product.sku && `SKU ${product.sku}`].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[13px] font-semibold text-ink">{money(product.sellingPrice)}</span>
                    {product.mrp > product.sellingPrice && (
                      <span className="meta block line-through">{money(product.mrp)}</span>
                    )}
                  </span>
                </li>
              ))}
          </ul>,
          document.body
        )}
    </>
  );
}