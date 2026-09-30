import { EventEmitter } from 'node:events';
import { RabbitMqClient, RabbitMqClientOptions } from './rabbitmq.client';

function fakeChannel() {
  return {
    assertExchange: jest.fn().mockResolvedValue({}),
    assertQueue: jest.fn().mockResolvedValue({}),
    bindQueue: jest.fn().mockResolvedValue({}),
    prefetch: jest.fn().mockResolvedValue(undefined),
    consume: jest.fn().mockResolvedValue({ consumerTag: 't' }),
  };
}

function fakeConnection() {
  const emitter = new EventEmitter();
  const confirm = fakeChannel();
  const consume = fakeChannel();
  return Object.assign(emitter, {
    confirm,
    consumeChannel: consume,
    createConfirmChannel: jest.fn().mockResolvedValue(confirm),
    createChannel: jest.fn().mockResolvedValue(consume),
    close: jest.fn().mockResolvedValue(undefined),
  });
}

function options(overrides: Partial<RabbitMqClientOptions> = {}): RabbitMqClientOptions {
  return {
    url: 'amqp://localhost',
    prefetch: 2,
    connectAttempts: 3,
    initialDelayMs: 10,
    maxDelayMs: 100,
    sleep: jest.fn(async () => undefined),
    log: jest.fn(),
    onConnectionLost: jest.fn(),
    ...overrides,
  };
}

describe('RabbitMqClient', () => {
  it('retries the connection, declares topology on the confirm channel and applies prefetch', async () => {
    const connection = fakeConnection();
    const connect = jest.fn().mockRejectedValueOnce(new Error('ECONNREFUSED')).mockResolvedValue(connection);
    const opts = options();
    const client = new RabbitMqClient(connect, opts);

    await client.connect();

    expect(connect).toHaveBeenCalledTimes(2);
    expect(opts.sleep).toHaveBeenCalledWith(10);
    expect(opts.log).toHaveBeenCalledWith(expect.stringContaining('ECONNREFUSED'));
    expect(connection.confirm.assertExchange).toHaveBeenCalledWith('fiapx.events', 'topic', { durable: true });
    expect(connection.consumeChannel.prefetch).toHaveBeenCalledWith(2);
    expect(client.getConfirmChannel()).toBe(connection.confirm);
  });

  it('fails after exhausting connection attempts', async () => {
    const connect = jest.fn().mockRejectedValue('down');
    const opts = options({ connectAttempts: 2 });
    await expect(new RabbitMqClient(connect, opts).connect()).rejects.toBe('down');
    expect(opts.log).toHaveBeenCalledWith(expect.stringContaining('down'));
  });

  it('throws when used before connecting', async () => {
    const client = new RabbitMqClient(jest.fn(), options());
    expect(() => client.getConfirmChannel()).toThrow('RabbitMQ não conectado');
    await expect(client.consume('q', jest.fn())).rejects.toThrow('RabbitMQ não conectado');
  });

  it('consumes with manual ack and forwards messages to the handler', async () => {
    const connection = fakeConnection();
    const opts = options();
    const client = new RabbitMqClient(jest.fn().mockResolvedValue(connection), opts);
    await client.connect();
    const handler = jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('boom'));

    await client.consume('video.processing', handler);

    const [queue, onMessage, consumeOptions] = connection.consumeChannel.consume.mock.calls[0];
    expect(queue).toBe('video.processing');
    expect(consumeOptions).toEqual({ noAck: false });
    const message = { content: Buffer.from('{}') };
    onMessage(null);
    onMessage(message);
    onMessage(message);
    await new Promise((resolve) => setImmediate(resolve));
    expect(handler).toHaveBeenCalledTimes(2);
    expect(handler).toHaveBeenCalledWith(message, connection.consumeChannel);
    expect(opts.log).toHaveBeenCalledWith('erro não tratado no consumidor: boom');
  });

  it('reports unexpected connection loss but not an intentional close', async () => {
    const connection = fakeConnection();
    const opts = options();
    const client = new RabbitMqClient(jest.fn().mockResolvedValue(connection), opts);
    await client.connect();

    connection.emit('error', new Error('socket'));
    expect(opts.log).toHaveBeenCalledWith('erro na conexão RabbitMQ: socket');
    connection.emit('close', new Error('gone'));
    expect(opts.onConnectionLost).toHaveBeenCalledTimes(1);

    await client.close();
    connection.emit('close');
    expect(opts.onConnectionLost).toHaveBeenCalledTimes(1);
    expect(connection.close).toHaveBeenCalled();
    expect(() => client.getConfirmChannel()).toThrow();
  });

  it('closes safely without a connection and ignores close errors', async () => {
    await expect(new RabbitMqClient(jest.fn(), options()).close()).resolves.toBeUndefined();
    const connection = fakeConnection();
    connection.close.mockRejectedValue(new Error('already closed'));
    const client = new RabbitMqClient(jest.fn().mockResolvedValue(connection), options());
    await client.connect();
    await expect(client.close()).resolves.toBeUndefined();
  });
});
