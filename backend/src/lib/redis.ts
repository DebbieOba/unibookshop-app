import { Redis } from '@upstash/redis';

export const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL || 'https://valued-roughy-197093.upstash.io',
  token: process.env.UPSTASH_REDIS_REST_TOKEN || 'gQAAAAAAAwHlAQIgcDI0MzIyNjczNjMzNjk0MDhkYjMwN2IxODZmYWYwOGQ2Yg',
});

export default redis;

