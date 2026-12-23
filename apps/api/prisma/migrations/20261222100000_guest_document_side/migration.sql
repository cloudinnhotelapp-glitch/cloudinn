-- Front or back of an ID document (owner request 2026-12-22 "shows uploaded files with front and back label"): set when
-- the file was chosen in the "front" or "back" box. Additive only: a new type and an empty column; older files stay
-- without a side.
CREATE TYPE "GuestDocumentSide" AS ENUM ('FRONT', 'BACK');

ALTER TABLE "guest_documents" ADD COLUMN "side" "GuestDocumentSide";
