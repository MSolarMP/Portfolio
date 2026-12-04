-- Quests get one short video and an ordered list of screenshots, both from the media vault.

-- AlterTable
ALTER TABLE "Quest" ADD COLUMN "videoId" TEXT;

-- CreateTable
CREATE TABLE "QuestScreenshot" (
    "questId" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,

    CONSTRAINT "QuestScreenshot_pkey" PRIMARY KEY ("questId","mediaId")
);

-- CreateIndex
CREATE INDEX "QuestScreenshot_mediaId_idx" ON "QuestScreenshot"("mediaId");

-- CreateIndex
CREATE INDEX "Quest_videoId_idx" ON "Quest"("videoId");

-- AddForeignKey
ALTER TABLE "Quest" ADD CONSTRAINT "Quest_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Media"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestScreenshot" ADD CONSTRAINT "QuestScreenshot_questId_fkey" FOREIGN KEY ("questId") REFERENCES "Quest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestScreenshot" ADD CONSTRAINT "QuestScreenshot_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "Media"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Keep the Supabase Data API locked: RLS on, no policies (app connects as table owner).
ALTER TABLE "QuestScreenshot" ENABLE ROW LEVEL SECURITY;
