-- Several room types per enquiry, each with rooms and a nightly rate (owner request 2026-12-01). Additive only.
ALTER TABLE "enquiries" ADD COLUMN     "roomLines" JSONB;
