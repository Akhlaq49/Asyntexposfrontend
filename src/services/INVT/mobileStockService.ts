import api from '../api';
import type { MobileSpecs } from './usbDeviceService';

/** Backend: Controllers/INVT/MobileStockController.cs */

export type DeviceUnitStatus = 'InStock' | 'Sold' | 'Returned';
export const CONDITIONS = ['New', 'Used', 'Refurbished'] as const;

export interface ReceiveMobileUnit {
  productId?: number | null;
  specs: Partial<MobileSpecs> & { category?: string; description?: string };
  serialNumber?: string;
  imei?: string;
  imei2?: string;
  color?: string;
  condition?: string;
  purchasePrice: number;
  salePrice?: number | null;
  batteryHealthPercent?: number | null;
  batteryCycleCount?: number | null;
  osVersion?: string;
  buildNumber?: string;
  securityPatch?: string;
  /** for an iPhone (needed): PTA, Non-PTA or JV */
  ptaStatus?: string;
  usbDeviceId?: string;
  specsJson?: string;
  notes?: string;
}

export interface ReceiveMobileStock {
  supplierId?: number | null;
  supplierName?: string;
  supplierRef?: string;
  date?: string;
  paid: number;
  paymentMethod?: string;
  notes?: string;
  units: ReceiveMobileUnit[];
}

export interface DeviceUnit {
  id: number;
  productId: number;
  productName: string;
  brand?: string | null;
  model?: string | null;
  ramGb?: number | null;
  storageGb?: number | null;
  serialNumber?: string | null;
  imei?: string | null;
  imei2?: string | null;
  color?: string | null;
  condition: string;
  status: DeviceUnitStatus;
  purchaseCost: number;
  salePrice: number;
  supplierName?: string | null;
  purchaseId?: number | null;
  purchaseReference?: string | null;
  saleId?: number | null;
  saleReference?: string | null;
  soldAt?: string | null;
  batteryHealthPercent?: number | null;
  batteryCycleCount?: number | null;
  osVersion?: string | null;
  buildNumber?: string | null;
  securityPatch?: string | null;
  /** for an iPhone: PTA, Non-PTA or JV */
  ptaStatus?: string | null;
  notes?: string | null;
  receivedAt: string;
  createdBy?: string | null;
}

export interface MobileStockReceipt {
  purchaseId: number;
  reference: string;
  supplierName: string;
  total: number;
  paid: number;
  paymentStatus: string;
  productsCreated: string[];
  units: DeviceUnit[];
}

export interface MobileProductMatch {
  productId: number;
  productName: string;
  sku?: string | null;
  price: number;
  purchasePrice: number;
  quantity: number;
  unitsInStock: number;
}

export const receiveMobileStock = async (payload: ReceiveMobileStock) =>
  (await api.post<MobileStockReceipt>('/mobile-stock/receive', payload)).data;

export const getDeviceUnits = async (params?: { status?: string; search?: string; productId?: number }) =>
  (await api.get<DeviceUnit[]>('/mobile-stock/units', { params })).data;

/** The unit with this serial / IMEI, or null when the shop never had the phone */
export const lookupDeviceUnit = async (serial?: string, imei?: string): Promise<DeviceUnit | null> => {
  const res = await api.get<DeviceUnit>('/mobile-stock/lookup', { params: { serial: serial || undefined, imei: imei || undefined } });
  return res.status === 204 || !res.data ? null : res.data;
};

/** The product a phone with these specs is added to, or null when a new product will be made */
export const matchMobileProduct = async (brand: string, model: string, ramGb?: number | null, storageGb?: number | null): Promise<MobileProductMatch | null> => {
  if (!model) return null;
  const res = await api.get<MobileProductMatch>('/mobile-stock/match', {
    params: { brand, model, ramGb: ramGb ?? undefined, storageGb: storageGb ?? undefined },
  });
  return res.status === 204 || !res.data ? null : res.data;
};
