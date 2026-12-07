export const fr = {
  common: { appName: 'Pointage chantier', save: 'Enregistrer', cancel: 'Annuler', logout: 'Se déconnecter' },
  auth: {
    title: 'Connexion',
    email: 'Adresse email',
    password: 'Mot de passe',
    submit: 'Se connecter',
    invalid: 'Email ou mot de passe incorrect.',
    totpTitle: 'Double authentification',
    totpEnrollIntro: "Scanne ce QR code avec ton application d'authentification (Google Authenticator, Microsoft Authenticator, 1Password…), puis saisis le code à 6 chiffres.",
    totpPrompt: "Saisis le code à 6 chiffres de ton application d'authentification.",
    totpCode: 'Code',
    totpSubmit: 'Valider',
    totpInvalid: 'Code incorrect.',
    tooMany: 'Trop de tentatives. Réessaie dans quelques minutes.',
  },
  nav: {
    presences: 'Présences',
    intervenants: 'Intervenants',
    employeurs: 'Employeurs',
    chantiers: 'Chantiers',
    anomalies: 'Anomalies',
    exports: 'Exports',
    synchronisation: 'Synchronisation',
    parametres: 'Paramètres',
  },
  home: { welcome: 'Bienvenue', comingSoon: 'Les écrans du back-office arrivent au lot 4.' },
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
export type Messages = Widen<typeof fr>;
