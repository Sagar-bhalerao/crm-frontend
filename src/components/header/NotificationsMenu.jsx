"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { notificationService } from "@/services/admin";
import { useClickOutside } from "@/hooks/useClickOutside";
import { formatRelative } from "@/lib/format";
import { cx } from "@/lib/utils";

// Often enough that an assignment shows up within a minute, rare enough to cost nothing
const POLL_MS = 30_000;

export default function NotificationsMenu() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ items: [], unread: 0 });
  const ref = useRef(null);
  const router = useRouter();
  useClickOutside(ref, () => setOpen(false), open);

  const load = () =>
    notificationService
      .listNotifications()
      .then(setData)
      .catch(() => {}); // the bell just keeps what it had

  // Check now, every 30 seconds while the tab is visible, and on coming back to the tab
  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const toggle = () => {
    setOpen((o) => !o);
    if (!open) load();
  };

  const openItem = (n) => {
    setOpen(false);
    if (!n.read) {
      // Show it as read straight away; the server catches up in the background
      setData((d) => ({
        items: d.items.map((x) => (x.id === n.id ? { ...x, read: true } : x)),
        unread: Math.max(0, d.unread - 1),
      }));
      notificationService.markRead(n.id).catch(() => {});
    }
    if (n.leadId) router.push(`/leads/${n.leadId}`);
  };

  const markAll = async () => {
    setData((d) => ({ items: d.items.map((x) => ({ ...x, read: true })), unread: 0 }));
    await notificationService.markAllRead().catch(() => load());
  };

  const { items, unread } = data;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={toggle}
        className="btn btn-ghost relative w-9 px-0"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
      >
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="popover right-0 w-[min(360px,calc(100vw-24px))] -mr-12 sm:mr-0">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <p className="text-sm font-medium text-ink">Notifications</p>
            {unread > 0 && (
              <button onClick={markAll} className="link text-[13px]">
                Mark all as read
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted">You&apos;re all caught up.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto py-1">
              {items.map((n) => (
                <li key={n.id}>
                  <button onClick={() => openItem(n)} className="menu-item items-start gap-3 py-2.5">
                    <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-accent")} aria-hidden />
                    <span className="min-w-0">
                      <span className={cx("block text-sm", n.read ? "text-body" : "font-medium text-ink")}>{n.message}</span>
                      <span className="meta">{formatRelative(n.at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}