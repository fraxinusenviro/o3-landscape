/* OZONE — THE CITY'S PEOPLE (2.3): who the people on the sidewalks are and what they say. Plain data and arithmetic, no DOM or
 * GL: cityactivity.js moves the people, islandflight.js draws them and shows the talk.
 *
 * TONE. Everyone has one of five manners, from polite to unhinged. A city has every kind; its setting `manner` (city.js) says
 * which most of its people have, and `random` picks that one from the city's own seed.
 *   OzoneCityPeople.majority(city)         → the tone most people here have
 *   OzoneCityPeople.meet(city, u, role, sex) → a person from a draw u (0–1): { name, tone, trade, … }; role: `camp` or `street` for
 *                                            someone who lives outdoors (citywear.js), who has a conversation of their own
 *   OzoneCityPeople.talk(person, place)    → { line, choices, choose(i), over }: the conversation; choose() moves it on
 *   OzoneCityPeople.keys(line)             → [[from, to]] what in a line is worth finding again: the distances
 * ONE WAY (2.4). About a third of people do not stop to be asked things (`brief`): they say one useful or odd thing and are over.
 * place: { town, street, hour, wet, heading (radians, 0 north), sights: [{ name, dx, dz }], colour } */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneCityPeople = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const TONES = ['polite', 'chatty', 'gruff', 'eccentric', 'unhinged'], MANNERS = ['random', ...TONES]; // named for the settings in city.js MANNER_LABEL
  const hash = (n) => { n = Math.imul(n ^ (n >>> 15), 2246822507); n = Math.imul(n ^ (n >>> 13), 3266489909); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const rng = (seed) => { let k = Math.floor(seed) >>> 0; return () => hash(k = (k + 0x9e3779b9) >>> 0); };
  const seedOf = (city) => { const c = (city && city.settings) || city || {}; return ((c.arch | 0) * 7919 + (c.pop | 0) * 31 + (c.orient | 0)) >>> 0; };
  function majority(city) { const c = (city && city.settings) || city || {}; return TONES.includes(c.manner) ? c.manner : TONES[Math.floor(hash(seedOf(city) + 77) * TONES.length)]; }
  /** How many of each tone: over half have the city's own, the rest are spread over the others, the nearer ones likelier. */
  function mix(main) { const m = TONES.indexOf(main), w = TONES.map((_, i) => (i === m ? 0 : 1 / (1 + Math.abs(i - m) * .6))), s = w.reduce((a, b) => a + b, 0); return w.map((v, i) => (i === m ? .56 : .44 * v / s)); }

  const FIRST = 'Aisha Mateo Ingrid Kwame Mei Lucía Tomasz Priya Omar Freya Hiroshi Zanele Rafael Leila Dmitri Ximena Kofi Noor Matteo Siobhan Arjun Yuki Fatima Luca Chidi Anika Emeka Sofia Tariq Linh Björn Camila Rashid Eun-ji Petra Diego Amara Viktor Sunita Jamal Elif Nikos Marisol Bao Colette Isaac Farah Andrzej Imani Kenji Paloma Yusuf Greta Thiago Nadia Winston Keala Marcus Shira Goran Adaeze Felix Mariam Joaquín Saoirse Ravi Beatriz Tenzin Odette Malik Hana Cyrus Zofia Desmond Ayesha Ruben Mina Oleksandr Thandiwe Grace Hugo Parisa Samuel Ngozi Emre Alma Quentin Lakshmi Pablo Vera Jin Miriam Dante Ruth'.split(' ');
  // The names that go with the figures of citizens.js (its CAST says which); the rest go with the others, and these few with either.
  const HERS = new Set('Aisha Ingrid Mei Lucía Priya Freya Zanele Leila Ximena Siobhan Fatima Anika Sofia Linh Camila Eun-ji Petra Amara Sunita Elif Marisol Colette Farah Imani Paloma Greta Nadia Keala Shira Adaeze Mariam Saoirse Beatriz Odette Hana Zofia Ayesha Mina Thandiwe Grace Parisa Ngozi Alma Lakshmi Vera Miriam Ruth'.split(' ')), EITHER = new Set('Noor Yuki Tenzin Jin'.split(' '));
  const LAST = 'Okafor Nakamura García Haddad Kowalski Nguyen Lindqvist Sharma Oyelaran Rossi Petrov Kim Silva Cohen Hassan Papadopoulos Chen Müller Mbeki Fernández Yılmaz Singh Novak Adeyemi Tanaka Dubois Rahman Johansson Morales Ibrahim Campbell Santos Levy Wójcik Tran Bianchi Osei Patel Horvat Khoury Reyes Andersen Diallo Park Ferreira Shevchenko Ahmadi Murphy Castillo Wong Bergström Achebe Moreau Karimi Jackson Suzuki Dlamini Vargas Schneider Iyer Popescu Abdi Kaur Torres O’Brien Zhang Mendoza Hakimi Visser Kamau Laurent Bautista Washington Eriksen Demir Bose Marchetti Sato Baptiste Klein'.split(' ');
  const BYNAME = ['the Third', 'of the Lagoons', '(formerly two people)', 'the Undefeated', 'Esquire, Maybe', 'the Tall in Spirit', '“No Refunds”', 'the Loud'];
  const TRADES = ['ferry deckhand', 'line crew electrician', 'baker', 'surveyor', 'bus driver', 'music teacher', 'dockworker', 'pharmacist', 'roofer', 'librarian', 'welder', 'wetland ecologist', 'parking officer', 'nurse', 'cook', 'plant operator', 'postal carrier', 'plumber', 'student', 'retired bookkeeper', 'meter reader', 'carpenter', 'journalist', 'town clerk'];

  function meet(city, u, role, sex) {
    const r = rng(seedOf(city) + Math.floor(u * 4294967295)), p = mix(majority(city)); let t = r(), tone = 0; while (tone < 4 && t > p[tone]) t -= p[tone++];
    const pick = (a) => a[Math.floor(r() * a.length)], drawn = r(), names = sex ? FIRST.filter((n) => EITHER.has(n) || HERS.has(n) === (sex === 'f')) : FIRST, first = names[Math.floor(drawn * names.length)], last = pick(LAST);
    const P = { first, name: first + ' ' + (TONES[tone] === 'unhinged' && r() < .45 ? pick(BYNAME) : last), tone: TONES[tone], trade: pick(TRADES), seed: Math.floor(r() * 4294967295), patience: [4, 5, 2, 4, 3][tone], met: 0, told: 0 };
    P.brief = r() < (role ? .2 : .35); if (role) { P.role = role; P.was = P.trade; P.name = first + ' ' + last; P.trade = role === 'camp' ? 'lives at the camp' : 'living outside for now'; }
    return P;
  }

  /* What they say. {…} is filled in from the place and the person. Each tone: greetings (first, and when met before), then an
   * answer to each thing that can be asked; `tales` are small scripts: [what they say, what the user may answer, what they say …]. */
  const SAY = {
    polite: {
      hello: ['Good {part}. Can I help you with something?', 'Oh, hello there. Lovely {part}, isn’t it?', 'Good {part}! Pardon me, was I in your way?'], again: ['Hello again. Nice to see you.', 'Ah, we meet again. How are you getting on?'],
      how: ['Very well, thank you for asking. And yourself?', 'I can’t complain. The walk does me good.', 'Quite well, thanks. It is kind of you to ask.'],
      work: ['I’m a {trade}. It keeps me busy, and the people are good.', 'I work as a {trade}, just off {street}. Twelve years this spring.'],
      town: ['{town} is a fine place. {fact} People look out for each other here.', 'You’ve picked a good day for {town}. {fact}'],
      way: ['Of course. {route} You can’t miss it.', 'Certainly. {route} Mind the crossing on the way.'],
      kind: ['Oh! Thank you. That’s made my {part}.', 'This old {colour} thing? You are very kind.'],
      rude: ['I beg your pardon?', 'There’s no call for that, surely.', 'I’d rather we kept this civil.'], leave: ['I think I’ll be on my way. Good {part}.', 'I’m sorry, I don’t care to continue this.'],
      bye: ['Take care now. Enjoy your {part}.', 'It was a pleasure. Safe travels.'],
      tales: [['They’ve asked for volunteers to plant trees along {street}. I’ve put my name down.', 'That’s good of you', 'It’s only a Saturday. In twenty years there’ll be shade, and nobody will remember the digging.', 'I’d remember', 'Then that’s one person. That’s plenty.'],
        ['I found a glove this morning and set it on the nearest bench. Someone will be glad of it.', 'Just one glove?', 'Just the one. A left. I check on it each time I pass.'],
        ['The council is consulting on the new bench colour. There were four hundred submissions.', 'What did you ask for?', 'Green. Politely.']]
    },
    chatty: {
      hello: ['Hey, hi! You’re new, aren’t you? I know everybody on {street}.', 'Well hello! You look like someone who’d stop and talk. Good.', 'Hi there! Gorgeous {part}. Are you visiting? Moving? Hiding?'], again: ['You’re back! I was just telling someone about you.', 'There you are! Did you find it? Did you eat?'],
      how: ['Oh, I’m great. My knee’s bad, my sister’s worse, and the cat’s on a diet. You?', 'So good. Well, tired. Well, good and tired. How are YOU?'],
      work: ['I’m a {trade}! You’d think it’s dull, but the things I hear…', '{Trade}. My mother wanted a dentist. We don’t discuss it.'],
      town: ['Oh, {town}! {fact} And don’t get me started on the parking.', 'Born here, me. {fact} Everyone’s cousins, so watch what you say.'],
      way: ['Ooh, I know this one. {route} Say hi to whoever’s there, tell them {first} sent you!', '{route} Or walk with me and I’ll take you the long way, with commentary.'],
      kind: ['Stop it! No, go on. The {colour} was on sale, can you believe it?', 'You’re my favourite person today, and I’ve met eleven.'],
      rude: ['Ouch! Somebody skipped breakfast.', 'Wow. Okay. I’m telling everyone, you know.', 'You don’t mean that. Do you mean that?'], leave: ['Well! I’ve got four people to tell about this. Bye!', 'Nope. Not today. Bye-bye.'],
      bye: ['Already? Fine, go. Text me! You don’t have my number. Never mind!', 'Bye! Mind the curb, everybody trips on that one!'],
      tales: [['You didn’t hear this from me, but the bakery changed its flour.', 'No!', 'YES. In March. My neighbour cried. I said it’s bread, Lorraine. But I cried too.', 'Is it still good?', 'It’s delicious. That’s what makes it so upsetting.'],
        ['So the couple in the corner house bought the same car. Same model, same colour, two weeks apart.', 'Did they plan it?', 'They hadn’t spoken in a month! They’re speaking now. About the car.'],
        ['Somebody has been watering the planters at night. Nobody knows who.', 'Is it you?', 'I… could we not do this on {street}?', 'Your secret is safe', 'You’re an angel. The geraniums say thank you.']]
    },
    gruff: {
      hello: ['What.', 'Yeah? Make it quick.', 'If you’re selling something, no.'], again: ['You again.', 'Thought we were done.'],
      how: ['Standing. So, fine.', 'Been worse. Been better. Next question.'],
      work: ['{Trade}. Somebody has to.', 'I’m a {trade}. No, I can’t look at yours for free.'],
      town: ['{town}. {fact} It’s a town. It’s got roads.', 'It’s all right. {fact} Was better before they fixed it.'],
      way: ['{route} That’s it. That’s the directions.', '{route} Don’t ask me about parking.'],
      kind: ['It’s a {colour} shirt.', 'Hm. …Thanks.'],
      rude: ['That all you’ve got?', 'Say it again, slower. I’ll wait.', 'Heard better from a gull.'], leave: ['We’re done here.', 'Go bother a pigeon.'],
      bye: ['Finally.', 'Mm. Watch the road.'],
      tales: [['They dug up {street} again. Third time.', 'What for?', 'Looking for what they left in it the second time.', 'Did they find it?', 'Found a shovel. Wrong shovel.'],
        ['You see that pole? Leans. I’ve told them it leans.', 'It looks straight to me', 'Then you lean.'],
        ['Kid asked me for advice yesterday.', 'What did you say?', 'Said buy good boots. Whole speech. Kid was moved.']]
    },
    eccentric: {
      hello: ['Ah! You’re exactly on time. I wasn’t expecting you.', 'Shh. Listen. No, it’s gone. Hello!', 'Good {part}. I’m counting windows. You may speak on the even ones.'], again: ['You came back! The pigeon owes me money.', 'We’ve met. Or we will. The tenses are slippery on {street}.'],
      how: ['Marvellous. I’ve been practising standing, and I think it shows.', 'I am roughly seventy percent {part}.'],
      work: ['I’m a {trade} by day. By night, a sleeping {trade}.', '{Trade}. Self-taught. The certificate is in crayon, but it is laminated.'],
      town: ['{town} is a dream the harbour is having. {fact}', 'Between us, {town} is slightly larger on Tuesdays. {fact}'],
      way: ['{route} If you reach the smell of toast, you’ve gone too far into someone’s house.', 'Follow your left ear. Or: {route}'],
      kind: ['It’s {colour} on the outside only. I respect that you noticed.', 'Thank you. I grew it from a smaller coat.'],
      rude: ['How refreshing! Most people whisper that.', 'I’ll write that down. In pencil.', 'You have a very pointy aura. Try soup.'], leave: ['The windows are odd now. I must go.', 'I forgive you on behalf of my hat.'],
      bye: ['Farewell! Walk like nobody is counting!', 'Goodbye. Remember: the third lamp post is shy.'],
      tales: [['I’ve named all the traffic cones between here and the corner.', 'What’s that one called?', 'Which? That’s a hydrant. Honestly. That’s Deborah.', 'Hello, Deborah', 'She doesn’t speak while on duty.'],
        ['I’m writing a history of {street}, told entirely by its puddles.', 'How far along are you?', 'It evaporated. The second draft is due when it rains.'],
        ['Do you ever feel that the lamp posts bow, a little, when nobody important is watching?', 'Yes, actually', 'Then you’re one of us. There’s no newsletter. We just nod.', 'Should I nod now?', 'You already did.']]
    },
    unhinged: {
      hello: ['THERE you are. Did the gulls follow you? DID THEY?', 'I have ONE rule on {street} and you’re standing on it!', 'HA! A person! I had you down as a mailbox!', 'Don’t move. There’s a bench behind you and it’s been moving all morning.'], again: ['YOU! I dreamt about your shoes!', 'I told them you’d be back. They said “who are you talking to”. WELL.'],
      how: ['I had nine coffees and I can hear the substation THINKING!', 'Tremendous! I haven’t blinked since the parade! There was no parade!'],
      work: ['I’m a {trade}! Nobody hired me! NOBODY CAN STOP ME!', '{Trade}! Twenty years! Lost the building twice!'],
      town: ['{town}? That’s what THEY call it. {fact} WAKE UP!', 'I am the mayor of {town}. Not legally. SPIRITUALLY. {fact}'],
      way: ['{route} Run the last part. It knows if you walk.', 'NOBODY goes there and comes back the same height! {route}'],
      kind: ['It’s {colour} because of the INCIDENT! Thank you!', 'You LIKE it? Take it! No! It’s holding me together!'],
      rude: ['FINALLY! Some honesty! Sit down, you’re family now!', 'I’ve been insulted by a LIGHTHOUSE, friend. Try harder!', 'Say that to the pigeons! They have a UNION!'], leave: ['I have to go! I left a goose in charge!', 'THIS CONVERSATION IS NOW A PARKING LOT! GOODBYE!'],
      bye: ['GO! Before the crosswalk changes its mind!', 'Remember me as I was! Four minutes ago!', 'BYE! If anyone asks, I was a planter!'],
      tales: [['The manhole covers are getting ROUNDER. I’ve been measuring.', 'Weren’t they always round?', 'That’s what a manhole cover WOULD say!', 'I’m not a manhole cover', '…Show me your edges.'],
        ['I challenged the bus to a race. It STOPPED. At every stop. Out of RESPECT.', 'So you won?', 'I’m still running! This is me running! LOOK AT ME GO!'],
        ['You see that power line? If you hum the right note it hums back. We’ve been engaged since June.', 'Congratulations?', 'It’s complicated. There’s a transformer.', 'I’m so sorry', 'Don’t be. The voltage was never there.'],
        ['A gull took my sandwich, so I took its JOB. I stand on the wharf now. I SCREAM.', 'How’s the pay?', 'Fries! ALL FRIES!']]
    }
  };
  /* What the ones who do not stop have to say. */
  const ADVICE = {
    polite: ['Do mind the curb just there. It’s caught me twice.', 'If you’re walking far, the shady side of {street} is kinder this {part}.', 'A small tip: the second bench gets the sun.', 'You may want to keep right along here. The cyclists do appreciate it.', '{route} I only mention it because everyone asks.', 'I’d carry an umbrella, if I were you. I always regret not having one.'],
    chatty: ['Can’t stop! But get the soup, not the sandwich. THE SOUP.', 'Love to chat, I’m so late. {fact} Okay, bye!', 'Quick one: never park by the corner. My cousin. Three tickets.', 'Oh! {route} You looked like you were wondering. Bye!', 'If a man with a clipboard waves at you on {street}, wave back and keep moving.'],
    gruff: ['Boots. Buy good ones.', 'Look both ways. Nobody else will.', '{route} You were going to ask.', 'Don’t feed the gulls.', 'Truck route. Stay off the road.', 'Puddle’s deeper than it looks.'],
    eccentric: ['Never trust a hydrant that’s been painted twice.', 'Walk on the seams, not the slabs. The slabs are resting.', 'It will rain on the left side of {street} first. Plan accordingly.', 'If a crow nods, nod. It costs nothing and they keep records.', '{fact} I read that in a cloud.'],
    unhinged: ['DON’T LOOK AT THE THIRD WINDOW. You looked. It’s fine. It’s FINE.', 'BUY BREAD! No reason! BUY IT!', 'If the light turns green, ASK IT WHY!', 'The pigeons vote on THURSDAY! Be NICE to them!', '{route} TELL NO ONE I HELPED!', 'KEEP YOUR SHOES ON! That’s all! That’s the WHOLE THING!'],
    outside: ['Careful on that corner after dark. Cars don’t slow down.', 'If you’ve got a minute sometime, the shelter’s always short of socks.', 'Storm coming. You can smell it. Get home if you can.', 'Thanks for looking at me when you walked by. Most don’t.', 'Library’s warm till eight, if you ever need it.']
  };
  /* THOSE WHO LIVE OUTDOORS (citywear.js): people with a past, neighbours and opinions like anyone's. {was}: what they did. */
  const OUTSIDE = {
    hello: ['Hey there. You all right?', 'Hello. Don’t mind the mess, it’s been a long week.', 'Oh, hi. Not many people stop.', 'Good {part}. Pull up some curb.'], again: ['Hey, you came back.', 'Good to see you again. Still here, as you can tell.'],
    how: ['Tired, mostly. You don’t really sleep out here, you sort of wait.', 'Not bad today. It’s dry, and somebody left coffee.', 'Cold gets in your hands first. But I’m all right. Thanks for asking.', 'Better than yesterday. That’s the whole game, better than yesterday.'],
    story: ['I was a {was}. Then I got hurt, then the rent went up, and those two things met in the middle.', 'They sold the building. I had sixty days, and everything else in {town} was double.', 'Marriage ended, couch ran out, truck died. In that order. I keep meaning to have a better story.', 'I was a {was} for eleven years. You’d be surprised how short the road is from there to here.'],
    day: ['You walk a lot. Everything that helps is on a different side of town from everything else.', 'Mornings I get washed at the pool, then the library. Evenings are long.', 'We take turns watching the stuff. That’s what a camp is, really. Someone to watch your stuff.', 'Moving, mostly. Somebody asks you to move, so you move. Then somebody asks you there.'],
    help: ['An apartment. I know that sounds like a joke. It isn’t complicated, though.', 'Dry socks. Honestly. And a place to lock a bag up, so I could go to an interview without it.', 'An address. You can’t get a job without one, and you can’t get one without a job.', 'People saying hello, like this. And housing. But hello is free.'],
    give: ['That’s kind. Thank you. I’ll get something hot.', 'You didn’t have to do that. Thank you, really.', 'Thanks. I’m going to split that with my neighbour in the next tent.'], given: ['You’ve done plenty already. Keep it for the bus.', 'No, no, you’re good. Go on.'],
    town: ['{town}? {fact} I still like it, you know. It’s home.', 'There are good people on {street}. The woman from the bakery knows all our names.'], bye: ['Take care of yourself. Thanks for stopping.', 'See you around. I’ll be here. Hopefully not for long.', 'Bye now. Stay warm.']
  };
  const OUTSIDE_MENU = [['how', 'How are you doing?'], ['story', 'How did you end up here?'], ['day', 'What’s a day like?'], ['help', 'What would help?'], ['town', 'What’s it like here?'], ['give', 'Can I give you something?'], ['bye', 'Take care']];
  const FACTS = {
    any: ['Mind {street} when the bars let out.', 'The best light is around supper time.', 'The buses mostly come.'],
    maritime: ['The bright clapboard was so the boats could find home.'], mediterranean: ['It’s all stucco and tile; keeps the heat out.'], modern: ['It’s all glass now. You can see right into the meetings.'], industrial: ['Half of it was mills and sheds once.'],
    plant: ['Those stacks are the power plant. You stop noticing them.'], lagoons: ['The lagoons are out past the edge. You’ll know when the wind turns.'], old: ['Some of these streets are older than the maps.'], big: ['It’s grown so much, I get lost on my own street.'], small: ['It’s small. Say something on {street} and it beats you home.']
  };
  const part = (h) => (h < 5 || h >= 21 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening');

  /** The way to a sight, from someone facing `heading`: how far, which way from here, and by compass. */
  function route(q, heading) {
    const d = Math.hypot(q.dx, q.dz), a = Math.atan2(q.dx, -q.dz), rel = Math.atan2(Math.sin(a - heading), Math.cos(a - heading)), turn = Math.abs(rel) < .5 ? 'straight ahead of you' : Math.abs(rel) > 2.5 ? 'back behind you' : rel > 0 ? 'off to your right' : 'off to your left';
    const compass = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(a / (Math.PI / 4) + 8) % 8], far = d < 120 ? 'It’s right here' : d < 950 ? 'It’s about ' + Math.round(d / 50) * 50 + ' metres' : 'It’s ' + (d / 1000).toFixed(1) + ' kilometres, a proper walk';
    return `The ${q.name}? ${far}, ${turn}, to the ${compass}.`;
  }

  const keys = (line) => { const out = [], re = /\d[\d.]* (?:kilo)?metres/g; let m; while ((m = re.exec(line))) out.push([m.index, m.index + m[0].length]); return out; };

  function talk(P, place) {
    const W = P.say || (P.role ? OUTSIDE : SAY[P.tone]), r = rng(P.seed + P.met * 101 + 5), used = new Map(), L = place || {};
    const pick = (list, key) => { let i = Math.floor(r() * list.length); if (list.length > 1 && used.get(key) === i) i = (i + 1) % list.length; used.set(key, i); return list[i]; };
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    const facts = [...FACTS.any]; for (const t of L.tags || []) if (FACTS[t]) facts.push(...FACTS[t], ...FACTS[t]);
    const fill = (s, extra) => { const v = { part: part(L.hour == null ? 12 : L.hour), town: L.town || 'this town', street: L.street || 'this street', trade: P.trade, Trade: cap(P.trade), first: P.first, was: P.was, colour: L.colour || 'plain', ...extra }; let out = s; for (let n = 0; n < 2; n++) out = out.replace(/\{(\w+)\}/g, (m, k) => (k === 'fact' ? pick(facts, 'fact') : v[k] == null ? m : v[k])); return out; };
    const C = { person: P, line: '', choices: [], over: false, choose }; let tale = null, sights = false;
    const MENU = P.menu ? P.menu : P.role ? OUTSIDE_MENU : [['how', 'How are you?'], ['work', 'What do you do?'], ['town', 'What’s it like here?'], ['way', 'Which way to…'], ['tale', 'Any news?'], ['kind', 'I like your clothes'], ['rude', 'You’re in my way'], ['bye', 'Goodbye']];
    const menu = () => { C.choices = MENU.filter(([k]) => k !== 'way' || (L.sights || []).length).map(([id, label]) => ({ id, label })); };
    const end = (line) => { C.line = line; C.choices = []; C.over = true; };
    function choose(i) {
      const c = C.choices[i]; if (!c || C.over) return C; C.chosen = c.id === 'sight' ? 'way' : c.id;
      if (sights) { sights = false; if (c.id !== 'back') C.line = fill(pick(W.way, 'way'), { route: route(c.sight, L.heading || 0) }); menu(); return C; }
      if (tale) { // on with the story, or away from it
        if (c.id === 'on') { C.line = fill(tale[0]); tale = tale.slice(1); if (tale.length > 1) C.choices = [{ id: 'on', label: tale[0] }, { id: 'back', label: 'Anyway…' }]; else { tale = null; menu(); } if (tale) tale = tale.slice(1); return C; }
        tale = null; menu(); if (c.id === 'back') return C;
      }
      if (c.id === 'bye') { end(fill(pick(W.bye, 'bye'))); return C; }
      if (c.id === 'give') { C.line = fill(pick(P.given ? W.given : W.give, P.given ? 'given' : 'give')); P.given = true; menu(); return C; }
      if (c.id === 'way') { sights = true; C.line = P.tone === 'gruff' ? 'Where.' : P.tone === 'unhinged' ? 'WHERE? Choose carefully!' : 'Where are you headed?'; C.choices = L.sights.slice(0, 5).map((q) => ({ id: 'sight', label: 'The ' + q.name, sight: q })).concat({ id: 'back', label: 'Never mind' }); return C; }
      if (c.id === 'tale') { const t = W.tales[(P.seed + P.told++) % W.tales.length]; C.line = fill(t[0]); if (t.length > 2) { tale = t.slice(2); C.choices = [{ id: 'on', label: t[1] }, { id: 'back', label: 'Anyway…' }]; } else menu(); return C; }
      if (c.id === 'rude') { P.patience--; if (P.patience <= 0) { end(fill(pick(W.leave, 'leave'))); C.left = true; return C; } } else if (c.id === 'kind') P.patience = Math.min(5, P.patience + 1);
      C.line = fill(pick(W[c.id], c.id)); menu(); return C;
    }
    if (P.brief) { // one thing, a new one each time they are met, and on their way
      const near = (L.sights || [])[0], all = (P.say ? P.say.brief : ADVICE[P.role ? 'outside' : P.tone]).filter((s) => near || !s.includes('{route}')); C.brief = true; end(fill(all[(P.seed + P.met++) % all.length], { route: near ? route(near, L.heading || 0) : '' })); return C;
    }
    C.line = fill(pick(P.met ? W.again : W.hello, 'hello')); P.met++; if (P.patience <= 0) P.patience = 1; menu(); return C;
  }
  return { TONES, MANNERS, SAY, ADVICE, OUTSIDE, majority, mix, meet, talk, route, keys };
});
