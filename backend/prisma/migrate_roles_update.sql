UPDATE "User" SET role = 'customer'::"Role" WHERE role = 'student'::"Role";
UPDATE "User" SET role = 'seller'::"Role" WHERE role = 'admin'::"Role";
