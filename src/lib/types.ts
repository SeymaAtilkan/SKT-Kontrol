import type { ISODate } from "./dates";

export type BatchStatus = "active" | "pulled" | "discounted" | "expired_waste";
export type ActionType = "added" | "pulled" | "discounted" | "waste";
export type ResolveAction = Exclude<ActionType, "added">;
export type UserRole = "admin" | "staff";

export interface Category {
  id: string;
  name: string;
  pull_days_before: number;
  created_at: string;
}

export interface Product {
  id: string;
  barcode: string;
  name: string;
  category_id: string;
  image_url: string | null;
  created_at: string;
}

export interface StockBatch {
  id: string;
  product_id: string;
  expiry_date: ISODate;
  pull_date: ISODate;
  quantity: number;
  status: BatchStatus;
  created_by: string | null;
  created_at: string;
}

export interface BatchWithProduct extends StockBatch {
  product: Pick<Product, "id" | "barcode" | "name" | "image_url"> & {
    category: Pick<Category, "id" | "name" | "pull_days_before"> | null;
  };
}

export interface Profile {
  id: string;
  full_name: string | null;
  role: UserRole;
  approved: boolean;
  email: string | null;
}

export interface Summary {
  start: ISODate;
  end: ISODate;
  due_batches: number;
  due_units: number;
  handled_on_time: number;
  handled_late: number;
  wasted_batches: number;
  pending: number;
  added_units: number;
  pulled_units: number;
  discounted_units: number;
  waste_units: number;
}

/** /api/products/lookup yanıtı */
export interface ProductLookupResult {
  barcode: string;
  source: "local" | "openfoodfacts" | "none";
  product: {
    id: string | null;
    name: string | null;
    brand: string | null;
    image_url: string | null;
    category_id: string | null;
    category_name: string | null;
  } | null;
}

/** /api/vision/expiry yanıtı */
export interface ExpiryReadResult {
  expiry_date: ISODate | null;
  precision: "day" | "month" | null;
  raw_text: string;
  confidence: number;
}

/** /api/vision/label yanıtı */
export interface LabelReadResult {
  name: string | null;
  brand: string | null;
  category_id: string | null;
  category_name: string | null;
  confidence: number;
}

export interface ApiError {
  error: string;
}

/** Yönetim > Çalışanlar listesi */
export interface StaffMember {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  disabled: boolean;
  approved: boolean;
  reset_requested: boolean;
  last_sign_in_at: string | null;
  created_at: string;
}
