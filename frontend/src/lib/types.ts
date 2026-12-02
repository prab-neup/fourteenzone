export type Role = "CUSTOMER" | "ADMIN";

export const BOOKING_STATUSES = ["PENDING", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface User {
  id: number;
  email: string;
  full_name: string;
  phone: string | null;
  role: Role;
  is_active: boolean;
  created_at: string;
}

export interface UserSummary {
  id: number;
  full_name: string;
  email: string;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

export interface Service {
  id: number;
  name: string;
  description: string;
  category: string;
  price: number;
  duration_minutes: number;
  is_active: boolean;
  opening_time: string; // "HH:MM:SS"
  closing_time: string;
  created_at: string;
  updated_at: string;
}

export interface ServiceInput {
  name: string;
  description: string;
  category: string;
  price: number;
  duration_minutes: number;
  is_active: boolean;
  opening_time: string;
  closing_time: string;
}

export interface TimeSlot {
  start_time: string;
  end_time: string;
  available: boolean;
}

export interface Availability {
  service_id: number;
  date: string;
  timezone: string;
  slots: TimeSlot[];
}

export interface StatusHistory {
  id: number;
  from_status: BookingStatus | null;
  to_status: BookingStatus;
  note: string | null;
  changed_by: UserSummary | null;
  created_at: string;
}

export interface Booking {
  id: number;
  status: BookingStatus;
  start_time: string;
  end_time: string;
  price: number;
  contact_phone: string;
  service_address: string | null;
  customer_notes: string | null;
  cancellation_reason: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  service: { id: number; name: string; category: string; duration_minutes: number };
  customer: UserSummary;
  allowed_transitions: BookingStatus[];
  can_cancel: boolean;
}

export interface BookingDetail extends Booking {
  status_history: StatusHistory[];
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  size: number;
  pages: number;
}

export interface DashboardStats {
  total_users: number;
  total_customers: number;
  total_services: number;
  active_services: number;
  total_bookings: number;
  bookings_by_status: Record<BookingStatus, number>;
  upcoming_bookings: number;
  completed_revenue: number;
}
