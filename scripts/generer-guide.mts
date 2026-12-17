/**
 * Guide ouvrier d'une page par langue (SPEC §17, lot 8) → apps/admin/public/guide.html
 * Les libellés des boutons viennent des textes de l'app (packages/shared/src/i18n/mobile),
 * pour que le guide reste identique à l'écran. Phrases du guide : à relire (A_RELIRE.md).
 *   node_modules/.bin/tsx scripts/generer-guide.mts
 */
import { writeFileSync } from 'node:fs';

type Phrases = { titre: string; etapes: [string, string, string, string, string]; notes: [string, string, string] };

const GUIDE: Record<string, Phrases> = {
  fr: {
    titre: 'Comment pointer',
    etapes: [
      'Installe l’app « Pointage chantier » avec le lien reçu, puis ouvre le lien d’activation ou choisis « {scan} ».',
      'Choisis ta langue et un code PIN à 4 chiffres. Autorise la position et les notifications.',
      'En arrivant sur le chantier : ouvre l’app et appuie sur {in}.',
      'En partant du chantier : appuie sur {out}.',
      'Pas de réseau ? Pointe quand même. L’envoi se fait tout seul quand le réseau revient.',
    ],
    notes: [
      'Pointe toujours toi-même, avec ton téléphone. Pointer pour un collègue est interdit.',
      'Ta position est lue seulement quand tu pointes. Personne ne te suit.',
      'Un problème ? {reglages} › {contact}.',
    ],
  },
  nl: {
    titre: 'Zo registreer je',
    etapes: [
      'Installeer de app « Pointage chantier » via de link die je kreeg. Open daarna de activeringslink of kies « {scan} ».',
      'Kies je taal en een pincode van 4 cijfers. Sta locatie en meldingen toe.',
      'Bij aankomst op de werf: open de app en druk op {in}.',
      'Bij vertrek van de werf: druk op {out}.',
      'Geen netwerk? Registreer toch. Het wordt vanzelf verstuurd zodra er weer netwerk is.',
    ],
    notes: [
      'Registreer altijd zelf, met je eigen telefoon. Registreren voor een collega is verboden.',
      'Je locatie wordt alleen gelezen wanneer je registreert. Niemand volgt je.',
      'Een probleem? {reglages} › {contact}.',
    ],
  },
  en: {
    titre: 'How to clock in',
    etapes: [
      'Install the “Pointage chantier” app from the link you received, then open the activation link or choose “{scan}”.',
      'Choose your language and a 4-digit PIN. Allow location and notifications.',
      'When you arrive on site: open the app and tap {in}.',
      'When you leave the site: tap {out}.',
      'No network? Clock in anyway. It is sent automatically when the network comes back.',
    ],
    notes: [
      'Always clock in yourself, on your own phone. Clocking in for a colleague is forbidden.',
      'Your location is read only when you clock in or out. Nobody tracks you.',
      'A problem? {reglages} › {contact}.',
    ],
  },
  es: {
    titre: 'Cómo fichar',
    etapes: [
      'Instala la app «Pointage chantier» con el enlace que recibiste y abre el enlace de activación o elige «{scan}».',
      'Elige tu idioma y un PIN de 4 cifras. Permite la ubicación y las notificaciones.',
      'Al llegar a la obra: abre la app y pulsa {in}.',
      'Al salir de la obra: pulsa {out}.',
      '¿Sin cobertura? Ficha igualmente. Se envía solo cuando vuelve la red.',
    ],
    notes: [
      'Ficha siempre tú mismo, con tu teléfono. Está prohibido fichar por un compañero.',
      'Tu ubicación solo se lee cuando fichas. Nadie te sigue.',
      '¿Un problema? {reglages} › {contact}.',
    ],
  },
  it: {
    titre: 'Come timbrare',
    etapes: [
      'Installa l’app «Pointage chantier» dal link ricevuto, poi apri il link di attivazione o scegli «{scan}».',
      'Scegli la lingua e un PIN di 4 cifre. Consenti la posizione e le notifiche.',
      'Quando arrivi in cantiere: apri l’app e premi {in}.',
      'Quando lasci il cantiere: premi {out}.',
      'Niente rete? Timbra lo stesso. L’invio avviene da solo quando torna la rete.',
    ],
    notes: [
      'Timbra sempre tu, con il tuo telefono. È vietato timbrare per un collega.',
      'La tua posizione viene letta solo quando timbri. Nessuno ti segue.',
      'Un problema? {reglages} › {contact}.',
    ],
  },
  pl: {
    titre: 'Jak się odbijać',
    etapes: [
      'Zainstaluj aplikację „Pointage chantier” z otrzymanego linku, potem otwórz link aktywacyjny lub wybierz „{scan}”.',
      'Wybierz język i 4-cyfrowy PIN. Zezwól na lokalizację i powiadomienia.',
      'Po przyjściu na budowę: otwórz aplikację i naciśnij {in}.',
      'Wychodząc z budowy: naciśnij {out}.',
      'Brak sieci? Odbij się mimo to. Dane wyślą się same, gdy sieć wróci.',
    ],
    notes: [
      'Zawsze odbijaj się sam, na swoim telefonie. Odbijanie za kolegę jest zabronione.',
      'Lokalizacja jest odczytywana tylko przy odbiciu. Nikt cię nie śledzi.',
      'Problem? {reglages} › {contact}.',
    ],
  },
  pt: {
    titre: 'Como registar o ponto',
    etapes: [
      'Instala a app «Pointage chantier» com o link recebido e depois abre o link de ativação ou escolhe «{scan}».',
      'Escolhe a tua língua e um PIN de 4 algarismos. Permite a localização e as notificações.',
      'Ao chegar à obra: abre a app e carrega em {in}.',
      'Ao sair da obra: carrega em {out}.',
      'Sem rede? Regista na mesma. O envio faz-se sozinho quando a rede voltar.',
    ],
    notes: [
      'Regista sempre tu mesmo, no teu telemóvel. É proibido registar por um colega.',
      'A tua localização só é lida quando registas. Ninguém te segue.',
      'Um problema? {reglages} › {contact}.',
    ],
  },
  ro: {
    titre: 'Cum te pontezi',
    etapes: [
      'Instalează aplicația „Pointage chantier” din linkul primit, apoi deschide linkul de activare sau alege „{scan}”.',
      'Alege limba și un PIN de 4 cifre. Permite locația și notificările.',
      'Când ajungi pe șantier: deschide aplicația și apasă {in}.',
      'Când pleci de pe șantier: apasă {out}.',
      'Nu ai semnal? Pontează-te oricum. Trimiterea se face singură când revine semnalul.',
    ],
    notes: [
      'Pontează-te mereu tu, de pe telefonul tău. Este interzis să pontezi pentru un coleg.',
      'Locația ta este citită doar când te pontezi. Nimeni nu te urmărește.',
      'O problemă? {reglages} › {contact}.',
    ],
  },
  tr: {
    titre: 'Giriş-çıkış nasıl yapılır',
    etapes: [
      'Aldığın bağlantıdan «Pointage chantier» uygulamasını yükle, sonra etkinleştirme bağlantısını aç veya «{scan}» seçeneğini seç.',
      'Dilini ve 4 haneli bir PIN seç. Konum ve bildirimlere izin ver.',
      'Şantiyeye vardığında: uygulamayı aç ve {in} düğmesine bas.',
      'Şantiyeden ayrılırken: {out} düğmesine bas.',
      'Şebeke yok mu? Yine de kayıt yap. Şebeke gelince kendiliğinden gönderilir.',
    ],
    notes: [
      'Kaydı her zaman kendin, kendi telefonunla yap. Bir iş arkadaşın için kayıt yapmak yasaktır.',
      'Konumun yalnızca kayıt yaptığında okunur. Kimse seni takip etmez.',
      'Sorun mu var? {reglages} › {contact}.',
    ],
  },
  bg: {
    titre: 'Как да се отчиташ',
    etapes: [
      'Инсталирай приложението „Pointage chantier“ от получения линк, после отвори линка за активиране или избери „{scan}“.',
      'Избери език и ПИН от 4 цифри. Разреши местоположението и известията.',
      'Когато пристигнеш на обекта: отвори приложението и натисни {in}.',
      'Когато си тръгваш от обекта: натисни {out}.',
      'Няма мрежа? Отчети се въпреки това. Изпращането става само, когато мрежата се върне.',
    ],
    notes: [
      'Винаги се отчитай сам, от своя телефон. Забранено е да се отчиташ вместо колега.',
      'Местоположението ти се чете само когато се отчиташ. Никой не те следи.',
      'Проблем? {reglages} › {contact}.',
    ],
  },
};

// Simple line icons (no emojis), one per step.
const ICONES = [
  '<rect x="16" y="6" width="32" height="52" rx="6"/><rect x="23" y="17" width="8" height="8"/><rect x="33" y="17" width="8" height="8"/><rect x="23" y="27" width="8" height="8"/><path d="M33 31h8M37 27v8"/><path d="M28 49h8"/>',
  '<path d="M32 58s16-15 16-28a16 16 0 0 0-32 0c0 13 16 28 16 28z"/><circle cx="32" cy="30" r="6"/>',
  '<rect x="8" y="20" width="48" height="24" rx="12" class="plein-ok"/><text x="32" y="37" text-anchor="middle" class="txt">IN</text>',
  '<rect x="8" y="20" width="48" height="24" rx="12" class="plein-out"/><text x="32" y="37" text-anchor="middle" class="txt">OUT</text>',
  '<path d="M18 44h28a10 10 0 0 0 0-20 14 14 0 0 0-27-3A11 11 0 0 0 18 44z"/><path d="M10 54 54 10"/>',
];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function main() {
  const sections: string[] = [];
  const nav: string[] = [];
  for (const [l, g] of Object.entries(GUIDE)) {
    const m = (await import(`${process.cwd()}/packages/shared/src/i18n/mobile/${l}.ts`)) as Record<string, any>;
    const t = m[l];
    const vals: Record<string, string> = {
      scan: t.activation.scanTitre,
      in: t.accueil.pointerIn,
      out: t.accueil.pointerOut,
      reglages: t.onglets.reglages,
      contact: t.reglages.contact,
    };
    const remplir = (s: string) =>
      esc(s).replace(/\{(\w+)\}/g, (_, k: string) => {
        if (!vals[k]) throw new Error(`${l}: {${k}} inconnu`);
        return `<b>${esc(vals[k])}</b>`;
      });
    nav.push(`<a href="#${l}" lang="${l}">${esc(t.langue.nom)}</a>`);
    sections.push(`<section id="${l}" lang="${l}">
  <header><svg viewBox="0 0 64 64" class="logo"><circle cx="32" cy="32" r="26"/><path d="M32 18v14l9 6"/></svg><div><h1>${esc(g.titre)}</h1><p>Pointage chantier · ${esc(t.langue.nom)}</p></div></header>
  <ol>${g.etapes
    .map((e, i) => `\n    <li><svg viewBox="0 0 64 64" aria-hidden="true">${ICONES[i]}</svg><span class="num">${i + 1}</span><p>${remplir(e)}</p></li>`)
    .join('')}
  </ol>
  <ul class="notes">${g.notes.map((n) => `\n    <li>${remplir(n)}</li>`).join('')}
  </ul>
</section>`);
  }
  const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pointage chantier : guide</title>
<!-- Généré par scripts/generer-guide.mts : ne pas modifier à la main. -->
<style>
  :root { --accent: #1F6BFF; --marine: #05122B; --ok: #10b981; --doux: #475569; --bord: #e2e8f0; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 17px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; color: var(--marine); background: #f5f7fb; }
  nav { position: sticky; top: 0; display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 16px; background: #fff; border-bottom: 1px solid var(--bord); z-index: 1; }
  nav a { padding: 4px 12px; border-radius: 999px; border: 1px solid var(--bord); color: var(--marine); text-decoration: none; font-size: 14px; font-weight: 600; }
  nav a:hover { border-color: var(--accent); color: var(--accent); }
  nav button { margin-left: auto; padding: 4px 14px; border-radius: 999px; border: 0; background: var(--accent); color: #fff; font-weight: 600; cursor: pointer; }
  section { scroll-margin-top: 64px; max-width: 760px; margin: 24px auto; padding: 28px 32px; background: #fff; border: 1px solid var(--bord); border-radius: 22px; }
  header { display: flex; align-items: center; gap: 14px; margin-bottom: 18px; }
  header h1 { margin: 0; font-size: 28px; }
  header p { margin: 0; color: var(--doux); font-size: 14px; }
  svg { fill: none; stroke: var(--accent); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
  .logo { width: 48px; height: 48px; flex: none; }
  ol { list-style: none; margin: 0; padding: 0; }
  ol li { position: relative; display: flex; align-items: center; gap: 16px; padding: 12px 0; border-top: 1px solid var(--bord); }
  ol li svg { width: 64px; height: 64px; flex: none; }
  ol li p { margin: 0; }
  .num { position: absolute; left: -6px; top: 8px; width: 22px; height: 22px; border-radius: 50%; background: var(--marine); color: #fff; font-size: 13px; font-weight: 700; display: grid; place-items: center; }
  .plein-ok { fill: var(--ok); stroke: var(--ok); }
  .plein-out { fill: var(--marine); stroke: var(--marine); }
  .txt { fill: #fff; stroke: none; font: 700 14px sans-serif; }
  b { white-space: nowrap; color: var(--accent); }
  .notes { margin: 14px 0 0; padding: 14px 18px 14px 34px; background: #eef4ff; border-radius: 14px; }
  .notes li { margin: 4px 0; }
  @media print {
    body { background: #fff; font-size: 15px; }
    nav { display: none; }
    section { margin: 0; border: 0; border-radius: 0; padding: 0; page-break-after: always; break-after: page; }
    section:last-child { page-break-after: auto; break-after: auto; }
    @page { size: A4; margin: 16mm; }
  }
</style>
</head>
<body>
<nav>${nav.join('')}<button type="button" id="imprimer">Imprimer</button></nav>
${sections.join('\n')}
<script src="guide.js"></script>
</body>
</html>
`;
  writeFileSync('apps/admin/public/guide.html', html);
  // CSP of the back-office forbids inline scripts: tiny external file.
  writeFileSync('apps/admin/public/guide.js', "document.getElementById('imprimer').addEventListener('click', function () { window.print(); });\n");
  console.log('apps/admin/public/guide.html :', Object.keys(GUIDE).length, 'langues');
}

main();
