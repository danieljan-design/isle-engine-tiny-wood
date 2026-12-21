// Tiny Wood's dark story: every line anyone says (docs/tinywood/story.md, STORY-gloam.md). Plain data, read by
// story.js, story-beats.js and story-scenes.js. Each card is one or two short sentences: short, grim, plain. No em
// dashes. Our own words only: no name, quote or sign from any book or film.
//
// Every working name is in NAMES, once. Daniel may change any of them here and the lines follow.

/** the working names (STORY-gloam: "keep each one in one place") */
export const NAMES = {
  sorrel: 'Sorrel',
  alder: 'Mother Alder',
  wick: 'Wick',
  bramble: 'Bramble',
  pip: 'Pip',
  warden: 'A warden',
  toad: 'Old Toad',
  crow: 'The crow',
  hall: 'Lanternhall',
  wood: 'the Gloam',
  brood: 'the Brood',
  orcs: 'the Ashmaw',
  mother: 'Old Mother Silk',
  skarn: 'Skarn Half-Jaw',
  watch: 'the watch',
  mere: 'the Black Mere',
  tower: 'the fallen tower',
  shroud: 'the Shroud',
  camp: 'the Ashmaw camp',
  road: 'the orc road',
  log: 'the Hollow Log',
  dell: 'the old battlefield',
  lair: 'the lair',
  ring: 'the Moon Ring',
  tale: 'The Gloam', // the voice over the opening and the end
};
const N = NAMES;

/** who speaks: the talk card's `who` (the HUD's portrait) and the name shown, from NAMES */
export const SPEAKER = {
  sorrel: { who: 'sorrel', name: N.sorrel },
  alder: { who: 'alder', name: N.alder },
  wick: { who: 'wick', name: N.wick },
  bramble: { who: 'bramble', name: N.bramble },
  pip: { who: 'pip', name: N.pip },
  toad: { who: 'toad', name: N.toad },
  warden: { who: 'warden', name: N.warden },
  skarn: { who: 'skarn', name: N.skarn },
  tale: { who: 'tale', name: N.tale },
};

/** the quest line: the next thing, in a few words */
export const QUEST = {
  intro: null,
  wake: `Find ${N.alder} at the hall door`,
  hallFight: 'Hold the barricade',
  hallBeacon: 'Light the beacon past the barricade',
  stump: `Climb ${N.watch} and light its beacon`,
  stumpWarden: `Cut the warden down from the rail of ${N.watch}`,
  stumpBeacon: `Light the beacon on top of ${N.watch}`,
  mereAsk: `Call to ${N.toad} from the south shore of ${N.mere}`,
  mereEye: `Kill the hunter. ${N.toad} wants its eye`,
  merePay: `Call to ${N.toad} again`,
  mereCross: `Cross the stones and light the beacon on ${N.toad}'s rock`,
  towerTorch: `Kill the torch bearer at ${N.tower}`,
  towerBeacon: 'Light the tower beacon. Take fire and aim high',
  shroudBeacon: `Light the beacon at ${N.shroud}`,
  shroudGate: 'Burn the great web with a lit arrow',
  shroudCut: (n) => `Cut down the cocoons with plain arrows: ${n} of 3`,
  campCage: `Break ${N.camp}. Cut the cage rope`,
  campRoad: `Follow ${N.road} east through ${N.log}`,
  campSkarn: `Kill ${N.skarn}. Aim for the rider, not the beetle`,
  lairGo: `Go down through ${N.dell} to ${N.lair}`,
  lairKill: `Kill ${N.mother}. Her eyes, then her belly`,
  lantern: `Climb ${N.watch}. Take fire from its beacon and loose it at the hall`,
  after: 'The wood is yours. Find its secrets',
};

/** Mother Alder's briefing at the hall door, once: her cards, Sorrel's answer, her last word */
export const BRIEFING = [
  `${N.sorrel}. You live. I had counted you with the dead.`,
  `The lanterns went out at the turn of the night. All of them, in one breath. Then ${N.brood} came down.`,
  `They dragged six wardens off into ${N.shroud}. The rest lie on the green.`,
  `${cap(N.orcs)} put our light out. They sit at the wood's edge and wait to pick us clean.`,
  'Five beacons stand dark. Light them and the hall holds. Leave them and nobody here sees morning.',
];
export const BRIEFING_ANSWER = 'Then I light them. Where first?';
export const BRIEFING_LAST = 'Here. They are coming over the barricade. Hold it, then light the beacon outside the stakes.';

/** Mother Alder, asked again: how many beacons burn (0 to 5), then a hint for the beat */
export const ALDER_COUNT = [
  'Not one beacon burns. Start with ours, outside the stakes.',
  'One beacon. I can see the faces of the dead again. I am not sure that is a kindness.',
  'Two. The dark has stopped coming closer.',
  'Three. The wounded have stopped asking if it is over.',
  'Four. One more and the hall is ringed.',
  `All five burn. Now ${N.brood} and ${N.orcs} have somewhere to fear.`,
];
export const ALDER_HINT = {
  hall: 'The stakes will not hold without you. Go.',
  stump: `North, past ${N.ring}. ${cap(N.watch)} has a beacon on its top and one of ours hanging from its rail.`,
  mere: `West, to ${N.mere}. The beacon stands on ${N.toad}'s rock. He will want paying.`,
  tower: `North and east, ${N.tower}. ${cap(N.orcs)} hold it. One of them carries fire. Kill that one first.`,
  shroud: `West of ${N.watch}, ${N.shroud}. That is where they hang the living. Plain arrows on the threads. Fire kills what is inside.`,
  camp: `East, past the stakes. ${cap(N.camp)}. They caged the last of ours. Their chief rides the road beyond ${N.log}.`,
  lair: `Down through ${N.dell}, to the hollow of glowing caps. ${N.mother} is at the bottom of all this.`,
  lantern: `The great lantern was always lit from ${N.watch}. One arrow, with fire on it. We will be on the green.`,
};

/**
 * What each of the folk says when talked to, by stage: 'wake' (before the briefing), 'siege' (the beacons),
 * 'hunt' (the camp and the lair), 'lantern' (the last stand), 'after'. Lists rotate.
 */
export const LINES = {
  alder: {
    after: [
      'A thousand years of lanterns, and it took one arrow. Rest, warden.',
      'I have started the count of the dead. I will finish it in daylight.',
      'The young ones have never seen a dawn. They keep asking if it is safe to look.',
    ],
  },
  wick: {
    wake: ['Every wick in the hall is cold. I tried them all twice.', 'Do not ask me how. Lanterns do not all die in one breath.'],
    siege: [
      'Each beacon you light, I can coax a few more of ours back.',
      'My taper is ready. Bring me a flame worth carrying.',
      'A lantern keeper with no lanterns. Find me some work, warden.',
    ],
    hunt: ['The hall is lit. It is the rest of the wood I worry about.', 'I keep them trimmed. You keep them worth trimming.'],
    lantern: ['The great lantern is beyond my taper. It wants fire from on high.'],
    after: ['I have nothing left to light. I never thought I would say that.', 'Look at them. Every one. I may weep, and you will say nothing.'],
  },
  bramble: {
    wake: ['Two on the pallets I can save. The rest I can only cover.'],
    siege: ['Come back bleeding and I will patch it. Come back dead and I will be cross.', 'I am out of clean linen. I am not out of hands.'],
    hunt: ['The freed ones walk and talk. Some of them even sleep.', 'Spider silk makes a good bandage. Do not tell the others.'],
    lantern: ['Go on. I will keep them alive long enough to see it.'],
    after: ['My pallets are empty. Leave them that way.', 'You look terrible. Sit. That is not a request.'],
  },
  pip: {
    wake: ['I hid in the arrow crate. I am not proud of it.'],
    siege: ['I can carry arrows. I can count them too.', 'When I am tall enough I am getting a bow. A big one.'],
    hunt: ['Is it true about the chief? That half his face is iron?', 'I sharpened these myself. Mostly.'],
    lantern: ['One arrow. That is all it takes? I brought you the straightest one.'],
    after: ['I am keeping the crate. It was a good crate.', 'Teach me the long shot. I will hold very still.'],
  },
  warden: {
    siege: ['Nothing gets through this gap while I stand in it.', 'I can still feel the silk on my face.', 'Light them all, sister. We hold here.'],
    hunt: ['Go and finish it. The stakes are ours.', 'If the chief comes this way he will find a spear.'],
    lantern: ['We will be watching from the green.'],
    after: ['Daylight. I had forgotten what colour the moss was.', 'I will stand my watch. Old habits.'],
  },
  toad: {
    wake: ['Dark, is it? It was always dark down here. Welcome.'],
    siege: ['I have sat on this rock since before your hall had a roof.', 'Everything ends up in the mere. I just wait.'],
    hunt: ['Trophies, archer. Bring me trophies and I talk.', 'The big one in the hollow. She is older than I am. Almost.'],
    lantern: ['One more light. You people never know when to stop.'],
    after: ['Too bright. I shall have to find a deeper puddle.', 'You did it. I had a wager with a pike that you would not.'],
  },
};

/** the story's own cards and captions, by moment */
export const BEATS = {
  // the opening (captions over the cutscene)
  intro: [
    `For a thousand years the silver lanterns of ${N.hall} held the dark of ${N.wood} back.`,
    'Tonight they went out.',
    `${cap(N.brood)} came down out of the canopy. Half the hall went into the webs.`,
  ],
  introWake: 'Cold. The great lantern is cold.',
  // the hall
  swarm: ['They are over the stakes!', 'More of them. Hold, warden!', 'The last of the nest. Do not let one past!'],
  swarmDone: 'That is the last of them. The beacon, warden. Strike a light.',
  heal: ['Hold still.', 'There. You will scar, but you will walk.'],
  healFull: 'You are whole. Stop wasting my thread.',
  refill: ['Twenty-four. I counted twice.', 'Full again. Try to bring some back.'],
  refillFull: 'Your quiver is full. Come back when it is not.',
  // beacons (Sorrel, as each one lights)
  lit: {
    green: 'One. Burn, and keep burning.',
    stump: `Two. ${cap(N.watch)} has its eye again.`,
    toad: 'Three. Even the mere remembers light.',
    pinecone: 'Four. Let them see that from their camp.',
    web: 'Five. All five. Now the dark gets smaller.',
  },
  fire: 'I have fire now. Any flame that burns will light my arrows.',
  notYet: 'The dark takes it back. Not this one yet.',
  greatDead: 'Cold glass. A thousand years, and one night put it out.',
  greatWants: `It wants fire from ${N.watch}. It was always lit from there.`,
  // the wardens in the cocoons
  freed: {
    c0: `${N.sorrel}? I heard them eat the others. Go. I can walk.`,
    c1: 'Air. Give me a spear and point me at the hall.',
    c2: 'Is the hall still ours? Then I am not done.',
    cage: 'They were saving me for the chief. Kill him for me.',
  },
  husk: { c3: 'Too late. Sleep, sister.', c7: 'Nothing left in this one but bones.' },
  burnt: 'Fire on the silk. Too close. Plain arrows on the threads.',
  // the mere
  toadAsk: [
    'An archer. Still breathing. How dull for the spiders.',
    'You want my stones. My stones want a toll.',
    "A hunter's eye. There is one in the reeds behind you. Do hurry, it has seen you.",
  ],
  toadWait: "No eye, no stones. The hunter, archer.",
  toadPaid: ['Still warm. Good.', 'Watch the water. The old stones remember the way.'],
  toadRock: 'Light your bowl and go. The drowned do not care for company.',
  toadJaw: ['Half a jaw. I knew the other half.', 'A secret for it, then. The old moon lies on my water at midnight. Shoot it.'],
  drowned: 'Something is coming up out of the mere.',
  // the tower
  towerSee: 'A torch bearer. Kill him and his fire is mine.',
  towerSnuff: 'He put it out. The torch bearer dies first.',
  towerClear: 'His oil burns well. The old brazier has caught. Take fire and aim high.',
  // the Shroud
  gate: 'Burn. All of it.',
  drop: 'They are dropping out of the web.',
  // the camp and the road
  campDone: `The chief is not here. East, along ${N.road}, through ${N.log}.`,
  door: 'A dead warden left her quiver here. She will not mind.',
  skarnWake: 'Another warden for the spit. Ride her down!',
  skarnTrap: 'The log! Bring it down on him.',
  skarnGuard: 'His iron turns it. Wait for the charge to pass, then shoot.',
  skarnDead: 'Half a jaw. Now none.',
  jaw: `Iron, and still warm. ${N.toad} pays for trophies.`,
  // the lair
  lairDoor: 'This is where they took them. Quiver full. Fire lit.',
  motherWard: 'The silk turns it. I have to get closer.',
  motherWake: 'Eyes first. Then the belly, when she rears.',
  motherGuard: 'She is pulling back to her nest. Finish it.',
  motherRear: 'She rears. The belly. Now.',
  motherDead: `It is done. ${N.mother} is dead.`,
  // the last stand
  lanternCall: `Come home, ${N.sorrel}. One thing is left to light.`,
  finale: {
    loose: 'One arrow.',
    great: 'Look. Look at it.',
    wave: 'Every lantern. Every one.',
    dawn: 'And for the first time, dawn came down through the canopy.',
  },
};

/** the closing card */
export const CARD = {
  title: 'First light',
  line: `The lanterns of ${N.hall} burn again. ${cap(N.wood)} is only a wood.`,
  alt: 'The wood at dawn, every lantern lit, the webs burning off',
};

/** who Old Toad answers, in order (the story keeps the list; other modules may add to it: story.toad.add) */
export const TOAD_ANSWERS = ['story:toll', 'story:trophy', 'eggs:toll'];

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
