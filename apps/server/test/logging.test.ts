import { Writable } from 'node:stream';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { REDACTED_PATHS } from '../src/lib/logger.js';

describe('logger redaction', () => {
  it('never writes NISS, passwords or tokens', () => {
    const lines: string[] = [];
    const sink = new Writable({ write(chunk, _enc, cb) { lines.push(chunk.toString()); cb(); } });
    const log = pino({ redact: { paths: REDACTED_PATHS, censor: '[masqué]' } }, sink);
    log.info({ niss: '85073000358', intervenant: { niss: '85073000358', nissChiffre: 'v1:xx' }, motDePasse: 'secret', jeton: 'tok' }, 'x');
    const out = lines.join('');
    expect(out).not.toContain('85073000358');
    expect(out).not.toContain('secret');
    expect(out).not.toContain('"tok"');
    expect(out).toContain('[masqué]');
  });
});
