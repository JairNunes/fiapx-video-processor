import { describeError } from './describe-error';

describe('describeError', () => {
  it('uses the error message', () => {
    expect(describeError(new Error('boom'))).toBe('boom');
  });

  it('falls back to the error code when the message is empty', () => {
    expect(describeError(Object.assign(new AggregateError([]), { code: 'ECONNREFUSED' }))).toBe('ECONNREFUSED');
  });

  it('falls back to the error name', () => {
    expect(describeError(new AggregateError([]))).toBe('AggregateError');
  });

  it('stringifies non-errors', () => {
    expect(describeError('x')).toBe('x');
  });
});
