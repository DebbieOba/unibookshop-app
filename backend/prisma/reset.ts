import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const SYSTEM_CATEGORIES = [
  'Academic & Professional Books',
  'School & Learning Books',
  'General & Special Interest Books'
];

async function main() {
  console.log('⚠️ Starting complete database reset (preserving system seeds)...');

  // 1. Preserve System Categories
  // The system categories are initially seeded with a bookshopId. 
  // We set them to null so they become global and aren't cascade-deleted when bookshops are wiped.
  const categories = await prisma.category.findMany({
    where: { name: { in: SYSTEM_CATEGORIES } }
  });
  
  if (categories.length > 0) {
    await prisma.category.updateMany({
      where: { name: { in: SYSTEM_CATEGORIES } },
      data: { bookshopId: null }
    });
    console.log(`✅ Preserved ${categories.length} system categories.`);
  }

  // 2. Clear Financials & Transactions
  const delExpenses = await prisma.expense.deleteMany();
  const delRefunds = await prisma.refund.deleteMany();
  const delOrderItems = await prisma.orderItem.deleteMany();
  const delOrders = await prisma.order.deleteMany();
  const delPromo = await prisma.promoCode.deleteMany();
  console.log(`✅ Cleared financials & transactions (${delOrders.count} orders, ${delExpenses.count} expenses)`);

  // 3. Clear Catalog & Inventory
  const delInvMoves = await prisma.inventoryMovement.deleteMany();
  const delReservations = await prisma.preOrderReservation.deleteMany();
  const delRatings = await prisma.rating.deleteMany();
  const delFavs = await prisma.favourite.deleteMany();
  const delListings = await prisma.listing.deleteMany();
  const delBooks = await prisma.book.deleteMany();
  console.log(`✅ Cleared catalog & inventory (${delBooks.count} books, ${delInvMoves.count} movements)`);

  // 4. Clear Notifications
  const delNotifRecips = await prisma.notificationRecipient.deleteMany();
  const delNotifs = await prisma.notification.deleteMany();
  console.log(`✅ Cleared notifications (${delNotifs.count} records)`);

  // 5. Clear Users & Profiles
  // We keep the Superadmin just so we don't have to re-seed permissions, but the prompt
  // asked for 0 test users, including old admin accounts.
  // "Delete all existing user/account records from the development/test database."
  const delAddresses = await prisma.address.deleteMany();
  const delProfiles = await prisma.profile.deleteMany();
  const delAuditLogs = await prisma.auditLog.deleteMany();
  const delUsers = await prisma.user.deleteMany();
  console.log(`✅ Cleared user accounts and sessions (${delUsers.count} users, ${delProfiles.count} profiles)`);

  // 6. Clear Bookshops
  const delBookshops = await prisma.bookshop.deleteMany();
  console.log(`✅ Cleared bookstores (${delBookshops.count} bookstores)`);

  // 7. Clear remaining non-system categories (now that bookshops are gone, only global categories remain, but just to be safe)
  const delSubcategories = await prisma.subcategory.deleteMany({
    where: { category: { name: { notIn: SYSTEM_CATEGORIES } } }
  });
  const delCategories = await prisma.category.deleteMany({
    where: { name: { notIn: SYSTEM_CATEGORIES } }
  });
  console.log(`✅ Cleared test categories (${delCategories.count} categories, ${delSubcategories.count} subcategories)`);

  console.log('✅ DATABASE RESET COMPLETE. 0 test users, 0 bookstores, 0 books remain.');
}

main()
  .catch((error) => {
    console.error('❌ Reset failed:', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
