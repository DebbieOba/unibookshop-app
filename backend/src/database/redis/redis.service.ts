import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

interface MemoryItem {
  value: string;
  expiresAt?: number;
}

@Injectable()
export class RedisService extends Redis implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private hasLoggedConnectionError = false;
  private readonly memoryStore = new Map<string, MemoryItem>();

  constructor(config: ConfigService) {
    super(config.getOrThrow<string>('REDIS_URL'), {
      // Reconnect every 3s instead of hammering the socket
      retryStrategy: () => 3000,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      lazyConnect: true,
    });

    this.on('error', (err) => {
      if (!this.hasLoggedConnectionError) {
        this.logger.warn(
          `Redis connection offline (${err.message}) — using in-memory store fallback.`,
        );
        this.hasLoggedConnectionError = true;
      }
    });

    this.on('connect', () => {
      this.logger.log('Redis connected successfully.');
      this.hasLoggedConnectionError = false;
    });

    // Initiate connection asynchronously without blocking boot
    this.connect().catch(() => {});
  }

  override async get(key: string): Promise<string | null> {
    if (this.status === 'ready') {
      try {
        return await super.get(key);
      } catch {
        // fallback to memoryStore
      }
    }
    const item = this.memoryStore.get(key);
    if (!item) return null;
    if (item.expiresAt && Date.now() > item.expiresAt) {
      this.memoryStore.delete(key);
      return null;
    }
    return item.value;
  }

  override async set(key: string, value: any, ...args: any[]): Promise<any> {
    if (this.status === 'ready') {
      try {
        return await (super.set as any)(key, value, ...args);
      } catch {
        // fallback to memoryStore
      }
    }

    let expiresAt: number | undefined;
    for (let i = 0; i < args.length; i++) {
      if (
        typeof args[i] === 'string' &&
        args[i].toUpperCase() === 'EX' &&
        typeof args[i + 1] === 'number'
      ) {
        expiresAt = Date.now() + args[i + 1] * 1000;
        break;
      }
      if (
        typeof args[i] === 'string' &&
        args[i].toUpperCase() === 'PX' &&
        typeof args[i + 1] === 'number'
      ) {
        expiresAt = Date.now() + args[i + 1];
        break;
      }
    }

    this.memoryStore.set(key, { value: String(value), expiresAt });
    return 'OK';
  }

  override async del(...keys: any[]): Promise<number> {
    const flatKeys: string[] = keys.flat();
    let count = 0;
    if (this.status === 'ready') {
      try {
        count = await (super.del as any)(...flatKeys);
      } catch {
        // fallback
      }
    }
    for (const k of flatKeys) {
      if (this.memoryStore.delete(k)) count++;
    }
    return count;
  }

  override async keys(pattern: string): Promise<string[]> {
    if (this.status === 'ready') {
      try {
        return await super.keys(pattern);
      } catch {
        // fallback
      }
    }
    const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
    const now = Date.now();
    const matched: string[] = [];
    for (const [k, item] of this.memoryStore.entries()) {
      if (item.expiresAt && now > item.expiresAt) {
        this.memoryStore.delete(k);
        continue;
      }
      if (regex.test(k)) {
        matched.push(k);
      }
    }
    return matched;
  }

  override async ping(): Promise<'PONG'> {
    if (this.status === 'ready') {
      try {
        return (await super.ping()) as 'PONG';
      } catch {
        // fallback
      }
    }
    return 'PONG';
  }

  async onModuleDestroy() {
    if (this.status === 'ready') {
      await this.quit().catch(() => {});
    } else {
      this.disconnect();
    }
  }
}
