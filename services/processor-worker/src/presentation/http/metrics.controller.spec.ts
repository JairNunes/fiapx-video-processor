import type { Response } from 'express';
import { MetricsController } from './metrics.controller';

describe('MetricsController', () => {
  it('writes the prometheus payload with its content type', async () => {
    const renderer = { contentType: 'text/plain; version=0.0.4', render: jest.fn().mockResolvedValue('metric 1') };
    const res = { setHeader: jest.fn(), send: jest.fn() };

    await new MetricsController(renderer).scrape(res as unknown as Response);

    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/plain; version=0.0.4');
    expect(res.send).toHaveBeenCalledWith('metric 1');
  });
});
