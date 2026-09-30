import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DomainExceptionFilter } from './domain-exception.filter';

export function configureApp(app: INestApplication): INestApplication {
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new DomainExceptionFilter());
  app.enableShutdownHooks();
  return app;
}
