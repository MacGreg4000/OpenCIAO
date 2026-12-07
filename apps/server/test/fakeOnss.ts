import { generateKeyPairSync, verify, type KeyObject } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import express from 'express';
import type { Server } from 'node:http';
import type { OnssCreationResult, OnssPresenceRegistrationInput } from '../src/onss/types.js';

/** In-memory fake of the ONSS OAuth server + presenceRegistration API (OpenAPI 1.4.1). */
export interface FakeOnss {
  url: string;
  tokenUrl: string;
  privateKey: KeyObject;
  received: OnssPresenceRegistrationInput[][];
  tokenCalls: number;
  /** Override the HTTP outcome of the next registerInBulk calls (consumed in order). */
  nextBulk: ('ok' | 500 | 401 | 403 | { status: 400; issues: { name: string; detail: string; value?: string }[] })[];
  /** Per-item refusal (errorList) or acceptance. */
  reject: (item: OnssPresenceRegistrationInput) => { errorCode: string; errorDescription: string }[] | null;
  /** Validity returned by GET /presenceRegistrations/{id}. */
  validity: Map<string, { validity: string; remarks?: { code: string; labels: Record<string, string> }[] }>;
  getCalls: string[];
  close(): Promise<void>;
}

const CLIENT_ID = 'chaman-test-client';
export { CLIENT_ID };

export async function startFakeOnss(): Promise<FakeOnss> {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
  let nextId = 1000;
  const fake: FakeOnss = {
    url: '',
    tokenUrl: '',
    privateKey,
    received: [],
    tokenCalls: 0,
    nextBulk: [],
    reject: () => null,
    validity: new Map(),
    getCalls: [],
    close: async () => undefined,
  };

  app.post('/token', (req, res) => {
    fake.tokenCalls++;
    const assertion = String(req.body.client_assertion ?? '');
    const [h, c, s] = assertion.split('.');
    const okSig = h && c && s && verify('RSA-SHA256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(s, 'base64url'));
    const claims = c ? JSON.parse(Buffer.from(c, 'base64url').toString()) : {};
    if (
      req.body.grant_type !== 'client_credentials' ||
      req.body.client_assertion_type !== 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer' ||
      !okSig ||
      claims.iss !== CLIENT_ID ||
      claims.sub !== CLIENT_ID ||
      claims.aud !== fake.tokenUrl ||
      !claims.jti ||
      claims.exp * 1000 < Date.now()
    ) {
      res.status(400).json({ error: 'invalid_client' });
      return;
    }
    res.json({ access_token: `tok-${fake.tokenCalls}`, token_type: 'Bearer', expires_in: 600 });
  });

  const auth: express.RequestHandler = (req, res, next) => {
    if (!/^Bearer tok-\d+$/.test(req.get('authorization') ?? '')) {
      res.status(401).json({ title: 'Unauthorized', status: 401 });
      return;
    }
    next();
  };

  app.post('/api/presenceRegistrations/registerInBulk', auth, (req, res) => {
    const items = req.body.items as OnssPresenceRegistrationInput[];
    fake.received.push(items);
    const mode = fake.nextBulk.shift() ?? 'ok';
    if (mode === 500) return void res.status(500).json({ title: 'Internal Server Error', status: 500 });
    if (mode === 401 || mode === 403) return void res.status(mode).json({ title: 'Forbidden', status: mode });
    if (typeof mode === 'object') return void res.status(400).type('application/problem+json').json({ title: 'Bad Request', status: 400, issues: mode.issues });
    const out: OnssCreationResult[] = items.map((item) => {
      const errors = fake.reject(item);
      if (errors) return { createdPresenceRegistration: null, notCreatedPresenceRegistration: { presenceRegistrationSubmitted: item, errorList: errors } };
      const id = nextId++;
      fake.validity.set(String(id), { validity: 'pending' });
      return { createdPresenceRegistration: { ...item, id, validity: 'pending', status: { code: 'registered' }, remarks: null }, notCreatedPresenceRegistration: null };
    });
    res.status(201).json({ items: out });
  });

  app.get('/api/presenceRegistrations/:id', auth, (req, res) => {
    fake.getCalls.push(String(req.params.id));
    const v = fake.validity.get(String(req.params.id));
    if (!v) return void res.status(404).json({ title: 'Not Found', status: 404 });
    res.json({ id: Number(req.params.id), validity: v.validity, remarks: v.remarks ?? [] });
  });

  app.get('/api/refData/remarks', auth, (_req, res) => {
    res.json({ items: [{ code: 'caw_7', labels: { fr: 'La déclaration Limosa existe mais n’est pas active', nl: 'x', de: 'x', en: 'x' } }] });
  });

  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  fake.url = `http://127.0.0.1:${port}/api`;
  fake.tokenUrl = `http://127.0.0.1:${port}/token`;
  fake.close = () => new Promise((r) => server.close(() => r()));
  return fake;
}
