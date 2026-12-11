"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Image as ImageIcon, Loader2, Lock, Paperclip, RotateCcw, Send, X } from "lucide-react";
import { useAction } from "@/hooks/useAction";
import { useDebounce } from "@/hooks/useDebounce";
import { useToast } from "@/context/ToastContext";
import { formatDateTime } from "@/lib/format";
import { cx } from "@/lib/utils";
import { quotationService } from "@/services/admin";
import { Badge, Button, Checkbox, ConfirmDialog, Drawer, EmptyState, ErrorState, Field, Input, Skeleton, Spinner, Tabs } from "@/components/ui";
import RichTextEditor from "./RichTextEditor";

const MAX_UPLOAD_MB = 10;
const UPLOAD_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif"];

const SOURCE_LABEL = {
  quotation: "Current quotation",
  business_unit: "Business unit instructions",
  upload: "Uploaded",
};

const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const parseEmails = (text) => text.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);

function fileSize(bytes) {
  if (!bytes && bytes !== 0) return null;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** True on screens wide enough to show the preview beside the form. */
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

/**
 * Email a quotation: recipients, an editable opening and closing, the
 * quotation itself (built on the server, not editable), attachments, a live
 * preview of exactly what will be sent, and the emails already sent.
 */
export default function QuotationEmailDrawer({ open, quotation, lead, onClose, onSent }) {
  const toast = useToast();
  const wide = useWide();
  const fileInput = useRef(null);

  const [draft, setDraft] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [tab, setTab] = useState("write");

  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [showCopies, setShowCopies] = useState(false);
  const [subject, setSubject] = useState("");
  const [intro, setIntro] = useState("");
  const [closing, setClosing] = useState("");
  const [editorKey, setEditorKey] = useState(0);
  const [sections, setSections] = useState({ instructions: true, policies: true });
  const [attachments, setAttachments] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState({});

  const [html, setHtml] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState(null);

  const [history, setHistory] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [run, sending] = useAction();

  const load = async () => {
    setDraft(null);
    setLoadError(null);
    setHtml("");
    setErrors({});
    setTab("write");
    try {
      const d = await quotationService.getEmailDraft(quotation.id);
      setDraft(d);
      setTo(d.to.join(", "));
      setCc("");
      setBcc("");
      setShowCopies(false);
      setSubject(d.subject);
      setIntro(d.intro);
      setClosing(d.closing);
      setEditorKey((k) => k + 1);
      setSections(d.sections);
      setAttachments(d.attachments.map((a) => ({ ...a, removed: false })));
    } catch (err) {
      setLoadError(err);
    }
    quotationService.listQuotationEmails(quotation.id).then(setHistory).catch(() => setHistory([]));
  };

  useEffect(() => {
    if (open && quotation) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, quotation?.id]);

  // The preview is rebuilt on the server, half a second after typing stops
  const previewKey = useDebounce(JSON.stringify({ intro, closing, sections }), 500);
  useEffect(() => {
    if (!draft) return undefined;
    let cancelled = false;
    setPreviewing(true);
    quotationService
      .previewEmail(quotation.id, JSON.parse(previewKey))
      .then((r) => {
        if (cancelled) return;
        setHtml(r.html);
        setPreviewError(null);
      })
      .catch((err) => !cancelled && setPreviewError(err.message))
      .finally(() => !cancelled && setPreviewing(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, draft]);

  const restoreStandardText = () => {
    setIntro(draft.intro);
    setClosing(draft.closing);
    setEditorKey((k) => k + 1);
  };

  const toggleAttachment = (key) =>
    setAttachments((list) =>
      list.flatMap((a) => {
        if (a.key !== key) return [a];
        // Uploads go entirely; suggested files can be added back
        return a.source === "upload" ? [] : [{ ...a, removed: !a.removed }];
      })
    );

  const upload = async (file) => {
    if (!file) return;
    if (!UPLOAD_TYPES.includes(file.type)) return toast.error("Only PDF and image files can be attached.");
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return toast.error(`Files can be up to ${MAX_UPLOAD_MB} MB.`);

    setUploading(true);
    try {
      const saved = await quotationService.uploadEmailAttachment(file);
      setAttachments((list) => [...list, { ...saved, removed: false }]);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploading(false);
    }
  };

  const outgoing = attachments.filter((a) => !a.removed);

  function validate() {
    const found = {};
    const check = (key, text, required) => {
      const list = parseEmails(text);
      if (required && !list.length) found[key] = "Add the customer's email address.";
      else if (list.some((e) => !isEmail(e))) found[key] = `"${list.find((e) => !isEmail(e))}" isn't a valid email address.`;
    };
    check("to", to, true);
    check("cc", cc);
    check("bcc", bcc);
    if (subject.trim().length < 3) found.subject = "Enter a subject.";
    setErrors(found);
    if (Object.keys(found).length) {
      setTab("write");
      if (found.cc || found.bcc) setShowCopies(true);
    }
    return !Object.keys(found).length;
  }

  const send = async () => {
    const result = await run(
      () =>
        quotationService.sendQuotationEmail(quotation.id, {
          to: parseEmails(to),
          cc: parseEmails(cc),
          bcc: parseEmails(bcc),
          subject: subject.trim(),
          intro,
          closing,
          sections,
          attachments: outgoing.map(({ source, id, path, filename }) => ({ source, id, path, filename })),
        }),
      { success: "Quotation emailed", successDescription: `Sent to ${parseEmails(to).join(", ")}.` }
    );
    setConfirming(false);
    if (result) {
      onSent?.(result);
      onClose();
    } else {
      // A failed attempt is logged; show it in the history
      quotationService.listQuotationEmails(quotation.id).then(setHistory).catch(() => {});
    }
  };

  const tabs = [
    { key: "write", label: "Write" },
    ...(wide ? [] : [{ key: "preview", label: "Preview" }]),
    { key: "sent", label: "Sent", count: history?.length || undefined },
  ];
  const activeTab = wide && tab === "preview" ? "write" : tab;

  const preview = (
    <PreviewFrame html={html} updating={previewing} error={previewError} />
  );

  return (
    <Drawer
      open={open}
      onClose={sending ? undefined : onClose}
      dismissible={!sending}
      className="max-w-[1320px]"
      title={quotation ? `Email quotation ${quotation.quotationCode} v${quotation.version}` : "Email quotation"}
      description={lead ? `${lead.name}${lead.email ? `, ${lead.email}` : ""}` : undefined}
      footer={
        draft && (
          <>
            <p className="meta mr-auto hidden sm:block">
              {outgoing.length
                ? `${outgoing.length} attachment${outgoing.length === 1 ? "" : "s"}`
                : "No attachments"}
            </p>
            <Button variant="secondary" onClick={onClose} disabled={sending}>Cancel</Button>
            <Button variant="primary" icon={Send} onClick={() => validate() && setConfirming(true)} disabled={uploading}>
              Send email
            </Button>
          </>
        )
      }
    >
      {loadError ? (
        <div className="p-5"><ErrorState error={loadError} onRetry={load} /></div>
      ) : !draft ? (
        <div className="grid gap-3 p-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="flex min-h-0 w-full flex-col lg:w-[46%] lg:shrink-0 lg:border-r lg:border-line">
            <Tabs tabs={tabs} value={activeTab} onChange={setTab} className="px-4" />

            <div className="min-h-0 flex-1 overflow-y-auto">
              {activeTab === "write" && (
                <div className="grid gap-5 px-5 py-4">
                  <div className="grid gap-3">
                    <Field
                      label="To"
                      required
                      error={errors.to}
                      hint={errors.to ? undefined : "Separate several addresses with commas."}
                    >
                      {(p) => <Input {...p} inputMode="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="customer@example.com" />}
                    </Field>

                    {showCopies ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="CC" error={errors.cc}>
                          {(p) => <Input {...p} value={cc} onChange={(e) => setCc(e.target.value)} />}
                        </Field>
                        <Field label="BCC" error={errors.bcc}>
                          {(p) => <Input {...p} value={bcc} onChange={(e) => setBcc(e.target.value)} />}
                        </Field>
                      </div>
                    ) : (
                      <button type="button" className="link justify-self-start text-sm" onClick={() => setShowCopies(true)}>
                        Add CC or BCC
                      </button>
                    )}

                    <Field label="Subject" required error={errors.subject}>
                      {(p) => <Input {...p} value={subject} onChange={(e) => setSubject(e.target.value)} />}
                    </Field>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <p className="label mb-0">Opening message</p>
                      <button type="button" className="link inline-flex items-center gap-1 text-xs" onClick={restoreStandardText}>
                        <RotateCcw size={12} />Restore standard text
                      </button>
                    </div>
                    <RichTextEditor key={`intro-${editorKey}`} label="Opening message" value={intro} onChange={setIntro} />
                  </div>

                  <div className="rounded-md border border-line bg-subtle p-4">
                    <p className="flex items-center gap-2 text-sm font-medium text-ink">
                      <Lock size={14} className="text-muted" />
                      Quotation details, items and totals
                    </p>
                    <p className="meta mt-1">
                      Taken from the saved quotation and the business unit&apos;s configuration, so they can&apos;t be
                      changed here. To change a price, revise the quotation.
                    </p>
                    <div className="mt-3 grid gap-2">
                      <Checkbox
                        label={`Important instructions${draft.available.instructions ? "" : " (none set up)"}`}
                        checked={sections.instructions}
                        disabled={!draft.available.instructions}
                        onChange={(e) => setSections((s) => ({ ...s, instructions: e.target.checked }))}
                      />
                      <Checkbox
                        label={`Payment, cancellation and terms${draft.available.policies ? "" : " (none set up)"}`}
                        checked={sections.policies}
                        disabled={!draft.available.policies}
                        onChange={(e) => setSections((s) => ({ ...s, policies: e.target.checked }))}
                      />
                    </div>
                  </div>

                  <div>
                    <p className="label">Closing message</p>
                    <RichTextEditor key={`closing-${editorKey}`} label="Closing message" value={closing} onChange={setClosing} minHeight={90} />
                  </div>

                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="label mb-0">Attachments</p>
                        <p className="meta">PDF or image, up to {MAX_UPLOAD_MB} MB each. Removing one here only leaves it out of this email.</p>
                      </div>
                      <Button size="sm" icon={Paperclip} loading={uploading} onClick={() => fileInput.current?.click()}>
                        Add file
                      </Button>
                      <input
                        ref={fileInput}
                        type="file"
                        accept={UPLOAD_TYPES.join(",")}
                        className="hidden"
                        onChange={(e) => {
                          upload(e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </div>

                    {attachments.length === 0 ? (
                      <p className="rounded-md border border-dashed border-line px-3 py-4 text-center text-sm text-muted">
                        No attachments. The quotation is written out in the email itself.
                      </p>
                    ) : (
                      <ul className="divide-y divide-line rounded-md border border-line">
                        {attachments.map((a) => (
                          <AttachmentRow key={a.key} attachment={a} onToggle={() => toggleAttachment(a.key)} />
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              {activeTab === "preview" && <div className="h-[calc(100dvh-220px)] min-h-[480px]">{preview}</div>}

              {activeTab === "sent" && <EmailHistory emails={history} />}
            </div>
          </div>

          {wide && <div className="flex min-h-0 flex-1 flex-col">{preview}</div>}
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        title="Send this quotation?"
        confirmLabel="Send email"
        loading={sending}
        onConfirm={send}
        onClose={() => setConfirming(false)}
      >
        <dl className="grid gap-2 text-sm">
          <ConfirmRow label="To" value={parseEmails(to).join(", ")} />
          {parseEmails(cc).length > 0 && <ConfirmRow label="CC" value={parseEmails(cc).join(", ")} />}
          {parseEmails(bcc).length > 0 && <ConfirmRow label="BCC" value={parseEmails(bcc).join(", ")} />}
          <ConfirmRow label="Subject" value={subject} />
          <ConfirmRow
            label="Attached"
            value={outgoing.length ? outgoing.map((a) => a.filename).join(", ") : "Nothing"}
          />
        </dl>
      </ConfirmDialog>
    </Drawer>
  );
}

function ConfirmRow({ label, value }) {
  return (
    <div className="grid grid-cols-[72px_1fr] gap-2">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-ink">{value}</dd>
    </div>
  );
}

function AttachmentRow({ attachment: a, onToggle }) {
  const Icon = a.type === "PDF" ? FileText : ImageIcon;
  const meta = [a.type, fileSize(a.size), SOURCE_LABEL[a.source]].filter(Boolean).join(", ");

  return (
    <li className={cx("flex items-center gap-3 px-3 py-2.5", a.removed && "bg-subtle")}>
      <Icon size={18} className={cx("shrink-0", a.removed ? "text-faint" : "text-muted")} />
      <div className="min-w-0 flex-1">
        <p className={cx("truncate text-sm", a.removed ? "text-faint line-through" : "text-ink")}>{a.filename}</p>
        <p className="meta truncate">{a.removed ? "Won't be attached" : meta}</p>
      </div>
      {a.removed ? (
        <Button size="sm" variant="ghost" onClick={onToggle}>Add back</Button>
      ) : (
        <Button size="sm" variant="ghost" iconOnly icon={X} onClick={onToggle}>Remove {a.filename}</Button>
      )}
    </li>
  );
}

/** The email exactly as the server will send it, in a sandbox so its HTML can't touch the app. */
function PreviewFrame({ html, updating, error }) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-[#f4f5f7]">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-surface px-4 py-2">
        <p className="text-xs font-medium text-muted">Preview, as the customer will see it</p>
        {updating && <span className="flex items-center gap-1.5 text-xs text-muted"><Loader2 size={12} className="animate-spin" />Updating</span>}
      </div>
      {error && <p className="bg-danger-soft px-4 py-2 text-xs text-danger">{error}</p>}
      {html ? (
        <iframe title="Email preview" srcDoc={html} sandbox="" className="min-h-0 w-full flex-1 border-0" />
      ) : (
        <div className="grid flex-1 place-items-center"><Spinner label="Building the preview" /></div>
      )}
    </div>
  );
}

function EmailHistory({ emails }) {
  const [openId, setOpenId] = useState(null);

  if (!emails) return <div className="p-5"><Skeleton className="h-24" /></div>;
  if (!emails.length) {
    return (
      <div className="p-5">
        <EmptyState icon={Send} title="Not emailed yet" description="Emails sent from here are listed with exactly what went out." />
      </div>
    );
  }

  return (
    <ul className="divide-y divide-line">
      {emails.map((m) => (
        <li key={m.id} className="px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">{m.subject}</p>
              <p className="meta">
                To {m.to.join(", ")}
                {m.cc.length > 0 && `, CC ${m.cc.join(", ")}`}
                {m.bcc.length > 0 && `, BCC ${m.bcc.join(", ")}`}
              </p>
              <p className="meta">
                {formatDateTime(m.sentAt || m.createdAt)}
                {m.sentByName && ` by ${m.sentByName}`}
              </p>
            </div>
            <Badge tone={m.status === "sent" ? "green" : "red"}>{m.status === "sent" ? "Sent" : "Failed"}</Badge>
          </div>

          {m.error && <p className="mt-2 rounded bg-danger-soft px-2.5 py-1.5 text-xs text-danger">{m.error}</p>}

          {m.attachments.length > 0 && (
            <p className="meta mt-2 flex flex-wrap items-center gap-1.5">
              <Paperclip size={12} />
              {m.attachments.map((a) => a.filename).join(", ")}
            </p>
          )}

          <button type="button" className="link mt-2 text-xs" onClick={() => setOpenId(openId === m.id ? null : m.id)}>
            {openId === m.id ? "Hide email" : "View email"}
          </button>
          {openId === m.id && (
            <iframe title={`Email sent ${formatDateTime(m.sentAt || m.createdAt)}`} srcDoc={m.body} sandbox="" className="mt-2 h-[560px] w-full rounded-md border border-line" />
          )}
        </li>
      ))}
    </ul>
  );
}
