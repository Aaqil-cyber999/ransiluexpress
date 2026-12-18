-- ============================================================================
-- RANSILU EXPRESS — Explicit service_role Grants for Edge Functions
-- Migration: 0008_service_role_grants.sql
-- ============================================================================

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
