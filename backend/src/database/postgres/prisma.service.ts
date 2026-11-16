import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log:
        process.env.NODE_ENV === 'production'
          ? [
              { level: 'warn', emit: 'event' },
              { level: 'error', emit: 'event' },
            ]
          : [
              { level: 'query', emit: 'event' },
              { level: 'info', emit: 'event' },
              { level: 'warn', emit: 'event' },
              { level: 'error', emit: 'event' },
            ],
    });

    // Forward Prisma log events through NestJS Logger so they
    // appear in the same structured format as the rest of the app.
    (this as any).$on('warn', (e: { message: string }) =>
      this.logger.warn(e.message),
    );
    (this as any).$on('error', (e: { message: string }) =>
      this.logger.error(e.message),
    );
    if (process.env.NODE_ENV !== 'production') {
      (this as any).$on('info', (e: { message: string }) =>
        this.logger.log(e.message),
      );
      (this as any).$on('query', (e: { query: string; duration: number }) =>
        this.logger.debug(`[${e.duration}ms] ${e.query}`),
      );
    }

    const extended = this.$extends({
      query: {
        $allModels: {
          async $allOperations({ query, args }) {
            const maxRetries = 2;
            for (let attempt = 0; attempt <= maxRetries; attempt++) {
              try {
                return await query(args);
              } catch (err: any) {
                const isTransient =
                  err?.code === 'P1001' ||
                  err?.code === 'P2024' ||
                  err?.message?.includes("Can't reach database server") ||
                  err?.message?.includes('Connection closed') ||
                  err?.message?.includes('socket hang up') ||
                  err?.message?.includes('Timed out fetching a new connection');

                if (isTransient && attempt < maxRetries) {
                  await new Promise((resolve) =>
                    setTimeout(resolve, 350 * (attempt + 1)),
                  );
                  continue;
                }
                throw err;
              }
            }
          },
        },
      },
    });

    return new Proxy(this, {
      get(target, prop, receiver) {
        if (prop in (extended as any)) {
          return (extended as any)[prop];
        }
        return Reflect.get(target, prop, receiver);
      },
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
