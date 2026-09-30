import { WorkerBootstrap } from './presentation/worker.bootstrap';
import { WorkerLifecycle } from './worker.lifecycle';

describe('WorkerLifecycle', () => {
  it('starts on bootstrap and stops on shutdown', async () => {
    const bootstrap = { start: jest.fn().mockResolvedValue(undefined), stop: jest.fn().mockResolvedValue(undefined) };
    const lifecycle = new WorkerLifecycle(bootstrap as unknown as WorkerBootstrap);

    await lifecycle.onApplicationBootstrap();
    await lifecycle.onApplicationShutdown();

    expect(bootstrap.start).toHaveBeenCalled();
    expect(bootstrap.stop).toHaveBeenCalled();
  });
});
