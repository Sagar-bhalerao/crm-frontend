import { API_BASE_URL } from "@/config/app";
import { getToken } from "@/services/authToken";
import { request, requestList } from "./client";


export const listQuotations = (query = {}) => request("/quotations", { query });
export const listForLead = (leadId) => request(`/leads/${leadId}/quotations`);

export const getQuotation = (id) => request(`/quotations/${id}`);

export const createQuotation = (leadId, input) =>
  request(`/leads/${leadId}/quotations`, { method: "POST", body: input });

export const generatePdf = (id) => request(`/quotations/${id}/pdf`, { method: "POST" });

export const shareQuotation = (id) => request(`/quotations/${id}/share`, { method: "POST" });

export const setQuotationStatus = (id, status) =>
  request(`/quotations/${id}/status`, { method: "PATCH", body: { status } });

/** What the builder offers for this lead, with rates resolved for the event date. */
export const rateCardForLead = (leadId) => request(`/rate-cards/for-lead/${leadId}`);

/**
 * The PDF route needs the bearer token, which a plain link cannot send,
 * so fetch it as a blob and open that instead.
 */
export async function openQuotationPdf(id) {
  const res = await fetch(`${API_BASE_URL}/quotations/${id}/pdf`, {
    headers: { Authorization: `Bearer ${getToken()}` },
  });
  if (!res.ok) throw new Error("The PDF could not be opened. Try generating it again.");

  const url = URL.createObjectURL(await res.blob());
  window.open(url, "_blank");
  // Give the new tab time to load before releasing the blob
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/**
 * Products from the park's ticketing catalogue, through our backend (which
 * holds the API key). Each: { sku, title, ticketType, sellingPrice, mrp }.
 */
export const searchProducts = ({ locationId, businessUnit, q }) =>
  request("/catalog/products", { query: { locationId, businessUnit, q } });

// Add to frontend/src/services/admin/quotationService.js
// (API_BASE_URL, getToken and request are already imported there)

/** Recipients, subject, standard opening and closing, and suggested attachments. */
export const getEmailDraft = (id) => request(`/quotations/${id}/email-draft`);

/** The exact HTML Send would deliver. */
export const previewEmail = (id, { intro, closing, sections }) =>
  request(`/quotations/${id}/email-preview`, { method: "POST", body: { intro, closing, sections } });

export const sendQuotationEmail = (id, input) =>
  request(`/quotations/${id}/email`, { method: "POST", body: input });

export const listQuotationEmails = (id) => request(`/quotations/${id}/emails`);

/**
 * Uploads one file for the email being written. The JSON wrapper can't send
 * files, so this posts FormData itself.
 */
export async function uploadEmailAttachment(file) {
  const form = new FormData();
  form.append("file", file);

  let res;
  try {
    res = await fetch(`${API_BASE_URL}/quotations/email-attachments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${getToken()}` },
      body: form,
    });
  } catch {
    throw new Error("Cannot reach the server. Check that the API is running.");
  }

  const payload = await res.json().catch(() => null);
  if (!res.ok) throw new Error(payload?.message || "The file could not be attached.");
  return payload.data;
}
