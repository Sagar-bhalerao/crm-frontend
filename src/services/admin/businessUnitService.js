import { API_BASE_URL } from "@/config/app";
import { getToken } from "@/services/authToken";
import { request } from "./client";

export const listBusinessUnits = (query = {}) => request("/business-units", { query });
export const getBusinessUnit = (id) => request(`/business-units/${id}`);
export const createBusinessUnit = (input) => request("/business-units", { method: "POST", body: input });
export const updateBusinessUnit = (id, changes) => request(`/business-units/${id}`, { method: "PUT", body: changes });
export const setBusinessUnitStatus = (id, status) =>
  request(`/business-units/${id}/status`, { method: "PATCH", body: { status: Number(status) } });
export const deleteBusinessUnit = (id) => request(`/business-units/${id}`, { method: "DELETE" });
export const generateInstructionsPdf = (id) => request(`/business-units/${id}/pdf`, { method: "POST" });

/** Active units at the lead's location, for the quotation builder. */
export const forLead = (leadId) => request(`/business-units/for-lead/${leadId}`);

/** The PDF route needs the bearer token, so fetch it as a blob and open that. */
export async function openInstructionsPdf(id) {
  const res = await fetch(`${API_BASE_URL}/business-units/${id}/pdf`, {
    headers: { Authorization: `Bearer ${getToken()}` },
  });
  if (!res.ok) throw new Error("The PDF could not be opened. Try generating it again.");

  const url = URL.createObjectURL(await res.blob());
  window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
