export const TOKEN_SERVICE = Symbol('TOKEN_SERVICE');

export interface TokenPayload {
  sub: string;
  email: string;
  name: string;
}

export interface IssuedToken {
  accessToken: string;
  expiresIn: number;
}

export interface TokenService {
  sign(payload: TokenPayload): Promise<IssuedToken>;
  verify(token: string): Promise<TokenPayload>;
}
