-- Live events: a YouTube live stream for people beyond the room's places
ALTER TABLE "LiveEvent" ADD COLUMN "streamUrl" TEXT;
ALTER TABLE "EventRegistration" ADD COLUMN "overflow" BOOLEAN NOT NULL DEFAULT false;
