// ============================================================
// WAYTERO ADMIN — SELF-DRIVE CAR RENTAL
// Backend: app/modules/admin/self_drive_api.py (migration 0113)
//   /admin/self-drive/cars, /settings, /bookings, /partners, /vehicles
//
// Self-drive is separate from Cab Rent (with driver): the price is per
// 24-hour day, kilometres are unlimited, and a refundable deposit is held.
// ============================================================

import apiClient from "./api";

export interface SelfDriveCar {
  id: number;
  name: string;
  slug: string;
  brand: string | null;
  model_year: number | null;
  vehicle_category_id: number | null;
  seating_capacity: number | null;
  transmission: "MANUAL" | "AUTOMATIC";
  fuel_type: string | null;
  luggage_capacity: number | null;
  description: string | null;
  per_day_price: number;
  included_km_per_day: number;
  extra_km_rate: number;
  extra_hour_rate: number;
  included_hours_per_day: number;
  security_deposit: number;
  minimum_days: number;
  advance_percent: number;
  city_id: number | null;
  city_name: string | null;
  image_url: string | null;
  gallery: string[];
  features: string[];
  terms: string | null;
  seo_title: string | null;
  seo_description: string | null;
  seo_keywords: string | null;
  display_order: number;
  is_featured: boolean;
  is_active: boolean;
  vehicle_count: number;
}

export type SelfDriveCarPayload = Omit<
  SelfDriveCar,
  | "id"
  | "slug"
  | "city_name"
  | "vehicle_count"
  | "image_url"
  | "seo_title"
  | "seo_description"
  | "seo_keywords"
  | "brand"
  | "model_year"
  | "vehicle_category_id"
  | "luggage_capacity"
  | "description"
  | "terms"
  | "fuel_type"
  | "features"
  | "gallery"
> & {
  slug?: string;
  brand?: string | null;
  model_year?: number | null;
  vehicle_category_id?: number | null;
  luggage_capacity?: number | null;
  description?: string | null;
  terms?: string | null;
  fuel_type?: string | null;
  features?: string[];
  gallery?: string[];
  image_url?: string | null;
  seo_title?: string | null;
  seo_description?: string | null;
  seo_keywords?: string | null;
};

export interface SelfDriveSettings {
  enabled: boolean;
  default_deposit: string;
  min_age: string;
  advance_percent: string;
  default_included_km_per_day: string;
  default_extra_km_rate: string;
  default_included_hours_per_day: string;
  terms: string;
}

export interface SelfDriveInspection {
  id: number;
  kind: "HANDOVER" | "RETURN";
  odometer_km: number | null;
  fuel_percent: number | null;
  photos: string[];
  damage_notes: string | null;
  accessories: string[];
  checklist: string[];
  customer_otp_verified: boolean;
  recorded_by_role: string | null;
  recorded_at: string;
}

export interface SelfDriveBooking {
  id: number;
  booking_number: string;
  master_booking_id: number;
  customer_id: number;
  customer_name: string | null;
  customer_mobile: string | null;
  self_drive_car_id: number | null;
  car_name: string | null;
  car_slug: string | null;
  vehicle_id: number | null;
  vehicle_registration: string | null;
  partner_id: number | null;
  partner_business_name: string | null;
  partner_owner_name: string | null;
  partner_mobile: string | null;
  city_id: number | null;
  city_name: string | null;
  pickup_branch: string | null;
  pickup_at: string;
  return_due_at: string;
  handed_over_at: string | null;
  returned_at: string | null;
  days: number;
  status: string;
  per_day_price: number;
  included_km_per_day: number;
  extra_km_rate: number;
  extra_hour_rate: number;
  included_hours_per_day: number;
  extra_km: number;
  extra_km_amount: number;
  security_deposit: number;
  rental_amount: number;
  final_amount: number;
  paid_amount: number;
  deposit_held: number;
  deposit_refunded: number;
  deposit_forfeited: number;
  late_hours: number;
  fuel_shortfall_amount: number;
  damage_amount: number;
  cleaning_amount: number;
  challan_amount: number;
  other_amount: number;
  discount_amount: number;
  platform_commission: number;
  partner_payout: number;
  customer_notes: string | null;
  internal_notes: string | null;
  kyc_status: string;
  kyc_documents: Record<string, unknown>[];
  cancel_reason: string | null;
  settlement_reference: string | null;
  settled_at: string | null;
  created_at: string;
  inspections?: SelfDriveInspection[];
  timeline?: { event_type: string; event_description: string; event_timestamp: string }[];
  handover_odometer?: number | null;
  return_odometer?: number | null;
}

export interface PartnerOption {
  id: number;
  business_name: string | null;
  owner_name: string;
  mobile: string;
  status: string;
  city_id: number | null;
  city_name: string | null;
  self_drive_vehicles: number;
}

export interface FleetVehicle {
  id: number;
  partner_id: number;
  registration_number: string;
  vehicle_brand: string | null;
  vehicle_model: string | null;
  seating_capacity: number | null;
  fuel_type: string | null;
  status: string;
  is_self_drive: boolean;
  self_drive_car_id: number | null;
  self_drive_car_name: string | null;
  business_name: string | null;
  owner_name: string;
  partner_mobile: string;
  live_rentals: number;
}

export interface VehicleOption {
  id: number;
  partner_id: number;
  registration_number: string;
  vehicle_brand: string | null;
  vehicle_model: string | null;
  self_drive_car_id: number | null;
  self_drive_car_name: string | null;
}

export interface SelfDriveQuote {
  car_id: number;
  car_name: string;
  seating_capacity: number | null;
  transmission: string | null;
  minimum_days: number;
  per_day_price: number;
  included_km_per_day: number;
  included_km_total: number;
  extra_km_rate: number;
  included_hours_per_day: number;
  extra_hour_rate: number;
  pickup_at: string;
  return_due_at: string;
  days: number;
  rental_amount: number;
  security_deposit: number;
  advance_percent: number;
  advance_amount: number;
  total_payable_at_handover: number;
  km_policy: string;
  terms: string;
}

export interface AdminBookingCreatePayload {
  customer_id: number;
  car_id: number;
  pickup_at: string;
  return_at: string;
  city_id?: number | null;
  pickup_branch?: string | null;
  customer_notes?: string | null;
  collect_advance: boolean;
  payment_method?: string;
  reference?: string | null;
}

const BASE = "/admin/self-drive";

export const selfDriveService = {
  listCars: (activeOnly = false) =>
    apiClient
      .get<SelfDriveCar[]>(`${BASE}/cars`, { params: { active_only: activeOnly } })
      .then((r) => r.data),

  createCar: (payload: SelfDriveCarPayload) =>
    apiClient.post<SelfDriveCar>(`${BASE}/cars`, payload).then((r) => r.data),

  updateCar: (id: number, payload: Partial<SelfDriveCarPayload>) =>
    apiClient.patch<SelfDriveCar>(`${BASE}/cars/${id}`, payload).then((r) => r.data),

  deleteCar: (id: number) => apiClient.delete(`${BASE}/cars/${id}`),

  getSettings: () =>
    apiClient.get<SelfDriveSettings>(`${BASE}/settings`).then((r) => r.data),

  updateSettings: (payload: Partial<{
    enabled: boolean;
    default_deposit: number;
    min_age: number;
    advance_percent: number;
    default_included_km_per_day: number;
    default_extra_km_rate: number;
    default_included_hours_per_day: number;
    terms: string;
  }>) => apiClient.patch<SelfDriveSettings>(`${BASE}/settings`, payload).then((r) => r.data),

  listBookings: (params: { status?: string; q?: string } = {}) =>
    apiClient.get<SelfDriveBooking[]>(`${BASE}/bookings`, { params }).then((r) => r.data),

  /** Price a rental before the office books it — same rule as the website. */
  quote: (payload: { car_id: number; pickup_at: string; return_at: string }) =>
    apiClient.post<SelfDriveQuote>(`${BASE}/bookings/quote`, payload).then((r) => r.data),

  /** Book on a customer's behalf; the advance may be collected at the counter. */
  createBooking: (payload: AdminBookingCreatePayload) =>
    apiClient.post<SelfDriveBooking>(`${BASE}/bookings`, payload).then((r) => r.data),

  getBooking: (id: number) =>
    apiClient.get<SelfDriveBooking>(`${BASE}/bookings/${id}`).then((r) => r.data),

  verifyKyc: (id: number, note?: string) =>
    apiClient
      .post<SelfDriveBooking>(`${BASE}/bookings/${id}/verify-kyc`, {
        documents: [],
        note,
      })
      .then((r) => r.data),

  assign: (id: number, payload: { partner_id: number; vehicle_id?: number | null; note?: string }) =>
    apiClient.post<SelfDriveBooking>(`${BASE}/bookings/${id}/assign`, payload).then((r) => r.data),

  cancel: (id: number, reason: string) =>
    apiClient.post<SelfDriveBooking>(`${BASE}/bookings/${id}/cancel`, { reason }).then((r) => r.data),

  payment: (
    id: number,
    payload: {
      payment_type: "ADVANCE" | "BALANCE" | "SECURITY_DEPOSIT" | "DEPOSIT_REFUND";
      amount: number;
      payment_method: string;
      reference?: string;
    },
  ) => apiClient.post<SelfDriveBooking>(`${BASE}/bookings/${id}/payment`, payload).then((r) => r.data),

  close: (
    id: number,
    payload: {
      driven_km?: number;
      late_hours: number;
      fuel_shortfall_amount: number;
      damage_amount: number;
      cleaning_amount: number;
      challan_amount: number;
      other_amount: number;
      discount_amount: number;
      refund_deposit: boolean;
      notes?: string;
    },
  ) => apiClient.post<SelfDriveBooking>(`${BASE}/bookings/${id}/close`, payload).then((r) => r.data),

  settle: (id: number, reference?: string) =>
    apiClient.post<SelfDriveBooking>(`${BASE}/bookings/${id}/settle`, { reference }).then((r) => r.data),

  listPartners: () =>
    apiClient.get<PartnerOption[]>(`${BASE}/partners`).then((r) => r.data),

  listFleet: () => apiClient.get<FleetVehicle[]>(`${BASE}/fleet`).then((r) => r.data),

  updateFleet: (vehicleId: number, isSelfDrive: boolean, carId?: number | null) =>
    apiClient
      .patch(`${BASE}/fleet/${vehicleId}`, {
        is_self_drive: isSelfDrive,
        self_drive_car_id: carId ?? null,
      })
      .then((r) => r.data),

  listVehicles: (partnerId?: number) =>
    apiClient
      .get<VehicleOption[]>(`${BASE}/vehicles`, {
        params: partnerId ? { partner_id: partnerId } : {},
      })
      .then((r) => r.data),
};

export default selfDriveService;
