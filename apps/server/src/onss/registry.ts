import type { Organisation } from '@prisma/client';
import { config } from '../lib/config.js';
import { loadPrivateKey, OnssTokenProvider } from './auth.js';
import { baseUrlFor, OnssCiaoClient, type OnssEnvironment } from './client.js';

/**
 * One client per organisation and environment. The token provider is shared by both
 * environments of an organisation (Chaman/OAuth is the same for Simulation and Production).
 */
type Factory = (org: Organisation, env: OnssEnvironment) => Promise<OnssCiaoClient | null>;

const tokenProviders = new Map<string, OnssTokenProvider>();

const defaultFactory: Factory = async (org, env) => {
  if (!org.onssClientId || !org.certificatRef) return null;
  const key = `${org.id}|${org.onssClientId}|${org.certificatRef}`;
  let tokens = tokenProviders.get(key);
  if (!tokens) {
    tokens = new OnssTokenProvider({ clientId: org.onssClientId, privateKey: await loadPrivateKey(org.certificatRef) }, config.ONSS_TOKEN_URL);
    tokenProviders.set(key, tokens);
  }
  return new OnssCiaoClient(tokens, baseUrlFor(env));
};

let factory: Factory = defaultFactory;

export const onssClientFor = (org: Organisation, env: OnssEnvironment) => factory(org, env);
export const onssConfigured = (org: Organisation) => Boolean(org.onssClientId && org.certificatRef);

/** Tests: plug a client pointed at a fake ONSS server. */
export function setOnssClientFactory(f: Factory | null) {
  factory = f ?? defaultFactory;
  tokenProviders.clear();
}
