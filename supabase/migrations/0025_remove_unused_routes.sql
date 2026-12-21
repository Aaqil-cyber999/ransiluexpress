-- ============================================================================
-- RANSILU EXPRESS — Delete unused legacy routes (0 trips / 0 bookings)
-- Removes: Colombo->Badulla, Colombo->Nuwara Eliya, Colombo->Matara,
--          Colombo->Jaffna, Colombo->Galle
-- Keeps only: Gampola <-> Colombo & Kandy <-> Colombo
-- Migration: 0025_remove_unused_routes.sql
-- ============================================================================

DELETE FROM public.routes r
WHERE lower(r.origin) = 'colombo'
  AND lower(r.destination) IN ('badulla', 'nuwara eliya', 'matara', 'jaffna', 'galle')
  AND NOT EXISTS (SELECT 1 FROM public.trips t WHERE t.route_id = r.id);
