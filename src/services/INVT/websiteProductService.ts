import api from '../api';

/** Backend: Controllers/INVT/WebsiteProductsController.cs (what the shop's public website lists) */

export interface WebsiteProduct {
  id: number;
  name: string;
  sku: string | null;
  brand: string | null;
  category: string | null;
  isPhone: boolean;
  price: number;
  /** phones: units in stock; other items: quantity */
  inStock: number;
  image: string | null;
  showOnWebsite: boolean;
  showPrice: boolean;
  /** the website sells iPhones and accessories only: false for other phones */
  sellable: boolean;
}

export interface UpdateWebsiteProducts {
  productIds: number[];
  showOnWebsite?: boolean;
  showPrice?: boolean;
}

export const getWebsiteProducts = async () => (await api.get<WebsiteProduct[]>('/website-products')).data;

export const updateWebsiteProducts = async (payload: UpdateWebsiteProducts) =>
  (await api.put<{ updated: number }>('/website-products', payload)).data;
