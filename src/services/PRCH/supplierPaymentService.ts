import api from '../api';

/** One supplier's balance (bills are matched to the supplier by name) */
export interface SupplierBalance {
  supplierId?: number | null;
  supplierName: string;
  phone?: string | null;
  billed: number;
  paid: number;
  /** still owed on the unpaid bills */
  due: number;
  /** paid on account and not used on a bill yet (+ paid over a bill's total) */
  advance: number;
  /** due - advance: what the shop owes (negative = the supplier holds an advance) */
  balance: number;
  openBills: number;
  oldestDue?: string | null;
}

export interface SupplierBill {
  purchaseId: number;
  reference: string;
  purchaseOrderId?: number | null;
  date: string;
  total: number;
  paid: number;
  due: number;
  paymentStatus: string;
}

export interface SupplierPaymentOnAccount {
  id: number;
  reference: string;
  supplierId?: number | null;
  supplierName: string;
  amount: number;
  method: string;
  paymentRef?: string | null;
  date: string;
  notes?: string | null;
  createdBy?: string | null;
  allocated: number;
  unallocated: number;
  allocations: { purchaseId: number; reference: string; amount: number; date: string }[];
}

export interface SupplierAccount {
  supplierName: string;
  balance: SupplierBalance;
  openBills: SupplierBill[];
  payments: SupplierPaymentOnAccount[];
}

export interface PayOnAccountPayload {
  supplierId?: number | null;
  supplierName: string;
  amount: number;
  method: string;
  paymentRef?: string;
  date?: string;
  notes?: string;
  /** left out = oldest unpaid bills first; what is left becomes an advance */
  allocations?: { purchaseId: number; amount: number }[];
}

export const getSupplierBalances = async () =>
  (await api.get<SupplierBalance[]>('/supplier-payments/balances')).data;

export const getSupplierAccount = async (supplier: string) =>
  (await api.get<SupplierAccount>('/supplier-payments/account', { params: { supplier } })).data;

export const payOnAccount = async (payload: PayOnAccountPayload) =>
  (await api.post<SupplierAccount>('/supplier-payments', payload)).data;

export const applySupplierAdvance = async (supplier: string) =>
  (await api.post<SupplierAccount>('/supplier-payments/apply-advance', null, { params: { supplier } })).data;

export const voidSupplierPayment = async (id: number) =>
  (await api.delete<SupplierAccount>(`/supplier-payments/${id}`)).data;
