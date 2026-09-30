import { NotificationStatus } from '../src/domain/notification';
import { PgNotificationRepository, Queryable } from '../src/infrastructure/database/pg-notification.repository';

describe('PgNotificationRepository', () => {
  let query: jest.Mock;
  let repository: PgNotificationRepository;

  beforeEach(() => {
    query = jest.fn();
    repository = new PgNotificationRepository({ query } as Queryable);
  });

  it('existsByVideoId retorna true quando há linha', async () => {
    query.mockResolvedValue({ rowCount: 1, rows: [{}] });

    await expect(repository.existsByVideoId('v1')).resolves.toBe(true);
    expect(query).toHaveBeenCalledWith('SELECT 1 FROM notifications WHERE video_id = $1 LIMIT 1', ['v1']);
  });

  it('existsByVideoId retorna false sem linhas ou com rowCount nulo', async () => {
    query.mockResolvedValueOnce({ rowCount: 0, rows: [] }).mockResolvedValueOnce({ rowCount: null, rows: [] });

    await expect(repository.existsByVideoId('v1')).resolves.toBe(false);
    await expect(repository.existsByVideoId('v1')).resolves.toBe(false);
  });

  it('save insere com ON CONFLICT no video_id', async () => {
    query.mockResolvedValue({ rowCount: 1, rows: [] });

    await repository.save({
      videoId: 'v1',
      userEmail: 'a@b.c',
      channel: 'email',
      status: NotificationStatus.FAILED,
      error: 'smtp',
    });

    const [sql, values] = query.mock.calls[0];
    expect(sql).toContain('INSERT INTO notifications (video_id, user_email, channel, status, error)');
    expect(sql).toContain('ON CONFLICT (video_id) DO NOTHING');
    expect(values).toEqual(['v1', 'a@b.c', 'email', 'FAILED', 'smtp']);
  });
});
