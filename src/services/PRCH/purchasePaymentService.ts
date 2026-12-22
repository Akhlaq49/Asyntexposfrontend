import api from '../api';

/** Money paid to the supplier (Payment) or given back by the supplier (Refund) against one purchase */
export interface PurchasePayment {
  id: number;
  purchaseId: number;
  purchaseOrderId?: number | null;
  type: 'Payment' | 'Refund';
  amount: number;
  method: string;
  reference?: string | null;
  date: string;
  notes?: string | null;
  createdBy?: string | null;
  createdAt: string;
}

interface SavePurchasePaymentPayload {
  type: 'Payment' | 'Refund';
  amount: number;
  method: string;
  date?: string;
  reference?: string;
  notes?: string;
}

export const PAYMENT_METHODS = ['Cash', 'Online', 'Bank Transfer', 'Cheque', 'Card', 'Other'];

/** Error text from the API ({ message }) or a fallback */
export const apiError = (err: any, fallback = 'Something went wrong') =>
  err?.response?.data?.message || err?.response?.data?.error || fallback;

/** Pay the supplier more, or record money the supplier gave back, against one purchase */
export const addPurchasePayment = async (purchaseId: number, payload: SavePurchasePaymentPayload) =>
  (await api.post<{ purchaseId: number; total: number; paid: number; due: number; paymentStatus: string; payments: PurchasePayment[] }>(`/purchases/${purchaseId}/payments`, payload)).data;
