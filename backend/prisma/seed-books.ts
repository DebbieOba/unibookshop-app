import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient();

function generateRandomPrice() {
  // Random price between 5,000 and 25,000
  return Math.floor(Math.random() * (25000 - 5000) + 5000);
}

async function main() {
  const markdownPath = 'C:\\Users\\HP\\Documents\\unibookshop-app\\bookstore_books_catalogue_100_copies.md';
  console.log(`Reading catalogue from ${markdownPath}...`);
  
  const content = fs.readFileSync(markdownPath, 'utf-8');
  
  // Get default bookshop
  const bookshop = await prisma.bookshop.findFirst({
    where: { slug: 'obadee-books' }
  });
  
  if (!bookshop) {
    throw new Error('Default bookshop "ObaDee Books" not found! Run npm run db:seed first.');
  }

  // Get all categories to match IDs
  const allCategories = await prisma.category.findMany({
    include: { subcategories: true }
  });

  const categoryMap = new Map();
  allCategories.forEach(cat => {
    categoryMap.set(cat.name.toLowerCase().trim(), cat);
  });

  // Regex to extract blocks of books
  const bookBlocks = content.split(/### \d+\./g).slice(1);
  console.log(`Found ${bookBlocks.length} books to process.`);

  let successCount = 0;
  let failCount = 0;

  for (const block of bookBlocks) {
    try {
      const titleMatch = block.match(/^(.*?)\r?\n/);
      const title = titleMatch ? titleMatch[1].trim() : 'Unknown Title';

      const catMatch = block.match(/- \*\*Category:\*\* (.*?)\r?\n/);
      const categoryName = catMatch ? catMatch[1].trim() : '';

      const subMatch = block.match(/- \*\*Subcategory:\*\* (.*?)\r?\n/);
      const subName = subMatch ? subMatch[1].trim() : '';

      const authorMatch = block.match(/- \*\*Author:\*\* (.*?)\r?\n/);
      const author = authorMatch ? authorMatch[1].trim() : 'Unknown Author';

      const isbnMatch = block.match(/- \*\*ISBN:\*\* (.*?)\r?\n/);
      const isbn = isbnMatch ? isbnMatch[1].trim() : null;
      
      const descMatch = block.match(/- \*\*Description:\*\* (.*?)\r?\n/);
      const description = descMatch ? descMatch[1].trim() : null;
      
      const tagsMatch = block.match(/- \*\*Tags:\*\* (.*?)\r?\n/);
      const tags = tagsMatch ? tagsMatch[1].split(',').map(t => t.trim()) : [];
      
      const urlMatch = block.match(/- \*\*Image URL:\*\* (https:\/\/.*?)\r?\n/);
      const coverUrl = urlMatch ? urlMatch[1].trim() : null;

      // Find category
      const matchedCategory = categoryMap.get(categoryName.toLowerCase());
      if (!matchedCategory) {
        console.warn(`\nCategory "${categoryName}" not found for book: ${title}`);
        failCount++;
        continue;
      }

      // Find subcategory
      let subcategoryId = null;
      if (subName) {
        const matchedSub = matchedCategory.subcategories.find((s: any) => s.name.toLowerCase() === subName.toLowerCase());
        if (matchedSub) {
          subcategoryId = matchedSub.id;
        }
      }

      const price = generateRandomPrice();
      // Cost price is 60% of retail price
      const costPrice = Math.floor(price * 0.6);

      await prisma.book.create({
        data: {
          title,
          author,
          description,
          isbn,
          price,
          costPrice,
          coverUrl,
          tags,
          stockQuantity: 100,
          bookCondition: 'NEW',
          language: 'English',
          bookshopId: bookshop.id,
          categoryId: matchedCategory.id,
          subcategoryId: subcategoryId,
        }
      });
      successCount++;
      process.stdout.write('.');
    } catch (err: any) {
      console.error(`\nFailed to process book block: ${err.message}`);
      failCount++;
    }
  }

  console.log(`\n\n✅ Seeding complete. Successfully added ${successCount} books. Failed: ${failCount}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
