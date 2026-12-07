import type { Appareil, Employeur, Intervenant, Session, UtilisateurAdmin } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      /** Set by requireAdminSession / requirePartialSession. */
      admin?: { session: Session; utilisateur: UtilisateurAdmin };
      /** Set by requireDevice. */
      device?: { appareil: Appareil; intervenant: Intervenant & { employeur: Employeur } };
    }
  }
}

export {};
