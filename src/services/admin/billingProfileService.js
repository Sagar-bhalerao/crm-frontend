import { API_BASE_URL } from "@/config/app";
import { getToken } from "@/services/authToken";
import { request } from "./client";

export const getBillingProfile = (locationId) => request(`/billing-profiles/${locationId}`);

export const saveBillingProfile = (locationId, data) =>
  request(`/billing-profiles/${locationId}`, { method: "PUT", body: data });

export const removeStamp = (locationId) => request(`/billing-profiles/${locationId}/stamp`, { method: "DELETE" });

/** The JSON wrapper can't send files, so the stamp goes up as FormData. */
export async function uploadStamp(locationId, file) {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE_URL}/billing-profiles/${locationId}/stamp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${getToken()}` },
    body: form,
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok) throw new Error(payload?.message || "The stamp could not be uploaded.");
  return payload.data;
}

/** The stamp image needs the bearer token, so it's fetched as a blob for an <img>. */
export async function stampObjectUrl(locationId) {
  const res = await fetch(`${API_BASE_URL}/billing-profiles/${locationId}/stamp`, {
    headers: { Authorization: `Bearer ${getToken()}` },
  });
  if (!res.ok) return null;
  return URL.createObjectURL(await res.blob());
}
