"use client";

import { useEffect, useState } from "react";
import { useAction } from "@/hooks/useAction";
import { rateCardService } from "@/services/admin";
import { Button, Field, Input, Modal, Select } from "@/components/ui";
import PricedItemsTable, {
    EMPTY_ROW, TotalsPanel, forOneGuest, rowFromPackageItem, rowToPayload, totalsOf, validateRows,
} from "@/components/leads/PricedItemsTable";
import { toDateInput } from "@/components/leads/QuotationBuilder";
import { cx } from "@/lib/utils";

export const STATUS_OPTIONS = [
    { value: "1", label: "Active" },
    { value: "0", label: "Inactive" },
];

export const WEEKDAYS = [
    { value: "1", label: "Mon" }, { value: "2", label: "Tue" }, { value: "3", label: "Wed" },
    { value: "4", label: "Thu" }, { value: "5", label: "Fri" }, { value: "6", label: "Sat" },
    { value: "7", label: "Sun" },
];

const EMPTY = {
    name: "", code: "", leadType: "", category: "package", unit: "per_guest",
    minQty: "", description: "", sortOrder: "0", status: "1",
    visitFrom: "", visitTo: "", bookingFrom: "", bookingTo: "",
    days: [], priority: "0",
};

const toForm = (item) => ({
    name: item.name || "",
    code: item.code || "",
    leadType: item.leadType || "",
    category: item.category,
    unit: item.unit,
    minQty: item.minQty ?? "",
    description: item.description || "",
    sortOrder: String(item.sortOrder ?? 0),
    status: String(item.status),
    visitFrom: toDateInput(item.visitFrom),
    visitTo: toDateInput(item.visitTo),
    bookingFrom: toDateInput(item.bookingFrom),
    bookingTo: toDateInput(item.bookingTo),
    days: (item.days || []).map(String),
    priority: String(item.priority ?? 0),
});

/**
 * One package and its line items, laid out like the quotation builder and
 * using the same table, so prices are entered the same way in both places.
 */
export default function PackageDialog({ state, location, units, packages, options, leadTypes, onClose, onSaved }) {
    const [form, setForm] = useState(EMPTY);
    const [rows, setRows] = useState([]);
    const [errors, setErrors] = useState([]);
    const [run, busy] = useAction();
    const item = state?.item;
    const catalogMode = units.length > 0;
    const perGuest = form.unit === "per_guest";

    useEffect(() => {
        if (!state) return;
        setErrors([]);
        setForm(item ? toForm(item) : EMPTY);

        const businessUnit = units.length === 1 ? units[0].name : "";
        if (item?.items.length) {
            setRows(item.items.map(rowFromPackageItem));
        } else if (item) {
            // Saved before packages had items: its own name and rate become the first line
            setRows([{ ...EMPTY_ROW, businessUnit, productName: item.name, basePrice: String(item.rate) }]);
        } else {
            setRows([{ ...EMPTY_ROW, businessUnit }]);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state]);

    const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

    const toggleDay = (day) =>
        setForm((f) => ({ ...f, days: f.days.includes(day) ? f.days.filter((d) => d !== day) : [...f.days, day] }));

    const submit = async (e) => {
        e.preventDefault();
        const found = validateRows(rows, { catalogMode, isPackage: true });
        if (form.name.trim().length < 2) found.unshift("Enter the package name");
        setErrors(found);
        if (found.length) return;

        const payload = {
            ...form,
            name: form.name.trim(),
            code: form.code.trim(),
            leadType: form.leadType || null,
            minQty: form.minQty === "" ? null : Number(form.minQty),
            description: form.description.trim(),
            sortOrder: Number(form.sortOrder) || 0,
            status: Number(form.status),
            days: form.days.map(Number),
            priority: Number(form.priority) || 0,
            items: rows.map((row) => rowToPayload(row, { isPackage: true })),
        };
        if (!item) payload.locationId = location.id;

        const saved = await run(
            () => (item ? rateCardService.updateRateCard(item.id, payload) : rateCardService.createRateCard(payload)),
            { success: item ? "Package updated" : "Package added" }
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
            size="full"
            title={item ? `Edit ${item.name}` : "Add package"}
            description={location ? `For ${location.name}. Prices can still be changed on any quotation.` : undefined}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                    <Button variant="primary" type="submit" form="package-form" loading={busy}>
                        {item ? "Save changes" : "Add package"}
                    </Button>
                </>
            }
        >
            <form id="package-form" onSubmit={submit} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-5">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Field label="Package name" required className="sm:col-span-2">
                        {(p) => <Input {...p} maxLength={150} value={form.name} onChange={set("name")} placeholder="Birthday package" />}
                    </Field>
                    <Field label="Category">
                        {(p) => (
                            <Select {...p} value={form.category} onChange={set("category")}
                                options={options.categories.map((c) => ({ value: c.key, label: c.label }))} />
                        )}
                    </Field>
                    <Field label="Priced" hint={perGuest ? "Enter quantities for one guest." : "Enter quantities for the whole package."}>
                        {(p) => (
                            <Select {...p} value={form.unit} onChange={set("unit")}
                                options={options.units.map((u) => ({ value: u.key, label: u.label }))} />
                        )}
                    </Field>
                    <Field label="Package description" className="sm:col-span-2">
                        {(p) => <Input {...p} maxLength={500} value={form.description} onChange={set("description")} placeholder="What the package is for" />}
                    </Field>
                    <Field label="Offer for">
                        {(p) => (
                            <Select {...p} value={form.leadType} onChange={set("leadType")} placeholder="All lead types"
                                options={leadTypes.map((t) => ({ value: t.key, label: t.label }))} />
                        )}
                    </Field>
                    <Field label={perGuest ? "Minimum guests" : "Minimum quantity"}>
                        {(p) => <Input {...p} type="number" min={0} value={form.minQty} onChange={set("minQty")} />}
                    </Field>
                </div>

                <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <p className="label mb-0">Items in this package</p>
                        <p className="meta">
                            {catalogMode
                                ? "Type a product name or PLU code. Prices are today's."
                                : "Type a new item, or pick one already used in another package."}{" "}
                            For something included free, set the discount to 100%.
                        </p>
                    </div>

                    <PricedItemsTable
                        rows={rows}
                        onChange={setRows}
                        units={units}
                        rateCard={packages}
                        visitDate={toDateInput(new Date())}
                        isPackage
                        perGuest={perGuest}
                    />

                    {errors.length > 0 && (
                        <ul className="mt-3 grid gap-0.5 rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger" role="alert">
                            {errors.map((e) => <li key={e}>{e}</li>)}
                        </ul>
                    )}
                </div>

                <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
                    <div className="grid content-start gap-4 sm:grid-cols-3">
                        <Field label="Code">
                            {(p) => <Input {...p} maxLength={40} value={form.code} onChange={set("code")} className="uppercase" />}
                        </Field>
                        <Field label="Status">
                            {(p) => <Select {...p} value={form.status} onChange={set("status")} options={STATUS_OPTIONS} />}
                        </Field>
                        <Field label="Sort order" hint="Lower numbers appear first.">
                            {(p) => <Input {...p} type="number" min={0} value={form.sortOrder} onChange={set("sortOrder")} />}
                        </Field>

                        <div className="border-t border-line pt-4 sm:col-span-3">
                            <p className="label mb-1">When this price applies</p>
                            <p className="meta">
                                Leave empty for the normal price. For weekend or festival pricing, add another package with
                                the same name and a higher priority.
                            </p>
                        </div>
                        <Field label="Event date from">
                            {(p) => <Input {...p} type="date" value={form.visitFrom} onChange={set("visitFrom")} />}
                        </Field>
                        <Field label="Event date to">
                            {(p) => <Input {...p} type="date" value={form.visitTo} onChange={set("visitTo")} />}
                        </Field>
                        <Field label="Priority" hint="Higher wins on the same date.">
                            {(p) => <Input {...p} type="number" min={0} max={100} value={form.priority} onChange={set("priority")} />}
                        </Field>
                        <Field label="Booked from">
                            {(p) => <Input {...p} type="date" value={form.bookingFrom} onChange={set("bookingFrom")} />}
                        </Field>
                        <Field label="Booked to">
                            {(p) => <Input {...p} type="date" value={form.bookingTo} onChange={set("bookingTo")} />}
                        </Field>
                        <Field label="Days" hint="None selected means every day." className="sm:col-span-3">
                            {() => (
                                <div className="flex flex-wrap gap-2">
                                    {WEEKDAYS.map((d) => (
                                        <button
                                            key={d.value}
                                            type="button"
                                            aria-pressed={form.days.includes(d.value)}
                                            onClick={() => toggleDay(d.value)}
                                            className={cx("chip cursor-pointer", form.days.includes(d.value) && "chip-on")}
                                        >
                                            {d.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </Field>
                    </div>

                    <TotalsPanel totals={totalsOf(perGuest ? forOneGuest(rows) : rows)}>
                        <p className="meta mt-1">{perGuest ? "Per guest" : "For the whole package"}</p>
                    </TotalsPanel>
                </div>
            </form>
        </Modal>
    );
}
