import type { JwtPayload } from "jsonwebtoken";

export interface AuthUser {
  id: string;
  is_cs: boolean;
  has_store: boolean;
}

export type AuthPayload = AuthUser & JwtPayload;

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}
