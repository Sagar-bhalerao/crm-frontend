"use client";

import { Fragment, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Search, Trash2 } from "lucide-react";
import * as bookingService from "@/services/bookingService";
import { useDebounce } from "@/hooks/useDebounce";
import { Button, Input, Select } from "@/components/ui";
import { matchesPackage } from "@/lib/rateCard";
import { cx } from "@/lib/utils";

/**
 * The priced line items shared by the quotation builder and the proforma
 * invoice editor: business unit, product search, base price, two discounts,
 * quantity, GST and minimum guarantee, with everything else worked out.
 * Both screens use the same maths, so a PI made from a quotation matches it.
 */

export const money = (n) =>
  `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const num = (v) => Number(v) || 0;
export const round2 = (n) => Math.round(n * 100) / 100;
export const pct = (v) => Math.min(100, Math.max(0, num(v)));

// 18% is the usual rate for park entry; picking a catalogue product replaces it
export const DEFAULT_GST = "18";

export const EMPTY_ROW = {
  businessUnit: "",
  productName: "",
  sku: "",
  sacCode: "",
  mrp: "",
  basePrice: "",
  discountPercent: "",
  additionalDiscountPercent: "",
  qty: "1",
  gstPercent: DEFAULT_GST,
  minimumGuarantee: "",
  description: "", // about the item, printed under its name
  vatPercent: "",
  packageName: "", // set on rows that came from a rate card package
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
    vatAmount: round2((subTotal * pct(row.vatPercent)) / 100),
  };
}

/** Totals for the panel under the table. GST is split equally into CGST and SGST. */
export function totalsOf(rows) {
  const priced = rows.map(priceRow);
  const sum = (key) => round2(priced.reduce((s, p) => s + p[key], 0));
  const itemsTotal = sum("subTotal");
  const gstTotal = sum("gstAmount");
  const vatTotal = sum("vatAmount");
  const cgst = round2(gstTotal / 2);
  const rates = [...new Set(rows.map((r) => pct(r.gstPercent)))];
  return {
    priced,
    itemsTotal,
    itemDiscounts: sum("totalDiscount"),
    gstTotal,
    vatTotal,
    cgst,
    sgst: round2(gstTotal - cgst),
    total: round2(itemsTotal + gstTotal + vatTotal),
    // With one rate on every row the totals can name it; mixed rates show amounts only
    halfRate: rates.length === 1 ? ` (${rates[0] / 2}%)` : "",
  };
}

/**
 * A saved quotation or PI line back into an editable row. Lines saved before
 * the breakdown existed only have a description, written as "Theme Park – Regular
 * Ticket", so the unit and product are recovered from that.
 */
export function rowFromItem(i, fallbackGst = DEFAULT_GST) {
  // Older lines can also carry the catalogue's HTML ("<p>TP Lunch</p>"), so tags are dropped
  const text = String(i.description || "").replace(/<[^>]*>/g, "").trim();
  const [unitFromText, ...rest] = i.productName ? [] : text.split(" – ");
  const fromText = !i.productName && rest.length > 0;
  return {
    ...EMPTY_ROW,
    businessUnit: i.businessUnit || (fromText ? unitFromText : ""),
    productName: i.productName || (fromText ? rest.join(" – ") : text),
    sku: i.sku || "",
    sacCode: i.sacCode || "",
    basePrice: String(i.basePrice ?? i.rate),
    discountPercent: i.discountPercent ? String(i.discountPercent) : "",
    additionalDiscountPercent: i.additionalDiscountPercent ? String(i.additionalDiscountPercent) : "",
    qty: String(i.quantity ?? i.qty),
    // Older documents only have one rate for the whole quotation
    gstPercent: String(Number(i.gstPercent ?? fallbackGst ?? DEFAULT_GST)),
    minimumGuarantee: i.minimumGuarantee ? String(i.minimumGuarantee) : "",
    // On a saved line "description" is the "Unit – product" text used above
    description: i.itemDescription || "",
    vatPercent: i.vatPercent ? String(i.vatPercent) : "",
    packageName: i.packageName || "",
  };
}

/** A saved package item back into an editable row. */
export const rowFromPackageItem = (i) => ({
  ...rowFromItem(i),
  description: i.description || "",
});

/**
 * A per-guest package is priced for one guest, so a minimum guarantee of 20
 * must not multiply it. It still goes along to the quotation.
 */
export const forOneGuest = (rows) => rows.map((row) => ({ ...row, minimumGuarantee: "" }));

/** A package as rows: one per item, so each keeps its own discount and its own GST or VAT. */
function rowsFromPackage(pkg) {
  const packs = num(pkg.suggestedQty) || 1;
  return pkg.items.map((item) => {
    const minimum = Math.max(num(item.minimumGuarantee), num(pkg.minQty) * item.quantity);
    return {
      ...rowFromPackageItem(item),
      packageName: pkg.name,
      qty: String(round2(item.quantity * packs)),
      minimumGuarantee: minimum ? String(minimum) : "",
    };
  });
}

/** What the API needs for a row: only what was typed; the server works out the rest. */
export function rowToPayload(row, { withSac = false, isPackage = false } = {}) {
  return {
    businessUnit: row.businessUnit || null,
    productName: row.productName.trim(),
    sku: row.sku || null,
    ...(withSac ? { sacCode: row.sacCode.trim() || null } : {}),
    ...(isPackage
      ? { description: row.description.trim() || null }
      : { itemDescription: row.description.trim() || null, packageName: row.packageName || null }),
    vatPercent: pct(row.vatPercent),
    basePrice: num(row.basePrice),
    discountPercent: num(row.discountPercent),
    additionalDiscountPercent: num(row.additionalDiscountPercent),
    quantity: num(row.qty),
    minimumGuarantee: num(row.minimumGuarantee) || null,
    gstPercent: pct(row.gstPercent),
  };
}

/** Every problem at once, as "Row 2: …", so the salesperson can fix them in one go. */
export function validateRows(rows, { catalogMode, withSac = false, isPackage = false }) {
  const found = [];
  rows.forEach((row, i) => {
    const n = `Row ${i + 1}`;
    if (catalogMode && !row.businessUnit && !row.packageName) found.push(`${n}: choose a business unit`);
    if (!row.productName.trim()) found.push(`${n}: enter a product`);
    if (withSac && row.sacCode.trim() && !/^\d{4,8}$/.test(row.sacCode.trim())) found.push(`${n}: a SAC code is 4 to 8 digits`);
    if (!(num(row.basePrice) > 0)) found.push(`${n}: enter the base price`);
    if (!(num(row.qty) > 0)) found.push(`${n}: enter a quantity`);
    if (String(row.gstPercent).trim() === "") found.push(`${n}: enter GST % (0 if none applies)`);
    if (num(row.gstPercent) > 0 && num(row.vatPercent) > 0) found.push(`${n}: use GST or VAT, not both`);
    // Tickets always need one; packages only where the rate card sets it
    if (catalogMode && !isPackage && !row.packageName && !(num(row.minimumGuarantee) > 0)) found.push(`${n}: enter the minimum guarantee`);
    if ([row.discountPercent, row.additionalDiscountPercent, row.gstPercent, row.vatPercent].some((v) => num(v) > 100)) {
      found.push(`${n}: a percentage can't be more than 100`);
    }
    if (num(row.discountPercent) + num(row.additionalDiscountPercent) > 100) {
      found.push(`${n}: the two discounts together can't be more than 100%`);
    }
  });
  if (rows.length === 0) found.push("Add at least one item.");
  return found;
}

/**
 * The editable table. `units` are the lead location's business units
 * ({ name, defaultSacCode }); with none, products come from `rateCard`.
 * `isPackage` is the rate card's own editor. `packagesEnabled` lets the brand
 * add whole packages. Both show a description and VAT on every row.
 */
export default function PricedItemsTable({ rows, onChange, units = [], rateCard = [], visitDate, withSac = false, isPackage = false, perGuest = false, packagesEnabled = false }) {
  const catalogMode = units.length > 0;
  // A saved line can have VAT even if the brand stops using packages
  const withVat = isPackage || packagesEnabled || rows.some((r) => num(r.vatPercent) > 0);
  const packages = rateCard.filter((r) => r.items?.length);
  const columns = 13 + catalogMode + withSac + withVat;
  const priced = (perGuest ? forOneGuest(rows) : rows).map((row) => priceRow(row));

  const setRow = (index, patch) => onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const addRow = () => {
    const last = rows.at(-1);
    onChange([...rows, { ...EMPTY_ROW, businessUnit: last?.businessUnit || "", sacCode: withSac ? sacFor(last?.businessUnit) : "" }]);
  };
  const removeRow = (index) => onChange(rows.filter((_, i) => i !== index));

  const sacFor = (unitName) => units.find((u) => u.name === unitName)?.defaultSacCode || "";

  const chooseUnit = (index, unitName) => {
    const row = rows[index];
    // Prefill the unit's SAC only while the field is empty or still the old unit's default
    const keepSac = row.sacCode && row.sacCode !== sacFor(row.businessUnit);
    setRow(index, { businessUnit: unitName, ...(withSac && !keepSac ? { sacCode: sacFor(unitName) } : {}) });
  };

  // Picking a product fills its price and GST; discounts and quantity stay as typed
  const pickProduct = (index, product) => {
    const hasGst = product.cgst != null || product.sgst != null;
    setRow(index, {
      productName: product.title,
      sku: product.sku || "",
      mrp: product.mrp ?? "",
      basePrice: String(product.sellingPrice ?? ""),
      ...(hasGst ? { gstPercent: String(num(product.cgst) + num(product.sgst)) } : {}),
      ...(product.rateItem ? { description: product.rateItem.description || "" } : {}),
      // Rows saved before packages had items don't know their tax, so it stays as typed
      ...(product.rateItem?.gstPercent != null
        ? {
            gstPercent: String(product.rateItem.gstPercent),
            vatPercent: product.rateItem.vatPercent ? String(product.rateItem.vatPercent) : "",
          }
        : {}),
      ...(product.suggestedQty ? { qty: String(product.suggestedQty) } : {}),
    });
  };

  /** Where the Product name box looks things up. A package's item needs no unit, so it falls back to the rate card. */
  const searchProducts = async (q, row) =>
    catalogMode && row.businessUnit
      ? bookingService.getProducts({ destination: row.businessUnit, visitDate, searchTerm: q })
      : searchRateCard(rateCard, q, { withQty: !isPackage });

  const addPackage = (pkg) => {
    const typed = rows.filter((r) => r.productName.trim() || r.basePrice !== "");
    onChange([...typed, ...rowsFromPackage(pkg).map((r) => ({ ...r, sacCode: withSac ? sacFor(r.businessUnit) : "" }))]);
  };
  const addToPackage = (packageName) => {
    const last = rows.findLastIndex((r) => r.packageName === packageName);
    onChange(rows.toSpliced(last + 1, 0, { ...EMPTY_ROW, packageName, qty: rows[last].qty }));
  };
  const removePackage = (packageName) => {
    const rest = rows.filter((r) => r.packageName !== packageName);
    onChange(rest.length ? rest : [EMPTY_ROW]);
  };

  return (
    <div>
      {packagesEnabled && (
        <PackageSelect packages={packages} added={rows.map((r) => r.packageName)} onSelect={addPackage} />
      )}

      <div className="overflow-x-auto rounded-md border border-line">
        <table className={cx("w-full border-collapse text-sm", withSac && withVat ? "min-w-[1740px]" : withSac || withVat ? "min-w-[1620px]" : "min-w-[1500px]")}>
          <thead className="bg-subtle text-left text-xs text-muted">
            <tr>
              <th className="w-8 px-2 py-2 font-medium">#</th>
              {catalogMode && <th className="w-[170px] px-2 py-2 font-medium">Business unit *</th>}
              <th className="min-w-[240px] px-2 py-2 font-medium">Product name *</th>
              {withSac && <th className="w-[110px] px-2 py-2 font-medium">SAC</th>}
              <th className="w-[110px] px-2 py-2 text-right font-medium">Base price *</th>
              <th className="w-[90px] px-2 py-2 text-right font-medium">Discount %</th>
              <th className="w-[100px] px-2 py-2 text-right font-medium">Additional %</th>
              <th className="w-[105px] px-2 py-2 text-right font-medium">Discount amt.</th>
              <th className="w-[105px] px-2 py-2 text-right font-medium">Offer price</th>
              <th className="w-[85px] px-2 py-2 text-right font-medium">Quantity *</th>
              <th className="w-[100px] px-2 py-2 text-right font-medium">GST % *</th>
              {withVat && <th className="w-[100px] px-2 py-2 text-right font-medium">VAT %</th>}
              <th className="w-[110px] px-2 py-2 text-right font-medium">Total discount</th>
              <th className="w-[100px] px-2 py-2 text-right font-medium">Min. guarantee{catalogMode && !isPackage && " *"}</th>
              <th className="w-[120px] px-2 py-2 text-right font-medium">Sub total</th>
              <th className="w-10 px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const p = priced[index];
              const startsGroup = index === 0 ? row.packageName : row.packageName !== rows[index - 1].packageName;
              return (
                <Fragment key={index}>
                  {startsGroup && (
                    <tr className="border-t border-line bg-subtle">
                      <td colSpan={columns} className="px-2 py-1.5">
                        {row.packageName ? (
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-ink">{row.packageName}</span>
                            <Button size="sm" variant="ghost" icon={Plus} onClick={() => addToPackage(row.packageName)}>
                              Add item to package
                            </Button>
                            <Button size="sm" variant="ghost" icon={Trash2} onClick={() => removePackage(row.packageName)}>
                              Remove package
                            </Button>
                          </div>
                        ) : (
                          <span className="font-semibold text-ink">Other items</span>
                        )}
                      </td>
                    </tr>
                  )}
                  <tr className="border-t border-line align-top">
                    <td className="px-2 py-2.5 text-xs text-muted">{index + 1}</td>

                    {catalogMode && (
                      <td className="px-2 py-1.5">
                        <Select
                          aria-label={`Business unit, row ${index + 1}`}
                          value={row.businessUnit}
                          onChange={(e) => chooseUnit(index, e.target.value)}
                          placeholder="Choose"
                          options={units.map((u) => ({ value: u.name, label: u.name }))}
                        />
                      </td>
                    )}

                    <td className="px-2 py-1.5">
                      <ProductSearch
                        label={`Product name, row ${index + 1}`}
                        value={row.productName}
                        // Locked only while empty: an older line with no unit can still be edited
                        disabled={catalogMode && !row.businessUnit && !row.productName && !row.packageName}
                        placeholder={catalogMode && !row.businessUnit && !row.packageName ? "Choose a business unit first" : "Search or type"}
                        onChange={(text) => setRow(index, { productName: text, sku: "" })}
                        onPick={(product) => pickProduct(index, product)}
                        search={(q) => searchProducts(q, row)}
                      />
                      {withVat && (
                        <Input
                          aria-label={`Description, row ${index + 1}`}
                          value={row.description}
                          maxLength={500}
                          onChange={(e) => setRow(index, { description: e.target.value })}
                          placeholder="Short description (optional)"
                          className="mt-1.5 text-[13px]"
                        />
                      )}
                      {row.mrp !== "" && num(row.mrp) > num(row.basePrice) && <p className="meta mt-1">MRP {money(row.mrp)}</p>}
                    </td>

                    {withSac && (
                      <td className="px-2 py-1.5">
                        <Input
                          aria-label={`SAC code, row ${index + 1}`}
                          inputMode="numeric"
                          maxLength={8}
                          value={row.sacCode}
                          onChange={(e) => setRow(index, { sacCode: e.target.value.replace(/\D/g, "") })}
                          placeholder="SAC"
                        />
                      </td>
                    )}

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
                    {withVat && (
                      <NumberCell
                        label="VAT %"
                        value={row.vatPercent}
                        max={100}
                        // Liquor is outside GST, so entering VAT clears the default 18%
                        onChange={(v) => setRow(index, { vatPercent: v, ...(num(v) > 0 ? { gstPercent: "0" } : {}) })}
                        hint={p.vatAmount > 0 ? money(p.vatAmount) : undefined}
                      />
                    )}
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
                      <Button variant="ghost" iconOnly icon={Trash2} onClick={() => removeRow(index)} disabled={rows.length === 1}>
                        Remove row {index + 1}
                      </Button>
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-2">
        <Button size="sm" icon={Plus} onClick={addRow}>Add item</Button>
      </div>
    </div>
  );
}

/**
 * Single products from the rate card: every item inside its packages, plus
 * rows saved before packages had items. `withQty` starts per-guest products
 * at the lead's guest count, for quotations and PIs.
 */
function searchRateCard(cards, q, { withQty }) {
  const seen = new Set();
  return cards
    .filter((c) => !c.blocked)
    .flatMap((c) =>
      c.items?.length
        ? c.items.map((i) => ({ ...i, card: c, qty: i.quantity }))
        : [{ productName: c.name, sku: c.code, description: c.description, basePrice: c.rate, card: c, qty: 1 }]
    )
    .filter((i) => {
      const key = `${i.productName}|${i.basePrice}`.toLowerCase();
      if (seen.has(key) || !matchesPackage({ name: i.card.name, items: [i] }, q)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 20)
    .map((i) => ({
      sku: i.sku,
      title: i.productName,
      ticketType: i.description,
      sellingPrice: i.basePrice,
      suggestedQty: withQty ? round2(i.qty * (num(i.card.suggestedQty) || 1)) : undefined,
      rateItem: i,
    }));
}

/** What the dropdown says about a package that can't be added, or needs its price checked. */
function packageNote(pkg, isAdded) {
  if (isAdded) return " (added)";
  if (pkg.blocked) return " (not available on the event date)";
  if (pkg.unmatched) return " (no price for the event date, check the rate)";
  return "";
}

/**
 * Choosing a package fills its items in as rows. The dropdown then goes back
 * to empty, ready for another one; the table shows which packages are on.
 */
function PackageSelect({ packages, added, onSelect }) {
  const id = useId();
  const hasPackage = added.some(Boolean);

  return (
    <div className="mb-3 sm:max-w-md">
      <label htmlFor={id} className="label">Package</label>
      <Select
        id={id}
        value=""
        disabled={packages.length === 0}
        onChange={(e) => onSelect(packages.find((p) => String(p.id) === e.target.value))}
        placeholder={hasPackage ? "Add another package" : "Select a package"}
        options={packages.map((p) => {
          const isAdded = added.includes(p.name);
          const price = `${money(p.rate)}${p.unit === "per_guest" ? " per guest" : ""}`;
          return {
            value: String(p.id),
            label: `${p.name}, ${price}${packageNote(p, isAdded)}`,
            disabled: isAdded || p.blocked,
          };
        })}
      />
      {packages.length === 0 && (
        <p className="field-hint">This location has no packages yet. Add them in Configuration, Rate card.</p>
      )}
    </div>
  );
}

/** The totals panel both screens show beside their terms. */
export function TotalsPanel({ totals, children }) {
  return (
    <dl className="grid content-start gap-1.5 rounded-md bg-subtle p-4 text-sm">
      <TotalRow label={totals.vatTotal > 0 ? "Sub total (before tax)" : "Sub total (before GST)"} value={money(totals.itemsTotal)} />
      {totals.itemDiscounts > 0 && <TotalRow label="Discounts given" value={money(totals.itemDiscounts)} muted />}
      <TotalRow label={`CGST${totals.halfRate}`} value={money(totals.cgst)} />
      <TotalRow label={`SGST${totals.halfRate}`} value={money(totals.sgst)} />
      {totals.vatTotal > 0 && <TotalRow label="VAT" value={money(totals.vatTotal)} />}
      <div className="mt-1 flex justify-between border-t border-line pt-2 text-[15px] font-semibold text-ink">
        <dt>Total</dt>
        <dd>{money(totals.total)}</dd>
      </div>
      {children}
    </dl>
  );
}

export function TotalRow({ label, value, muted }) {
  return (
    <div className={cx("flex justify-between", muted ? "text-muted" : "text-body")}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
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
          aria-expanded={Boolean(showLayer)}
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
              <li className="px-3 py-2 text-[13px] text-danger">Search isn&apos;t available right now. Type the name and price by hand.</li>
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
                    {product.mrp > product.sellingPrice && <span className="meta block line-through">{money(product.mrp)}</span>}
                  </span>
                </li>
              ))}
          </ul>,
          document.body
        )}
    </>
  );
}
