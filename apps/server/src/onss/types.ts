// Types from docs/onss/services-rest-presenceregistration-1.4.1-backend-openapi.yaml
// (+ manual v1.4 for fields added by release 2.0.0, e.g. activitySector).

export type OnssType = 'in' | 'out';
export type OnssValidity = 'pending' | 'failed' | 'validated';

export interface OnssEmployer {
  enterpriseNumber?: string;
  foreignVatNumber?: string;
  name?: string | null;
}

export interface OnssPresenceRegistrationInput {
  registrationDate: string; // YYYY-MM-DDTHH:MM:SSZ
  ssin: string;
  type: OnssType;
  employer: OnssEmployer;
  placeOfWork: { coordinates: { latitude: number; longitude: number } };
  contractualRelationshipReference: string;
  customReference?: string;
}

export interface OnssRefData {
  code: string;
  labels?: { fr?: string; nl?: string; de?: string; en?: string };
}

export interface OnssPresenceRegistration extends Partial<OnssPresenceRegistrationInput> {
  id?: number | string | null;
  validity?: OnssValidity | string | null;
  status?: { code?: string; date?: string } | null;
  remarks?: OnssRefData[] | null;
  customReference?: string;
}

export interface OnssError {
  errorCode?: string;
  errorDescription?: string;
}

export interface OnssCreationResult {
  createdPresenceRegistration?: OnssPresenceRegistration | null;
  notCreatedPresenceRegistration?: {
    presenceRegistrationSubmitted?: OnssPresenceRegistration | null;
    errorList?: OnssError[] | null;
  } | null;
}

/** RFC 7807 problem (+ belgif "issues"). */
export interface OnssProblem {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  issues?: { in?: string; detail?: string; name?: string; value?: string }[];
}
