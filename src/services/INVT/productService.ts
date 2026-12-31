import api from '../api';

interface ProductPayload {
  productName: string;
  slug: string;
  sku: string;
  sellingType: string;
  category: string;
  brand: string;
  color?: string;
  model?: string;
  unit: string;
  description: string;
  // Pricing & Stock
  productType: 'single' | 'variable';
  quantity: number;
  price: number;
  taxType: string;
  tax: string;
  /** JSON list of applied taxes (tax type + percent) */
  taxesJson?: string;
  discountType: string;
  discountValue: number;
  quantityAlert: number;
  // Custom fields
  warranty: string;
  // Images
  images: File[];
  // Mobile phone specs (read from a connected phone, or typed in)
  isMobileDevice?: boolean;
  ramGb?: number | null;
  storageGb?: number | null;
  chipset?: string;
  cpuCores?: number | null;
  operatingSystem?: string;
  displaySize?: string;
  displayResolution?: string;
  refreshRateHz?: number | null;
  rearCamera?: string;
  frontCamera?: string;
  batteryCapacityMah?: number | null;
  network?: string;
}

/** Mobile phone specs of a product (backend Product: IsMobileDevice, RamGb ...) */
export interface ProductMobileSpecs {
  isMobileDevice: boolean;
  ramGb?: number | null;
  storageGb?: number | null;
  chipset?: string;
  cpuCores?: number | null;
  operatingSystem?: string;
  displaySize?: string;
  displayResolution?: string;
  refreshRateHz?: number | null;
  rearCamera?: string;
  frontCamera?: string;
  batteryCapacityMah?: number | null;
  network?: string;
  /** phones of this product in stock (each with its serial / IMEI) */
  unitsInStock?: number;
  /** a phone product: the colours of its phones (in stock, or all when none is) */
  phoneColors?: string[];
}

export interface ProductResponse extends Partial<ProductMobileSpecs> {
  id: string;
  productName: string;
  slug: string;
  sku: string;
  sellingType: string;
  category: string;
  subCategory: string;
  brand: string;
  color?: string;
  model?: string;
  unit: string;
  barcodeSymbology: string;
  itemBarcode: string;
  description: string;
  productType: string;
  quantity: number;
  price: number;
  /** what the company pays for it (Inventory > Purchase Prices) */
  purchasePrice?: number;
  /** false while the purchase price is only a guess (no purchase yet) */
  purchasePriceSet?: boolean;
  taxType: string;
  tax: string;
  taxes?: import('../../components/common/TaxSelector').AppliedTax[];
  discountType: string;
  discountValue: number;
  quantityAlert: number;
  warranty: string;
  manufacturer: string;
  manufacturedDate: string;
  expiryDate: string;
  images: string[];
  createdAt: string;
  updatedAt: string;
}

export interface DropdownOption {
  value: string;
  label: string;
}

// Product CRUD
export const createProduct = async (data: ProductPayload): Promise<ProductResponse> => {
  const formData = new FormData();

  // Append all text fields
  Object.entries(data).forEach(([key, value]) => {
    // blank optional numbers are left out (the API reads a missing value as "none")
    if (key !== 'images' && value !== null && value !== undefined) {
      formData.append(key, String(value));
    }
  });

  // Append images
  if (data.images && data.images.length > 0) {
    data.images.forEach((file) => {
      formData.append('images', file);
    });
  }

  const response = await api.post<ProductResponse>('/products', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
};

export const getProducts = async (): Promise<ProductResponse[]> => {
  const response = await api.get<ProductResponse[]>('/products');
  return response.data;
};

export const getProductById = async (id: string): Promise<ProductResponse> => {
  const response = await api.get<ProductResponse>(`/products/${id}`);
  return response.data;
};

export const updateProduct = async (id: string, data: Partial<ProductPayload>): Promise<ProductResponse> => {
  const formData = new FormData();
  Object.entries(data).forEach(([key, value]) => {
    // blank optional numbers are left out (the API reads a missing value as "none")
    if (key !== 'images' && value !== null && value !== undefined) {
      formData.append(key, String(value));
    }
  });
  if (data.images && data.images.length > 0) {
    data.images.forEach((file) => {
      formData.append('images', file);
    });
  }
  const response = await api.put<ProductResponse>(`/products/${id}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
};

export const deleteProduct = async (id: string): Promise<void> => {
  await api.delete(`/products/${id}`);
};



export const getCategories = async (): Promise<DropdownOption[]> => {
  const response = await api.get<{ id: number; name: string }[]>('/categories');
  return response.data.map((c) => ({ value: c.name, label: c.name }));
};


export const getBrands = async (): Promise<DropdownOption[]> => {
  const response = await api.get<DropdownOption[]>('/brands');
  return response.data;
};

export const getUnits = async (): Promise<DropdownOption[]> => {
  const response = await api.get<DropdownOption[]>('/units');
  return response.data;
};

// Active warranties from the Warranties module (the product stores the warranty name)
export const getWarranties = async (): Promise<DropdownOption[]> => {
  const response = await api.get<{ name: string; durationDisplay: string; status: string }[]>('/warranties');
  return response.data
    .filter((w) => (w.status || '').toLowerCase() === 'active')
    .map((w) => ({ value: w.name, label: w.durationDisplay ? `${w.name} (${w.durationDisplay})` : w.name }));
};
