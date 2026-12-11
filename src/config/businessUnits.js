/**
 * Business units per location, for quotations priced from the park catalogue.
 * A location listed here uses the catalogue; any other uses its rate card.
 * Keys are the location's name in lower case, exactly as it appears on leads.
 */
export const BUSINESS_UNITS = {
  khopoli: ["Theme Park", "Water Park"],
  lonavala: ["Water Park + Amusement Park", "Amusement Park"],
  // aquaimagicaa: ["Water Park"],
};

export const businessUnitsFor = (locationName) =>
  BUSINESS_UNITS[String(locationName || "").trim().toLowerCase()] || [];