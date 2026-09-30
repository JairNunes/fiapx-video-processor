import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { APP_CONFIG, AppConfig } from './config';
import { RabbitMqClient } from './infrastructure/messaging/rabbitmq.client';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  const config = app.get<AppConfig>(APP_CONFIG);
  await app.listen(config.port);
  Logger.log(`notification-service ouvindo na porta ${config.port}`, 'Bootstrap');
  await app.get(RabbitMqClient).start();
}

bootstrap().catch((error) => {
  Logger.error(`falha ao iniciar: ${String(error)}`, 'Bootstrap');
  process.exit(1);
});
