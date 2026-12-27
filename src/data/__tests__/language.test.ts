import { Settings } from 'react-native';
import { seedPosts } from '@/seed/posts';
import { enoughToRead, languageOf, phoneLanguage, readable } from '../language';

jest.mock('react-native/Libraries/Settings/NativeSettingsManager', () => ({
  __esModule: true,
  default: { getConstants: () => ({ settings: {} }), setValues: () => {}, deleteValues: () => {} },
}));

test('tells the languages of earshot’s countries apart', () => {
  const said: [string, string[]][] = [
    ['pt', ['essa música é boa demais', 'nao consigo parar de ouvir isso', 'melhor álbum do ano sem dúvida', 'que saudade dessa época', 'minha favorita', 'ouvindo no ônibus hoje', 'muito bom', 'essa é pra quem tá com o coração partido', 'eu amo essa banda']],
    ['es', ['qué temazo', 'esta canción me hace llorar', 'no puedo parar de escuchar esto', 'la mejor rola del año', 'para los que extrañan a alguien', 'escuchando esto en el metro', 'muy buena']],
    ['en', ['this song is so good', 'cant stop listening to this', 'my favourite album of the year', 'São Paulo show was the best night of my life', 'los tigres del norte got me through this week and i’m not sorry', 'Beyoncé never misses', 'no one does it like her']],
    ['fr', ['cette chanson est trop bonne', 'j’ai pleuré dans le métro']],
    ['it', ['questa canzone è bellissima', 'la ascolto sempre di notte', 'non riesco a smettere di ascoltare questo pezzo', 'il migliore album dell’anno', 'che bella', 'mi fa piangere ogni volta']],
    ['de', ['das ist mein lied', 'ich kann nicht aufhören']],
    ['nl', ['dit is het mooiste nummer ooit']],
    ['sv', ['den här låten är så bra']],
    ['da', ['den her sang er så god og jeg elsker den']],
    ['fi', ['tämä on niin hyvä biisi']],
    ['pl', ['to jest najlepsza piosenka']],
    ['cs', ['tahle písnička je nejlepší', 'nemůžu to přestat poslouchat', 'moje láska']],
    ['ro', ['piesa asta este foarte bună', 'nu mă pot opri din ascultat', 'ascult asta mereu']],
    ['other', ['この曲が大好き', 'أحب هذه الأغنية', 'यह गाना बहुत अच्छा है']],
  ];
  const wrong = said.flatMap(([lang, notes]) => notes.filter((n) => languageOf(n) !== lang).map((n) => `${n}: ${languageOf(n)}, not ${lang}`));
  expect(wrong).toEqual([]);
  expect(['🔥🔥🔥', '', '10/10', 'Bizarrap'].map(languageOf)).toEqual([undefined, undefined, undefined, undefined]);
});

test('never mistakes an English note for something else', () => {
  expect(seedPosts.length).toBeGreaterThan(10);
  expect(seedPosts.map((p) => p.note).filter((n) => ![undefined, 'en'].includes(languageOf(n)))).toEqual([]);
});

test('picks what the reader understands, newest first', () => {
  const [pt, en, fire, es, en2, en3] = ['essa música é boa demais', 'this song is so good', '🔥', 'qué temazo', 'my favourite album', 'the best one'].map((note) => ({ note }));
  const posts = [pt, en, fire, es, en2, en3];
  expect(readable(posts, 3, 'en')).toEqual([en, fire, en2]);
  expect(readable(posts, 3, 'pt')).toEqual([pt, en, fire]);
  expect(readable([pt, es], 3, 'en')).toEqual([]);
  expect(readable([], 3, 'en')).toEqual([]);
});

test('goes by the phone’s language, not the app’s', () => {
  const list = jest.spyOn(Settings, 'get');
  const on = (langs: unknown) => (list.mockReturnValue(langs), phoneLanguage());
  expect([on(['pt-BR', 'en-BR']), on(['es-419']), on(['nb-NO']), on(['zh-Hans-CN']), on(['en-CA']), on(undefined)]).toEqual(['pt', 'es', 'da', 'en', 'en', 'en']);
  list.mockImplementation(() => {
    throw new Error('not there');
  });
  expect(phoneLanguage()).toBe('en');
});

test('asks for the whole board only when the newest few aren’t enough, and shows the same three either way', async () => {
  const post = (note: string, mine = false) => ({ note, mine });
  const pt = () => post('essa música é boa demais');
  const en = () => post('this song is so good');
  const asked: (number | undefined)[] = [];
  const from = (posts: ReturnType<typeof post>[]) => async (newest?: number) => (asked.push(newest), { posts: posts.slice(0, newest) });
  const shown = async (board: ReturnType<typeof post>[]) => readable((await enoughToRead(from(board))).posts.filter((p) => !p.mine), 3);

  const english = Array.from({ length: 80 }, (_, i) => (i % 5 ? pt() : en()));
  expect(await shown(english)).toEqual([english[0], english[5], english[10]]);
  expect(await shown([en(), pt()])).toHaveLength(1); // that's all there is
  expect(asked).toEqual([20, 20]);

  const portuguese = [post('this song is so good', true), ...Array.from({ length: 30 }, pt), en(), en(), en()];
  expect(await shown(portuguese)).toEqual(portuguese.slice(-3));
  await shown(portuguese);
  expect(asked).toEqual([20, 20, 20, undefined, undefined]); // and doesn't try the few again
});
