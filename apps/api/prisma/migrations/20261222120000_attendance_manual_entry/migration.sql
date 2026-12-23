-- Attendance entered by an Admin or Manager (additive: one new enum value).
ALTER TYPE "AttendanceSource" ADD VALUE IF NOT EXISTS 'MANUAL';
