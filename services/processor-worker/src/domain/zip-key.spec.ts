import { zipKeyFor } from './zip-key';

describe('zipKeyFor', () => {
  it('builds {userId}/{videoId}.zip', () => {
    expect(zipKeyFor('u1', 'v1')).toBe('u1/v1.zip');
  });
});
