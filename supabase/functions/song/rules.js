export const badGrid = (g) => !(Array.isArray(g) && g.length === 6 && g.every((r) => Array.isArray(r) && r.length === 22 && r.every((c) => Number.isInteger(c) && c >= 0 && c <= 71)));
// Vestaboard may drop messages less than 15 seconds apart. The app leaves at least 15.2; a second here covers the trip.
export const tooSoon = (ago) => ago != null && ago < 14;
