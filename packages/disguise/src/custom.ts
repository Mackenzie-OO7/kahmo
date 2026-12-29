import { spareGoods, SPARES } from './goods.ts';
import { findLeaks } from './leaks.ts';
import type { Goods, Theme } from './themes.ts';

/**
 * A theme somebody made. It is only data: short labels, colours and pictures. Every full
 * sentence is written here instead, so no theme can reword a warning.
 */
export interface Skin {
  id: string;
  title: string;
  by: string;
  about: string;
  fonts: FontPair;
  /** How the goods on the first page are laid out. */
  stock: Stock;
  corners: Corners;
  colours: Colours;
  labels: Labels;
  nouns: Nouns;
  actions: Record<SkinAction, string>;
  goods: Record<SkinGoods, Goods & { picture: string }>;
  more: readonly (Goods & { picture: string })[];
  kinds: readonly string[];
  /** Pictures by name. Every value is a data address the page can show, and never runs. */
  pictures: Record<PictureKey, string> & { people: readonly string[] };
}

export const FONT_PAIRS = ['bakery', 'poster', 'label', 'stencil', 'chart'] as const;
export type FontPair = (typeof FONT_PAIRS)[number];
export const STOCKS = ['shelves', 'rolls', 'packets'] as const;
export type Stock = (typeof STOCKS)[number];
export const CORNERS = ['square', 'soft', 'round'] as const;
export type Corners = (typeof CORNERS)[number];

/** The file never says which goods stand for which token. */
const SKIN_GOODS = ['fuel', 'main', 'second', 'unknown'] as const;
export type SkinGoods = (typeof SKIN_GOODS)[number];

const COLOURS = [
  'page',
  'ink',
  'card',
  'cardInk',
  'bar',
  'barInk',
  'button',
  'buttonInk',
  'line',
  'warn',
  'shelf',
  'shelfInk',
] as const;
export type Colours = Record<(typeof COLOURS)[number], string>;

const LABELS = [
  'home',
  'stock',
  'people',
  'send',
  'sendTo',
  'receive',
  'history',
  'settings',
  'backOffice',
  'fill',
  'payPrivately',
  'takeOut',
  'receivePrivately',
  'fee',
  'open',
  'lock',
  'working',
  'done',
] as const;
export type Labels = Record<(typeof LABELS)[number], string>;

/** Words that go inside the sentences below, such as "bakery" or "till code". */
const NOUNS = [
  'place',
  'person',
  'number',
  'code',
  'pocket',
  'cover',
  'room',
  'parcel',
  'maker',
  'pet',
] as const;
export type Nouns = Record<(typeof NOUNS)[number], string>;

const ACTIONS = [
  'sent',
  'received',
  'opened',
  'filled',
  'takenOut',
  'paidPrivately',
  'receivedPrivately',
  'crateSent',
  'crateOpened',
  'crateTakenBack',
  'other',
] as const;
/** What a theme names itself. The app words anything newer. */
export type SkinAction = (typeof ACTIONS)[number];

const PICTURES = ['icon', 'trim', 'parcel', 'petAsleep', 'petAwake'] as const;
export type PictureKey = (typeof PICTURES)[number];

export const LARGEST_THEME = 1_500_000;
const LARGEST_PICTURE = 200_000;

/** Says what is wrong with a theme, in words its maker can act on. */
export class BadTheme extends Error {
  constructor(problem: string) {
    super(problem);
    this.name = 'BadTheme';
  }
}

const fail = (problem: string): never => {
  throw new BadTheme(problem);
};

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function part(from: Loose, key: string): Loose {
  const value = from[key];
  return isObject(value) ? value : fail(`"${key}" is missing.`);
}

/** Refuses a misspelt or extra key, because it would otherwise be ignored in silence. */
function only(from: Loose, keys: readonly string[], where: string): void {
  const extra = Object.keys(from).find((key) => !keys.includes(key));
  if (extra !== undefined) fail(`"${extra.slice(0, 30)}" does not belong in ${where}.`);
}

const PLAIN = /^[\p{L}\p{M}\p{N} ,'’.&-]+$/u;

/** One short piece of plain text. Nothing here can carry a link, markup or hidden characters. */
function text(value: unknown, where: string, most: number, pattern = PLAIN): string {
  if (typeof value !== 'string') return fail(`${where} is missing.`);
  const tidy = value.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!tidy) return fail(`${where} is empty.`);
  if ([...tidy].length > most) return fail(`${where} is too long. ${most} letters is the most.`);
  if (!pattern.test(tidy)) return fail(`${where} can only have letters, numbers and , ' . & -`);
  if (/\bwww\b|\.[a-z]{2,}\b/i.test(tidy)) return fail(`${where} looks like a link.`);
  if (findLeaks(tidy).length > 0) return fail(`${where} gives away what the app is.`);
  return tidy;
}

/** Goods stand after a number, so they have to start with a letter. */
function goodsOf(from: Loose, where: string): Goods {
  const read = (key: 'one' | 'many') => {
    const name = text(from[key], `${where}, "${key}",`, 28);
    return /^\p{L}/u.test(name) && !/\d/.test(name)
      ? name
      : fail(`${where}, "${key}", can only have letters.`);
  };
  return { one: read('one'), many: read('many') };
}

const SVG = 'http://www.w3.org/2000/svg';
const TAGS =
  'svg g path circle ellipse rect line polyline polygon defs lineargradient radialgradient stop clippath title'.split(
    ' ',
  );
const ATTRIBUTES =
  /^(?:xmlns|version|viewbox|width|height|id|d|cx|cy|r|rx|ry|x|y|x1|x2|y1|y2|fx|fy|points|transform|fill|fill-opacity|fill-rule|clip-rule|clip-path|clippathunits|stroke|stroke-width|stroke-linecap|stroke-linejoin|stroke-dasharray|stroke-dashoffset|stroke-miterlimit|stroke-opacity|opacity|offset|stop-color|stop-opacity|gradientunits|gradienttransform|spreadmethod|preserveaspectratio|pathlength)$/;

/** Only plain shapes. Pictures are shown as images, which already stops scripts; this is the second lock. */
function drawing(source: string, where: string): string {
  const svg = source
    .replace(/^\uFEFF/, '')
    .replace(/<\?xml[^>]*\?>|<!--[\s\S]*?-->/g, '')
    .trim();
  if (!/^<svg[\s>]/i.test(svg) || !/<\/svg>$/i.test(svg)) fail(`${where} is not a drawing.`);
  if (!/viewBox\s*=/.test(svg)) fail(`${where} needs a viewBox.`);
  let rest = svg;
  rest = rest.replace(
    /<\/?([a-z]+)((?:\s+[a-z][a-z0-9:-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*\/?>/gi,
    (_all, tag: string, attributes: string) => {
      if (!TAGS.includes(tag.toLowerCase())) fail(`${where} has a <${tag}>, which is not allowed.`);
      for (const [, name, value] of attributes.matchAll(
        /([a-z][a-z0-9:-]*)\s*=\s*("[^"]*"|'[^']*')/gi,
      )) {
        if (!ATTRIBUTES.test(name!.toLowerCase()))
          fail(`${where} has "${name}", which is not allowed.`);
        if (
          /&|\\|url\s*\(\s*(?!#)/i.test(value!) ||
          (/:/.test(value!) && !(name === 'xmlns' && value!.slice(1, -1) === SVG))
        )
          fail(`${where} points at something outside itself.`);
      }
      return '';
    },
  );
  if (/[<>&]/.test(rest)) fail(`${where} has something in it that is not a plain shape.`);
  const named = /\sxmlns\s*=/.test(svg) ? svg : svg.replace(/^<svg/i, `<svg xmlns="${SVG}"`);
  return `data:image/svg+xml,${encodeURIComponent(named)}`;
}

const RASTER = /^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;

function pictureFrom(files: Loose): (name: unknown, where: string) => string {
  const made = new Map<string, string>();
  return (name, where) => {
    if (typeof name !== 'string') return fail(`${where} is missing.`);
    const known = made.get(name);
    if (known) return known;
    const source = Object.hasOwn(files, name) ? files[name] : undefined;
    if (typeof source !== 'string')
      return fail(
        `${where} needs the file "${name.slice(0, 40)}". Pick it together with the theme.`,
      );
    if (source.length > LARGEST_PICTURE) return fail(`${where} is too big. 200 KB is the most.`);
    const ready = RASTER.test(source) ? source : drawing(source, where);
    made.set(name, ready);
    return ready;
  };
}

const light = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const part = parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** How far apart two colours are, as WCAG counts it: 1 is the same and 21 is black on white. */
export function contrast(a: string, b: string): number {
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

/** Every pair that has text on it, and how far apart WCAG wants the two. */
const PAIRS: readonly [keyof Colours, keyof Colours, number][] = [
  ['ink', 'page', 4.5],
  ['cardInk', 'card', 4.5],
  ['barInk', 'bar', 4.5],
  ['buttonInk', 'button', 4.5],
  ['shelfInk', 'shelf', 4.5],
  ['warn', 'card', 4.5],
  ['warn', 'page', 4.5],
  // Edges of fields and buttons.
  ['line', 'card', 3],
  ['line', 'page', 3],
];

function coloursOf(from: Loose): Colours {
  only(from, COLOURS, '"colours"');
  const colours = Object.fromEntries(
    COLOURS.map((key) => {
      const value = from[key];
      if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value))
        return fail(`The colour "${key}" has to look like #1f4236.`);
      return [key, value.toLowerCase()];
    }),
  ) as Colours;
  for (const [a, b, least] of PAIRS)
    if (contrast(colours[a], colours[b]) < least)
      fail(`"${a}" is too hard to see on "${b}". Make them further apart.`);
  return colours;
}

const oneOf = <T extends string>(value: unknown, from: readonly T[], where: string): T =>
  from.find((choice) => choice === value) ?? fail(`"${where}" can be ${from.join(', ')}.`);

const FIELDS =
  'id title by about fonts stock corners colours labels nouns actions goods more kinds pictures files'.split(
    ' ',
  );
/** Taken by the two looks that come with the app. */
const BUILT_IN = ['timber', 'sea', 'real'];

/**
 * Checks a theme file from anywhere. Throws `BadTheme` for anything it does not fully
 * understand, so what comes out is safe to show.
 */
export function readSkin(file: unknown): Skin {
  if (!isObject(file)) return fail('This is not a theme file.');
  only(file, FIELDS, 'a theme');
  const id = file['id'];
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{2,31}$/.test(id) || BUILT_IN.includes(id))
    return fail('"id" needs 3 to 32 small letters, numbers or dashes, and has to be your own.');
  const picture = pictureFrom(part(file, 'files'));
  const words = <K extends string>(key: string, names: readonly K[], most: number) => {
    const from = part(file, key);
    only(from, names, `"${key}"`);
    return Object.fromEntries(
      names.map((name) => [name, text(from[name], `"${name}" in "${key}"`, most)]),
    ) as Record<K, string>;
  };

  const goods = part(file, 'goods');
  only(goods, SKIN_GOODS, '"goods"');
  const item = (value: unknown, where: string) => {
    if (!isObject(value)) return fail(`${where} is missing.`);
    only(value, ['one', 'many', 'picture'], where);
    return {
      ...goodsOf(value, where),
      picture: picture(value['picture'], `The picture of ${where}`),
    };
  };
  const more = file['more'];
  if (!Array.isArray(more) || more.length !== SPARES) return fail(`"more" needs ${SPARES} goods.`);
  const kinds = file['kinds'];
  if (!Array.isArray(kinds) || kinds.length !== 4) return fail('"kinds" needs 4 words.');

  const pictures = part(file, 'pictures');
  only(pictures, [...PICTURES, 'people'], '"pictures"');
  const people = pictures['people'];
  if (!Array.isArray(people) || people.length < 3 || people.length > 12)
    return fail('"people" needs 3 to 12 pictures.');

  const skin: Skin = {
    id,
    title: text(file['title'], '"title"', 24),
    by: text(file['by'], '"by"', 40),
    about: text(file['about'], '"about"', 120),
    fonts: oneOf(file['fonts'], FONT_PAIRS, 'fonts'),
    stock: oneOf(file['stock'], STOCKS, 'stock'),
    corners: oneOf(file['corners'], CORNERS, 'corners'),
    colours: coloursOf(part(file, 'colours')),
    labels: words('labels', LABELS, 26),
    nouns: words('nouns', NOUNS, 20),
    actions: words('actions', ACTIONS, 32),
    goods: Object.fromEntries(
      SKIN_GOODS.map((key) => [key, item(goods[key], `"${key}" in "goods"`)]),
    ) as Skin['goods'],
    more: more.map((one: unknown, i) => item(one, `number ${i + 1} in "more"`)),
    kinds: kinds.map((kind: unknown, i) => {
      const word = text(kind, `Number ${i + 1} in "kinds"`, 16);
      return /^\p{L}+$/u.test(word) ? word : fail('Each of "kinds" is one word.');
    }),
    pictures: {
      ...(Object.fromEntries(
        PICTURES.map((key) => [key, picture(pictures[key], `The picture "${key}"`)]),
      ) as Record<PictureKey, string>),
      people: people.map((name: unknown, i) => picture(name, `Picture ${i + 1} of "people"`)),
    },
  };
  // Two tokens that read the same could be mixed up, so every name has to be its own.
  const theme = dressUp(skin);
  const names = [
    ...Object.values(theme.goods),
    ...Array.from({ length: SPARES * 5 }, (_, slot) => spareGoods(theme, slot)),
  ];
  const seen = new Set<string>();
  for (const { one, many } of names)
    for (const name of new Set([one.toLowerCase(), many.toLowerCase()])) {
      if (seen.has(name)) fail(`Two different goods are both called "${name}".`);
      seen.add(name);
    }
  return skin;
}

const capital = (word: string): string => word[0]!.toUpperCase() + word.slice(1);
const an = (word: string): string => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;

/** Turns a checked theme into everything the app says. The sentences are the app's own. */
export function dressUp(skin: Skin): Theme {
  const { labels, nouns, goods, title } = skin;
  const actions = { ...skin.actions, sentAbroad: 'Shipped to' };
  const { place, person, number, code, pocket, cover, room, parcel, maker, pet } = nouns;
  const { fuel, main, second, unknown } = goods;
  const plain = ({ one, many }: Goods): Goods => ({ one, many });
  const again = 'Do not send it again.';
  return {
    id: skin.id,
    goods: { xlm: plain(fuel), usdc: plain(main), eurc: plain(second), unknown: plain(unknown) },
    more: skin.more.map(plain),
    kinds: skin.kinds,
    actions: {
      ...actions,
      putAside: 'Put by for later',
      tookBack: 'Taken back out',
    },
    words: {
      title,
      home: labels.home,
      stock: labels.stock,
      stockEmpty: 'Nothing here yet.',
      notOpen: `This ${place} is not open yet`,
      notOpenHelp: `It opens when the first ${fuel.many} arrive. You can ask for a free first load.`,
      starter: 'Ask for a first load',
      people: labels.people,
      person: capital(person),
      addPerson: `Add ${an(person)}`,
      peopleEmpty: 'Nobody written down yet.',
      personAddress: capital(number),
      personName: 'Name',
      personNameHelp: 'Leave it empty and one is made up for you.',
      send: labels.send,
      sendTo: labels.sendTo,
      sendWhat: 'What',
      sendAmount: 'How many',
      sendNote: 'Note',
      available: 'Ready to go',
      review: 'Read it back',
      confirm: labels.send,
      firstTime: `This is the first time you send to this ${person}. Look underneath and check the ${number}.`,
      matches: `The ${number} is right`,
      receive: labels.receive,
      receiveHelp: `Your ${number} is kept underneath. Look underneath to show it.`,
      history: labels.history,
      historyEmpty: 'Nothing written down yet.',
      settings: labels.settings,
      backOffice: labels.backOffice,
      pocket: capital(pocket),
      pocketAbout: `What goes in the ${pocket} is covered by the ${cover}. Nobody outside can see how much moves or who gets it.`,
      pocketSetup: `Get the ${pocket} ready`,
      pocketSetupHelp: 'You do this once. It takes about a minute.',
      fill: labels.fill,
      payPrivately: labels.payPrivately,
      takeOut: labels.takeOut,
      receivePrivately: labels.receivePrivately,
      seen: 'Anyone outside can see this',
      unseen: `Goes under the ${cover}`,
      onlyPublic: `This ${person} has no ${pocket}, so it can not go under the ${cover}. You can send it the open way instead, but anyone outside can see it.`,
      fee: labels.fee,
      code: capital(code),
      open: labels.open,
      lock: labels.lock,
      working: labels.working,
      done: labels.done,
      refresh: 'Check again',
      otherTab: `This ${place} is already open in another tab.`,
      useHere: 'Open it here instead',
      manage: 'Add or rename goods',
      addGoods: 'Make room for new goods',
      goodsCode: 'Mark on the goods',
      goodsCodeHelp: 'Copy it exactly. Capital and small letters are different.',
      goodsMaker: `${capital(maker)}'s mark`,
      lookUp: 'Find it',
      goodsFound: 'It was found. Look underneath and check it before you make room.',
      goodsRight: 'These are the right goods',
      makeRoom: 'Make room',
      goodsName: 'What to call it',
      pickForMe: 'Pick for me',
      ownName: 'A name of your own',
      ownNameHelp: 'Write it the way it sounds after a number, like roof tiles.',
      clearOut: `Clear the ${room}`,
      goodsNotCleared: `The ${maker} has not cleared these for you yet.`,
      keepPerson: 'Write down',
      practice: `Add a practice ${person}`,
      practiceHelp: `A practice ${person} lets you try the ${pocket} on your own. They keep whatever you send.`,
      copyTitle: 'Spare copy of the names',
      copyHelp: `It holds the names of your people and goods. Only this ${place} can read it. When you use a copy, its names replace the ones here.`,
      copySave: 'Make a spare copy',
      copySaved: 'The spare copy is in your downloads.',
      copyKept: 'The spare copy is made. New names go into it by themselves.',
      copyLoad: 'Use a spare copy',
      copyLoaded: 'The names are back.',
      pet: {
        name: capital(pet),
        keep: `Keep ${an(pet)}`,
        keepHelp: 'It sleeps here and gets up when something needs you.',
        asleep: `The ${pet} is asleep. Nothing needs you.`,
        payment: `The ${pet} is watching the door. There is still no answer. ${again}`,
        pocket: `The ${pet} is watching the door. The ${pocket} is not back yet.`,
        fees: `The ${pet} is hungry. There are hardly any ${fuel.many} left to send things with.`,
        names: `The ${pet} is sitting on your notebook. Some names in it have no spare copy.`,
        held: `The ${pet} does not like the {goods}. The ${maker} is holding them back.`,
      },
      abroad: {
        where: 'Where they are',
        whereHelp: 'Look underneath to see which place is which.',
        choose: 'Pick where they are.',
        shipping: 'Shipping',
        extra: 'Shipping is added on top.',
        left: 'It is on its way',
        going:
          'A carrier is taking it the rest of the way. That can take a few minutes. Do not send it again.',
        there: 'It has arrived.',
        stuck:
          'The carrier is held up. It is not lost, so do not send it again. Look underneath to see what to do.',
      },
      crate: {
        seal: `Seal it in ${an(parcel)}`,
        sealHelp: `They scratch the ${parcel} to see what is inside. It keeps 1 ${fuel.one} of yours back until it is opened. After 7 days you can take it back.`,
        needsRoom: `This ${person} has no ${room} for these yet. They have to make room before they can keep them.`,
        sent: 'Left at their door',
        from: `${capital(parcel)} from`,
        forYou: 'Left at your door',
        look: `Open the ${parcel}`,
        strangers: 'From people you have not written down',
        strangersHelp: `Anyone can leave ${an(parcel)} at a door. Never give anything to open one, and never give anyone your ${code}.`,
        scratch: `Scratch the ${parcel} to see what is inside.`,
        open: 'Open it without scratching',
        inside: 'Inside',
        keep: 'Put it away',
        kept: 'It is put away',
        makeRoom: `You have no ${room} for these yet. Make room first, then come back.`,
        unopened: 'Not opened yet',
        to: 'For',
        takeBack: 'Take it back',
        takenBack: 'You have it back',
        backFrom: 'You can take it back from',
      },
      save: {
        title: 'Put by for later',
        about: 'What you put by here stays put until the day you need it.',
        needs: `Only {goods} can be put by, and you have no ${room} for them yet.`,
        goal: `${capital(room)}`,
        none: 'Nothing is put by yet.',
        start: 'Put something by',
        name: 'What it is for',
        nameHelp: 'Leave it empty and it gets a number.',
        target: 'How many in all',
        by: 'Ready by',
        shut: 'Keep it shut until then',
        shutHelp: 'Nothing comes out before that day, unless it is full.',
        shutUntil: 'Shut until',
        readyBy: 'Ready by',
        full: 'This one is full.',
        late: 'Its day has come.',
        add: 'Add to it',
        take: 'Take it all back',
        back: 'You get back',
        rule: 'Keep some back each time',
        ruleHelp: 'Each time you send {goods}, a few more are put by.',
        percent: 'Out of every 100 sent',
        round: 'Round each one up to the next',
        noRound: 'No rounding',
        into: 'Where they go',
        pile: 'Loose pile',
        day: 'Day of the month the pile opens',
        dayHelp: 'If you change it, the new day counts from next month.',
        startRule: 'Start keeping some back',
        changeRule: 'Change this',
        endRule: 'Stop keeping some back',
        takePile: 'Take from the pile',
        opens: 'The pile opens on',
        openNow: 'The pile is open until',
        also: 'Put some by too',
        alsoHelp: 'Anything sent this way carries no note.',
        aside: 'Put by',
        noNote: `This ${person} needs a note, so nothing is put by this time.`,
        still: 'Now some is put by.',
        missed: 'It went out, but nothing was put by this time.',
      },
      steps: {
        getReady: 'Getting ready',
        catchUp: 'Reading the notes',
        prove: `Pulling the ${cover} over it`,
        sign: 'Signing for it',
        submit: labels.working,
      },
    },
    problems: {
      wrongCode: `That is not the ${code}.`,
      offline: 'No answer from outside. What you see may be out of date.',
      self: `That is your own ${place}.`,
      notEnough: `There are not that many. A few ${fuel.many} always stay behind.`,
      noFeeMoney: `Not enough ${fuel.many} left to send it with.`,
      noHolding: `You have no ${room} for these.`,
      frozen: `The ${maker} has put a hold on these.`,
      receiverMissing: `That ${place} is not open yet. Send at least 1 ${fuel.one} first to open it.`,
      openingTooSmall: `That ${place} is not open yet. It takes at least 1 ${fuel.one} to open it.`,
      receiverCannotHold: `This ${person} has no ${room} for these.`,
      receiverFull: `This ${person} has no room for that many.`,
      receiverFrozen: `The ${maker} has put a hold on this ${person}.`,
      memoNeeded: `This ${person} needs a note with it.`,
      memoTooLong: 'The note is too long.',
      busy: 'Something else is still on its way. Wait for it to finish.',
      refused: 'It was turned back. Nothing left.',
      expired: 'It never left. Nothing was sent, so you can try again.',
      waiting: `Still no answer. The app keeps asking. ${again}`,
      amountFormat: 'Write it as a number, like 20 or 3.5.',
      amountDecimals: 'Too many digits after the point. Seven is the most.',
      amountZero: 'Write more than zero.',
      amountLarge: 'That is more than there could ever be.',
      addressInvalid: `That is not ${an(number)}. Check for a missing or wrong letter.`,
      addressSecret: `That was a secret, not ${an(number)}. It has been cleared. Never share it.`,
      addressContract: 'That belongs to a machine, not a person.',
      addressShared: `That is a shared ${number}. Ask for the plain one and a note to go with it.`,
      abroadDecimals: `Too many digits after the point. Six is the most for this ${person}.`,
      abroadPrice: 'Shipping went up while you were reading. Read it back again.',
      nameBad: 'Use up to 28 letters, numbers and spaces.',
      nameTaken: `Another ${person} already has that name.`,
      notRegistered: `This ${person} has no ${pocket}.`,
      pocketLimit: `The ${pocket} takes between 1 and 100 at a time.`,
      pocketPaused: `The ${pocket} can not be used right now.`,
      pocketSplit: 'That is too much for one go. Try fewer.',
      pocketFailed: `It came back. Check the ${pocket} before you try again.`,
      goodsCodeBad: 'A mark has 1 to 12 letters and numbers.',
      goodsMakerMissing: `No ${maker} has that mark. Check it again.`,
      goodsOwn: 'That is your own mark. You can not store what you make yourself.',
      goodsHeld: 'There is already room for these.',
      goodsRoom: `Making room keeps half of one ${fuel.one} back, and there are not enough ${fuel.many}.`,
      goodsNotEmpty: `Only an empty ${room} can be cleared.`,
      goodsNameBad: 'Start with a letter. Use up to 28 letters, numbers and spaces.',
      goodsNameTells: 'That name gives away what it is. Pick another one.',
      goodsNameTaken: 'Something here already has that name.',
      goodsRefused: 'It was turned back. Nothing changed.',
      crateRoom: `It keeps 1 ${fuel.one} back until it is opened, and there are not enough ${fuel.many}.`,
      crateNotTaken: `This ${person} does not take these. Send it without one.`,
      crateGone: 'That is not at the door any more.',
      crateFull: 'There is no room for that many.',
      crateRefused: 'It stayed shut. Nothing changed.',
      savingTooMuch: 'That is more than there is room for.',
      savingTooLate: 'Its day has passed. Take it back or start a new one.',
      savingShut: 'That is shut until its day.',
      savingGone: 'That is not here any more.',
      savingMany: 'You have too many of these. Take one back first.',
      savingTooSoon: 'Pick a later day. It needs more than one day.',
      savingNotToday: 'The pile is not open today.',
      savingNotEmpty: 'Empty the pile first. Then you can stop.',
      copyBad: `That is not a spare copy from this ${place}, or it is damaged. Nothing changed.`,
      unknown: 'Something broke. Nothing was sent.',
    },
  };
}
