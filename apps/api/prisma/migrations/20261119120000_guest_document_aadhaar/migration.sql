-- Adds Aadhaar as a guest identity document type (owner request 2026-11-19 "include adhar"). Additive only: one new enum
-- value, listed first; no existing value or row changes.
ALTER TYPE "GuestDocumentType" ADD VALUE IF NOT EXISTS 'AADHAAR' BEFORE 'PASSPORT';
