import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { loadWorkerConfig } from './config/worker-config';

async function bootstrap(): Promise<void> {
  const config = loadWorkerConfig(process.env);
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  await app.listen(config.port);
  new Logger('Bootstrap').log(`processor-worker ouvindo na porta ${config.port}`);
}

void bootstrap().catch((error: unknown) => {
  new Logger('Bootstrap').error(`falha ao iniciar: ${error instanceof Error ? error.stack : String(error)}`);
  process.exit(1);
});
