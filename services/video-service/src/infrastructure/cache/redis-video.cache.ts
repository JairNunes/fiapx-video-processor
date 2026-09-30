import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { VideoCache } from '../../application/ports/video.cache';
import { APP_CONFIG } from '../../application/ports/tokens';
import { AppConfig } from '../../config';
import { VideoDto } from '../../domain/video';

export const LIST_TTL_SECONDS = 30;

export const listKey = (userId: string) => `videos:${userId}`;

@Injectable()
export class RedisVideoCache implements VideoCache, OnModuleDestroy {
  private readonly logger = new Logger(RedisVideoCache.name);
  private readonly redis: Redis;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.redis = new Redis(config.redisUrl, { maxRetriesPerRequest: 1, enableOfflineQueue: false });
    this.redis.on('error', (error) => this.logger.warn(`Redis: ${String(error)}`));
  }

  async onModuleDestroy(): Promise<void> {
    this.redis.disconnect();
  }

  async getList(userId: string): Promise<VideoDto[] | null> {
    try {
      const raw = await this.redis.get(listKey(userId));
      return raw ? (JSON.parse(raw) as VideoDto[]) : null;
    } catch (error) {
      this.logger.warn(`Cache indisponível: ${String(error)}`);
      return null;
    }
  }

  async setList(userId: string, videos: VideoDto[]): Promise<void> {
    try {
      await this.redis.set(listKey(userId), JSON.stringify(videos), 'EX', LIST_TTL_SECONDS);
    } catch (error) {
      this.logger.warn(`Cache indisponível: ${String(error)}`);
    }
  }

  async invalidate(userId: string): Promise<void> {
    try {
      await this.redis.del(listKey(userId));
    } catch (error) {
      this.logger.warn(`Cache indisponível: ${String(error)}`);
    }
  }
}
