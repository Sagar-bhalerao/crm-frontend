"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Copy, IndianRupee, Pencil, Plus, Power, PowerOff, Search, Trash2 } from "lucide-react";
import { P } from "@/config/permissions";
import { useAuth } from "@/context/AuthContext";
import { useAction } from "@/hooks/useAction";
import { businessUnitService, leadService, rateCardService } from "@/services/admin";
import {
    Badge, Button, ConfirmDialog, DropdownMenu, EmptyState, ErrorState, Field,
    Modal, Panel, Select, Skeleton, StatusBadge,
} from "@/components/ui";
import { forOneGuest, money, rowFromPackageItem, totalsOf } from "@/components/leads/PricedItemsTable";
import { formatDate } from "@/lib/format";
import { matchesPackage } from "@/lib/rateCard";
import ListToolbar from "./ListToolbar";
import PackageDialog, { STATUS_OPTIONS, WEEKDAYS } from "./PackageDialog";

export default function RateCardTab() {
    const { can } = useAuth();
    const canManage = can(P.RATECARD_MANAGE);

    const [locationId, setLocationId] = useState("");
    const [options, setOptions] = useState({ categories: [], units: [], locations: null });
    const locations = options.locations || [];
    const [leadTypes, setLeadTypes] = useState([]);
    const [units, setUnits] = useState([]);
    const [items, setItems] = useState(null);
    const [search, setSearch] = useState("");
    const [filters, setFilters] = useState({ category: "", status: "" });
    const [expanded, setExpanded] = useState([]); // ids of the packages showing their items
    const [error, setError] = useState(null);
    const [form, setForm] = useState(null);
    const [deleting, setDeleting] = useState(null);
    const [copying, setCopying] = useState(false);
    const [run, busy] = useAction();

    // Locations and the dropdown values, once
    const loadOptions = async () => {
        setError(null);
        try {
            // The API sends only the locations this user may work with
            const o = await rateCardService.getOptions();
            setOptions(o);
            setLocationId(String(o.locations[0]?.id || ""));
        } catch (err) {
            setError(err);
        }
    };

    useEffect(() => {
        loadOptions();
        leadService.getOptions().then((o) => setLeadTypes(o.types || [])).catch(() => { });
    }, []);

    const load = async () => {
        if (!locationId) return;
        setError(null);
        setItems(null);
        try {
            const [packages, locationUnits] = await Promise.all([
                rateCardService.listRateCards({ locationId }),
                // Same rule as the quotation builder: with units, products come from the booking catalogue
                businessUnitService.listBusinessUnits({ locationId, status: 1 }),
            ]);
            setItems(packages);
            setUnits(locationUnits);
        } catch (err) {
            setError(err);
        }
    };

    useEffect(() => {
        load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [locationId]);

    const label = (list, key, fallback = "All types") => list.find((x) => x.key === key)?.label || fallback;

    const toggleStatus = async (item) => {
        const next = item.status === 1 ? 0 : 1;
        const ok = await run(() => rateCardService.setRateCardStatus(item.id, next), {
            success: next === 1 ? "Package activated" : "Package deactivated",
        });
        if (ok) load();
    };

    const confirmDelete = async () => {
        const ok = await run(() => rateCardService.deleteRateCard(deleting.id), { success: "Package deleted" });
        setDeleting(null);
        if (ok) load();
    };

    const menu = (item) => [
        canManage && { key: "edit", label: "Edit package", icon: Pencil, onClick: () => setForm({ item }) },
        canManage && {
            key: "status",
            label: item.status === 1 ? "Deactivate" : "Activate",
            icon: item.status === 1 ? PowerOff : Power,
            onClick: () => toggleStatus(item),
            separator: true,
        },
        canManage && { key: "delete", label: "Delete package", icon: Trash2, tone: "danger", onClick: () => setDeleting(item) },
    ];

    const searchText = search.trim();
    const visible = (items || []).filter(
        (i) =>
            (!filters.category || i.category === filters.category) &&
            (!filters.status || String(i.status) === filters.status) &&
            matchesPackage(i, searchText, [label(options.units, i.unit, ""), label(leadTypes, i.leadType)])
    );

    // Group by category so the list reads like a menu
    const grouped = options.categories
        .map((c) => ({ ...c, items: visible.filter((i) => i.category === c.key) }))
        .filter((g) => g.items.length > 0);

    const clearFilters = () => {
        setSearch("");
        setFilters({ category: "", status: "" });
    };

    const toggle = (id) =>
        setExpanded((open) => (open.includes(id) ? open.filter((x) => x !== id) : [...open, id]));

    return (
        <div className="grid gap-4">
            <Panel
                title="Rate card"
                description="The packages this location sells and what is in them. A Sales POC can change the price on any quotation."
                bodyClassName="p-0"
                actions={
                    <div className="flex items-center gap-2">
                        {locations.length > 0 && <Select
                            aria-label="Location"
                            value={locationId}
                            onChange={(e) => setLocationId(e.target.value)}
                            options={locations.map((l) => ({ value: String(l.id), label: l.name }))}
                            className="w-auto"
                        />}
                        {canManage && locations.length > 0 && (
                            <>
                                {/* Copying needs a second location to copy from */}
                                {locations.length > 1 && <Button size="sm" icon={Copy} onClick={() => setCopying(true)}>Copy</Button>}
                                <Button size="sm" variant="primary" icon={Plus} disabled={!items} onClick={() => setForm({ item: null })}>Add package</Button>
                            </>
                        )}
                    </div>
                }
            >
                {error ? (
                    <ErrorState error={error} onRetry={locationId ? load : loadOptions} />
                ) : options.locations?.length === 0 ? (
                    <EmptyState
                        icon={IndianRupee}
                        title="No location assigned to you"
                        description="Ask a CRM admin to add your location in Users."
                    />
                ) : !items ? (
                    <div className="grid gap-2 p-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div>
                ) : items.length === 0 ? (
                    <EmptyState
                        icon={IndianRupee}
                        title="No packages for this location yet"
                        description="Add the packages this outlet sells."
                        action={canManage && <Button size="sm" variant="primary" onClick={() => setForm({ item: null })}>Add package</Button>}
                    />
                ) : (
                    <>
                        <ListToolbar
                            search={search}
                            onSearch={setSearch}
                            searchPlaceholder="Search package or item"
                            filters={[
                                {
                                    key: "category", placeholder: "All categories", value: filters.category,
                                    options: options.categories.map((c) => ({ value: c.key, label: c.label })),
                                },
                                { key: "status", placeholder: "Any status", value: filters.status, options: STATUS_OPTIONS },
                            ]}
                            onChange={(patch) => setFilters((f) => ({ ...f, ...patch }))}
                            onClear={clearFilters}
                            showClear={Boolean(searchText || filters.category || filters.status)}
                        />
                        {visible.length === 0 ? (
                            <EmptyState
                                icon={Search}
                                title="No package matches"
                                description="Try fewer words, or clear the filters."
                                action={<Button size="sm" onClick={clearFilters}>Clear</Button>}
                            />
                        ) : (
                            <div className="divide-y divide-line">
                                {grouped.map((group) => (
                                    <div key={group.key}>
                                        <p className="bg-subtle px-4 py-2 text-xs font-semibold text-ink">{group.label}</p>
                                        <ul className="divide-y divide-line">
                                            {group.items.map((item) => (
                                                <PackageRow
                                                    key={item.id}
                                                    item={item}
                                                    unitLabel={label(options.units, item.unit, "")}
                                                    typeLabel={label(leadTypes, item.leadType)}
                                                    // A search opens what it found, since the match may be inside
                                                    open={Boolean(searchText) || expanded.includes(item.id)}
                                                    onToggle={() => toggle(item.id)}
                                                    menu={menu(item)}
                                                />
                                            ))}
                                        </ul>
                                    </div>
                                ))}
                            </div>
                        )}
                    </>
                )}
            </Panel>

            <PackageDialog
                state={form}
                location={locations.find((l) => String(l.id) === locationId)}
                units={units}
                packages={items || []}
                options={options}
                leadTypes={leadTypes}
                onClose={() => setForm(null)}
                onSaved={load}
            />

            <CopyDialog
                open={copying}
                locations={locations}
                toLocationId={locationId}
                onClose={() => setCopying(false)}
                onSaved={load}
            />

            <ConfirmDialog
                open={Boolean(deleting)}
                title={`Delete ${deleting?.name}?`}
                description="Quotations already created keep the price they were built with. Deactivate instead to stop offering it."
                confirmLabel="Delete package"
                tone="danger"
                loading={busy}
                onConfirm={confirmDelete}
                onClose={() => setDeleting(null)}
            />
        </div>
    );
}

function PackageRow({ item, unitLabel, typeLabel, open, onToggle, menu }) {
    const rows = item.items.map(rowFromPackageItem);
    const totals = totalsOf(item.unit === "per_guest" ? forOneGuest(rows) : rows);
    const hasItems = item.items.length > 0;
    const Chevron = open ? ChevronDown : ChevronRight;

    return (
        <li className="px-4 py-3">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-ink">{item.name}</span>
                        {item.code && <span className="meta">{item.code}</span>}
                        {item.status !== 1 && <StatusBadge status={item.status} />}
                        {totals.vatTotal > 0 && <Badge tone="amber">VAT</Badge>}
                    </p>
                    <p className="meta">
                        {unitLabel} · {typeLabel}
                        {item.minQty ? ` · minimum ${item.minQty}` : ""}
                        {item.days?.length ? ` · ${item.days.map((d) => WEEKDAYS[d - 1].label).join(", ")}` : ""}
                        {item.visitFrom ? ` · from ${formatDate(item.visitFrom)}` : ""}
                        {item.visitTo ? ` to ${formatDate(item.visitTo)}` : ""}
                        {item.priority ? ` · priority ${item.priority}` : ""}
                    </p>
                    {item.description && <p className="meta mt-0.5">{item.description}</p>}
                    {hasItems && (
                        <button type="button" onClick={onToggle} aria-expanded={open} className="link mt-1 inline-flex cursor-pointer items-center gap-1 text-[13px]">
                            <Chevron size={14} />
                            {item.items.length} item{item.items.length === 1 ? "" : "s"}
                        </button>
                    )}
                </div>
                <div className="flex shrink-0 items-start gap-2">
                    <div className="text-right">
                        <p className="text-sm font-semibold text-ink">{money(item.rate)}</p>
                        <p className="meta">{hasItems ? `${money(totals.total)} with tax` : "before tax"}</p>
                    </div>
                    <DropdownMenu items={menu} label={`Actions for ${item.name}`} />
                </div>
            </div>

            {open && hasItems && (
                <div className="mt-2 overflow-x-auto rounded-md border border-line">
                    <table className="w-full min-w-[640px] text-[13px]">
                        <thead className="bg-subtle text-left text-xs text-muted">
                            <tr>
                                <th className="px-3 py-2 font-medium">Item</th>
                                <th className="px-3 py-2 text-right font-medium">Base price</th>
                                <th className="px-3 py-2 text-right font-medium">Offer price</th>
                                <th className="px-3 py-2 text-right font-medium">Quantity</th>
                                <th className="px-3 py-2 text-right font-medium">Tax</th>
                                <th className="px-3 py-2 text-right font-medium">Sub total</th>
                            </tr>
                        </thead>
                        <tbody>
                            {item.items.map((line, index) => (
                                <tr key={line.id} className="border-t border-line align-top">
                                    <td className="px-3 py-2">
                                        <span className="text-ink">{line.productName}</span>
                                        {line.businessUnit && <span className="meta"> · {line.businessUnit}</span>}
                                        {line.description && <p className="meta">{line.description}</p>}
                                    </td>
                                    <td className="px-3 py-2 text-right">{money(line.basePrice)}</td>
                                    <td className="px-3 py-2 text-right">{money(totals.priced[index].offerPrice)}</td>
                                    <td className="px-3 py-2 text-right">{totals.priced[index].billedQty}</td>
                                    <td className="px-3 py-2 text-right">
                                        {line.vatPercent > 0 ? `VAT ${line.vatPercent}%` : `GST ${line.gstPercent}%`}
                                    </td>
                                    <td className="px-3 py-2 text-right text-ink">{money(totals.priced[index].subTotal)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </li>
    );
}

/** Copies another location's packages into this one, skipping duplicates by name. */
function CopyDialog({ open, locations, toLocationId, onClose, onSaved }) {
    const [fromId, setFromId] = useState("");
    const [run, busy] = useAction();

    useEffect(() => {
        if (open) setFromId("");
    }, [open]);

    const submit = async (e) => {
        e.preventDefault();
        if (!fromId) return;
        const ok = await run(() => rateCardService.copyRateCard(Number(fromId), Number(toLocationId)), {
            success: (r) => `${r.copied} package${r.copied === 1 ? "" : "s"} copied`,
        });
        if (ok) {
            onSaved();
            onClose();
        }
    };

    const target = locations.find((l) => String(l.id) === String(toLocationId));

    return (
        <Modal
            open={open}
            onClose={onClose}
            size="sm"
            title="Copy rate card"
            description={target ? `Packages and their items will be added to ${target.name}.` : undefined}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose}>Cancel</Button>
                    <Button variant="primary" type="submit" form="copy-form" loading={busy} disabled={!fromId}>Copy packages</Button>
                </>
            }
        >
            <form id="copy-form" onSubmit={submit} noValidate>
                <Field label="Copy from" hint="Packages with a name that already exists here are skipped.">
                    {(p) => (
                        <Select
                            {...p}
                            value={fromId}
                            onChange={(e) => setFromId(e.target.value)}
                            placeholder="Choose location"
                            options={locations
                                .filter((l) => String(l.id) !== String(toLocationId))
                                .map((l) => ({ value: String(l.id), label: l.name }))}
                        />
                    )}
                </Field>
            </form>
        </Modal>
    );
}