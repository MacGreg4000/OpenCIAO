import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lireActivation, lireQrChantier } from '../src/logic/activation.ts';
import { attenteTropLongue, delaiRelanceMs, issueEnvoi } from '../src/logic/envoi.ts';
import { attenteApresEchecsMs, pinValide } from '../src/logic/pin.ts';
import { versionInferieure } from '../src/logic/version.ts';
import { chantiersProches, distanceAvantZone } from '../src/logic/zone.ts';

test('activation: link with server, raw code, garbage', () => {
  assert.deepEqual(lireActivation('https://pointage.secotech.synology.me/activer/n24skctf'), { serveur: 'https://pointage.secotech.synology.me', code: 'N24SKCTF' });
  assert.deepEqual(lireActivation('http://192.168.1.10:5173/activer/ABCD2345?x=1'), { serveur: 'http://192.168.1.10:5173', code: 'ABCD2345' });
  assert.deepEqual(lireActivation(' abcd-2345 '), { serveur: null, code: 'ABCD2345' });
  assert.equal(lireActivation('https://evil.example/autre/ABCD2345'), null);
  assert.equal(lireActivation('ABC'), null);
  assert.equal(lireQrChantier('https://pointage.secotech.synology.me/chantier/cmxdj4pzz000a1auciz7loqeb'), 'cmxdj4pzz000a1auciz7loqeb');
});

test('zone: radius + accuracy (capped at 100) + 50 m', () => {
  const c = { id: 'c', nom: 'C', adresse: null, lat: 50.8467, lng: 4.3525, rayon: 150 };
  const nord = (m: number) => 50.8467 + m / 111_195;
  const p = (m: number, precision: number) => ({ latitude: nord(m), longitude: 4.3525, precision, simulee: false });
  assert.equal(chantiersProches([c], p(205, 10))[0]!.aPortee, true);
  assert.equal(chantiersProches([c], p(215, 10))[0]!.aPortee, false);
  assert.equal(chantiersProches([c], p(320, 500))[0]!.aPortee, false); // accuracy capped
  const loin = chantiersProches([c], p(1000, 10))[0]!;
  assert.ok(Math.abs(distanceAvantZone(loin, 10) - 790) <= 2);
});

test('send outcome and backoff', () => {
  assert.equal(issueEnvoi(null), 'REESSAYER');
  assert.equal(issueEnvoi(201), 'ENVOYE');
  assert.equal(issueEnvoi(200), 'ENVOYE');
  assert.equal(issueEnvoi(503), 'REESSAYER');
  assert.equal(issueEnvoi(429), 'REESSAYER');
  assert.equal(issueEnvoi(401), 'APPAREIL_REVOQUE');
  assert.equal(issueEnvoi(409), 'REFUSE');
  assert.equal(issueEnvoi(422), 'REFUSE');
  assert.deepEqual([1, 2, 3, 4, 9].map(delaiRelanceMs), [5_000, 15_000, 30_000, 60_000, 60_000]);
  assert.equal(attenteTropLongue(0, 8 * 60_000 + 1), true);
  assert.equal(attenteTropLongue(null, 1e12), false);
});

test('version and PIN', () => {
  assert.equal(versionInferieure('1.2.10', '1.10.0'), true);
  assert.equal(versionInferieure('1.10.0', '1.10'), false);
  assert.equal(versionInferieure('0.1.0', '0.0.0'), false);
  assert.equal(pinValide('4821'), true);
  assert.equal(pinValide('1111'), false);
  assert.equal(pinValide('1234'), false);
  assert.equal(pinValide('12a4'), false);
  assert.deepEqual([4, 5, 6, 20].map(attenteApresEchecsMs), [0, 30_000, 60_000, 900_000]);
});

import { etatCourant, formatDistance, verdictPointage } from '../src/logic/etat.ts';

test('état courant : le plus récent gagne, IN expiré après 24 h', () => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  const serveur = { type: 'OUT' as const, horodatage: '2026-12-07T08:00:00Z', chantierId: 'a', chantierNom: 'A' };
  const local = { type: 'IN' as const, horodatage: '2026-12-07T09:00:00Z', chantierId: 'b', chantierNom: 'B' };
  assert.deepEqual(etatCourant([serveur, local], now), { pointeIn: true, chantierId: 'b', chantierNom: 'B', depuis: local.horodatage });
  assert.deepEqual(etatCourant([serveur, null], now), { pointeIn: false });
  assert.deepEqual(etatCourant([{ ...local, horodatage: '2026-12-06T11:00:00Z' }], now), { pointeIn: false });
});

test('verdict de pointage', () => {
  const c = { id: 'c1', nom: 'Chantier', adresse: null, lat: 50.85, lng: 4.35, rayon: 100 };
  const loin = { id: 'c2', nom: 'Loin', adresse: null, lat: 50.9, lng: 4.35, rayon: 100 };
  const ici = { latitude: 50.85, longitude: 4.35, precision: 10, simulee: false };
  const out = { pointeIn: false } as const;
  assert.equal(verdictPointage(out, [c], { ...ici, simulee: true }).ok, false);
  assert.deepEqual(verdictPointage(out, [c], { ...ici, precision: 150 }), { ok: false, raison: 'PRECISION_INSUFFISANTE' });
  const v = verdictPointage(out, [c, loin], ici);
  assert.ok(v.ok && v.candidats.length === 1 && v.candidats[0]!.id === 'c1');
  const h = verdictPointage(out, [loin], ici);
  assert.ok(!h.ok && h.raison === 'HORS_ZONE' && h.distance > 5000);
  // OUT: only the site of the IN counts.
  const enC2 = { pointeIn: true, chantierId: 'c2', chantierNom: 'Loin', depuis: '' } as const;
  assert.equal(verdictPointage(enC2, [c, loin], ici).ok, false);
  assert.deepEqual(verdictPointage(out, [], ici), { ok: false, raison: 'AUCUN_CHANTIER' });
  assert.equal(formatDistance(1520), '1,5 km');
});

test('rappels : entrée sans IN, une série de 5 notifications sur 1 h, sans redémarrage', async () => {
  const r = await import('../src/logic/rappels.ts');
  const ch = { id: 'c1', nom: 'Atrium' };
  const t0 = 1_000_000;
  const d = r.surEntree(r.ETAT_VIDE, ch, { pointeIn: false }, t0);
  assert.equal(d.programmer.length, r.NOMBRE_RAPPELS + 1);
  assert.deepEqual(d.programmer.map((n) => (n.quand - t0) / 60_000), [0, 15, 30, 45, 60]);
  assert.ok(d.programmer.every((n) => n.sens === 'IN' && n.chantierNom === 'Atrium'));
  // Zone edge flapping: a new entry 10 min later does not restart the series.
  assert.equal(r.surEntree(d.etat, ch, { pointeIn: false }, t0 + 10 * 60_000).programmer.length, 0);
  // Once the series is over (no clock-in after 1 h), a later visit starts a new one.
  assert.equal(r.surEntree(d.etat, ch, { pointeIn: false }, t0 + r.DUREE_SERIE_MS + 1).programmer.length, 5);
  // Leaving without clocking in cancels the reminders.
  const s = r.surSortie(d.etat, ch, { pointeIn: false }, t0 + 5 * 60_000);
  assert.deepEqual(s.annuler, r.idsSerie('IN', 'c1'));
  assert.equal(s.programmer.length, 0);
  assert.equal(s.etat.series.length, 0);
});

test('rappels : sortie alors qu’IN, après 3 min, annulée au retour ou au pointage', async () => {
  const r = await import('../src/logic/rappels.ts');
  const ch = { id: 'c1', nom: 'Atrium' };
  const pointe = { pointeIn: true as const, chantierId: 'c1', chantierNom: 'Atrium', depuis: '2026-12-12T07:00:00Z' };
  const t0 = 2_000_000;
  const s = r.surSortie(r.ETAT_VIDE, ch, pointe, t0);
  assert.deepEqual(s.programmer.map((n) => (n.quand - t0) / 60_000), [3, 18, 33, 48, 63]);
  assert.ok(s.programmer.every((n) => n.sens === 'OUT'));
  // Back on site: reminders cancelled.
  const retour = r.surEntree(s.etat, ch, pointe, t0 + 2 * 60_000);
  assert.deepEqual(retour.annuler, r.idsSerie('OUT', 'c1'));
  assert.equal(retour.programmer.length, 0);
  // Clocked out: everything cancelled.
  assert.deepEqual(r.apresPointage(s.etat, t0 + 60_000).annuler, r.idsSerie('OUT', 'c1'));
  // IN on another site: leaving this one is not a forgotten OUT.
  assert.equal(r.surSortie(r.ETAT_VIDE, { id: 'c2', nom: 'B' }, pointe, t0).programmer.length, 0);
  // Already IN: entering a site asks nothing.
  assert.equal(r.surEntree(r.ETAT_VIDE, { id: 'c2', nom: 'B' }, pointe, t0).programmer.length, 0);
});

test('rappels : 17:30 si IN, zones surveillées', async () => {
  const r = await import('../src/logic/rappels.ts');
  const pointe = { pointeIn: true as const, chantierId: 'c1', chantierNom: 'A', depuis: '' };
  const matin = new Date(2026, 11, 12, 8, 0);
  assert.equal(r.rappelSoir(pointe, '17:30', matin), new Date(2026, 11, 12, 17, 30).getTime());
  assert.equal(r.rappelSoir(pointe, '17:30', new Date(2026, 11, 12, 18, 0)), null);
  assert.equal(r.rappelSoir({ pointeIn: false }, '17:30', matin), null);
  const site = (i: number) => ({ id: `c${i}`, nom: `C${i}`, adresse: null, lat: 50 + i / 100, lng: 4, rayon: 50 });
  const peu = r.zonesASurveiller([site(1), site(2)], null);
  assert.equal(peu.length, 2);
  assert.equal(peu[0]!.radius, r.RAYON_ZONE_MIN_METRES);
  const beaucoup = r.zonesASurveiller(Array.from({ length: 30 }, (_, i) => site(i)), { latitude: 50.2, longitude: 4 });
  assert.equal(beaucoup.length, r.ZONES_MAX + 1);
  assert.equal(beaucoup[0]!.identifier, 'c20');
  assert.equal(beaucoup.at(-1)!.identifier, r.ID_RECALCUL);
});
