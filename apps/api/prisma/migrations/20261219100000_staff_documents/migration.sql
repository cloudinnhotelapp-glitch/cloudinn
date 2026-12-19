-- Staff ID proofs (owner request 2026-12-19: "staff registration add staff proof upload mandatory"). Additive only.

-- CreateTable
CREATE TABLE "staff_documents" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "staffUserId" UUID NOT NULL,
    "documentType" "GuestDocumentType" NOT NULL,
    "storageKey" VARCHAR(255) NOT NULL,
    "originalFileName" VARCHAR(255) NOT NULL,
    "contentType" VARCHAR(100) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "uploadedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "staff_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_documents_storageKey_key" ON "staff_documents"("storageKey");

-- CreateIndex
CREATE INDEX "staff_documents_staffUserId_idx" ON "staff_documents"("staffUserId");

-- CreateIndex
CREATE INDEX "staff_documents_businessId_idx" ON "staff_documents"("businessId");

-- AddForeignKey
ALTER TABLE "staff_documents" ADD CONSTRAINT "staff_documents_staffUserId_businessId_fkey" FOREIGN KEY ("staffUserId", "businessId") REFERENCES "business_users"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_documents" ADD CONSTRAINT "staff_documents_uploadedByUserId_businessId_fkey" FOREIGN KEY ("uploadedByUserId", "businessId") REFERENCES "business_users"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

