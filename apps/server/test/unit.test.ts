import { distanceMetres, estNumeroBis, masquerNiss, nissValide } from '@pointage/shared';
import { describe, expect, it } from 'vitest';
import { decryptNiss, encryptNiss, hashNiss, randomActivationCode } from '../src/lib/crypto.js';
import { hotp, otpauthUri, totpCode, verifyTotp, base32Encode } from '../src/lib/totp.js';
import { horodatageRetenu, statutInitial, verifierSequence } from '../src/services/pointages.js';

describe('NISS', () => {
  it('validates NISS checksums, before and after 2000', () => {
    expect(nissValide('85.07.30-003.58')).toBe(true);
    expect(nissValide('85073000359')).toBe(false);
    expect(nissValide('05441234528')).toBe(true); // BIS born 2005
    expect(nissValide('1234')).toBe(false);
  });
  it('detects BIS numbers', () => {
    expect(estNumeroBis('05441234528')).toBe(true);
    expect(estNumeroBis('85073000358')).toBe(false);
  });
  it('masks as 85.07.30-***.**', () => {
    expect(masquerNiss('85073000358')).toBe('85.07.30-***.**');
  });
  it('encrypts (non deterministic), decrypts, and hashes deterministically', () => {
    const a = encryptNiss('85.07.30-003.58');
    const b = encryptNiss('85073000358');
    expect(a).not.toBe(b);
    expect(a).not.toContain('85073000358');
    expect(decryptNiss(a)).toBe('85073000358');
    expect(hashNiss('85.07.30-003.58')).toBe(hashNiss('85073000358'));
  });
  it('rejects a tampered ciphertext', () => {
    const c = encryptNiss('85073000358');
    const tampered = c.slice(0, -2) + (c.endsWith('A') ? 'B' : 'A') + c.slice(-1);
    expect(() => decryptNiss(tampered)).toThrow();
  });
});

describe('TOTP (RFC 6238)', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  it('matches the RFC test vector', () => {
    expect(secret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(hotp(secret, 1)).toBe('287082'); // T=59s
    expect(totpCode(secret, 59_000)).toBe('287082');
  });
  it('accepts ±1 step and blocks replay', () => {
    const now = 1_700_000_000_000;
    const code = totpCode(secret, now);
    const step = verifyTotp(secret, code, null, now + 30_000);
    expect(step).not.toBeNull();
    expect(verifyTotp(secret, code, step, now)).toBeNull();
    expect(verifyTotp(secret, code, null, now + 120_000)).toBeNull();
  });
  it('builds an otpauth URI', () => {
    expect(otpauthUri(secret, 'a@b.be', 'Pointage')).toMatch(/^otpauth:\/\/totp\/Pointage%3Aa%40b\.be\?secret=/);
  });
});

describe('activation codes', () => {
  it('are 8 unambiguous characters', () => {
    for (let i = 0; i < 200; i++) expect(randomActivationCode()).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
  });
});

describe('geo', () => {
  it('computes ~111 m per 0.001° of latitude', () => {
    expect(distanceMetres(50.846, 4.35, 50.847, 4.35)).toBeCloseTo(111.2, 0);
  });
});

describe('horodatageRetenu', () => {
  const now = new Date('2027-04-01T08:00:00Z');
  it('keeps a correct phone time, including an old offline event', () => {
    const r = horodatageRetenu({ horodatage: '2027-04-01T07:55:00Z', envoyeLe: '2027-04-01T08:00:10Z' }, now);
    expect(r.retenu.toISOString()).toBe('2027-04-01T07:55:00.000Z');
    expect(r.corrige).toBe(false);
  });
  it('removes a phone clock offset above 2 min', () => {
    // Phone is 1 h ahead.
    const r = horodatageRetenu({ horodatage: '2027-04-01T08:59:00Z', envoyeLe: '2027-04-01T09:00:00Z' }, now);
    expect(r.retenu.toISOString()).toBe('2027-04-01T07:59:00.000Z');
    expect(r.corrige).toBe(true);
  });
  it('never accepts a future time', () => {
    const r = horodatageRetenu({ horodatage: '2027-04-01T09:00:00Z' }, now);
    expect(r.retenu).toEqual(now);
    expect(r.corrige).toBe(true);
  });
});

describe('statutInitial', () => {
  const now = new Date('2027-04-01T08:00:00Z');
  const ok = { ciaoActif: true, envoiOnss: true, referenceCatena: 'ABCDEFGHJK123', ciaoDebut: null, ciaoFin: null };
  it('A_ENVOYER in the normal case', () => expect(statutInitial(ok, now, now).statut).toBe('A_ENVOYER'));
  it('NON_TRANSMIS when sending is off or the site is not CIAO', () => {
    expect(statutInitial({ ...ok, envoiOnss: false }, now, now).statut).toBe('NON_TRANSMIS');
    expect(statutInitial({ ...ok, ciaoActif: false }, now, now).statut).toBe('NON_TRANSMIS');
  });
  it('ERREUR_DEFINITIVE without Catena or out of period', () => {
    expect(statutInitial({ ...ok, referenceCatena: null }, now, now)).toEqual({ statut: 'ERREUR_DEFINITIVE', motif: 'REFERENCE_CATENA_MANQUANTE' });
    expect(statutInitial({ ...ok, ciaoFin: new Date('2027-03-01') }, now, now).motif).toBe('HORS_PERIODE_CHANTIER');
  });
  it('HORS_DELAI above 10 min', () => {
    expect(statutInitial(ok, new Date(now.getTime() - 11 * 60_000), now).statut).toBe('HORS_DELAI');
    expect(statutInitial(ok, new Date(now.getTime() - 9 * 60_000), now).statut).toBe('A_ENVOYER');
  });
});

describe('verifierSequence', () => {
  const t = new Date('2027-04-01T08:00:00Z');
  const h = (min: number) => new Date(t.getTime() + min * 60_000);
  it('allows a first IN and IN after OUT', () => {
    expect(() => verifierSequence(null, 'IN', 'c1', t)).not.toThrow();
    expect(() => verifierSequence({ type: 'OUT', chantierId: 'c1', horodatage: t }, 'IN', 'c1', h(1))).not.toThrow();
  });
  it('refuses two INs and OUT without IN', () => {
    expect(() => verifierSequence({ type: 'IN', chantierId: 'c1', horodatage: t }, 'IN', 'c1', h(5))).toThrow(/déjà pointé IN/);
    expect(() => verifierSequence(null, 'OUT', 'c1', t)).toThrow(/pas pointé IN/);
    expect(() => verifierSequence({ type: 'IN', chantierId: 'c1', horodatage: t }, 'OUT', 'c1', h(25 * 60))).toThrow();
  });
  it('refuses OUT on another site and out-of-order events', () => {
    expect(() => verifierSequence({ type: 'IN', chantierId: 'c1', horodatage: t }, 'OUT', 'c2', h(5))).toThrow(/autre chantier/);
    expect(() => verifierSequence({ type: 'OUT', chantierId: 'c1', horodatage: t }, 'IN', 'c1', h(-5))).toThrow(/plus récent/);
  });
});

describe('app links (.well-known)', () => {
  it('404 until configured, then serves the iOS and Android files', async () => {
    const { default: request } = await import('supertest');
    const { createApp } = await import('../src/app.js');
    const { config } = await import('../src/lib/config.js');
    const app = createApp();
    await request(app).get('/.well-known/apple-app-site-association').expect(404);
    await request(app).get('/.well-known/assetlinks.json').expect(404);
    const avant = { team: config.APPLE_TEAM_ID, cert: config.ANDROID_CERT_SHA256 };
    try {
      Object.assign(config, { APPLE_TEAM_ID: 'ABCDE12345', ANDROID_CERT_SHA256: `${'AB:'.repeat(31)}CD, pas-une-empreinte` });
      const ios = await request(app).get('/.well-known/apple-app-site-association').expect(200);
      expect(ios.body.applinks.details[0].appIDs).toEqual(['ABCDE12345.be.secotech.pointage']);
      const android = await request(app).get('/.well-known/assetlinks.json').expect(200);
      expect(android.body[0].target.sha256_cert_fingerprints).toEqual([`${'AB:'.repeat(31)}CD`]);
    } finally {
      Object.assign(config, { APPLE_TEAM_ID: avant.team, ANDROID_CERT_SHA256: avant.cert });
    }
  });
});
