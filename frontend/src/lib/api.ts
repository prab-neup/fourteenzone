import { tokenStorage } from "./token-storage";
import type {
  Availability,
  Booking,
  BookingDetail,
  BookingStatus,
  DashboardStats,
  Page,
  Service,
  ServiceInput,
  TokenPair,
  User,
} from "./types";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");
const BASE = `${API_URL}/api/v1`;

export const AUTH_EXPIRED_EVENT = "sbs:auth-expired";

export interface FieldError {
  field: string;
  message: string;
}

/** Error thrown for every non-2xx response; mirrors the API's {error: {code, message, details}} shape. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }

  get fieldErrors(): FieldError[] {
    return Array.isArray(this.details) ? (this.details as FieldError[]) : [];
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const fields = err.fieldErrors;
    if (err.code === "VALIDATION_ERROR" && fields.length) {
      return fields.map((f) => (f.field ? `${f.field}: ${f.message}` : f.message)).join("; ");
    }
    return err.message;
  }
  return "Something went wrong. Please try again.";
}

type Query = Record<string, string | number | boolean | null | undefined>;

function toQuery(params?: Query): string {
  if (!params) return "";
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") qs.set(key, String(value));
  }
  const s = qs.toString();
  return s ? `?${s}` : "";
}

// A single in-flight refresh shared by all requests that hit an expired token at the same time.
let refreshing: Promise<boolean> | null = null;

async function refreshTokens(): Promise<boolean> {
  const refreshToken = tokenStorage.getRefresh();
  if (!refreshToken) return false;
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) return false;
      const tokens = (await res.json()) as TokenPair;
      tokenStorage.set(tokens.access_token, tokens.refresh_token);
      return true;
    } catch {
      return false;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: Query;
  auth?: boolean;
}

async function request<T>(path: string, { method = "GET", body, query, auth = true }: RequestOptions = {}, retry = true): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = auth ? tokenStorage.getAccess() : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}${toQuery(query)}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Cannot reach the server. Check your connection and try again.");
  }

  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => null);
  if (res.ok) return data as T;

  const err = data?.error ?? {};
  const apiError = new ApiError(res.status, err.code ?? "HTTP_ERROR", err.message ?? res.statusText, err.details);

  if (res.status === 401 && token) {
    if (retry && apiError.code === "TOKEN_EXPIRED" && (await refreshTokens())) {
      return request<T>(path, { method, body, query, auth }, false);
    }
    tokenStorage.clear();
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  }
  throw apiError;
}

export interface ServiceQuery extends Query {
  q?: string;
  category?: string;
  min_price?: number;
  max_price?: number;
  sort_by?: "name" | "price" | "duration_minutes" | "created_at";
  order?: "asc" | "desc";
  include_inactive?: boolean;
  page?: number;
  size?: number;
}

export interface BookingQuery extends Query {
  status?: BookingStatus | "";
  date_from?: string;
  date_to?: string;
  service_id?: number;
  q?: string;
  sort_by?: "start_time" | "created_at" | "status" | "price";
  order?: "asc" | "desc";
  page?: number;
  size?: number;
}

export const api = {
  auth: {
    login: (email: string, password: string) =>
      request<TokenPair>("/auth/login", { method: "POST", body: { email, password }, auth: false }),
    register: (data: { email: string; full_name: string; password: string; phone?: string }) =>
      request<User>("/auth/register", { method: "POST", body: data, auth: false }),
    me: () => request<User>("/auth/me"),
  },
  services: {
    list: (query: ServiceQuery) => request<Page<Service>>("/services", { query }),
    categories: () => request<string[]>("/services/categories"),
    get: (id: number) => request<Service>(`/services/${id}`),
    availability: (id: number, date: string) =>
      request<Availability>(`/services/${id}/availability`, { query: { date } }),
    create: (data: ServiceInput) => request<Service>("/services", { method: "POST", body: data }),
    update: (id: number, data: Partial<ServiceInput>) =>
      request<Service>(`/services/${id}`, { method: "PATCH", body: data }),
    remove: (id: number) => request<void>(`/services/${id}`, { method: "DELETE" }),
  },
  bookings: {
    create: (data: {
      service_id: number;
      start_time: string;
      contact_phone: string;
      service_address?: string;
      customer_notes?: string;
    }) => request<BookingDetail>("/bookings", { method: "POST", body: data }),
    mine: (query: BookingQuery) => request<Page<Booking>>("/bookings", { query }),
    get: (id: number) => request<BookingDetail>(`/bookings/${id}`),
    cancel: (id: number, reason?: string) =>
      request<BookingDetail>(`/bookings/${id}/cancel`, { method: "POST", body: { reason: reason || null } }),
  },
  admin: {
    stats: () => request<DashboardStats>("/admin/stats"),
    bookings: (query: BookingQuery) => request<Page<Booking>>("/admin/bookings", { query }),
    booking: (id: number) => request<BookingDetail>(`/admin/bookings/${id}`),
    updateStatus: (id: number, status: BookingStatus, note?: string) =>
      request<BookingDetail>(`/admin/bookings/${id}/status`, {
        method: "PATCH",
        body: { status, note: note || null },
      }),
    users: (query: { q?: string; role?: string; page?: number; size?: number }) =>
      request<Page<User>>("/users", { query }),
  },
};
