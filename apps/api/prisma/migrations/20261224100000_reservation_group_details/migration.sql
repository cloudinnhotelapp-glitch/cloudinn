-- Group reservation details (owner request 2026-12-24). Additive only: three nullable columns, no data change.
ALTER TABLE "reservations" ADD COLUMN "groupName" VARCHAR(120);
ALTER TABLE "reservations" ADD COLUMN "groupType" VARCHAR(20);
ALTER TABLE "reservations" ADD COLUMN "groupCompany" VARCHAR(120);
