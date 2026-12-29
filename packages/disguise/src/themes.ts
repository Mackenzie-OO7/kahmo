/** The two looks that come with the app. */
export type ThemeId = 'timber' | 'sea';

/** What a token is dressed as, in words a person would say out loud. */
export interface Goods {
  one: string;
  many: string;
}

export type GoodsKey = 'xlm' | 'usdc' | 'eurc' | 'unknown';

/** Everything that happens in a wallet. */
export type ActionKey =
  | 'sent'
  | 'putAside'
  | 'tookBack'
  | 'received'
  | 'opened'
  | 'filled'
  | 'takenOut'
  | 'paidPrivately'
  | 'receivedPrivately'
  | 'crateSent'
  | 'crateOpened'
  | 'crateTakenBack'
  | 'sentAbroad'
  | 'other';

/** Every reason something can go wrong, so no screen has to fall back on wallet words. */
export type ProblemKey =
  | 'wrongCode'
  | 'offline'
  | 'self'
  | 'notEnough'
  | 'noFeeMoney'
  | 'noHolding'
  | 'frozen'
  | 'receiverMissing'
  | 'openingTooSmall'
  | 'receiverCannotHold'
  | 'receiverFull'
  | 'receiverFrozen'
  | 'memoNeeded'
  | 'memoTooLong'
  | 'busy'
  | 'refused'
  | 'expired'
  | 'waiting'
  | 'amountFormat'
  | 'amountDecimals'
  | 'amountZero'
  | 'amountLarge'
  | 'addressInvalid'
  | 'addressSecret'
  | 'addressContract'
  | 'addressShared'
  | 'abroadDecimals'
  | 'abroadPrice'
  | 'nameBad'
  | 'nameTaken'
  | 'notRegistered'
  | 'pocketLimit'
  | 'pocketPaused'
  | 'pocketSplit'
  | 'pocketFailed'
  | 'goodsCodeBad'
  | 'goodsMakerMissing'
  | 'goodsOwn'
  | 'goodsHeld'
  | 'goodsRoom'
  | 'goodsNotEmpty'
  | 'goodsNameBad'
  | 'goodsNameTells'
  | 'goodsNameTaken'
  | 'goodsRefused'
  | 'copyBad'
  | 'savingTooMuch'
  | 'savingTooLate'
  | 'savingShut'
  | 'savingGone'
  | 'savingMany'
  | 'savingTooSoon'
  | 'savingNotToday'
  | 'savingNotEmpty'
  | 'crateRoom'
  | 'crateNotTaken'
  | 'crateGone'
  | 'crateFull'
  | 'crateRefused'
  | 'unknown';

export interface Words {
  /** Page title and main heading. */
  title: string;
  home: string;
  stock: string;
  stockEmpty: string;
  notOpen: string;
  notOpenHelp: string;
  starter: string;
  people: string;
  person: string;
  addPerson: string;
  peopleEmpty: string;
  personAddress: string;
  personName: string;
  personNameHelp: string;
  send: string;
  sendTo: string;
  sendWhat: string;
  sendAmount: string;
  sendNote: string;
  available: string;
  review: string;
  confirm: string;
  firstTime: string;
  matches: string;
  receive: string;
  receiveHelp: string;
  history: string;
  historyEmpty: string;
  settings: string;
  backOffice: string;
  pocket: string;
  pocketAbout: string;
  pocketSetup: string;
  pocketSetupHelp: string;
  fill: string;
  payPrivately: string;
  takeOut: string;
  receivePrivately: string;
  seen: string;
  unseen: string;
  onlyPublic: string;
  fee: string;
  code: string;
  open: string;
  lock: string;
  working: string;
  done: string;
  refresh: string;
  otherTab: string;
  useHere: string;
  /** The page where tokens are added, named and removed. */
  manage: string;
  addGoods: string;
  goodsCode: string;
  goodsCodeHelp: string;
  goodsMaker: string;
  lookUp: string;
  goodsFound: string;
  goodsRight: string;
  makeRoom: string;
  goodsName: string;
  pickForMe: string;
  ownName: string;
  ownNameHelp: string;
  clearOut: string;
  goodsNotCleared: string;
  /** Saves someone from the history. Their name follows it. */
  keepPerson: string;
  practice: string;
  practiceHelp: string;
  copyTitle: string;
  copyHelp: string;
  copySave: string;
  copySaved: string;
  /** Said when the wallet will keep the file up to date by itself. */
  copyKept: string;
  copyLoad: string;
  copyLoaded: string;
  pet: {
    name: string;
    keep: string;
    keepHelp: string;
    asleep: string;
    payment: string;
    pocket: string;
    fees: string;
    names: string;
    /** `{goods}` becomes the token's name. */
    held: string;
  };
  /** Sending to someone on another chain. */
  abroad: {
    where: string;
    whereHelp: string;
    choose: string;
    /** What the delivery costs. */
    shipping: string;
    extra: string;
    left: string;
    going: string;
    there: string;
    /** It failed, or there has been no word for too long. */
    stuck: string;
  };
  /** A payment the receiver opens by scratching. */
  crate: {
    seal: string;
    sealHelp: string;
    needsRoom: string;
    sent: string;
    /** Followed by the sender's name. */
    from: string;
    forYou: string;
    look: string;
    strangers: string;
    strangersHelp: string;
    scratch: string;
    open: string;
    inside: string;
    keep: string;
    kept: string;
    makeRoom: string;
    unopened: string;
    /** Followed by the receiver's name. */
    to: string;
    takeBack: string;
    takenBack: string;
    /** Followed by a date. */
    backFrom: string;
  };
  /** Money put aside, for a goal or with each payment. `{goods}` becomes the name of the goods. */
  save: {
    title: string;
    about: string;
    needs: string;
    /** Followed by a number, when the user gave no name. */
    goal: string;
    none: string;
    start: string;
    name: string;
    nameHelp: string;
    target: string;
    by: string;
    shut: string;
    shutHelp: string;
    /** These two are followed by a date. */
    shutUntil: string;
    readyBy: string;
    full: string;
    late: string;
    add: string;
    take: string;
    /** Said in front of the amount that comes back. */
    back: string;
    rule: string;
    ruleHelp: string;
    percent: string;
    round: string;
    noRound: string;
    into: string;
    pile: string;
    day: string;
    dayHelp: string;
    startRule: string;
    changeRule: string;
    endRule: string;
    takePile: string;
    /** These two are followed by a date and time. */
    opens: string;
    openNow: string;
    also: string;
    alsoHelp: string;
    aside: string;
    noNote: string;
    /** After something went to another chain. */
    still: string;
    missed: string;
  };
  /** Steps of a private payment, in order. */
  steps: { getReady: string; catchUp: string; prove: string; sign: string; submit: string };
}

export type Problems = Record<ProblemKey, string>;

export interface Theme {
  /** One of the two that come with the app, the id of a theme somebody made, or 'real'. */
  id: string;
  goods: Record<GoodsKey, Goods>;
  /** Spare goods for tokens the user adds. Both looks have the same number of them. */
  more: readonly Goods[];
  /** Put in front of spare goods once each has been used. */
  kinds: readonly string[];
  actions: Record<ActionKey, string>;
  words: Words;
  problems: Problems;
}

export const timber: Theme = {
  id: 'timber',
  goods: {
    usdc: { one: 'log', many: 'logs' },
    xlm: { one: 'nail', many: 'nails' },
    eurc: { one: 'plank', many: 'planks' },
    unknown: { one: 'unmarked crate', many: 'unmarked crates' },
  },
  more: [
    { one: 'door', many: 'doors' },
    { one: 'fence post', many: 'fence posts' },
    { one: 'shingle', many: 'shingles' },
    { one: 'ladder', many: 'ladders' },
    { one: 'window frame', many: 'window frames' },
    { one: 'pallet', many: 'pallets' },
    { one: 'gate', many: 'gates' },
    { one: 'trestle', many: 'trestles' },
  ],
  kinds: ['oak', 'pine', 'cedar', 'birch'],
  actions: {
    sent: 'Delivered to',
    putAside: 'Laid up in the shed',
    tookBack: 'Taken out of the shed',
    crateSent: 'Sealed crate for',
    crateOpened: 'Opened a crate from',
    crateTakenBack: 'Took back a sealed crate',
    received: 'Came in from',
    opened: 'Yard opened by',
    filled: 'Loaded onto the van',
    takenOut: 'Unloaded from the van',
    paidPrivately: 'Van run to',
    receivedPrivately: 'Van came back with a load',
    sentAbroad: 'Shipped to',
    other: 'Yard work',
  },
  words: {
    title: 'Timber Yard',
    home: 'Yard',
    stock: 'In the racks',
    stockEmpty: 'The racks are empty.',
    notOpen: 'The yard is not open yet',
    notOpenHelp:
      'It opens when the first load of nails arrives. You can order a free starter load.',
    starter: 'Order a starter load',
    people: 'Customers',
    person: 'Customer',
    addPerson: 'Add a customer',
    peopleEmpty: 'No customers written down yet.',
    personAddress: 'Yard number',
    personName: 'Name on the board',
    personNameHelp: 'Leave it empty and one is made up for you.',
    send: 'Write a docket',
    sendTo: 'Deliver to',
    sendWhat: 'Goods',
    sendAmount: 'How many',
    sendNote: 'Note for the driver',
    available: 'Ready to go',
    review: 'Read the docket back',
    confirm: 'Sign the docket',
    firstTime:
      'This is the first load for this customer. Look underneath and check the yard number.',
    matches: 'The yard number is right',
    receive: 'Take a delivery',
    receiveHelp: 'Your yard number is kept underneath. Look underneath to show it.',
    history: 'Day book',
    historyEmpty: 'Nothing written in the book yet.',
    settings: 'Office',
    backOffice: 'Back office',
    pocket: 'The van',
    pocketAbout:
      'Loads on the van go out under a cover. Nobody on the road can see what is on it or where it stops.',
    pocketSetup: 'Get the van ready',
    pocketSetupHelp: 'You do this once. It takes about a minute.',
    fill: 'Load the van',
    payPrivately: 'Send the van out',
    takeOut: 'Unload the van',
    receivePrivately: 'Let a van in',
    seen: 'Anyone on the road can see this',
    unseen: 'Goes under the cover',
    onlyPublic:
      'This customer has no covered bay, so the van can not stop there. You can write a docket instead, but anyone on the road can see it.',
    fee: 'Haulage',
    code: 'Gate code',
    open: 'Open the gate',
    lock: 'Shut the gate',
    working: 'Out for delivery',
    done: 'Signed for',
    refresh: 'Check the racks again',
    otherTab: 'The yard is already open in another tab.',
    useHere: 'Open it here instead',
    manage: 'Add or rename goods',
    addGoods: 'Make room for new goods',
    goodsCode: 'Stencil on the crate',
    goodsCodeHelp: 'Copy it exactly. Capital and small letters are different.',
    goodsMaker: "Maker's mark",
    lookUp: 'Find it',
    goodsFound: 'It was found. Look underneath and check it before you make room.',
    goodsRight: 'These are the right goods',
    makeRoom: 'Make room',
    goodsName: 'What to call it',
    pickForMe: 'Pick for me',
    ownName: 'A name of your own',
    ownNameHelp: 'Write it the way it sounds after a number, like roof tiles.',
    clearOut: 'Clear the rack',
    goodsNotCleared: 'The maker has not cleared these for your yard yet.',
    keepPerson: 'Write down',
    practice: 'Add a practice customer',
    practiceHelp:
      'A practice customer lets you try the van on your own. They keep whatever you send.',
    copyTitle: 'Spare copy of the books',
    copyHelp:
      'It holds the names on your board and your racks. Only this yard can read it. When you use a copy, its names replace the ones here.',
    copySave: 'Make a spare copy',
    copySaved: 'The spare copy is in your downloads.',
    copyKept: 'The spare copy is made. New names go into it by themselves.',
    copyLoad: 'Use a spare copy',
    copyLoaded: 'The names are back on the board.',
    pet: {
      name: 'Yard dog',
      keep: 'Keep a yard dog',
      keepHelp: 'It sleeps in the yard and gets up when something needs you.',
      asleep: 'The dog is asleep. Nothing needs you.',
      payment:
        'The dog is watching the gate. There is still no word from the road. Do not write it again.',
      pocket: 'The dog is watching the gate. The van is not back yet.',
      fees: 'The dog is sitting by an empty bowl. There are hardly any nails left for haulage.',
      names: 'The dog has your notebook. Some names in it have no spare copy.',
      held: 'The dog is growling at the {goods}. The supplier is holding them back.',
    },
    abroad: {
      where: 'Where they are',
      whereHelp: 'Look underneath to see which place is which.',
      choose: 'Pick where they are.',
      shipping: 'Shipping',
      extra: 'Shipping is added on top.',
      left: 'It has left the yard',
      going:
        'A carrier is taking it the rest of the way. That can take a few minutes. Do not send it again.',
      there: 'It has arrived.',
      stuck:
        'The carrier is held up. It is not lost, so do not send it again. Look underneath to see what to do.',
    },
    crate: {
      seal: 'Seal it in a crate',
      sealHelp:
        'They scratch the lid to see what is inside. A crate keeps 1 nail of yours back until it is opened. After 7 days you can take it back.',
      needsRoom:
        'This customer has no rack for these yet. They have to make room before they can keep them.',
      sent: 'Left at their gate',
      from: 'Crate from',
      forYou: 'Left at your gate',
      look: 'Open the crate',
      strangers: 'Crates from people you have not written down',
      strangersHelp:
        'Anyone can leave a crate at a gate. Never give anything to open one, and never give anyone your gate code.',
      scratch: 'Scratch the lid to see what is inside.',
      open: 'Lift the lid instead',
      inside: 'Inside',
      keep: 'Put it in the racks',
      kept: 'It is in the racks',
      makeRoom: 'You have no rack for these yet. Make room first, then come back to the crate.',
      unopened: 'Crates nobody has opened yet',
      to: 'For',
      takeBack: 'Take it back',
      takenBack: 'It is back in the racks',
      backFrom: 'You can take it back from',
    },
    save: {
      title: 'Seasoning shed',
      about: 'A stack laid up here stays put until the day you need it.',
      needs: 'Only {goods} are laid up here, and you have no rack for them yet.',
      goal: 'Stack',
      none: 'Nothing is laid up yet.',
      start: 'Lay up a new stack',
      name: 'What it is for',
      nameHelp: 'Leave it empty and it gets a number.',
      target: 'How many in all',
      by: 'Ready by',
      shut: 'Nail it shut until then',
      shutHelp: 'Nothing comes out before that day, unless the stack is full.',
      shutUntil: 'Nailed shut until',
      readyBy: 'Ready by',
      full: 'This stack is full.',
      late: 'Its day has come.',
      add: 'Add to the stack',
      take: 'Take the stack down',
      back: 'Back to the racks',
      rule: 'Keep some back from each load',
      ruleHelp: 'Each time you send {goods} out, a few more go in the shed.',
      percent: 'Out of every 100 sent',
      round: 'Round each load up to the next',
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
      also: 'Put some in the shed too',
      alsoHelp: 'A load that does this carries no note.',
      aside: 'Into the shed',
      noNote: 'This customer needs a note, so nothing goes in the shed this time.',
      still: 'Now some goes in the shed.',
      missed: 'The load went out, but nothing went in the shed this time.',
    },
    steps: {
      getReady: 'Warming up the van',
      catchUp: 'Reading the road book',
      prove: 'Tying down the cover',
      sign: 'Signing the load out',
      submit: 'On the road',
    },
  },
  problems: {
    wrongCode: 'That is not the gate code.',
    offline: 'No word from the road. What you see may be out of date.',
    self: 'That is your own yard.',
    notEnough: 'There are not that many in the racks. A few nails always stay behind.',
    noFeeMoney: 'Not enough nails left for haulage.',
    noHolding: 'You have no rack for these.',
    frozen: 'The supplier has put a hold on these.',
    receiverMissing: 'That yard is not open yet. Send at least 1 nail first to open it.',
    openingTooSmall: 'That yard is not open yet. It takes at least 1 nail to open it.',
    receiverCannotHold: 'This customer has no rack for these.',
    receiverFull: 'This customer has no room for that many.',
    receiverFrozen: 'The supplier has put a hold on this customer.',
    memoNeeded: 'This customer needs a note for the driver.',
    memoTooLong: 'The note is too long for the docket.',
    busy: 'Another load is still on the road. Wait for it to come back.',
    refused: 'The load was turned back. Nothing left the yard.',
    expired: 'The truck never left. Nothing was delivered, so you can try again.',
    waiting: 'Still no word from the road. The yard keeps asking. Do not write it again.',
    amountFormat: 'Write it as a number, like 20 or 3.5.',
    amountDecimals: 'Too many digits after the point. Seven is the most.',
    amountZero: 'Write more than zero.',
    amountLarge: 'That is more than any yard could hold.',
    addressInvalid: 'That is not a yard number. Check for a missing or wrong letter.',
    addressSecret: 'That was a secret, not a yard number. It has been cleared. Never share it.',
    addressContract: 'That number belongs to a machine, not a yard.',
    addressShared: 'That is a shared yard number. Ask for the plain one and a note for the driver.',
    abroadDecimals: 'Too many digits after the point. Six is the most for this customer.',
    abroadPrice: 'Shipping went up while you were reading. Read it back again.',
    nameBad: 'Use up to 28 letters, numbers and spaces.',
    nameTaken: 'Another customer already has that name.',
    notRegistered: 'This customer has no covered bay.',
    pocketLimit: 'The van takes between 1 and 100 in one load.',
    pocketPaused: 'The van is not taking loads right now.',
    pocketSplit: 'That is too much for one run. Try a smaller load.',
    pocketFailed: 'The van came back. Check the van before you try again.',
    goodsCodeBad: 'A stencil has 1 to 12 letters and numbers.',
    goodsMakerMissing: 'No maker has that mark. Check it again.',
    goodsOwn: 'That is your own mark. You can not store what you make yourself.',
    goodsHeld: 'There is already room for these.',
    goodsRoom: 'Making room keeps half a nail back, and there are not enough nails.',
    goodsNotEmpty: 'Only an empty rack can be cleared.',
    goodsNameBad: 'Start with a letter. Use up to 28 letters, numbers and spaces.',
    goodsNameTells: 'That name gives away what it is. Pick another one.',
    goodsNameTaken: 'Something in the yard already has that name.',
    goodsRefused: 'It was turned back. Nothing changed in the racks.',
    crateRoom: 'A crate keeps 1 nail back until it is opened, and there are not enough nails.',
    crateNotTaken: 'This customer does not take crates. Send it without one.',
    crateGone: 'That crate is not at the gate any more.',
    crateFull: 'There is no room in the racks for that many.',
    crateRefused: 'The crate stayed shut. Nothing changed in the racks.',
    savingTooMuch: 'That is more than the stack has room for.',
    savingTooLate: 'The day for that stack has passed. Take it down or lay up a new one.',
    savingShut: 'That stack is nailed shut until its day.',
    savingGone: 'That is not in the shed any more.',
    savingMany: 'The shed is full. Take a stack down first.',
    savingTooSoon: 'Pick a later day. A stack needs more than one day.',
    savingNotToday: 'The pile is not open today.',
    savingNotEmpty: 'Empty the pile first. Then you can stop.',
    copyBad: 'That is not a spare copy from this yard, or it is damaged. Nothing changed.',
    unknown: 'Something broke in the yard. Nothing was sent.',
  },
};

export const sea: Theme = {
  id: 'sea',
  goods: {
    usdc: { one: 'pearl', many: 'pearls' },
    xlm: { one: 'shell', many: 'shells' },
    eurc: { one: 'coral branch', many: 'coral branches' },
    unknown: { one: 'unnamed find', many: 'unnamed finds' },
  },
  more: [
    { one: 'starfish', many: 'starfish' },
    { one: 'sea urchin', many: 'sea urchins' },
    { one: 'sponge', many: 'sponges' },
    { one: 'anemone', many: 'anemones' },
    { one: 'barnacle', many: 'barnacles' },
    { one: 'glass float', many: 'glass floats' },
    { one: 'kelp strand', many: 'kelp strands' },
    { one: 'shark tooth', many: 'shark teeth' },
  ],
  kinds: ['striped', 'pale', 'spotted', 'giant'],
  actions: {
    sent: 'Carried out to',
    putAside: 'Left at the farm',
    tookBack: 'Hauled up from the farm',
    crateSent: 'Closed clam for',
    crateOpened: 'Opened a clam from',
    crateTakenBack: 'Took back a closed clam',
    received: 'Washed in from',
    opened: 'Station first reached by',
    filled: 'Gathered into the net',
    takenOut: 'Let out of the net',
    paidPrivately: 'Night drift to',
    receivedPrivately: 'Drifted in after dark',
    sentAbroad: 'Sent on the current to',
    other: 'Survey work',
  },
  words: {
    title: 'Deep Sea',
    home: 'Station',
    stock: 'On the sea bed',
    stockEmpty: 'Nothing on the sea bed yet.',
    notOpen: 'This station is not on the chart yet',
    notOpenHelp: 'It appears when the first shells reach it. You can call for a free first haul.',
    starter: 'Call for a first haul',
    people: 'Creatures',
    person: 'Creature',
    addPerson: 'Log a creature',
    peopleEmpty: 'No creatures logged yet.',
    personAddress: 'Chart mark',
    personName: 'Name in the log',
    personNameHelp: 'Leave it empty and one is made up for you.',
    send: 'Send out',
    sendTo: 'Carry to',
    sendWhat: 'Finds',
    sendAmount: 'How many',
    sendNote: 'Log note',
    available: 'Within reach',
    review: 'Read the log entry',
    confirm: 'Let it go',
    firstTime:
      'This is the first time you send to this creature. Look underneath and check the chart mark.',
    matches: 'The chart mark is right',
    receive: 'Bring in',
    receiveHelp: 'Your chart mark is kept underneath. Look underneath to show it.',
    history: 'Dive log',
    historyEmpty: 'Nothing logged yet.',
    settings: 'Instruments',
    backOffice: 'Sealed locker',
    pocket: 'The net',
    pocketAbout:
      'What is in the net moves after dark. Nobody on the surface can see how much moves or who it reaches.',
    pocketSetup: 'Mend the net',
    pocketSetupHelp: 'You do this once. It takes about a minute.',
    fill: 'Fill the net',
    payPrivately: 'Drift by night',
    takeOut: 'Empty the net',
    receivePrivately: 'Wait for a drift',
    seen: 'Anyone at the surface can see this',
    unseen: 'Moves after dark',
    onlyPublic:
      'This creature does not come out at night, so a drift can not reach it. You can send by day instead, but anyone at the surface can see it.',
    fee: 'Current',
    code: 'Hatch code',
    open: 'Go down',
    lock: 'Surface',
    working: 'Sinking',
    done: 'Reached the bottom',
    refresh: 'Take a new sounding',
    otherTab: 'The station is already open in another tab.',
    useHere: 'Go down here instead',
    manage: 'Add or rename finds',
    addGoods: 'Make a bed for new finds',
    goodsCode: 'Mark on the sample jar',
    goodsCodeHelp: 'Copy it exactly. Capital and small letters are different.',
    goodsMaker: 'Home waters',
    lookUp: 'Search the chart',
    goodsFound: 'It is on the chart. Look underneath and check it before you make a bed.',
    goodsRight: 'These are the right finds',
    makeRoom: 'Make a bed',
    goodsName: 'What to call it',
    pickForMe: 'Pick for me',
    ownName: 'A name of your own',
    ownNameHelp: 'Write it the way it sounds after a number, like old anchors.',
    clearOut: 'Clear the bed',
    goodsNotCleared: 'Whoever grew these has not let your station keep them yet.',
    keepPerson: 'Log this one',
    practice: 'Log a practice creature',
    practiceHelp:
      'A practice creature lets you try a night drift on your own. It keeps whatever you send.',
    copyTitle: 'Spare copy of the log',
    copyHelp:
      'It holds the names in your log and on the sea bed. Only this station can read it. When you use a copy, its names replace the ones here.',
    copySave: 'Make a spare copy',
    copySaved: 'The spare copy is in your downloads.',
    copyKept: 'The spare copy is made. New names go into it by themselves.',
    copyLoad: 'Use a spare copy',
    copyLoaded: 'The names are back in the log.',
    pet: {
      name: 'Turtle',
      keep: 'Keep a turtle',
      keepHelp: 'It sleeps by the station and wakes when something needs you.',
      asleep: 'The turtle is asleep. Nothing needs you.',
      payment:
        'The turtle is watching the surface. There is still no sounding. Do not send it again.',
      pocket: 'The turtle is watching the surface. The net is still out.',
      fees: 'The turtle is nosing at bare sand. There are hardly any shells left for the current.',
      names: 'The turtle has your log. Some names in it have no spare copy.',
      held: 'The turtle will not leave the {goods} alone. Whoever grew them is holding them back.',
    },
    abroad: {
      where: 'Which waters they are in',
      whereHelp: 'Look underneath to see which is which.',
      choose: 'Pick which waters they are in.',
      shipping: 'Further drift',
      extra: 'The further drift is added on top.',
      left: 'It has gone with the current',
      going:
        'The current is taking it the rest of the way. That can take a few minutes. Do not send it again.',
      there: 'It has washed up where it should.',
      stuck:
        'It is caught on a reef. It is not lost, so do not send it again. Look underneath to see what to do.',
    },
    crate: {
      seal: 'Close it in a clam',
      sealHelp:
        'They scratch the clam to see what is inside. A clam keeps 1 shell of yours back until it is opened. After 7 days you can take it back.',
      needsRoom:
        'This creature has no bed for these yet. It has to make one before it can keep them.',
      sent: 'Settled beside them',
      from: 'Clam from',
      forYou: 'Settled beside your station',
      look: 'Open the clam',
      strangers: 'Clams from creatures you have not logged',
      strangersHelp:
        'Anyone can leave a clam at a station. Never give anything to open one, and never give anyone your hatch code.',
      scratch: 'Scratch the clam to see what is inside.',
      open: 'Pry it open instead',
      inside: 'Inside',
      keep: 'Lay it on the sea bed',
      kept: 'It is on the sea bed',
      makeRoom: 'You have no bed for these yet. Make one first, then come back to the clam.',
      unopened: 'Clams nobody has opened yet',
      to: 'For',
      takeBack: 'Take it back',
      takenBack: 'It is back on the sea bed',
      backFrom: 'You can take it back from',
    },
    save: {
      title: 'Oyster farm',
      about: 'What you leave in a basket stays there until the day you need it.',
      needs: 'Only {goods} are kept here, and you have no bed for them yet.',
      goal: 'Basket',
      none: 'No baskets on the line yet.',
      start: 'Hang a new basket',
      name: 'What it is for',
      nameHelp: 'Leave it empty and it gets a number.',
      target: 'How many in all',
      by: 'Haul up by',
      shut: 'Tie it shut until then',
      shutHelp: 'Nothing comes out before that day, unless the basket is full.',
      shutUntil: 'Tied shut until',
      readyBy: 'Haul up by',
      full: 'This basket is full.',
      late: 'Its day has come.',
      add: 'Add to the basket',
      take: 'Empty the basket',
      back: 'Back to the sea bed',
      rule: 'Keep a few back each time you send',
      ruleHelp: 'Each time you send {goods} out, a few more go to the farm.',
      percent: 'Out of every 100 sent',
      round: 'Round each one up to the next',
      noRound: 'No rounding',
      into: 'Where they go',
      pile: 'Open tray',
      day: 'Day of the month the tray comes up',
      dayHelp: 'If you change it, the new day counts from next month.',
      startRule: 'Start keeping a few back',
      changeRule: 'Change this',
      endRule: 'Stop keeping a few back',
      takePile: 'Take from the tray',
      opens: 'The tray comes up on',
      openNow: 'The tray is up until',
      also: 'Leave a few at the farm too',
      alsoHelp: 'Anything sent this way carries no log note.',
      aside: 'To the farm',
      noNote: 'This creature needs a log note, so nothing goes to the farm this time.',
      still: 'Now a few go to the farm.',
      missed: 'It drifted off, but nothing went to the farm this time.',
    },
    steps: {
      getReady: 'Checking the net',
      catchUp: 'Reading the tide tables',
      prove: 'Waiting for dark',
      sign: 'Letting go of the line',
      submit: 'Drifting',
    },
  },
  problems: {
    wrongCode: 'That is not the hatch code.',
    offline: 'No signal from the surface. What you see may be out of date.',
    self: 'That is your own station.',
    notEnough: 'There are not that many on the sea bed. A few shells always stay behind.',
    noFeeMoney: 'Not enough shells left for the current.',
    noHolding: 'You have no bed for these.',
    frozen: 'These are held fast by whoever grew them.',
    receiverMissing: 'That station is not on the chart yet. Send at least 1 shell first.',
    openingTooSmall: 'That station is not on the chart yet. It takes at least 1 shell to reach it.',
    receiverCannotHold: 'This creature has no bed for these.',
    receiverFull: 'This creature has no room for that many.',
    receiverFrozen: 'This creature is held fast and can not take these.',
    memoNeeded: 'This creature needs a log note.',
    memoTooLong: 'The log note is too long.',
    busy: 'Something is still sinking. Wait for it to settle.',
    refused: 'The current turned it back. Nothing left the station.',
    expired: 'It never left the station. Nothing was sent, so you can try again.',
    waiting: 'Still no sounding. The station keeps listening. Do not send it again.',
    amountFormat: 'Write it as a number, like 20 or 3.5.',
    amountDecimals: 'Too many digits after the point. Seven is the most.',
    amountZero: 'Write more than zero.',
    amountLarge: 'The sea does not hold that many.',
    addressInvalid: 'That is not a chart mark. Check for a missing or wrong letter.',
    addressSecret: 'That was a secret, not a chart mark. It has been cleared. Never share it.',
    addressContract: 'That mark belongs to a machine, not a creature.',
    addressShared: 'That is a shared chart mark. Ask for the plain one and a log note.',
    abroadDecimals: 'Too many digits after the point. Six is the most for this creature.',
    abroadPrice: 'The further drift takes more than it did a moment ago. Read it back again.',
    nameBad: 'Use up to 28 letters, numbers and spaces.',
    nameTaken: 'Another creature already has that name.',
    notRegistered: 'This creature does not come out at night.',
    pocketLimit: 'The net takes between 1 and 100 at a time.',
    pocketPaused: 'The net can not be filled right now.',
    pocketSplit: 'That is too much for one drift. Try fewer.',
    pocketFailed: 'It drifted back. Check the net before you try again.',
    goodsCodeBad: 'A mark has 1 to 12 letters and numbers.',
    goodsMakerMissing: 'No such waters on the chart. Check it again.',
    goodsOwn: 'Those are your own waters. You can not keep what you grow yourself.',
    goodsHeld: 'There is already a bed for these.',
    goodsRoom: 'A new bed keeps half a shell back, and there are not enough shells.',
    goodsNotEmpty: 'Only an empty bed can be cleared.',
    goodsNameBad: 'Start with a letter. Use up to 28 letters, numbers and spaces.',
    goodsNameTells: 'That name gives away what it is. Pick another one.',
    goodsNameTaken: 'Something on the sea bed already has that name.',
    goodsRefused: 'The current turned it back. Nothing changed on the sea bed.',
    crateRoom: 'A clam keeps 1 shell back until it is opened, and there are not enough shells.',
    crateNotTaken: 'This creature does not take clams. Send it without one.',
    crateGone: 'That clam is not there any more.',
    crateFull: 'There is no room on the sea bed for that many.',
    crateRefused: 'The clam stayed shut. Nothing changed on the sea bed.',
    savingTooMuch: 'That is more than the basket has room for.',
    savingTooLate: 'The day for that basket has passed. Empty it or hang a new one.',
    savingShut: 'That basket is tied shut until its day.',
    savingGone: 'That is not on the line any more.',
    savingMany: 'The line is full. Empty a basket first.',
    savingTooSoon: 'Pick a later day. A basket needs more than one day.',
    savingNotToday: 'The tray is not up today.',
    savingNotEmpty: 'Empty the tray first. Then you can stop.',
    copyBad: 'That is not a spare copy from this station, or it is damaged. Nothing changed.',
    unknown: 'An instrument failed. Nothing was sent.',
  },
};

export const themes: Record<ThemeId, Theme> = { timber, sea };
