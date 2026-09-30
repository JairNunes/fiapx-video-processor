import { TimerSleeper } from './timer-sleeper';

describe('TimerSleeper', () => {
  it('resolves after the given delay', async () => {
    jest.useFakeTimers();
    const promise = new TimerSleeper().sleep(2000);
    jest.advanceTimersByTime(2000);
    await expect(promise).resolves.toBeUndefined();
    jest.useRealTimers();
  });
});
