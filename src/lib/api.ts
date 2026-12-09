"use client";

import { authHeaders, getSupabase } from "./supabase/client";
import { addDays, todayTR, type ISODate } from "./dates";
import type {
  BatchWithProduct,
  Category,
  ExpiryReadResult,
  LabelReadResult,
  ProductLookupResult,
  ResolveAction,
  StockBatch,
  Summary,
} from "./types";

async function callApi<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = { "Content-Type": "application/json", ...(await authHeaders()) };
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { ...headers, ...(init?.headers ?? {}) } });
  } catch {
    throw new Error("İnternet bağlantısı yok. Bağlantıyı kontrol edip tekrar deneyin.");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `İstek başarısız (${res.status}).`);
  return data;
}

export function lookupProduct(barcode: string) {
  return callApi<ProductLookupResult>(`/api/products/lookup?barcode=${encodeURIComponent(barcode)}`);
}

export function readExpiry(imageDataUrl: string) {
  return callApi<ExpiryReadResult>("/api/vision/expiry", {
    method: "POST",
    body: JSON.stringify({ image: imageDataUrl }),
  });
}

export function readLabel(imageDataUrl: string) {
  return callApi<LabelReadResult>("/api/vision/label", {
    method: "POST",
    body: JSON.stringify({ image: imageDataUrl }),
  });
}

function dbError(error: { message: string } | null): never | void {
  if (error) throw new Error(error.message);
}

export async function listCategories(): Promise<Category[]> {
  const { data, error } = await getSupabase()
    .from("categories")
    .select("id, name, pull_days_before, created_at")
    .order("pull_days_before")
    .order("name");
  dbError(error);
  return (data ?? []) as Category[];
}

export async function updateCategoryDays(id: string, days: number): Promise<void> {
  const { error } = await getSupabase().from("categories").update({ pull_days_before: days }).eq("id", id);
  dbError(error);
}

export async function createCategory(name: string, days: number): Promise<void> {
  const { error } = await getSupabase().from("categories").insert({ name, pull_days_before: days });
  dbError(error);
}

export interface RegisterScanInput {
  barcode: string;
  name: string | null;
  categoryId: string | null;
  imageUrl: string | null;
  expiryDate: ISODate;
  quantity: number;
}

export async function registerScan(input: RegisterScanInput): Promise<StockBatch> {
  const { data, error } = await getSupabase().rpc("register_scan", {
    p_barcode: input.barcode,
    p_name: input.name,
    p_category_id: input.categoryId,
    p_image_url: input.imageUrl,
    p_expiry_date: input.expiryDate,
    p_quantity: input.quantity,
  });
  dbError(error);
  return data as StockBatch;
}

export async function applyBatchAction(batchId: string, action: ResolveAction, note?: string): Promise<void> {
  const { error } = await getSupabase().rpc("apply_batch_action", {
    p_batch_id: batchId,
    p_action: action,
    p_note: note ?? null,
  });
  dbError(error);
}

const BATCH_SELECT =
  "id, product_id, expiry_date, pull_date, quantity, status, created_by, created_at, product:products(id, barcode, name, image_url, category:categories(id, name, pull_days_before))";

export interface TaskBuckets {
  today: ISODate;
  urgent: BatchWithProduct[];
  expired: BatchWithProduct[];
  upcoming: BatchWithProduct[];
}

export const UPCOMING_WINDOW_DAYS = 3;

/**
 * Görev listesi kovaları (Europe/Istanbul "bugün"üne göre):
 *  - Acil:       pull_date <= bugün  ve  expiry_date >= bugün
 *  - SKT geçmiş: expiry_date < bugün
 *  - Yaklaşan:   bugün < pull_date <= bugün + 3
 * Tarihler YYYY-MM-DD metni olarak karşılaştırılır (saat dilimi kayması yok).
 */
export async function fetchTaskBuckets(): Promise<TaskBuckets> {
  const today = todayTR();
  const horizon = addDays(today, UPCOMING_WINDOW_DAYS);
  const { data, error } = await getSupabase()
    .from("stock_batches")
    .select(BATCH_SELECT)
    .eq("status", "active")
    .lte("pull_date", horizon)
    .order("expiry_date", { ascending: true })
    .limit(1000);
  dbError(error);

  const rows = (data ?? []) as unknown as BatchWithProduct[];
  const buckets: TaskBuckets = { today, urgent: [], expired: [], upcoming: [] };
  for (const b of rows) {
    if (b.expiry_date < today) buckets.expired.push(b);
    else if (b.pull_date <= today) buckets.urgent.push(b);
    else buckets.upcoming.push(b);
  }
  buckets.upcoming.sort((a, b) => (a.pull_date < b.pull_date ? -1 : a.pull_date > b.pull_date ? 1 : 0));
  return buckets;
}

export async function fetchSummary(start: ISODate, end: ISODate): Promise<Summary> {
  const { data, error } = await getSupabase().rpc("get_summary", { p_start: start, p_end: end });
  dbError(error);
  return data as Summary;
}

export interface RecentAction {
  id: string;
  action_type: string;
  quantity: number;
  performed_at: string;
  batch: { expiry_date: ISODate; product: { name: string; barcode: string } | null } | null;
}

export async function fetchRecentActions(limit = 20): Promise<RecentAction[]> {
  const { data, error } = await getSupabase()
    .from("action_logs")
    .select("id, action_type, quantity, performed_at, batch:stock_batches(expiry_date, product:products(name, barcode))")
    .order("performed_at", { ascending: false })
    .limit(limit);
  dbError(error);
  return (data ?? []) as unknown as RecentAction[];
}

export interface ProductRow {
  id: string;
  barcode: string;
  name: string;
  image_url: string | null;
  category_id: string;
  active_batches: number;
}

/** Yönetici ürün listesi: ad veya barkoda göre arama (en yeni önce). */
export async function searchProducts(query: string, limit = 50): Promise<ProductRow[]> {
  let q = getSupabase()
    .from("products")
    .select("id, barcode, name, image_url, category_id, stock_batches(count)")
    .eq("stock_batches.status", "active")
    .order("created_at", { ascending: false })
    .limit(limit);
  const term = query.trim().replace(/[%,()]/g, " ");
  if (term) {
    q = /^\d+$/.test(term) ? q.like("barcode", `%${term}%`) : q.ilike("name", `%${term}%`);
  }
  const { data, error } = await q;
  dbError(error);
  return ((data ?? []) as unknown as Array<Omit<ProductRow, "active_batches"> & { stock_batches: Array<{ count: number }> }>).map(
    ({ stock_batches, ...p }) => ({ ...p, active_batches: stock_batches?.[0]?.count ?? 0 }),
  );
}

export async function updateProduct(id: string, patch: { name: string; category_id: string }): Promise<void> {
  const name = patch.name.trim();
  if (name.length < 2) throw new Error("Ürün adı en az 2 karakter olmalı.");
  const { error } = await getSupabase().from("products").update({ name, category_id: patch.category_id }).eq("id", id);
  dbError(error);
}

export function listStaff() {
  return callApi<import("./types").StaffMember[]>("/api/admin/users");
}

export function createStaff(input: { email: string; password: string; full_name: string; role: "admin" | "staff" }) {
  return callApi<{ id: string }>("/api/admin/users", { method: "POST", body: JSON.stringify(input) });
}

export function updateStaff(input: {
  id: string;
  role?: "admin" | "staff";
  disabled?: boolean;
  password?: string;
  full_name?: string;
}) {
  return callApi<{ ok: true }>("/api/admin/users", { method: "PATCH", body: JSON.stringify(input) });
}

export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await getSupabase().rpc("request_password_reset", { p_email: email.trim() });
  dbError(error);
}

export interface PendingUser {
  id: string;
  full_name: string | null;
  email: string | null;
  created_at: string;
}

/** Yönetici onayı bekleyen hesaplar (RLS: yalnızca yönetici okuyabilir). */
export async function listPendingUsers(): Promise<PendingUser[]> {
  const { data, error } = await getSupabase()
    .from("profiles")
    .select("id, full_name, email, created_at")
    .eq("approved", false)
    .order("created_at", { ascending: true });
  dbError(error);
  return (data ?? []) as PendingUser[];
}

export async function approveUser(id: string): Promise<void> {
  const { error } = await getSupabase().from("profiles").update({ approved: true }).eq("id", id);
  dbError(error);
}

export function deleteStaff(id: string) {
  return callApi<{ ok: true }>("/api/admin/users", { method: "DELETE", body: JSON.stringify({ id }) });
}

export interface OpenResetRequest {
  user_id: string;
  created_at: string;
  full_name: string | null;
  email: string | null;
}

/** Açık "şifremi unuttum" talepleri (yönetici). */
export async function listResetRequests(): Promise<OpenResetRequest[]> {
  const sb = getSupabase();
  const { data, error } = await sb
    .from("password_reset_requests")
    .select("user_id, created_at")
    .is("resolved_at", null)
    .order("created_at");
  dbError(error);
  const rows = (data ?? []) as Array<{ user_id: string; created_at: string }>;
  if (!rows.length) return [];
  const { data: profiles } = await sb
    .from("profiles")
    .select("id, full_name, email")
    .in("id", rows.map((r) => r.user_id));
  const byId = new Map((profiles ?? []).map((p) => [p.id as string, p as { full_name: string | null; email: string | null }]));
  return rows.map((r) => ({ ...r, full_name: byId.get(r.user_id)?.full_name ?? null, email: byId.get(r.user_id)?.email ?? null }));
}
