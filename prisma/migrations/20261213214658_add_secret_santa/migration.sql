-- CreateTable
CREATE TABLE "secret_santa_draw" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "exchangeDate" DATETIME,
    "budgetValue" INTEGER,
    "budgetCurrency" TEXT,
    "groupId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "drawnAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "secret_santa_draw_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "group" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "secret_santa_participant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "drawId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "recipientId" TEXT,
    "viewedAt" DATETIME,
    "emailSentAt" DATETIME,
    CONSTRAINT "secret_santa_participant_drawId_fkey" FOREIGN KEY ("drawId") REFERENCES "secret_santa_draw" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "secret_santa_participant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "secret_santa_participant_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "user" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "secret_santa_result_view" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "drawId" TEXT NOT NULL,
    "viewedById" TEXT,
    "viewedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "secret_santa_result_view_drawId_fkey" FOREIGN KEY ("drawId") REFERENCES "secret_santa_draw" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "secret_santa_result_view_viewedById_fkey" FOREIGN KEY ("viewedById") REFERENCES "user" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "secret_santa_draw_id_key" ON "secret_santa_draw"("id");

-- CreateIndex
CREATE INDEX "secret_santa_draw_groupId_idx" ON "secret_santa_draw"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "secret_santa_participant_id_key" ON "secret_santa_participant"("id");

-- CreateIndex
CREATE INDEX "secret_santa_participant_userId_idx" ON "secret_santa_participant"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "secret_santa_participant_drawId_userId_key" ON "secret_santa_participant"("drawId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "secret_santa_result_view_id_key" ON "secret_santa_result_view"("id");

-- CreateIndex
CREATE INDEX "secret_santa_result_view_drawId_idx" ON "secret_santa_result_view"("drawId");
