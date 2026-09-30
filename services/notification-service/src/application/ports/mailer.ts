import { EmailMessage } from '../../domain/failure-email';

export const MAILER = Symbol('MAILER');

export interface Mailer {
  send(message: EmailMessage): Promise<void>;
}
