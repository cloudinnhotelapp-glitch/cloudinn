-- Item 229 (owner request 2026-12-01): the uploaded file's own name, shown in the website builder. Additive only.
ALTER TABLE "website_files" ADD COLUMN "originalFileName" VARCHAR(255);
