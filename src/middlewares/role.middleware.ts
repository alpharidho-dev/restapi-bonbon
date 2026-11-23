import { NextFunction, Request, Response } from "express";

/**
 * Membatasi akses endpoint hanya untuk user yang memiliki salah satu role
 * yang diizinkan. Wajib dipasang setelah middleware `authenticate`.
 */
export function requireRole(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Unauthorized: Authentication required",
      });
      return;
    }

    const userRoles = req.user.roles ?? [];
    const isAllowed = allowedRoles.some((role) => userRoles.includes(role));

    if (!isAllowed) {
      res.status(403).json({
        success: false,
        message:
          "Forbidden: You do not have permission to access this resource",
      });
      return;
    }

    next();
  };
}

export default requireRole;
