"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Badge, Button, Input } from "@/components/ui";
import { matchesPackage } from "@/lib/rateCard";
import { money } from "./PricedItemsTable";

/** Why a package may need a second look for this event, or null. */
function dateNote(pkg) {
  if (pkg.blocked) return "Not available on the event date";
  if (pkg.unmatched) return "No price set for the event date, so check the rate";
  if (pkg.needsEventDate) return "Has date-based prices, but this lead has no event date";
  return null;
}

/**
 * The location's packages, searchable by name or by what is inside them.
 * `added` holds the names already on the document: a package goes on once,
 * and its quantities are changed in the table after that.
 */
export default function PackagePicker({ packages, added, onAdd, onClose }) {
  const [search, setSearch] = useState("");
  const found = packages.filter((p) => matchesPackage(p, search));

  return (
    <div className="mt-2 rounded-md border border-line-strong bg-surface">
      <div className="flex items-center gap-2 border-b border-line p-3">
        <div className="relative w-full sm:w-80">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <Input
            autoFocus
            type="search"
            aria-label="Search packages"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            // Enter would otherwise submit the quotation or invoice form
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            placeholder="Search package or item"
            className="pl-8"
          />
        </div>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={onClose}>Close</Button>
      </div>

      {found.length === 0 ? (
        <p className="meta px-3 py-4">
          {packages.length ? "No package matches." : "This location has no packages yet. Add them in Configuration, Rate card."}
        </p>
      ) : (
        <ul className="max-h-72 divide-y divide-line overflow-y-auto">
          {found.map((pkg) => {
            const note = dateNote(pkg);
            const perGuest = pkg.unit === "per_guest";
            const isAdded = added.includes(pkg.name);
            return (
              <li key={pkg.id} className="flex items-start justify-between gap-4 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-ink">
                    {pkg.name}
                    {pkg.items.some((i) => i.vatPercent > 0) && <Badge tone="amber">VAT</Badge>}
                  </p>
                  <p className="meta">{pkg.items.map((i) => i.productName).join(", ")}</p>
                  {note && <p className="text-xs text-warning">{note}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <div className="text-right">
                    <p className="text-[13px] font-semibold text-ink">{money(pkg.rate)}</p>
                    <p className="meta">
                      {perGuest ? `per guest, for ${pkg.suggestedQty}` : "whole package"}
                      {pkg.minQty ? ` (min. ${pkg.minQty})` : ""}
                    </p>
                  </div>
                  <Button size="sm" disabled={isAdded || pkg.blocked} onClick={() => onAdd(pkg)} aria-label={`Add ${pkg.name}`}>
                    {isAdded ? "Added" : "Add"}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
