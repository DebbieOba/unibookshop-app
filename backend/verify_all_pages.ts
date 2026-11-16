import 'dotenv/config';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './src/app.module';

interface TestResult {
  role: 'CUSTOMER' | 'SELLER';
  screen: string;
  endpoint: string;
  method: string;
  status: number;
  expectedStatus: number;
  durationMs: number;
  passed: boolean;
  sampleSummary?: string;
  error?: string;
}

async function runFullAudit() {
  console.log('================================================================');
  console.log('   BOOKDECK FULL PAGE & ENDPOINT AUDIT (CUSTOMER + SELLER)      ');
  console.log('================================================================\n');

  console.log('Initializing NestJS application context...');
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app: INestApplication = moduleFixture.createNestApplication();
  app.setGlobalPrefix('api/v1', { exclude: ['health'] });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();
  const server = app.getHttpServer();

  const results: TestResult[] = [];

  async function check(
    role: 'CUSTOMER' | 'SELLER',
    screen: string,
    method: 'get' | 'post' | 'patch' | 'delete',
    endpoint: string,
    token: string | null,
    body?: any,
    expectedStatus = 200,
  ): Promise<any> {
    const start = Date.now();
    console.log(`Checking [${role}] ${screen} (${method.toUpperCase()} ${endpoint})...`);
    let req: any = (request(server) as any)[method](endpoint);
    if (token) req = req.set('Authorization', `Bearer ${token}`);
    if (body) req = req.send(body);

    try {
      const res = await req;
      const durationMs = Date.now() - start;
      const passed = res.status === expectedStatus;

      let sampleSummary = '';
      if (Array.isArray(res.body)) {
        sampleSummary = `Array[${res.body.length}]`;
      } else if (res.body?.data && Array.isArray(res.body.data)) {
        sampleSummary = `Paginated[${res.body.data.length} items, total: ${res.body.meta?.total ?? '?'}]`;
      } else if (typeof res.body === 'object' && res.body !== null) {
        sampleSummary = `Object { keys: [${Object.keys(res.body).slice(0, 5).join(', ')}] }`;
      } else {
        sampleSummary = String(res.text || '').slice(0, 40);
      }

      results.push({
        role,
        screen,
        endpoint,
        method: method.toUpperCase(),
        status: res.status,
        expectedStatus,
        durationMs,
        passed,
        sampleSummary,
        error: passed ? undefined : JSON.stringify(res.body),
      });

      if (!passed) {
        console.error(`  [FAIL] ${method.toUpperCase()} ${endpoint} returned ${res.status}:`, res.body);
      }
      console.log(`[${role}] ${screen} -> ${res.status} (${durationMs}ms)`);
      return res.body;
    } catch (err: any) {
      const durationMs = Date.now() - start;
      results.push({
        role,
        screen,
        endpoint,
        method: method.toUpperCase(),
        status: 0,
        expectedStatus,
        durationMs,
        passed: false,
        error: err.message,
      });
      return null;
    }
  }

  // ==========================================
  // PART 1: CUSTOMER JOURNEY & SCREENS
  // ==========================================
  console.log('Testing Customer Authentication & Pages...');
  const customerLogin = await check(
    'CUSTOMER',
    'Login Screen',
    'post',
    '/api/v1/auth/login',
    null,
    { identifier: 'customer1@bookstore.test', password: 'Customer@123' },
    201,
  );

  const customerToken = customerLogin?.accessToken;
  if (!customerToken) {
    console.error('Failed to log in as Customer! Halting customer suite.');
  } else {
    // Auth / Me
    await check('CUSTOMER', 'Auth State / Session', 'get', '/api/v1/auth/me', customerToken);

    // Profile Screen
    await check('CUSTOMER', 'Profile / Account Screen', 'get', '/api/v1/users/me', customerToken);

    // Addresses Screen
    await check('CUSTOMER', 'Addresses Screen', 'get', '/api/v1/users/me/address', customerToken);

    // Catalogue / Home & Store Screens
    const booksRes = await check('CUSTOMER', 'Home / Store (Browse Books)', 'get', '/api/v1/books', customerToken);
    await check('CUSTOMER', 'Store Screen (Search Books)', 'get', '/api/v1/books?search=Book', customerToken);
    await check('CUSTOMER', 'Store Screen (In-Stock Only Filter)', 'get', '/api/v1/books?inStockOnly=true', customerToken);

    // Categories & Subcategories
    const categoriesRes = await check('CUSTOMER', 'Category Filter Bar', 'get', '/api/v1/categories', customerToken);
    await check('CUSTOMER', 'Subcategory Filter Bar', 'get', '/api/v1/subcategories', customerToken);

    // Book Details Screen
    const sampleBook = booksRes?.data?.[0];
    if (sampleBook) {
      await check('CUSTOMER', 'Book Details Screen', 'get', `/api/v1/books/${sampleBook.id}`, customerToken);

      // Favourites Screen
      await check('CUSTOMER', 'Favourites Screen (Add Fav)', 'post', '/api/v1/favourites', customerToken, { bookId: sampleBook.id }, 201);
      await check('CUSTOMER', 'Favourites Screen (View List)', 'get', '/api/v1/favourites', customerToken);
      await check('CUSTOMER', 'Favourites Screen (Remove Fav)', 'delete', `/api/v1/favourites/${sampleBook.id}`, customerToken);

      // Cart Screen
      await check('CUSTOMER', 'Cart Screen (Set Line Item)', 'post', '/api/v1/cart', customerToken, { bookId: sampleBook.id, quantity: 1 }, 201);
      await check('CUSTOMER', 'Cart Screen (View Cart)', 'get', '/api/v1/cart', customerToken);
    }

    // Orders Screen & Insights
    await check('CUSTOMER', 'Orders Screen (My Orders)', 'get', '/api/v1/orders', customerToken);
    await check('CUSTOMER', 'Orders Savings Summary Screen', 'get', '/api/v1/orders/savings-summary', customerToken);
    await check('CUSTOMER', 'Syllabus Course Progress', 'get', '/api/v1/orders/syllabus-progress', customerToken);

    // Notifications Screen
    await check('CUSTOMER', 'Notifications Screen', 'get', '/api/v1/notifications', customerToken);

    // Used Books Exchange Screen
    await check('CUSTOMER', 'Exchange Listings Screen', 'get', '/api/v1/exchange/listings', customerToken);

    // NDPA DSAR Data Export Screen
    await check('CUSTOMER', 'Data Privacy (DSAR Export)', 'get', '/api/v1/users/me/export', customerToken);
  }

  // ==========================================
  // PART 2: SELLER JOURNEY & SCREENS
  // ==========================================
  console.log('\nTesting Seller Authentication & Pages...');
  const sellerLogin = await check(
    'SELLER',
    'Login Screen',
    'post',
    '/api/v1/auth/login',
    null,
    { identifier: 'seller1@bookstore.test', password: 'Seller@123' },
    201,
  );

  const sellerToken = sellerLogin?.accessToken;
  if (!sellerToken) {
    console.error('Failed to log in as Seller! Halting seller suite.');
  } else {
    // Auth / Me
    await check('SELLER', 'Auth State / Session', 'get', '/api/v1/auth/me', sellerToken);

    // Dashboard Screen
    await check('SELLER', 'Dashboard Screen (KPIs)', 'get', '/api/v1/seller/dashboard', sellerToken);

    // Profit & Loss Screen
    await check('SELLER', 'Profit & Loss Screen (30d)', 'get', '/api/v1/seller/dashboard/profit-loss?range=30d', sellerToken);

    // Inventory Screen
    await check('SELLER', 'Inventory Screen (Summary)', 'get', '/api/v1/seller/inventory', sellerToken);

    // Seller Orders Screen
    await check('SELLER', 'Seller Orders Screen', 'get', '/api/v1/seller/orders', sellerToken);

    // Financials Screens
    await check('SELLER', 'Financial Dashboard Screen', 'get', '/api/v1/seller/financials/dashboard', sellerToken);
    await check('SELLER', 'Financial Transactions Screen', 'get', '/api/v1/seller/financials/transactions', sellerToken);
    await check('SELLER', 'Inventory Value Valuation Screen', 'get', '/api/v1/seller/financials/inventory-value', sellerToken);

    // Expenses Screen
    await check('SELLER', 'Expenses Screen (List)', 'get', '/api/v1/seller/expenses', sellerToken);

    // Categories Screen
    await check('SELLER', 'Categories Screen', 'get', '/api/v1/categories', sellerToken);

    // Bookstore Profile / Settings Screen
    await check('SELLER', 'Bookstore Settings Screen (me)', 'get', '/api/v1/bookshop/me', sellerToken);

    // Approvals Screens
    await check('SELLER', 'Approvals Screen (Pending)', 'get', '/api/v1/seller/approvals', sellerToken);
    await check('SELLER', 'Approvals Screen (Active Users)', 'get', '/api/v1/seller/approvals/active', sellerToken);
  }

  await app.close();

  // ==========================================
  // PRINT COMPREHENSIVE AUDIT REPORT
  // ==========================================
  console.log('\n================================================================');
  console.log('                     AUDIT RESULTS SUMMARY                      ');
  console.log('================================================================');

  let passedCount = 0;
  let failedCount = 0;

  console.log(
    'ROLE'.padEnd(10) +
    'SCREEN / FEATURE'.padEnd(35) +
    'ENDPOINT'.padEnd(45) +
    'STATUS'.padEnd(10) +
    'TIME'.padEnd(10) +
    'OUTCOME'
  );
  console.log('-'.repeat(120));

  for (const r of results) {
    if (r.passed) passedCount++;
    else failedCount++;

    const statusStr = `${r.status} ${r.passed ? '✓' : '✗'}`;
    const timeStr = `${r.durationMs}ms`;
    const outcome = r.passed ? r.sampleSummary : `ERROR: ${r.error}`;

    console.log(
      r.role.padEnd(10) +
      r.screen.slice(0, 33).padEnd(35) +
      `${r.method} ${r.endpoint}`.slice(0, 43).padEnd(45) +
      statusStr.padEnd(10) +
      timeStr.padEnd(10) +
      outcome
    );
  }

  console.log('='.repeat(120));
  console.log(`TOTAL ENDPOINTS TESTED: ${results.length}`);
  console.log(`PASSED: ${passedCount}`);
  console.log(`FAILED: ${failedCount}`);
  console.log('='.repeat(120));

  if (failedCount > 0) {
    process.exit(1);
  }
}

runFullAudit().catch((err) => {
  console.error('Fatal audit failure:', err);
  process.exit(1);
});
