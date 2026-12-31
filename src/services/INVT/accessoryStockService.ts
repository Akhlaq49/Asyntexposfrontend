import api from '../api';

/** Backend: Controllers/INVT/AccessoryStockController.cs (items counted by quantity: chargers, covers, cables...) */

export interface ReceiveAccessoryLine {
  productId: number;
  quantity: number;
  unitCost: number;
  /** new sale price; leave out to keep the current one */
  salePrice?: number | null;
}

export interface ReceiveAccessoryStock {
  supplierId?: number | null;
  supplierName?: string;
  supplierRef?: string;
  date?: string;
  paid: number;
  paymentMethod?: string;
  notes?: string;
  lines: ReceiveAccessoryLine[];
}

export interface AccessoryStockLine {
  productId: number;
  productName: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
  inStock: number;
}

export interface AccessoryStockReceipt {
  purchaseId: number;
  reference: string;
  supplierName: string;
  total: number;
  paid: number;
  paymentStatus: string;
  lines: AccessoryStockLine[];
}

export const receiveAccessoryStock = async (payload: ReceiveAccessoryStock) =>
  (await api.post<AccessoryStockReceipt>('/accessory-stock/receive', payload)).data;

/** Items taken out of stock for good (Remove from stock): their cost, the average purchase cost, is booked as a loss */
export interface StockWriteOff {
  id: number;
  productId: number;
  productName: string;
  quantity: number;
  /** the loss */
  cost: number;
  inStock: number;
  reason: string;
  removedAt: string;
}

export const writeOffStock = async (productId: number, quantity: number, reason: string) =>
  (await api.post<StockWriteOff>('/accessory-stock/write-off', { productId, quantity, reason })).data;
