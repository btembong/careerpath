-- A teacher who may also review other teachers' courses and questions
ALTER TABLE "UserProfile" ADD COLUMN "canReview" BOOLEAN NOT NULL DEFAULT false;
