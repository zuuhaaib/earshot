/** Roughly which language a note is in, so the first screen can show posts its reader understands. */
import { Platform, Settings } from 'react-native';

// The little words each language can't do without, plus a few people post with. Typed without accents too, as people do.
// shortcut: a guess from common words, good enough for picking posts to show; not for hiding or judging what anyone wrote
const words = (list: string) => new Set(list.split(' '));
const COMMON: Record<string, Set<string>> = {
  en: words(
    'the and this that you your my i i’m im it it’s its of to with for is was are be been have has had not just so but on in at all from what when who why how me we they he she his her a an one no by or if about like love song songs music album best good listening listen never always every still tonight today can’t don’t do does up out get got go more than then here there will would now playing banger obsessed favorite favourite',
  ),
  es: words(
    'el la los las un una unos unas y de del al que qué es son está esta este esto estoy en con por para pero no sí se me te mi mis tu tus su lo le nos muy más mas como cómo cuando donde todo toda todos todas siempre nunca también tambien yo canción cancion canciones música musica escuchar escuchando temazo rola hoy noche vida amor mejor bueno buena hay soy eres fue gracias qué pa porque',
  ),
  pt: words(
    'o a os as um uma uns umas e de do da dos das ao que é são está esta esse essa isso isto estou tô to em no na nos nas com por para pra pro mas não nao sim se me te meu minha meus minhas seu sua você voce vocês eu ele ela muito mais como quando onde tudo todo toda todos sempre nunca também tambem música musica músicas ouvir ouvindo escutar hoje noite vida amor melhor bom boa demais foi tem saudade obrigado obrigada gente nossa aqui',
  ),
  fr: words(
    'le la les un une des du de et est sont ce cette ces c’est j’ai je tu il elle on nous vous ils mon ma mes ton ta son sa ses que qui quoi dans en avec pour par pas ne sur au aux mais plus très tres trop tout tous toute quand comme jamais toujours aussi chanson musique écoute ecoute soir nuit vie amour meilleur bon bonne suis été ça ca',
  ),
  it: words(
    'il lo la i gli le un uno una e di del della dei delle da dal al alla in nel nella con per su che è sono sei ho hai ha questa questo queste questi quella non mi ti si ci ma più piu come quando dove tutto tutta tutti sempre mai anche io tu lui lei noi mio mia miei tuo tua canzone canzoni musica ascoltare ascolto ascoltando stasera notte oggi vita amore bella bello bellissima bellissimo migliore perché perche troppo molto brano pezzo disco grazie ogni volta',
  ),
  de: words(
    'der die das den dem ein eine einen einem und ist sind war ich du er sie es wir ihr mein meine dein nicht kein keine mit für fur von zu zum zur im in am auf an aus bei auch aber nur noch schon so wie was wenn immer nie heute nacht leben liebe lied musik hören gut beste bester mich mir dich dir hat habe',
  ),
  nl: words(
    'de het een en is zijn was ik je jij hij ze wij mijn jouw niet geen met voor van naar op in aan uit bij ook maar nog wel zo als wat wanneer altijd nooit vandaag nacht leven liefde liedje nummer muziek luisteren goed beste mooi dit dat deze heb heeft',
  ),
  sv: words(
    'och att det är som en ett jag du han hon vi min mitt mina din inte ingen med för på av till från i om men bara så när alltid aldrig idag natt liv kärlek låt låten musik lyssna bra bästa den här har var mig dig',
  ),
  // Danish and Norwegian, near enough the same on paper
  da: words(
    'og at det er som en et jeg du han hun vi min mitt mit mine din ikke ingen med for på av af til fra i om men bare så når alltid altid aldri aldrig idag natt nat liv kjærlighet kærlighed sang sangen låt musikk musik lytte høre bra god beste bedste den her har var meg mig deg dig',
  ),
  fi: words(
    'ja on ei se että tämä tää minä mä sinä sä hän me he mun sun minun joka kun niin kuin mutta vain myös aina koskaan tänään yö elämä rakkaus biisi kappale musiikki kuunnella hyvä paras oli olen ole nyt mitä',
  ),
  cs: words(
    'je to se si že a na v s z k ale tak už když jsem jsi jsou jako co kdo která který které tahle tenhle tato tuhle ta ten tu mě mi mně moje můj moji není jen taky také pro při od po by bych nikdy vždy vždycky pořád dnes večer noc život láska písnička písničku píseň skladba hudba poslouchat poslouchám nejlepší dobrá dobrý krásná krásný moc nemůžu přestat album roku',
  ),
  ro: words(
    'și si de la în din pe cu un o este e sunt nu mă ma îmi imi mi te ce că ca să sa mai foarte asta această aceasta acest cea cel cele care când cand cum pentru dar tot toate mereu niciodată azi seara noapte viața viata iubire dragoste piesa piesă melodia melodie muzica muzică ascult ascultat bună buna bun frumoasă frumoasa pot opresc',
  ),
  pl: words(
    'i w na z do to jest nie się sie że ze co jak ale tak tylko już juz ten ta te mój moja moje twój ja ty on ona my dla od po za przez zawsze nigdy dziś dzis noc życie zycie miłość milosc piosenka muzyka słuchać slucham dobra dobry najlepsza najlepszy bardzo mi mnie',
  ),
};
/** Letters that all but give it away. */
const TELLS: [string, RegExp][] = [
  ['es', /[ñ¿¡]/],
  ['pt', /[ãõ]/],
  ['de', /ß/],
  ['pl', /[ąęłśżźń]/],
  ['cs', /[ěřů]/],
  ['ro', /[ășțşţ]/],
];

/** Undefined when there's nothing to go on: emojis, a song's name, a couple of words, or an even split. */
export function languageOf(note: string): string | undefined {
  const text = note.toLowerCase().replace(/'/g, '’');
  const latin = text.match(/[a-z\u00c0-\u024f]/g)?.length ?? 0;
  const other = text.match(/[\u0370-\u1fff\u3040-\ud7ff]/g)?.length ?? 0; // Greek, Cyrillic, Arabic, Hindi, Japanese…
  if (other > latin) return 'other';
  const said = text.match(/[a-z\u00c0-\u024f]+(?:’[a-z\u00c0-\u024f]+)*/g) ?? [];
  const scores = Object.entries(COMMON)
    .map(([lang, common]) => ({ lang, score: said.filter((w) => common.has(w)).length + (TELLS.some(([l, tell]) => l === lang && tell.test(text)) ? 1 : 0) }))
    .sort((a, b) => b.score - a.score);
  return scores[0].score > scores[1].score ? scores[0].lang : undefined;
}

/** The phone's own language, or English if it's one this can't tell apart. */
export function phoneLanguage(): string {
  // Intl gives the app's language, which is English whatever the phone's is; iOS keeps the phone's own list here
  let list: unknown = null;
  try {
    if (Platform.OS === 'ios') list = Settings.get('AppleLanguages');
  } catch {} // the first screen matters more than the guess
  const first: unknown = Array.isArray(list) ? list[0] : null;
  const code = (typeof first === 'string' ? first : Intl.DateTimeFormat().resolvedOptions().locale).split(/[-_]/)[0].toLowerCase();
  const lang = code === 'nb' || code === 'nn' || code === 'no' ? 'da' : code;
  return lang in COMMON ? lang : 'en';
}

/** The first `count` somebody with this phone can read, in the order they came. Phones not in English get English ones too if there aren't enough. */
export function readable<T extends { note: string }>(posts: T[], count: number, mine = phoneLanguage()): T[] {
  const langs = new Map(posts.map((p) => [p, languageOf(p.note)]));
  const own = posts.filter((p) => [undefined, mine].includes(langs.get(p)));
  const picked = new Set([...own, ...posts.filter((p) => langs.get(p) === 'en')].slice(0, count));
  return posts.filter((p) => picked.has(p));
}

const FEW = 20;
let fewIsEnough = true; // until it isn't, so a phone that needs the whole board doesn't ask twice every time

/** The newest few posts, or the whole board when those haven't got three in this phone's language (and one after, to carry on from). */
export async function enoughToRead<T extends { posts: { note: string; mine: boolean }[] }>(get: (newest?: number) => Promise<T>): Promise<T> {
  if (fewIsEnough) {
    const few = await get(FEW);
    const mine = phoneLanguage();
    const own = few.posts.slice(0, -1).filter((p) => !p.mine && [undefined, mine].includes(languageOf(p.note)));
    if (few.posts.length < FEW || own.length >= 3) return few;
    fewIsEnough = false;
  }
  return get();
}
