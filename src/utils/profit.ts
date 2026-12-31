/**
 * The profit on stock coming in: the sale price the shop typed minus the purchase price, per piece and for the
 * quantity. null when either price is missing (then nothing is worked out).
 */
export interface Profit {
  perPiece: number;
  total: number;
  /** of the purchase price; null when that is 0 */
  percent: number | null;
}

const value = (s: string | number | null | undefined) => {
  if (s == null) return null;
  const t = String(s).trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export function profitOf(purchase: string | number | null | undefined, sale: string | number | null | undefined, quantity = 1): Profit | null {
  const p = value(purchase), s = value(sale);
  if (p == null || s == null || p <= 0 || s <= 0) return null;
  const perPiece = Math.round((s - p) * 100) / 100;
  const q = Math.max(0, Math.floor(quantity));
  return { perPiece, total: Math.round(perPiece * q * 100) / 100, percent: p > 0 ? Math.round((perPiece / p) * 1000) / 10 : null };
}
