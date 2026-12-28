ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;
ALTER TABLE "profiles" ADD COLUMN "country" TEXT;
ALTER TABLE "profiles" ADD COLUMN "language" TEXT;
