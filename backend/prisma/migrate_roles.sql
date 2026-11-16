ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'superadmin';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'seller';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'customer';

UPDATE "User" SET role = 'customer'::"Role" WHERE role = 'student'::"Role";
UPDATE "User" SET role = 'seller'::"Role" WHERE role = 'admin'::"Role";
