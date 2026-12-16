-- Promo popups: one runs at a time, between its dates, on the app and/or the main website
CREATE TABLE "Promo" (
    "id" TEXT NOT NULL,
    "eyebrow" TEXT,
    "headline" TEXT NOT NULL,
    "body" TEXT,
    "imageUrl" TEXT,
    "buttonLabel" TEXT NOT NULL,
    "buttonUrl" TEXT NOT NULL,
    "countdownTo" TIMESTAMP(3),
    "audience" TEXT[] DEFAULT ARRAY['VISITOR', 'STUDENT']::TEXT[],
    "sites" TEXT[] DEFAULT ARRAY['APP']::TEXT[],
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "frequency" TEXT NOT NULL DEFAULT 'DAILY',
    "trigger" TEXT NOT NULL DEFAULT 'DELAY',
    "active" BOOLEAN NOT NULL DEFAULT false,
    "shown" INTEGER NOT NULL DEFAULT 0,
    "clicked" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Promo_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Promo_active_startsAt_endsAt_idx" ON "Promo"("active", "startsAt", "endsAt");
