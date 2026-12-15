-- AlterTable
ALTER TABLE "secret_santa_draw" ADD COLUMN "avoidPreviousDraws" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "secret_santa_exclusion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "drawId" TEXT NOT NULL,
    "giverId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    CONSTRAINT "secret_santa_exclusion_drawId_fkey" FOREIGN KEY ("drawId") REFERENCES "secret_santa_draw" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "secret_santa_exclusion_giverId_fkey" FOREIGN KEY ("giverId") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "secret_santa_exclusion_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "secret_santa_exclusion_id_key" ON "secret_santa_exclusion"("id");

-- CreateIndex
CREATE UNIQUE INDEX "secret_santa_exclusion_drawId_giverId_recipientId_key" ON "secret_santa_exclusion"("drawId", "giverId", "recipientId");
