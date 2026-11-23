import type { JwtPayload } from "jsonwebtoken";

export interface AuthUser {
  id: string;
  roles: string[];
}

export type AuthPayload = AuthUser & JwtPayload;

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}
