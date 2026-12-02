import { request } from "./client";

export const listNotifications = () => request("/notifications");
export const markRead = (id) => request(`/notifications/${id}/read`, { method: "POST" });
export const markAllRead = () => request("/notifications/read-all", { method: "POST" });