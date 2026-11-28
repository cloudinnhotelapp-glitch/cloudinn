-- Owner request 2026-11-27: "Delete permanently" in the Archived list removes an archived record from the database.
--
-- Why a change is needed: audit_logs, payments, payment_allocations, and inventory_movements are append-only (triggers
-- "audit_logs_append_only", "payments_append_only", "payment_allocations_append_only", "inventory_movements_append_only"),
-- so the rows of a purged location or business could never be removed.
--
-- What changes: the trigger functions are replaced (no trigger, table, column, or row is dropped or rewritten). For every
-- normal request nothing changes: edits and deletes are still refused. Only a purge transaction, which sets the
-- transaction-local setting hms.purge = 'on' (archive/purge.service.ts), may
--   * delete rows of those four tables, and
--   * clear an audit entry's link to a deleted business, location, or business user (ON DELETE SET NULL), keeping the
--     entry itself; every other column of the entry must stay exactly the same.

-- Append-only rows (audit_logs, payment_allocations, inventory_movements), with the purge exception.
CREATE OR REPLACE FUNCTION "reject_row_modification"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  links CONSTANT text[] := ARRAY['businessId', 'locationId', 'businessUserId'];
  new_row jsonb;
  old_row jsonb;
  link text;
BEGIN
  IF current_setting('hms.purge', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    IF TG_TABLE_NAME = 'audit_logs' THEN
      new_row := to_jsonb(NEW);
      old_row := to_jsonb(OLD);
      IF (new_row - links) = (old_row - links) THEN
        FOREACH link IN ARRAY links LOOP
          IF NOT (new_row -> link = old_row -> link OR jsonb_typeof(new_row -> link) = 'null') THEN
            RAISE EXCEPTION 'Rows in % are append-only and cannot be %', TG_TABLE_NAME, lower(TG_OP)
              USING ERRCODE = 'restrict_violation';
          END IF;
        END LOOP;
        RETURN NEW;
      END IF;
    END IF;
  END IF;
  RAISE EXCEPTION 'Rows in % are append-only and cannot be %', TG_TABLE_NAME, lower(TG_OP)
    USING ERRCODE = 'restrict_violation';
END;
$$;

-- Payments: append-only, with the one-time link of an advance to its bill, and the purge exception for deletes.
CREATE OR REPLACE FUNCTION "protect_payment_rows"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('hms.purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE'
     AND OLD."billId" IS NULL
     AND NEW."billId" IS NOT NULL
     AND (to_jsonb(NEW) - 'billId') = (to_jsonb(OLD) - 'billId') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Rows in payments are append-only and cannot be %; record a REVERSAL entry instead', lower(TG_OP)
    USING ERRCODE = 'restrict_violation';
END;
$$;
