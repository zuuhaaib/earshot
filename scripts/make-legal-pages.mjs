// Writes the privacy and help pages as plain web pages, for hosting somewhere
// public: the app stores ask for a privacy link and a support link that open in
// a browser. The words come from the same files the app shows (src/legal).
//
//   npm run legal            -> docs/ (GitHub Pages serves that folder at earshot.lol)
//
// The support address is read from EXPO_PUBLIC_SUPPORT_EMAIL in .env.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));

const dotenv = existsSync(join(root, '.env')) ? readFileSync(join(root, '.env'), 'utf8').split('\n') : [];
const env = (name) => {
  if (process.env[name]) return process.env[name];
  const line = dotenv.find((l) => l.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).trim() : '';
};
const email = env('EXPO_PUBLIC_SUPPORT_EMAIL');
if (!email) console.warn('No EXPO_PUBLIC_SUPPORT_EMAIL set: the pages will say so where the address belongs.');

const APP_STORE = 'https://apps.apple.com/app/id6838103408'; // no country: Apple sends each visitor to their own store
/** The App Store button, in the same poster style as the app's buttons. */
const download = () => `<p><a href="${APP_STORE}" style="display:inline-block;margin-top:14px;font:700 17px/1 'Courier New',monospace;letter-spacing:0.04em;color:#FFFDF7;background:#F0502F;border:2px solid #1F2A6B;box-shadow:4px 4px 0 #1F2A6B;padding:14px 20px;text-decoration:none">Get it on the App Store</a></p>
<p class="meta">For iPhone, in 27 countries so far. Got an Android? <a href="/android">Help test it</a>.</p>`;

/** What Google and link previews show for the home page, and the "Open in earshot" banner in Safari on iPhone. */
const ABOUT = 'earshot is a social music app. Open it anywhere and see what the people nearby are playing, then say hello by sending them a song.';
const canonical = (path) => `<link rel="canonical" href="https://earshot.lol/${path}">`;
const ICONS = `<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/icon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">`;
// Tells Google the site is called earshot (not the domain) and that it's an iPhone app.
const SITE_NAME = `<script type="application/ld+json">
${JSON.stringify([
  { '@context': 'https://schema.org', '@type': 'WebSite', name: 'earshot', alternateName: ['earshot app', 'within earshot', 'earshot.lol'], url: 'https://earshot.lol/' },
  { '@context': 'https://schema.org', '@type': 'MobileApplication', name: 'earshot', operatingSystem: 'iOS', applicationCategory: 'MusicApplication', url: 'https://earshot.lol/', downloadUrl: APP_STORE, description: ABOUT, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } },
])}
</script>`;
const SEARCH_TAGS = `<meta name="description" content="${ABOUT}">
${canonical('')}
${SITE_NAME}
<meta property="og:type" content="website">
<meta property="og:url" content="https://earshot.lol/">
<meta property="og:title" content="earshot: Find out what everyone around you has on.">
<meta property="og:description" content="${ABOUT}">
<meta property="og:image" content="https://earshot.lol/demo.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="apple-itunes-app" content="app-id=6838103408">`;

/** The demo video (docs/demo.mp4, poster docs/demo.jpg): plays muted on a loop, sound on via its controls. */
const demo = () => `<video src="demo.mp4" poster="demo.jpg" autoplay muted loop playsinline controls preload="metadata"
  aria-label="A short video of someone using earshot" style="display:block;width:100%;max-width:300px;aspect-ratio:780/1688;margin:26px auto 6px;background:#F9F3E5;border:2px solid #1F2A6B;border-radius:22px;box-shadow:6px 6px 0 #1F2A6B"></video>`;

// Website only: Apple doesn't let the app point people to outside payments in most countries.
const KOFI = 'https://ko-fi.com/zuuhaib';
const support = () => `<h2>Keep it running</h2>
<p>Fund the financially questionable decision that is earshot, on <a href="${KOFI}">Ko-fi</a>. It doesn’t unlock anything in the app. It just makes the decision look slightly less questionable.</p>`;

const MIN_AGE = 18; // keep in step with MIN_AGE in src/legal/config.ts
const esc = (s) => s.split('&').join('&amp;').split('<').join('&lt;').split('>').join('&gt;');
const fill = (s) => esc(s).split('{android}').join('<a href="/android">sign up here</a>').split('{age}').join(String(MIN_AGE)).split('{email}').join(email ? `<a href="mailto:${esc(email)}">${esc(email)}</a>` : 'the support address (not set up yet)');

/** Signing up to test the Android app: a taped index card that calls join_testers (supabase/schema.sql). */
const COUNTRIES = {
  AU: 'Australia', AT: 'Austria', BR: 'Brazil', CA: 'Canada', CL: 'Chile', CO: 'Colombia', DK: 'Denmark', FI: 'Finland', FR: 'France', DE: 'Germany',
  IN: 'India', IE: 'Ireland', IT: 'Italy', MY: 'Malaysia', MX: 'Mexico', NL: 'Netherlands', NZ: 'New Zealand', NO: 'Norway', PK: 'Pakistan',
  PH: 'Philippines', PL: 'Poland', PT: 'Portugal', SG: 'Singapore', ES: 'Spain', SE: 'Sweden', AE: 'United Arab Emirates', GB: 'United Kingdom', US: 'United States',
}; // where the Android test runs (keep in step with Play Console): the App Store countries, plus Chile
// The form talks to the same Supabase project as the app, with the publishable key the app already ships.
const supabaseUrl = env('EXPO_PUBLIC_SUPABASE_URL').replace(/\/+$/, ''), supabaseKey = env('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
if (!supabaseUrl || !supabaseKey) throw new Error('No Supabase URL and publishable key in .env: the Android tester form would go out broken.');
const testerForm = () => `<style>
  .card { position: relative; background: #F9F3E5; border: 2px solid #1F2A6B; box-shadow: 6px 6px 0 #1F2A6B; padding: 26px 22px 20px; margin: 34px 4px 10px; transform: rotate(-0.6deg); }
  .tape { position: absolute; top: -13px; left: 38px; width: 110px; height: 26px; background: rgba(255, 210, 63, 0.75); transform: rotate(-4deg); }
  .card h2 { margin-top: 0; }
  .card label { display: block; font: 700 15px/1.3 'Courier New', monospace; margin: 18px 0 6px; }
  .card label.tick { display: flex; align-items: flex-start; gap: 10px; font: 17px/1.4 Georgia, serif; }
  .card input:not([type=checkbox]), .card select { box-sizing: border-box; width: 100%; font: 17px Georgia, serif; color: #1F2A6B; background: #FFFDF7; border: 2px solid #1F2A6B; border-radius: 0; padding: 10px 12px; }
  .card input[type=checkbox] { accent-color: #F0502F; width: 20px; height: 20px; margin: 2px 0 0; flex: none; }
  .card .hint { font-size: 15px; margin: 6px 0 0; }
  .card button { margin-top: 20px; font: 700 17px/1 'Courier New', monospace; letter-spacing: 0.04em; color: #FFFDF7; background: #F0502F; border: 2px solid #1F2A6B; box-shadow: 4px 4px 0 #1F2A6B; padding: 14px 20px; cursor: pointer; }
  .card button:disabled { opacity: 0.6; cursor: wait; }
  .card :focus-visible { outline: 3px solid #FFD23F; outline-offset: 2px; }
  .hp { position: absolute; left: -9999px; }
</style>
<section class="card" aria-labelledby="t-title">
<span class="tape" aria-hidden="true"></span>
<h2 id="t-title">Sign up to test</h2>
<form id="t" novalidate>
<label for="t-email">Your Google account email</label>
<input id="t-email" type="email" name="email" required maxlength="254" autocomplete="email" inputmode="email" aria-describedby="t-hint">
<p class="hint" id="t-hint">The one your phone uses for the Play Store. The test won’t open with a different one.</p>
<label for="t-phone">Your phone</label>
<input id="t-phone" type="text" name="phone" required maxlength="60" placeholder="Galaxy A54 (for example)">
<label for="t-country">Your country</label>
<select id="t-country" name="country" required autocomplete="country"><option value="">Pick one</option>${Object.entries(COUNTRIES).map(([c, n]) => `<option value="${c}">${n}</option>`).join('')}</select>
<label class="tick"><input type="checkbox" name="ok" required> <span>I’m ${MIN_AGE} or older, and I can stay in the test for 14 days.</span></label>
<input class="hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
<button type="submit">Count me in</button>
<p id="t-msg" class="hint" role="status" aria-live="polite"></p>
</form>
</section>
<script>
(() => {
  const URL = ${JSON.stringify(supabaseUrl)}, KEY = ${JSON.stringify(supabaseKey)};
  const SAY = {
    'bad-email': 'That email doesn’t look right. Check it and try again.',
    'bad-phone': 'Tell us which phone you have.',
    'bad-country': 'Pick your country.',
    'busy': 'Lots of people at once. Try again in a minute.',
    'testers-full': 'The list is full for now. Thank you, though.',
  };
  const form = document.getElementById('t'), msg = document.getElementById('t-msg'), button = form.querySelector('button');
  const done = () => { form.innerHTML = '<p role="status" tabindex="-1"><strong>You’re on the list.</strong> We’ll email you a link when the test opens.</p>'; form.firstChild.focus(); };
  const fix = (field, words) => { msg.textContent = words; field.focus(); };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { email, phone, country, ok, website } = form.elements;
    if (website.value) return done(); // only a bot fills the hidden field
    if (!/^[^@\\s,;]+@[^@\\s,;]+\\.[^@\\s,;]+$/.test(email.value.trim())) return fix(email, SAY['bad-email']);
    if (phone.value.trim().length < 2) return fix(phone, SAY['bad-phone']);
    if (!country.value) return fix(country, SAY['bad-country']);
    if (!ok.checked) return fix(ok, 'Tick the box if that’s you.');
    button.disabled = true; msg.textContent = 'Adding you…';
    try {
      const res = await fetch(URL + '/rest/v1/rpc/join_testers', {
        method: 'POST',
        headers: { apikey: KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_email: email.value.trim(), p_phone: phone.value.trim(), p_country: country.value }),
      });
      if (res.ok) return done();
      const why = (await res.json().catch(() => ({}))).message;
      msg.textContent = SAY[why] || 'Something went wrong. Try again in a minute.';
    } catch {
      msg.textContent = 'Couldn’t reach earshot. Check your connection and try again.';
    }
    button.disabled = false;
  });
})();
</script>`;

function page(doc, links, extra = '', head = '') {
  const sections = doc.sections
    .map((s) => `<h2>${esc(s.heading)}</h2>\n${s.points.map((p) => `<p>${fill(p)}</p>`).join('\n')}`)
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>earshot: ${esc(doc.title)}</title>
${ICONS}
${head ? `${head}
` : ''}<style>
  body { margin: 0; background: #EFE6D2; color: #1F2A6B; font: 17px/1.55 Georgia, 'Times New Roman', serif; }
  main { max-width: 620px; margin: 0 auto; padding: 32px 20px 64px; }
  .mark { font: 900 15px/1 'Courier New', monospace; letter-spacing: 0.08em; text-transform: uppercase; }
  h1 { font-size: 44px; line-height: 1.05; margin: 14px 0 4px; }
  h2 { font-size: 22px; margin: 36px 0 8px; display: inline-block; background: linear-gradient(transparent 55%, #FFD23F 55%); }
  p { margin: 10px 0; }
  .meta { font: 13px/1.4 'Courier New', monospace; opacity: 0.7; }
  a { color: #1F2A6B; text-decoration-color: #F0502F; text-decoration-thickness: 2px; }
</style>
</head>
<body>
<main>
<div class="mark">earshot</div>
<h1>${esc(doc.title)}</h1>
${doc.updated ? `<p class="meta">Last updated ${esc(doc.updated)}</p>` : ''}
<p>${fill(doc.intro)}</p>
${extra ? `${extra}\n` : ''}${sections}
<p class="meta" style="margin-top:40px">${links.map((l) => `<a href="${l.href}">${esc(l.label)}</a>`).join(' · ')}</p>
</main>
</body>
</html>
`;
}

const out = join(root, 'docs');
const home = { href: '/', label: 'earshot' };
const PAGES = [
  ['privacy', 'src/legal/privacy.json', 'Privacy'],
  ['terms', 'src/legal/terms.json', 'Terms'],
  ['support', 'src/legal/support.json', 'Help and contact'],
  ['delete-account', 'src/legal/deletion.json', 'Delete your account'],
  ['child-safety', 'src/legal/child-safety.json', 'Child safety'],
];
const all = PAGES.map(([slug, , label]) => ({ href: `/${slug}`, label }));

mkdirSync(out, { recursive: true });
for (const [slug, file] of PAGES) writeFileSync(join(out, `${slug}.html`), page(read(file), [home, ...all.filter((l) => l.href !== `/${slug}`)], '', canonical(slug)));
writeFileSync(
  join(out, 'index.html'),
  page(
    {
      title: 'Find out what everyone around you has on.',
      intro: 'earshot is a social music app. Open it anywhere and see what the people nearby are playing, then say hello by sending them a song. It shows that someone is nearby, never where they are.',
      // Questions people search for, answered plainly; they also give Google more to go on than the one line above.
      sections: [
        { heading: 'Is it free?', points: ['Yes. No ads, no subscription, nothing to unlock.'] },
        {
          heading: 'Can people see where I am?',
          points: [
            'No. Your phone turns its location into a neighbourhood name, and only that name leaves your phone. People see that you’re nearby, never where you are, and there are no maps or distances anywhere.',
            'Switch ON AIR off and you’re gone from everyone’s screen at once.',
          ],
        },
        {
          heading: 'Does it work with Spotify and Apple Music?',
          points: [
            'Link Last.fm and earshot keeps your song up to date by itself. Spotify connects to Last.fm in Last.fm’s settings. Apple Music needs an app that sends your plays to Last.fm.',
            'Or skip all that and set your song by hand.',
          ],
        },
        {
          heading: 'Is it only in Toronto?',
          points: ['No. It’s on iPhone in 27 countries, and your home city can be anywhere in them. It started in Toronto, so that’s where it’s busiest right now.'],
        },
        {
          heading: 'How do I say hi to someone?',
          points: ['Send them a song. If they say yes, a chat opens. If they don’t, nothing happens and nobody is told.'],
        },
        { heading: 'Is there an Android version?', points: ['Soon. We’re looking for people to test it first: {android}.'] },
        { heading: 'Who can use it?', points: ['Anyone {age} or older.'] },
        { heading: 'Something else?', points: ['Write to {email} and a person will reply.'] },
      ],
    },
    all,
    download() + demo() + support(),
    SEARCH_TAGS,
  ),
);
const TEST_ABOUT = 'earshot is coming to Android. Sign up to test it before it’s in the Play Store.';
writeFileSync(
  join(out, 'android.html'),
  page(
    {
      title: 'Got an Android?',
      intro: 'earshot is a social music app: see what people nearby are playing, and say hello by sending them a song. It’s on iPhone, and Android is next. Before Google lets it into the Play Store, real people have to test it for two weeks. Want to be one of them?',
      sections: [
        {
          heading: 'What you’ll do',
          points: [
            'When the test opens, we email you a link. Open it on your Android phone, tap to join, and install earshot from Google Play.',
            'Then use it like you normally would. Put a song on, send one to somebody, decorate your room, post to your city. Open it as often as you can.',
            'Stay in the test for 14 days in a row. If you leave early, you stop counting towards the people Google asks for.',
            'If something breaks or feels off, write to {email}. A screenshot helps a lot.',
            'It’s free, and your account and room stay yours after the test.',
          ],
        },
        {
          heading: 'What we do with your email',
          points: [
            'It goes on the test’s list in Google Play, which is how Google knows to let you in. We use what you write here only for the test, and delete the list when the test is over. To come off it sooner, write to {email}.',
          ],
        },
      ],
    },
    [home, ...all],
    testerForm(),
    `<meta name="description" content="${TEST_ABOUT}">
${canonical('android')}
<meta property="og:title" content="Got an Android? Test earshot.">
<meta property="og:description" content="${TEST_ABOUT}">
<meta property="og:image" content="https://earshot.lol/icon-192.png">`,
  ),
);
writeFileSync(join(out, 'CNAME'), 'earshot.lol'); // tells GitHub Pages which domain these pages belong to

// Room links, earshot.lol/@handle. On an iPhone with earshot, iOS opens the app straight away (it checks the
// apple-app-site-association file below). Everyone else gets 404.html, which GitHub Pages serves for any address
// it doesn't have: for an @handle it offers to open earshot; for anything else it says the page isn't there.
const ROOM_LINK = `<p id="room" hidden><a id="open" href="earshot://">Open it in earshot</a></p>
<script>
  var m = /^\\/@([a-z0-9._]{2,28})\\/?$/i.exec(location.pathname);
  if (m) {
    var h = m[1].toLowerCase();
    document.title = 'earshot: @' + h;
    document.querySelector('h1').textContent = '@' + h + '\\u2019s room';
    document.querySelector('h1').nextElementSibling.textContent = 'This is a room on earshot, a social music app. Open it in the app to see what they play and send them a song.';
    document.getElementById('open').href = 'earshot://@' + h;
    document.getElementById('room').hidden = false;
  }
  var inv = /^\\/invite\\/([A-Za-z0-9-]{4,20})\\/?$/.exec(location.pathname);
  if (inv) {
    var c = inv[1].replace(/-/g, '').toUpperCase();
    document.title = 'earshot: you\\u2019re invited';
    document.querySelector('h1').textContent = 'You\\u2019re invited.';
    document.querySelector('h1').nextElementSibling.textContent = 'A friend sent you an invite to earshot, a social music app. Your code is ' + c + '. Open it in the app, or type it in when you sign up.';
    document.getElementById('open').href = 'earshot://invite/' + c;
    document.getElementById('room').hidden = false;
  }
</script>`;
writeFileSync(
  join(out, '404.html'),
  page(
    {
      title: 'Nothing playing here.',
      intro: 'That page isn’t on earshot.lol.',
      sections: [{ heading: 'No earshot yet?', points: ['It’s on the App Store for iPhone, in 27 countries so far. Android is next: {android}. Questions go to {email}.'] }],
    },
    [home, ...all],
    ROOM_LINK + download(),
  ),
);
mkdirSync(join(out, '.well-known'), { recursive: true });
writeFileSync(
  join(out, '.well-known', 'apple-app-site-association'),
  JSON.stringify({ applinks: { details: [{ appIDs: ['M4ASC3FD97.lol.earshot.app'], components: [{ '/': '/@*', comment: 'room links' }, { '/': '/invite/*', comment: 'invite links' }] }] } }, null, 2),
);
// The same for Android. SHA-256 fingerprints of the keys that sign the app: EAS's (expo.dev, Credentials, Android) for
// test builds, and Google's (Play Console, App signing) for the Play Store. They're public. Installs signed by a key not here open the website instead.
const ANDROID_KEYS = ['00:3E:80:B1:EE:26:6E:C1:5D:79:91:22:B7:46:08:EC:C3:46:FE:7F:D7:14:2F:1C:A4:25:33:9B:83:94:72:47']; // Google's is still to add
writeFileSync(
  join(out, '.well-known', 'assetlinks.json'),
  JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'lol.earshot.app', sha256_cert_fingerprints: ANDROID_KEYS } }], null, 2),
);
writeFileSync(join(out, '.nojekyll'), ''); // without it, GitHub Pages hides folders starting with a dot, like .well-known
console.log('Wrote docs/: index, android, privacy, terms, support, delete-account, child-safety, 404 (room links), .well-known (apple-app-site-association, assetlinks.json), CNAME');
