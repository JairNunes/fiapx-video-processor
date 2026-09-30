import { Inject, Injectable, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { WorkerBootstrap } from './presentation/worker.bootstrap';

export const WORKER_BOOTSTRAP = Symbol('WORKER_BOOTSTRAP');

@Injectable()
export class WorkerLifecycle implements OnApplicationBootstrap, OnApplicationShutdown {
  constructor(@Inject(WORKER_BOOTSTRAP) private readonly bootstrap: WorkerBootstrap) {}

  onApplicationBootstrap(): Promise<void> {
    return this.bootstrap.start();
  }

  onApplicationShutdown(): Promise<void> {
    return this.bootstrap.stop();
  }
}
