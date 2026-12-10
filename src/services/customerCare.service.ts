// ============================================================
// WAYTERO ADMIN — CUSTOMER CARE SERVICE
// Base: /admin/customer-care
// ============================================================
import apiClient from "./api";

// ── Types ─────────────────────────────────────────────────────

export interface CareLogItem {
  id: number;
  log_number: string;
  customer_id: number | null;
  customer_name: string | null;
  customer_mobile: string | null;
  issue_type: string;
  subject: string;
  description: string;
  status: string;
  priority: string;
  booking_id: number | null;
  booking_number: string | null;
  resolved_at: string | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaginatedCareLogs {
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  items: CareLogItem[];
}

export interface CustomerLookup {
  found: boolean;
  customer_id?: number;
  customer_code?: string;
  user_id?: string;
  first_name?: string;
  last_name?: string;
  full_name?: string;
  mobile_number?: string;
  email?: string;
  is_active?: boolean;
  created_at?: string;
  total_bookings?: number;
  total_issues?: number;
}

export interface CustomerRegisterPayload {
  first_name: string;
  last_name?: string;
  mobile_number: string;
  email?: string;
  city_id?: number;
}

export interface CareLogCreatePayload {
  customer_id: number;
  issue_type: string;
  subject: string;
  description: string;
  priority: string;
  booking_id?: number | null;
}

export interface CareLogUpdatePayload {
  status?: string;
  priority?: string;
  description?: string;
  resolution_notes?: string;
}

export interface CustomerBookingHistoryItem {
  id: number;
  booking_number: string;
  booking_status: string;
  payment_status: string;
  total_amount: number | null;
  journey_start_date: string | null;
  city_name: string | null;
  created_at: string;
}

export interface CustomerPreviousRecords {
  bookings: CustomerBookingHistoryItem[];
  booking_total: number;
  booking_page: number;
  booking_pages: number;
  issues: CareLogItem[];
  issue_total: number;
  issue_page: number;
  issue_pages: number;
}

export interface VehicleCategory {
  id: number;
  category_name: string;
  seating_capacity: number | null;
  image_url: string | null;
  icon_url: string | null;
}

/** One physical partner cab, as the desk sees it before quoting. */
export interface FleetVehicle {
  id: number;
  registration_number: string;
  vehicle_brand: string | null;
  vehicle_model: string | null;
  fuel_type: string | null;
  seating_capacity: number | null;
  status: string;
  vehicle_category_id: number | null;
  category_name: string | null;
  city_id: number | null;
  city_name: string | null;
  partner_id: number | null;
  partner_name: string | null;
  partner_mobile: string | null;
  availability_status: string; // AVAILABLE | ON_TRIP | UNAVAILABLE | UNKNOWN
  cab_model_name: string | null;
}

export interface FleetCategorySupply {
  vehicle_category_id: number;
  ready: number;
  on_trip: number;
  maintenance: number;
  total: number;
  partners: number;
}

/** Supply behind each vehicle category in the quoted city.
 *  `ready` = assignable now (vehicle ACTIVE); on-trip / maintenance are
 *  reported separately so a count is never mistaken for availability. */
export interface CabFleet {
  city_id: number | null;
  ready: number;
  on_trip: number;
  total: number;
  partner_count: number;
  by_category: Record<string, FleetCategorySupply>;
  vehicles: FleetVehicle[];
}

export interface CabBookingMeta {
  vehicle_categories: VehicleCategory[];
  /** Cabs and partners the branch has in the quoted city. */
  fleet?: CabFleet;
  /** Every cab product and whether Settings → Cab Booking allows it. */
  trip_types: { code: string; enabled: boolean }[];
  pricing: Record<string, Record<string, {
    base_fare: number;
    per_km_rate: number;
    minimum_km: number;
    driver_allowance: number;
    driver_allowance_type: string;
    night_charge: number;
  }>>;
  cities: { id: number; name: string }[];
}

// Money on the cab quote/create/amend endpoints leaves the backend as Decimal,
// which FastAPI serialises as a JSON string ("1234.50") so nothing is rounded on
// the way to a customer. Coerce with Number() before arithmetic.
export type DecimalValue = number | string;

export interface CabBookingQuotePayload {
  city_id?: number | null;
  destination_city_id?: number | null;
  vehicle_category_id: number;
  trip_type: string;
  pickup_location: string;
  drop_location: string;
  /** Places visited between pickup and drop — measured as extra legs. */
  stops?: { name: string }[];
  pickup_datetime: string; // ISO
  return_datetime?: string | null;
  waiting_minutes?: number | null;
  customer_id?: number | null;
}

/** The server's trip-type verdict: errors block the booking, hints guide it. */
export interface CabTripCheck {
  trip_type: string;
  is_valid: boolean;
  errors: string[];
  warnings: string[];
  hints: string[];
  detected_type: string | null;
  crosses_cities: boolean;
  cities: string[];
  distance_km: number | null;
  duration: {
    minutes: number | null;
    arrival: string | null;
    source: string;
    avg_speed_kmh: number;
  };
}

export interface CabQuoteCoupon {
  coupon_id: number;
  coupon_code: string;
  title: string;
  discount_amount: DecimalValue;
  final_amount: DecimalValue;
  coupon_type: string;
  partner_funded: boolean;
}

export interface CabBookingQuote {
  city_id: number;
  pricing_city_id: number | null;
  vehicle_category_id: number;
  trip_type: string;
  distance_km: DecimalValue;
  distance_source: string; // GOOGLE | CONFIGURED_ROUTE | HAVERSINE
  billable_km: DecimalValue;
  route_id: number | null;
  toll_configured: boolean;
  base_fare: DecimalValue;
  distance_charge: DecimalValue;
  driver_allowance: DecimalValue;
  night_charge: DecimalValue;
  toll: DecimalValue;
  waiting: DecimalValue;
  total: DecimalValue;
  notes: string[];
  coupons: CabQuoteCoupon[];
}

// ── Package pricing (rate card, migration 0097/0098) ──────────
// Money is a Decimal on the wire and stays a string here, exactly as the per-km
// quote does: the desk displays what the server computed, never its own sum.

export interface RatePackage {
  rate_id: number;
  rental_type: string;
  included_hours: number;
  included_km: number;
  price: DecimalValue;
  extra_hour_rate: DecimalValue;
  extra_km_rate: DecimalValue;
  driver_allowance: DecimalValue;
  midnight_return_charge: DecimalValue;
  /** Night-duty surcharge for a late pickup, already in the quote total. */
  night_charge: DecimalValue;
  night_charge_type: "FIXED" | "PERCENTAGE" | "PER_KM";
  toll_included: boolean;
  parking_included: boolean;
  night_halt_included: boolean;
  effective_from: string | null;
  custom: (CustomQuote & { applies: boolean }) | null;
}

export interface RateClass {
  vehicle_class: string;
  label: string;
  models: string | null;
  seating_capacity: number | null;
  vehicle_category_id: number | null;
  rate_source: "CITY" | "PLATFORM";
  packages: RatePackage[];
}

export interface RentalRateCard {
  city_id: number | null;
  effective_date: string;
  rental_types: string[];
  classes: RateClass[];
}

export interface CustomQuote {
  id: number;
  customer_id: number;
  city_id: number | null;
  vehicle_class: string;
  rental_type: string;
  included_hours: number;
  package_price: DecimalValue | null;
  extra_hour_rate: DecimalValue | null;
  extra_km_rate: DecimalValue | null;
  valid_from: string | null;
  valid_to: string | null;
  reason: string | null;
  is_active: boolean;
  customer_name?: string;
  mobile_number?: string;
  city_name?: string | null;
}

export interface CustomQuotePayload {
  customer_id: number;
  city_id?: number | null;
  vehicle_class: string;
  rental_type: string;
  included_hours: number;
  package_price?: string | null;
  extra_hour_rate?: string | null;
  extra_km_rate?: string | null;
  valid_from?: string | null;
  valid_to?: string | null;
  reason?: string | null;
}

export interface RateValidation {
  code: string;
  severity: "ERROR" | "WARNING" | "INFO";
  message: string;
  field: string | null;
}

export interface RentalQuoteSide {
  package_price: DecimalValue;
  extra_hours: DecimalValue;
  extra_hour_rate: DecimalValue;
  extra_hour_charge: DecimalValue;
  extra_km: DecimalValue;
  extra_km_rate: DecimalValue;
  extra_km_charge: DecimalValue;
  driver_allowance: DecimalValue;
  midnight_charge: DecimalValue;
  total: DecimalValue;
  toll_included: boolean;
  parking_included: boolean;
  night_halt_included: boolean;
}

export interface RentalQuoteLine {
  label: string;
  standard: DecimalValue;
  applied: DecimalValue;
  changed: boolean;
}

export interface RentalQuote {
  city_id: number;
  vehicle_class: string;
  vehicle_label: string | null;
  vehicle_category_id: number | null;
  seating_capacity: number | null;
  rental_type: string;
  rate_source: "CITY" | "PLATFORM";
  hours: DecimalValue;
  km: DecimalValue;
  days: number;
  returned_after_midnight: boolean;
  package: { included_hours: number; included_km: number; days: number };
  standard: RentalQuoteSide;
  applied: RentalQuoteSide;
  lines: RentalQuoteLine[];
  difference: DecimalValue;
  custom_quote: CustomQuote | null;
  custom_applied: boolean;
  can_book: boolean;
  total: DecimalValue;
  validations: RateValidation[];
}

export interface RentalQuotePayload {
  city_id?: number | null;
  customer_id?: number | null;
  vehicle_class: string;
  rental_type: string;
  hours: number;
  km: number;
  days: number;
  returned_after_midnight?: boolean;
  pickup_datetime?: string | null;
}

export interface CabBookingCreatePayload {
  customer_id: number;
  city_id?: number | null;
  destination_city_id?: number | null;
  pricing_mode?: "PER_KM" | "PACKAGE";
  vehicle_class?: string;
  hours?: number;
  km?: number;
  days?: number;
  returned_after_midnight?: boolean;
  trip_type: string;
  vehicle_category_id?: number | null;
  pickup_location: string;
  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  drop_location: string;
  drop_latitude?: number | null;
  drop_longitude?: number | null;
  stops?: { name: string }[];
  pickup_datetime: string; // ISO
  return_datetime?: string | null;
  waiting_minutes?: number | null;
  coupon_code?: string | null;
  remarks?: string;
}

export interface CabBookingCreateResult {
  success: boolean;
  master_booking_id: number;
  booking_number: string;
  cab_booking_id: number;
  cab_booking_number: string;
  distance_km: DecimalValue;
  distance_source: string;
  billable_km: DecimalValue;
  estimated_amount: DecimalValue;
  coupon_discount: DecimalValue;
  payable_amount: DecimalValue;
  notes: string[];
  message: string;
}

export interface CabBookingAmendPayload {
  city_id?: number | null;
  destination_city_id?: number | null;
  trip_type: string;
  vehicle_category_id: number;
  pickup_location: string;
  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  drop_location: string;
  drop_latitude?: number | null;
  drop_longitude?: number | null;
  stops?: { name: string }[];
  pickup_datetime: string; // ISO
  return_datetime?: string | null;
  waiting_minutes?: number | null;
  reason?: string;
}

export interface CabBookingAmendResult {
  success: boolean;
  master_booking_id: number;
  booking_number: string;
  cab_booking_id: number;
  cab_booking_number: string;
  distance_km: DecimalValue;
  distance_source: string;
  billable_km: DecimalValue;
  old_amount: DecimalValue;
  estimated_amount: DecimalValue;
  coupon_discount: DecimalValue;
  payable_amount: DecimalValue;
  re_offered: boolean;
  notes: string[];
  message: string;
}

export interface CareStats {
  total: number;
  open_count: number;
  in_progress_count: number;
  resolved_count: number;
  closed_count: number;
  urgent_count: number;
  today_count: number;
}

// ── Hotel booking ──────────────────────────────────────────────

export interface HotelRoomCategoryMeta {
  id: number;
  hotel_id: number;
  category_name: string;
  room_type: string | null;
  meal_plan: string;
  base_occupancy: number;
  max_adults: number;
  max_children: number;
  max_occupancy: number;
  extra_bed_allowed: boolean;
  extra_bed_charge: number | null;
  extra_adult_charge: number | null;
  extra_child_charge: number | null;
  base_price: number | null;
  published_price: number | null;
  total_rooms: number;
}

export interface HotelMetaItem {
  id: number;
  hotel_code: string;
  hotel_name: string;
  star_rating: number | null;
  city_id: number | null;
  city_name: string | null;
  address: string | null;
  tax_mode: string;
  room_categories: HotelRoomCategoryMeta[];
}

export interface HotelBookingMeta {
  hotels: HotelMetaItem[];
  cities: { id: number; name: string }[];
}

export interface HotelQuoteNight {
  date: string;
  rate: number;
  source: string;
  plan_name: string | null;
  gst_percent: number;
  gst_amount: number;
  total_with_tax: number;
}

export interface HotelQuoteOccupancy {
  base_occupancy: number;
  base_capacity: number;
  adults: number;
  children: number;
  extra_adults: number;
  extra_children: number;
  extra_beds: number;
  extra_adult_charge: number;
  extra_child_charge: number;
  extra_bed_charge: number;
  person_surcharge: number;
  bed_surcharge: number;
  surcharge: number;
  person_charge_basis: string;
  bed_charge_basis: string;
  taxable_amount?: number;
  gst_amount?: number;
  total_amount?: number;
}

export interface HotelBookingQuote {
  success: boolean;
  hotel_id: number;
  hotel_name: string;
  room_category_id: number;
  room_category_name: string;
  check_in_date: string;
  check_out_date: string;
  nights: number;
  rooms_count: number;
  room_nights: number;
  base_amount: number;
  taxable_amount: number;
  gst_percent: number;
  gst_amount: number;
  is_tax_invoice: boolean;
  total_amount: number;
  platform_commission: number;
  partner_payout: number;
  average_nightly_rate: number;
  nightly: HotelQuoteNight[];
  occupancy?: HotelQuoteOccupancy | null;
}

export interface HotelQuotePayload {
  hotel_id: number;
  room_category_id: number;
  check_in_date: string; // YYYY-MM-DD
  check_out_date: string; // YYYY-MM-DD
  rooms_count?: number;
  adults_count?: number;
  children_count?: number;
  extra_beds?: number;
}

export interface HotelReservationGuestPayload {
  guest_name: string;
  mobile?: string | null;
  gender?: string | null;
  age?: number | null;
  id_type?: string | null;
  id_number?: string | null;
  is_primary?: boolean;
}

export interface HotelBookingCreatePayload {
  customer_id: number;
  hotel_id: number;
  room_category_id: number;
  check_in_date: string; // YYYY-MM-DD
  check_out_date: string; // YYYY-MM-DD
  rooms_count?: number;
  adults_count?: number;
  children_count?: number;
  extra_beds?: number;
  guests?: HotelReservationGuestPayload[];
  special_requests?: string | null;
  remarks?: string | null;
}

export interface HotelBookingCreateResult {
  success: boolean;
  master_booking_id: number;
  booking_number: string;
  reservation_id: number;
  reservation_number: string;
  total_amount: number;
  nights: number;
  rooms_count: number;
  message: string;
}

// ── Service ───────────────────────────────────────────────────

const BASE = "/admin/customer-care";

export const customerCareService = {
  // Stats
  stats: (): Promise<CareStats> =>
    apiClient.get(`${BASE}/stats`).then(r => r.data),

  // List logs
  list: (params?: {
    page?: number; page_size?: number; status?: string;
    issue_type?: string; priority?: string; search?: string;
  }): Promise<PaginatedCareLogs> =>
    apiClient.get(BASE, { params }).then(r => r.data),

  // Lookup customer by mobile
  lookup: (mobile: string): Promise<CustomerLookup> =>
    apiClient.get(`${BASE}/lookup`, { params: { mobile } }).then(r => r.data),

  // Fetch a single customer's profile by id (for booking-page prefill)
  getCustomer: (customerId: number): Promise<CustomerLookup> =>
    apiClient.get(`${BASE}/customer/${customerId}`).then(r => r.data),

  // Register customer
  registerCustomer: (payload: CustomerRegisterPayload): Promise<CustomerLookup> =>
    apiClient.post(`${BASE}/register-customer`, payload).then(r => r.data),

  // Customer previous records
  getCustomerRecords: (customerId: number, params?: {
    booking_page?: number; issue_page?: number; page_size?: number;
  }): Promise<CustomerPreviousRecords> =>
    apiClient.get(`${BASE}/customer/${customerId}/records`, { params }).then(r => r.data),

  // Create care log
  createLog: (payload: CareLogCreatePayload): Promise<CareLogItem> =>
    apiClient.post(BASE, payload).then(r => r.data),

  // Update care log
  updateLog: (logId: number, payload: CareLogUpdatePayload): Promise<CareLogItem> =>
    apiClient.patch(`${BASE}/${logId}`, payload).then(r => r.data),

  // Cab booking meta
  getCabMeta: (cityId?: number): Promise<CabBookingMeta> =>
    apiClient.get(`${BASE}/cab-booking/meta`, { params: cityId ? { city_id: cityId } : undefined }).then(r => r.data),

  // Server-side fare quote — the only source of cab pricing the desk shows.
  // Refuses a trip whose type does not match the places (a Local ending in
  // another city) instead of quoting the wrong sheet.
  quoteCabBooking: (payload: CabBookingQuotePayload): Promise<CabBookingQuote> =>
    apiClient.post(`${BASE}/cab-booking/quote`, payload).then(r => r.data),

  // Live trip-type check — same guard the quote/create path enforces, so the
  // desk sees the mismatch before it tries to price the trip.
  checkCabTrip: (payload: {
    trip_type: string;
    pickup: { name: string; latitude?: number | null; longitude?: number | null };
    drop?: { name: string; latitude?: number | null; longitude?: number | null } | null;
    stops?: { name: string }[];
    pickup_datetime?: string;
    return_datetime?: string;
  }): Promise<{ data: CabTripCheck }> =>
    apiClient.post("/public/cab/trip-check", payload).then(r => r.data),

  // Create cab booking (price computed by the same server call as the quote)
  createCabBooking: (payload: CabBookingCreatePayload): Promise<CabBookingCreateResult> =>
    apiClient.post(`${BASE}/cab-booking`, payload).then(r => r.data),

  // ── Rate card / package pricing ─────────────────────────────
  // The card the desk quotes from. `customer_id` adds each package's agreed
  // price for that customer, which is what makes the comparison possible.
  getCabRateCard: (params?: { city_id?: number | null; customer_id?: number | null }): Promise<RentalRateCard> =>
    apiClient.get(`${BASE}/cab-booking/rate-card`, { params }).then(r => r.data),

  // Package quote: card price and the customer's agreed price side by side
  quoteRentalBooking: (payload: RentalQuotePayload): Promise<RentalQuote> =>
    apiClient.post(`${BASE}/cab-booking/rental-quote`, payload).then(r => r.data),

  listCustomQuotes: (params?: { customer_id?: number; city_id?: number; include_inactive?: boolean }): Promise<{ quotes: CustomQuote[] }> =>
    apiClient.get(`${BASE}/cab-booking/custom-quotes`, { params }).then(r => r.data),

  createCustomQuote: (payload: CustomQuotePayload): Promise<{ success: boolean; message: string; data: { id: number } }> =>
    apiClient.post(`${BASE}/cab-booking/custom-quotes`, payload).then(r => r.data),

  updateCustomQuote: (quoteId: number, payload: Partial<Omit<CustomQuotePayload, "customer_id" | "vehicle_class" | "rental_type" | "included_hours">> & { is_active?: boolean }): Promise<{ success: boolean; message: string }> =>
    apiClient.patch(`${BASE}/cab-booking/custom-quotes/${quoteId}`, payload).then(r => r.data),

  updateRateCardLine: (rateId: number, payload: Record<string, unknown>): Promise<{ success: boolean; message: string }> =>
    apiClient.patch(`${BASE}/cab-booking/rate-card/${rateId}`, payload).then(r => r.data),

  // Amend a booked trip — re-quoted server-side; offers may be re-fanned
  amendCabBooking: (cabBookingId: number, payload: CabBookingAmendPayload): Promise<CabBookingAmendResult> =>
    apiClient.put(`${BASE}/cab-booking/${cabBookingId}`, payload).then(r => r.data),

  // Hotel booking meta (active hotels + room categories)
  getHotelMeta: (cityId?: number): Promise<HotelBookingMeta> =>
    apiClient.get(`${BASE}/hotel-booking/meta`, { params: cityId ? { city_id: cityId } : undefined }).then(r => r.data),

  // Hotel stay quote (server-side price preview)
  getHotelQuote: (payload: HotelQuotePayload): Promise<HotelBookingQuote> =>
    apiClient.post(`${BASE}/hotel-booking/quote`, payload).then(r => r.data),

  // Create hotel booking
  createHotelBooking: (payload: HotelBookingCreatePayload): Promise<HotelBookingCreateResult> =>
    apiClient.post(`${BASE}/hotel-booking`, payload).then(r => r.data),
};
