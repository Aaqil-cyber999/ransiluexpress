export type Gender = 'male' | 'female';

export interface SeatLayoutItem {
  number: string;
  row: number;
  col: number;
  side: 'left' | 'right' | 'rear' | 'aisle';
  type: 'window' | 'aisle' | 'middle' | 'jumping';
}

export interface BusLayoutConfig {
  rows: number;
  cols: number;
  aisleCol: number;
  driverSide: 'left' | 'right';
  doorRow: number;
  preset?: 'standard_45' | 'super_luxury_45' | 'large_49' | 'rosa_35' | 'short_25' | 'custom';
  seats: SeatLayoutItem[];
}

export interface RouteRecord {
  id: string;
  origin: string;
  destination: string;
  distance_km: number | null;
  estimated_duration_mins: number | null;
  is_popular: boolean;
  is_active: boolean;
}

export interface RouteStop {
  id: string;
  route_id: string;
  stop_name: string;
  stop_order: number;
  offset_mins: number;
  is_boarding: boolean;
  is_dropping: boolean;
}

export interface TripSearchResult {
  trip_id: string;
  route_id: string;
  origin: string;
  destination: string;
  distance_km: number | null;
  estimated_duration_mins: number | null;
  bus_id: string;
  bus_name: string;
  bus_type: string;
  bus_image_url?: string;
  total_seats: number;
  amenities: string[];
  layout_config: BusLayoutConfig;
  departure_time: string;
  arrival_time: string | null;
  price_lkr: number;
  service_fee_lkr: number;
  hold_duration_seconds: number;
  status: string;
  available_seats: number;
}

export type SeatVisualStatus = 'available' | 'held' | 'confirmed' | 'blocked';

export interface SeatMapItem {
  seat_number: string;
  status: SeatVisualStatus;
  passenger_gender: Gender | null;
  expires_at: string | null;
  is_mine: boolean;
}

export interface PassengerInput {
  seat_number: string;
  name: string;
  gender: Gender | '';
}

export type BookingStatus =
  | 'selecting'
  | 'held'
  | 'passenger_pending'
  | 'awaiting_payment'
  | 'payment_verifying'
  | 'confirmed'
  | 'failed'
  | 'expired'
  | 'cancelled';

export interface BookingDetails {
  id: string;
  booking_ref: string;
  trip_id: string;
  status: BookingStatus;
  boarding_stop: string;
  dropping_stop: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  subtotal_lkr: number;
  service_fee_lkr: number;
  total_amount_lkr: number;
  hold_expires_at: string | null;
  confirmed_at: string | null;
  created_at: string;
  trip: {
    id: string;
    departure_time: string;
    arrival_time: string | null;
    price_lkr: number;
    service_fee_lkr: number;
    trip_status: string;
    origin: string;
    destination: string;
    estimated_duration_mins: number | null;
    bus_name: string;
    bus_type: string;
    registration_number: string;
  };
  seats: Array<{
    seat_number: string;
    status: string;
    passenger_name: string;
    passenger_gender: Gender | null;
    price_lkr: number;
    expires_at: string | null;
  }>;
}

export interface VerifiedTicket {
  booking_ref: string;
  status: BookingStatus;
  customer_name: string;
  boarding_stop: string;
  dropping_stop: string;
  total_amount_lkr: number;
  confirmed_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  created_at: string;
  trip: {
    id: string;
    departure_time: string;
    arrival_time: string | null;
    trip_status: string;
    origin: string;
    destination: string;
    estimated_duration_mins: number | null;
    bus_name: string;
    bus_type: string;
    registration_number: string;
  };
  seats: Array<{
    seat_number: string;
    status: string;
    passenger_name: string | null;
    passenger_gender: Gender | null;
    price_lkr: number;
  }>;
}

export interface UserProfile {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  role: 'customer' | 'staff' | 'admin' | 'super_admin';
  is_blocked?: boolean;
  blocked_reason?: string;
  permissions?: Record<string, boolean>;
}

export interface AdminStats {
  total_bookings: number;
  confirmed_bookings: number;
  pending_bookings: number;
  held_seats: number;
  confirmed_seats: number;
  available_seats: number;
  occupancy_rate: number;
  verified_revenue_lkr: number;
  confirmed_booking_value_lkr: number;
}
