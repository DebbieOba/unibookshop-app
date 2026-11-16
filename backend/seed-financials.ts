const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Generating fake financial data...');

  // 1. Find a bookshop
  const bookshop = await prisma.bookshop.findFirst();
  if (!bookshop) {
    console.error('No bookshop found. Please create a bookshop first.');
    return;
  }
  const bookshopId = bookshop.id;
  console.log(`Using Bookshop: ${bookshop.name} (${bookshopId})`);

  // 2. Find or create some books
  let books = await prisma.book.findMany({ where: { bookshopId } });
  if (books.length === 0) {
    console.log('Creating sample books...');
    const category = await prisma.category.findFirst({ where: { bookshopId } }) || 
                     await prisma.category.create({ data: { name: 'Fiction', bookshopId } });
    
    await prisma.book.createMany({
      data: [
        { title: 'The Great Gatsby', author: 'F. Scott Fitzgerald', price: 5000, costPrice: 3000, stockQuantity: 50, bookshopId, categoryId: category.id },
        { title: '1984', author: 'George Orwell', price: 4500, costPrice: 2000, stockQuantity: 30, bookshopId, categoryId: category.id },
        { title: 'To Kill a Mockingbird', author: 'Harper Lee', price: 6000, costPrice: 3500, stockQuantity: 20, bookshopId, categoryId: category.id },
      ]
    });
    books = await prisma.book.findMany({ where: { bookshopId } });
  }

  // 3. Find a user to act as buyer
  let buyer = await prisma.user.findFirst({ where: { role: 'customer' } });
  if (!buyer) {
    buyer = await prisma.user.create({
      data: { email: 'buyer@test.com', passwordHash: 'hash', role: 'customer' }
    });
  }

  // Clear existing financials for clean test
  await prisma.order.deleteMany({ where: { bookshopId } });
  await prisma.refund.deleteMany({ where: { bookshopId } });
  await prisma.expense.deleteMany({ where: { bookshopId } });

  // 4. Generate Orders (Sales) over the last 30 days
  console.log('Creating fake orders...');
  const now = new Date();
  for (let i = 0; i < 20; i++) {
    const randomDaysAgo = Math.floor(Math.random() * 30);
    const orderDate = new Date(now.getTime() - randomDaysAgo * 24 * 60 * 60 * 1000);
    
    // Pick 1-3 random books
    const numItems = Math.floor(Math.random() * 3) + 1;
    const items: any[] = [];
    let totalAmount = 0;
    
    for (let j = 0; j < numItems; j++) {
      const book = books[Math.floor(Math.random() * books.length)];
      const qty = Math.floor(Math.random() * 2) + 1;
      items.push({
        bookId: book.id,
        titleSnapshot: book.title,
        unitPrice: book.price,
        costPriceSnapshot: book.costPrice,
        quantity: qty
      });
      totalAmount += Number(book.price) * qty;
    }

    await prisma.order.create({
      data: {
        userId: buyer.id,
        status: 'COMPLETED',
        deliveryMethod: 'PICKUP',
        subtotalAmount: totalAmount,
        discountAmount: 0,
        totalAmount: totalAmount,
        paymentProvider: Math.random() > 0.5 ? 'PAYSTACK' : 'FLUTTERWAVE',
        paymentReference: `REF-${Math.random().toString(36).substring(7)}`,
        bookshopId: bookshopId,
        createdAt: orderDate,
        items: {
          create: items
        }
      }
    });
  }

  // 5. Generate Expenses
  console.log('Creating fake expenses...');
  const expenseCategories = ['Rent', 'Marketing', 'Utilities', 'Supplies', 'Salaries'];
  for (let i = 0; i < 8; i++) {
    const randomDaysAgo = Math.floor(Math.random() * 30);
    const date = new Date(now.getTime() - randomDaysAgo * 24 * 60 * 60 * 1000);
    const category = expenseCategories[Math.floor(Math.random() * expenseCategories.length)];
    const amount = Math.floor(Math.random() * 20000) + 5000; // 5k to 25k

    await prisma.expense.create({
      data: {
        bookshopId,
        amount,
        description: `${category} Expense`,
        category,
        date
      }
    });
  }

  // 6. Generate Refunds
  console.log('Creating fake refunds...');
  const completedOrders = await prisma.order.findMany({ where: { bookshopId }, take: 2 });
  for (const order of completedOrders) {
    await prisma.refund.create({
      data: {
        orderId: order.id,
        amount: Number(order.totalAmount),
        reason: 'Customer requested refund',
        bookshopId,
        createdAt: order.createdAt // approximate time
      }
    });
  }

  console.log('Fake financial data successfully injected!');
}

main()
  .catch(e => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
