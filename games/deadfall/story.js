/* DEADFALL — THE WORDS: how the island came to this, who else is on it, what is asked of the player and what is said on the radio.
 * Data only. The missions' steps are read by rules.js (Quest); the places they name are found by world.js (plan). */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.DeadfallStory = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const TITLE = 'Deadfall', TAG = 'Two winters after the timber came ashore.';
  /** How it came to this: read on the lobby and in the journal. */
  const BACKSTORY = [
    'Deadfall is what foresters call the trees that died standing and came down by themselves. Two winters ago a freighter put into this island with a hold full of it: salvage timber, grey right through, bought cheap from somewhere nobody would name.',
    'Something lived in the wood. The mill hands went first, then the town. The rot does not kill. It takes what is behind the eyes and leaves the rest walking. The islanders call them the fallen, because that is the word they already had.',
    'The mainland cut the cable in the first month and scuttled the ferry at its berth in the second. There has been no boat since. What is left of the island has sorted itself into three.',
    'You run for the Cannery: forty people behind a loading door, and a harbourmaster called Ostrander who still keeps a log. The Cordon is the garrison that was left behind when the quarantine stopped answering its own radio; it still enforces it. The Tallymen strip the town street by street and count everything they take, people included.',
    'There is one transmitter on the island that might still reach the mainland, on the high ground. Ostrander thinks a boat would come for the right signal. Nobody else thinks about it at all.',
  ];
  const PEOPLE = { ostrander: 'Ostrander', sergeant: 'Sergeant Vale', counter: 'The Counter' };
  const FACTIONS = {
    cordon: { name: 'The Cordon', short: 'Cordon', colour: '#6fa8dc', camp: 'Checkpoint Nine', gate: 'The duty sergeant', say: 'What is left of the quarantine garrison. Disciplined, well armed, short of medicine. They warn once.',
      warn: ['Quarantine line. Turn around.', 'That is far enough. Back the way you came.', 'Last warning. Step back from the wire.'], fight: ['Contact! Contact!', 'Breach on the line!', 'Put them down!'], calm: ['Move along.', 'Eyes open out there.', 'You have a pass today. Do not waste it.'], dead: ['Fallen at the wire!', 'Hold the line!'] },
    tally: { name: 'The Tallymen', short: 'Tallymen', colour: '#e0903c', camp: 'The Counting Yard', gate: 'The Counter', say: 'Wreckers. They strip the town and keep a ledger of every nail. They will trade with anyone, and rob anyone they have not traded with.',
      warn: ['This yard is counted. You are not in the book.', 'Walk on, runner. Everything here has an owner.', 'One more step and you go in the ledger.'], fight: ['Strip them!', 'That one is ours now!', 'Mark it down: one runner!'], calm: ['Got anything worth counting?', 'Scrap buys bread.', 'You are in the book. Stay in it.'], dead: ['Rot in the yard!', 'Count them as they drop!'] },
  };
  /** Places, as they are named on the map and in what is asked. */
  const PLACES = { home: 'The Cannery', drop: 'The supply drop', market: 'The market', clinic: 'The dispensary', depot: 'The fuel cage', mast: 'The transmitter', pier: 'The long pier', truck: 'The truck', cordon: 'Checkpoint Nine', tally: 'The Counting Yard', nest: 'A nest', wreck: 'A wreck worth searching', cache: 'Something left behind' };
  /** The missions. `radio` is said when one begins; `done` when it is finished. give: what finishing it puts in the pack. */
  const MISSIONS = [
    { id: 'breathing', title: 'Still Breathing', brief: 'Ostrander has left a bundle for you a street from the Cannery. Take what is in it, and find out whether you can still do this.',
      radio: 'Runner, this is Ostrander. You are logged as alive, so prove it. There is a bundle on the kerb, marked. Then put four of them down, with the bar if you want to stay quiet.', done: 'Four in the log. Come back to the door; there is work.',
      steps: [{ do: 'search', at: ['drop'], n: 1, text: 'Take what is in the supply drop' }, { do: 'kill', n: 4, text: 'Put down four of the fallen' }, { do: 'reach', at: 'home', r: 9, text: 'Go back to the Cannery' }], points: 600, xp: 60, give: [['bandage', 1]] },
    { id: 'goods', title: 'Dry Goods', brief: 'Forty people eat every day. The market has not been picked clean, because the market is where they all went on the first night.',
      radio: 'We are down to four days of food. Three shops in the market still have their shutters down. Open them. Bring back six rations, however you come by them.', done: 'That is another week. The children have stopped asking when.',
      steps: [{ do: 'search', at: ['market0', 'market1', 'market2'], n: 3, text: 'Search the three shops in the market' }, { do: 'have', item: 'ration', n: 6, text: 'Carry six rations' }, { do: 'give', at: 'home', item: 'ration', n: 6, text: 'Bring the food to the Cannery' }], points: 1400, xp: 120, give: [['pistol', 1], ['9mm', 12]] },
    { id: 'fever', title: 'What the Pharmacist Kept', brief: 'There is fever at the Cannery, the ordinary kind, which kills as well as any. The dispensary is inside the Cordon’s wire.',
      radio: 'It is in the lungs of six of ours. The dispensary still has antibiotics, and the Cordon is sitting on it. Buy them at their gate if they will sell, or go over the wire if they will not. Your choice. I only write down what comes back.', done: 'Logged: one course of antibiotics, origin not recorded.',
      steps: [{ do: 'have', item: 'antibiotics', n: 1, alt: 'clinic', text: 'Get antibiotics: buy them at the Cordon’s gate, or take them from the dispensary' }, { do: 'give', at: 'home', item: 'antibiotics', n: 1, text: 'Bring them to the Cannery' }], points: 2200, xp: 180, give: [['shotgun', 1], ['shell', 8]] },
    { id: 'spark', title: 'A Wheel and a Spark', brief: 'There is a truck behind the Cannery that ran until the day its battery was taken. The transmitter is too far to carry valves on foot.',
      radio: 'The truck wants a battery and something to burn. Batteries are in wrecks, if the Tallymen have not counted them yet. Fuel is in their cage. They sell it. They also leave it unattended, which is a kind of selling.', done: 'She turns over. Do not ask me how long for.',
      steps: [{ do: 'search', at: ['wreck0', 'wreck1', 'wreck2'], n: 3, text: 'Search three wrecks for a battery that holds a charge', gives: [['battery', 1]] }, { do: 'have', item: 'fuel', n: 1, alt: 'depot', text: 'Get a fuel can: from the Tallymen, or from their cage' }, { do: 'give', at: 'home', item: 'battery', n: 1, text: 'Bring battery and fuel to the truck at the Cannery' }], points: 3000, xp: 240, give: [['flare', 2]] },
    { id: 'climb', title: 'The Long Way Up', brief: 'The transmitter hut is on the high ground. The crew that kept it never came down, and the mill foreman was last seen walking up there.',
      radio: 'Take the truck as far as the road goes. The hut is at the top. Something large has been walking round it since the autumn. I have a name for it in the log and I would like to cross it out.', done: 'Crossed out. Get your breath. The valves go in next.',
      steps: [{ do: 'reach', at: 'mast', r: 30, text: 'Reach the transmitter on the high ground' }, { do: 'clear', at: 'mast', text: 'Clear the hut: put down the Foreman and what follows him' }, { do: 'search', at: ['mast'], n: 1, text: 'Take the spare valves from the hut', gives: [['parts', 1]] }], points: 3600, xp: 300, give: [['rifle', 1], ['round', 10]] },
    { id: 'air', title: 'Dead Air', brief: 'The generator is loud, and it has to run for as long as the message takes. Everything on the hill will hear it.',
      radio: 'When you start the generator, stay by it. Two minutes of carrier and the mainland cannot pretend it did not hear. They will all come. That is how we know it is working.', done: 'It went out. Somebody answered with one word. The word was a time.',
      steps: [{ do: 'give', at: 'mast', item: 'parts', n: 1, text: 'Fit the valves and start the generator' }, { do: 'hold', at: 'mast', r: 26, secs: 120, text: 'Hold the transmitter while the message goes out' }], points: 5000, xp: 420, give: [['medkit', 1]] },
    { id: 'boat', title: 'Last Boat', brief: 'One boat, the long pier, before dark. The Cannery is already walking. You are the one with the truck, the gun and the way through.',
      radio: 'They are coming for us at the long pier and they will not wait. We are on foot and we are slow. Get there first and make the pier a place a boat would put in at.', done: 'Logged: last entry. Ostrander, harbourmaster. All hands accounted for, one way or the other.',
      steps: [{ do: 'reach', at: 'pier', r: 22, text: 'Get to the long pier' }, { do: 'hold', at: 'pier', r: 30, secs: 90, text: 'Hold the pier until the boat is in' }], points: 8000, xp: 600, give: [] },
  ];
  /** Said on the radio between things: each once, in order, when nothing else is being said. */
  const CHATTER = [
    'Ostrander. If you can hear this, the set works. If you cannot, I am talking to the wall again.',
    'A word about noise. A gun is a dinner bell. The bar is not. Decide which you can afford.',
    'The Cordon will sell to you at their gate. Do not go past the gate. They mean the wire.',
    'The Tallymen take scrap for bread. Five pieces as a present and they stop looking at your boots.',
    'After dark there are more of them and they are quicker. I do not know why. I only count.',
    'Flares. They go to the light. Throw it where you are not, and be somewhere else.',
    'You can sleep here after seven. Nobody will think less of you. Most of us do nothing else.',
    'There are people still shut in out there. If you find one, send them to the door. We have room; that is the terrible part.',
  ];
  const NOTES = {
    night: 'Dark. They are quicker now.', day: 'First light. Another day in the log.', horde: 'They heard that.', hordeNight: 'Something is moving them. A lot of them.', full: 'Your pack is full.',
    noFuel: 'The tank is dry. A fuel can would fix that.', noTruck: 'There is nothing here to drive. Yet.', safe: 'The Cannery. Nothing follows you through this door.', unsafe: 'Not while they are this close.',
    warned: 'They want you gone.', hostile: 'They have stopped asking.', calm: 'They let you be.', rescued: 'Somebody was still alive in there. They are making for the Cannery.',
    dead: ['Many hands. A loading door. The smell of fish and iodine.', 'You are carried. You remember the ceiling of the Cannery, and not much before it.', 'Ostrander writes something down, crosses it out, and writes it again.'],
  };
  const ENDING = { title: 'The Long Pier', text: ['The boat is a fisheries cutter with its name painted out. It does not tie up. People go down the ladder one at a time and nobody speaks.', 'From the water the island looks the way it did on the postcards: a town, a hill, a great deal of green. The green is winning.', 'Ostrander closes the log and holds it on his knees the whole way across.'], after: 'The island is still there, and so is everything on it. You can go back.' };
  return { TITLE, TAG, BACKSTORY, PEOPLE, FACTIONS, PLACES, MISSIONS, CHATTER, NOTES, ENDING };
});
