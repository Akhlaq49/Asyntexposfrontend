import api from '../api';

/** One thing sold with a warranty (GET api/warranted-items): the warranty covers startsAt (the sale day) to endsAt */
export interface WarrantedItem {
  kind: 'Phone' | 'Accessory';
  saleId: number;
  saleReference: string;
  saleDate: string;
  customerName: string;
  productId: number;
  productName: string;
  imei?: string | null;
  serialNumber?: string | null;
  color?: string | null;
  quantity: number;
  /** e.g. "Shop warranty (6 Months)" */
  warranty: string;
  startsAt: string;
  endsAt: string;
}

export const getWarrantedItems = () => api.get<WarrantedItem[]>('/warranted-items').then((r) => r.data);

/** Days from today (the user's own date) to the last day the warranty covers: 0 = ends today, negative = expired */
export const daysLeft = (endsAt: string, today = new Date()): number => {
  const [y, m, d] = endsAt.slice(0, 10).split('-').map(Number);
  const end = Date.UTC(y, m - 1, d);
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((end - now) / 86_400_000);
};
