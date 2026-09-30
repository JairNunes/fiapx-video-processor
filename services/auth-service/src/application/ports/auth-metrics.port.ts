export const AUTH_METRICS = Symbol('AUTH_METRICS');

export type LoginResult = 'success' | 'failure';

export interface AuthMetrics {
  registration(): void;
  login(result: LoginResult): void;
}
