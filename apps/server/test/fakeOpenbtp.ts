import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { CHEMINS_OPENBTP, type EntiteEntrante } from '@pointage/shared';
import { verifierSignature } from '../src/sync/signature.js';

export const CLE_API = 'cle-api-openbtp-de-test-0123456789abcdef';
export const SECRET = 'secret-webhook-de-test-0123456789abcdef';

export interface Item {
  id: string;
  majLe: string;
  donnees: Record<string, unknown>;
}

/** Minimal OpenBTP: paged read endpoints (cursor = majLe + id) and the webhook receiver. */
export interface FakeOpenbtp {
  url: string;
  data: Record<EntiteEntrante, Item[]>;
  received: { headers: Record<string, string>; body: { evenementId: string; entite: string; id: string; donnees: Record<string, unknown> } }[];
  down: boolean;
  requests: string[];
  close(): Promise<void>;
}

const vide = (): Record<EntiteEntrante, Item[]> => ({ 'sous-traitant': [], 'ouvrier-interne': [], ouvrier: [], chantier: [], affectation: [], commande: [] });

export async function startFakeOpenbtp(): Promise<FakeOpenbtp> {
  const fake = { data: vide(), received: [], down: false, requests: [] } as unknown as FakeOpenbtp;
  const parChemin = Object.fromEntries(Object.entries(CHEMINS_OPENBTP).map(([e, c]) => [c, e as EntiteEntrante]));
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const url = new URL(req.url!, 'http://x');
      fake.requests.push(`${req.method} ${url.pathname}${url.search}`);
      if (fake.down) {
        res.writeHead(503).end('down');
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      if (req.method === 'POST' && url.pathname === '/api/pointage-sync/webhook') {
        const h = { signature: req.headers['x-signature'] as string, timestamp: req.headers['x-timestamp'] as string };
        if (verifierSignature(SECRET, h, raw) !== 'OK') {
          res.writeHead(401).end();
          return;
        }
        fake.received.push({ headers: req.headers as Record<string, string>, body: JSON.parse(raw) });
        res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"statut":"OK"}');
        return;
      }
      const m = /^\/api\/pointage-sync\/([\w-]+)$/.exec(url.pathname);
      const entite = m ? parChemin[m[1]!] : undefined;
      if (req.method === 'GET' && entite) {
        if (req.headers.authorization !== `Bearer ${CLE_API}`) {
          res.writeHead(401).end();
          return;
        }
        const majDepuis = url.searchParams.get('majDepuis');
        const apresId = url.searchParams.get('apresId') ?? '';
        const limite = Number(url.searchParams.get('limite') ?? 100);
        const tri = [...fake.data[entite]].sort((a, b) => a.majLe.localeCompare(b.majLe) || a.id.localeCompare(b.id));
        const apres = majDepuis ? tri.filter((i) => i.majLe > majDepuis || (i.majLe === majDepuis && i.id > apresId)) : tri;
        const items = apres.slice(0, limite);
        const dernier = items.at(-1);
        const suivant = apres.length > limite && dernier ? { majDepuis: dernier.majLe, apresId: dernier.id } : null;
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ items, suivant }));
        return;
      }
      res.writeHead(404).end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  fake.close = () => new Promise((r) => server.close(() => r()));
  return fake;
}

export function reset(fake: FakeOpenbtp) {
  fake.data = vide();
  fake.received = [];
  fake.down = false;
  fake.requests = [];
}
