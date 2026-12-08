-- Reseller wallet ledger entries can never be edited or deleted (owner request 2026-12-07); the shared function also
-- allows the archived-business purge, as for the other append-only tables.
CREATE TRIGGER "reseller_wallet_transactions_append_only"
  BEFORE UPDATE OR DELETE ON "reseller_wallet_transactions"
  FOR EACH ROW EXECUTE FUNCTION "reject_row_modification"();
