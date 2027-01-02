import type { Speaker } from "../shared/types.ts";
import type { Store } from "./store.ts";
import { applySwing, swingKey } from "./swings.ts";

/**
 * An invented person's year, so the app can be tried before anything real is in it.
 * Lines use {a|b|c} for a pick and {3-9} for a number. The seed is fixed, so it is the same every time.
 */

/** One thing the person writes, and what an assistant answers. Lines without an answer are notes to self. */
type Pair = [string, string?];

interface Project {
  name: string;
  /** How busy each of the last 14 months was, oldest first. */
  busy: number[];
  hours: [number, number];
  sources: string[];
  pairs: [title: string, ...Pair[]][];
  other?: string[];
}

const PROJECTS: Project[] = [
  {
    name: "Greenhouse", busy: [1, 1, 2, 5, 9, 12, 11, 8, 7, 6, 4, 2, 1, 2], hours: [7, 20], sources: ["chatgpt", "claude", "folder"],
    pairs: [
      ["Yellow leaves", ["The {tomatoes|peppers|cucumbers|aubergines} on the {left|right|back} bench are yellowing from the bottom {again|since Monday|after the hot week}. Water or nitrogen?", "Yellow that starts at the bottom and moves up is usually nitrogen. Thirst shows at the top first. Feed at half strength and look again in {5-9} days."]],
      ["Cold nights", ["It got down to {3-9} degrees last night with the vents shut. How cold is too cold for {peppers|tomatoes|seedlings|basil}?", "They stall below about 13 degrees and drop flowers below 10. Two layers of fleece give you roughly {2-4} degrees back."]],
      ["Drip timing", ["The drip line runs {10-25} minutes at {six|seven} now. The {left|right|back} bench is still {soggy|dry} by the evening.", "Split it in two: {4-9} minutes early and the same again at noon. The roots get a chance to take the first round before the second."]],
      ["Vent opener", ["The vent opener is stuck {half open|shut} {again|this morning}. Is the wax cylinder dead?", "Take it off and put the cylinder in warm water. If the piston hasn't moved after {8-12} minutes, the wax has leaked out and only the cylinder needs replacing."]],
      ["Aphids", ["Found aphids on the {peppers|basil|cucumbers|chillies}. I don't want to spray anything I wouldn't eat.", "Start with a strong jet of water every other day for {one|two} weeks. If they return, soap spray in the evening is safe on anything you rinse."]],
      ["Harvest log", ["Picked {4-42} tomatoes today. The {Sungold|Black Krim|San Marzano|Green Zebra} are miles ahead of the others."]],
      ["Humidity at night", ["Humidity sits at {78-94}% by the morning. The fan runs {10-30} minutes and barely moves it.", "The fan only moves the air around. Open a top vent while it runs, even at night, for {5-15} minutes, so the damp has somewhere to go."]],
      ["Shopping", ["Remember to order {shade cloth|grow bags|a second thermometer|fleece|cane clips|seed trays} before {the weekend|it gets hot|the frost|the holidays}."]],
      ["Where the sun lands", ["The {left|back|right} bench gets {2-4} hours less sun than I assumed. The {fence|shed|plum tree} shades it until {ten|eleven|noon}.", "Then it is your lettuce and herb bench. Give the brightest one to whatever has to set fruit."]],
      ["Soil test", ["Soil test on the {left|right|back} bed says pH {5.8|6.1|6.4|6.9|7.1}. Lime, or leave it?", "Between 6.0 and 6.8 I would leave it. Outside that, change it slowly: a handful per square metre, then test again in {4-8} weeks."]],
      ["Sowing dates", ["Sowed {twelve|twenty|thirty} {pepper|tomato|cucumber|basil} seeds today, {1|2} cm deep, on the heat mat."]],
      ["Pruning", ["Do I pinch out the side shoots on {Sungold|Black Krim|San Marzano}, or let them run?", "Pinch them on anything that climbs. San Marzano grows either way, so leave {two|three} stems on that one."]],
    ],
  },
  {
    name: "Synth build", busy: [6, 8, 7, 5, 3, 2, 4, 6, 9, 10, 8, 9, 10, 7], hours: [18, 25], sources: ["claude-code", "claude-code", "chatgpt"],
    pairs: [
      ["Filter squeals", ["The filter {squeals|self-oscillates|howls} as soon as resonance passes {60-88}%. Is that the {op amp|feedback resistor|layout}?", "The feedback resistor is the likely one. At {47|68|82|100} kΩ the loop gain passes one before the knob reaches the end. Try {120|150|180} kΩ first."]],
      ["Power rail noise", ["There is a {50|100} Hz hum on the {12|5} V rail when the {display|LED ring|backlight} is on.", "It follows the refresh. A ferrite bead and {47|100} µF at that connector should settle it. Keep its ground return away from the audio path."]],
      ["Envelope firmware", ["The envelope jitters by {2-6} ms when the display redraws. I want the attack under {one|two} milliseconds.", "I moved the envelope tick into the timer interrupt. Jitter went from {2-6} ms to under 0.1 ms, and the tests pass."]],
      ["MIDI clock drift", ["MIDI clock drifts about {2-9} ms per bar against the {drum machine|laptop|sequencer}. Fix the timer code.", "The delay loop is gone. It now uses a hardware timer and averages the last {8|16|24} ticks. Drift over ten minutes is under one millisecond."]],
      ["Oscillator tuning", ["The oscillator goes {5-24} cents flat after {10-45} minutes. It's warm to the touch by then.", "Exponential converters drift with heat. A tempco resistor touching the transistor pair fixes most of it. Moving the regulator {2-5} cm away helps too."]],
      ["Panel layout", ["Move the {cutoff|resonance|attack|drift} knob {left|up|right}. My hand covers the display where it is now.", "Moved by {12-26} mm. I kept every knob on the same grid, and the cut file is exported again."]],
      ["Release clicks", ["Write a test that checks the release never jumps when a note comes in {early|late|twice}.", "Done. The release now starts from the current level, so the click is gone. I added {2-6} tests for it."]],
      ["One knob, two shapes", ["What if one knob morphed between {saw and square|triangle and saw|sine and triangle} instead of a switch?", "It costs one more op amp and you lose nothing. Crossfade the two shapes and keep a small dead zone of {3-6}% at both ends."]],
      ["Order list", ["Order list: {4-12} pots, {2-6} jacks, one spare {op amp|codec|regulator}. Don't forget the {standoffs|knobs|ferrite beads|ribbon cable}."]],
      ["Patch diary", ["It finally sounds good. The {bass|lead|drone|bell} patch with a {slow|barely open|wide} filter is what I had in my head."]],
      ["Front panel finish", ["{Black|Bare aluminium|Cream|Dark green} for the front panel? I want the labels to survive years of thumbs.", "Engrave them. Fill the letters with acrylic paint and wipe the surface while it's wet. Print wears off in about {two|three} years."]],
      ["Codec settings", ["The codec clips at {-6|-3|-1} dB. I think I set the {input gain|output stage|reference voltage} wrong.", "The input gain was one step too high. I changed the register and added a comment with the measured levels. Headroom is now {6-9} dB."]],
      ["Board revision", ["Board revision {B|C|D} is here. {Two|Three|Four} solder bridges, one of them my fault."]],
    ],
  },
  {
    name: "Modular rack", busy: [0, 0, 0, 0, 0, 0, 2, 4, 5, 3, 2, 1, 1, 0], hours: [19, 24], sources: ["claude", "folder"],
    pairs: [
      ["Case depth", ["How deep does the case need to be for the {filter|envelope|oscillator} board? Mine is {35-60} mm with the connector.", "Leave {15-25} mm behind the deepest board for the ribbon cable. Anything tighter bends the connector."]],
      ["Patch ideas", ["Patch idea: the envelope opens the filter and also shortens the {delay|pitch slide|second envelope} by {5-30}%."]],
      ["Power budget", ["The oscillator, filter and envelope boards take {300-900} mA on the 12 V rail. How much headroom do I want?", "Keep the supply under {70|75}% of its rating. Inrush when everything starts at once is what trips small supplies."]],
      ["Rack width", ["I want the whole synth to fit in {84|104} HP, so it can sit on the {desk|shelf|window sill}.", "With the panel you have, that leaves {8-22} HP free. Enough for one more module, and not enough for a hobby."]],
    ],
  },
  {
    name: "Night photography", busy: [4, 5, 4, 3, 2, 1, 1, 2, 3, 6, 9, 11, 9, 5], hours: [16, 25], sources: ["chatgpt", "claude", "folder", "written"],
    pairs: [
      ["Star trails", ["At f/{1.8|2|2.8} and {10-25} seconds the stars already trail. How long can I go at {20|24|35} mm?", "About {8-18} seconds before it shows at full size. For a print you can go half again as long."]],
      ["Milky Way over the water", ["The {pier|old mill|water tower|quarry|lighthouse} faces {north|east|south west}. When does the Milky Way stand over it?", "From there the core stands upright in {August|September}, about {90-150} minutes after sunset. After that it leans and the picture gets harder."]],
      ["Editing noise", ["Too much noise at ISO {3200|6400|12800}. Stack {10-40} frames, or expose longer?", "Stack. {16|25|36} frames cut random noise to about a fifth, and you keep the short shutter."]],
      ["One window", ["I like the shot from {the pier|the ridge|the old mill|the bus stop} best, because the light comes from {one window|one street lamp|the kiosk} only."]],
      ["Dew", ["Dew on the lens again after {30-90} minutes. I need a {heater band|better hood} before the next clear night.", "A heater band on a small power bank lasts {5-8} hours. Put it just behind the front element, not on the focus ring."]],
      ["Print sizes", ["I want to print {three|five|six} of them at {30 by 45|40 by 60|50 by 75}. Is {20|24} megapixels enough?", "Yes. At arm's length {180|200|240} dots per inch already looks sharp, and night pictures forgive more than most."]],
      ["Moonset", ["The moon sets at {one|two|three} tonight, so the dark window is {2-4} hours. Worth the drive?", "Yes, if the cloud forecast for {midnight|two} holds. Leave so you can frame it while there is still moonlight on the ground."]],
      ["Too blue", ["My edits are getting too blue. I want a night, not a film poster.", "Set white balance by hand around {3800|4000|4300} K and leave it. Auto is what turns them blue."]],
      ["Location list", ["New place for the list: the {canal lock|gravel works|chapel|rail bridge|boat yard}, {8-55} minutes away, {no|one|two} street lamps."]],
      ["Sharp stars", ["Focus drifted between {ten|eleven} and {midnight|one}. The stars are soft in the last {12-40} frames.", "The lens cooled down and shrank a little. Focus again every {30|45} minutes, or tape the ring once it has settled."]],
    ],
  },
  {
    name: "Spanish", busy: [2, 2, 6, 8, 7, 6, 5, 4, 6, 3, 2, 3, 4, 4], hours: [7, 23], sources: ["chatgpt", "claude", "chatgpt"],
    pairs: [
      ["Past tenses", ["When do I use the imperfect and when the preterite in a story about {last summer|my childhood|work|the flood in the cellar|a bad date}?", "Imperfect for the scene, preterite for what happened in it. “Llovía cuando llegué”: the rain is the scene, the arrival is the event."]],
      ["Por and para", ["Is it “por” or “para” with {a deadline|a reason|a present|a price|a destination}? I keep guessing.", "“Para” points at where something is going: a person, a date, a purpose. “Por” is what it passes through or is paid with."]],
      ["Podcast words", ["New words from the podcast: {madrugada, estrenar, sobremesa|empalagoso, friolero, tutear|aguacero, trasnochar, antojo|desvelarse, chapuza, enchufe|recado, tocayo, bochorno}."]],
      ["Correct this", ["Correct this: “{Si tendría tiempo, iría contigo|Espero que vienes mañana|Me gusta los libros viejos|Estoy vivido aquí tres años|Busco alguien que habla inglés}.”", "Nearly. The verb after it changes, and you will hear it within a day once you listen for it. I wrote the right version with {two|three} more like it."]],
      ["Listening", ["I understood {55-92}% of the episode today without the transcript. The {weather|football|politics} part lost me."]],
      ["Ordering like a person", ["How do I sound less like a textbook when I {order coffee|book a table|call a taxi|return a shirt}?", "Drop the pronoun and soften the verb. “¿Me pones un café?” is what people say at the bar."]],
      ["Daily habit", ["{15|20|25} minutes this morning, day {4-90} in a row."]],
      ["Lo que", ["Why is it “{lo que|lo cual|el que|cuyo}” here? The sentence is about {the letter|the whole idea|the house}.", "“Lo que” stands for a whole idea. “El que” picks one thing out of several, and it agrees with that thing."]],
      ["Reading", ["Read {6-24} pages of the novel. {Two|Three|Five} words looked up, and one of them twice."]],
    ],
    other: ["Marta: Tu carta me hizo mucha ilusión. Solo cambiaría una cosa: “estoy emocionado” suena más natural.", "Marta: ¿Hablamos el jueves? Esta vez me cuentas tú la historia."],
  },
  {
    name: "Trail running", busy: [3, 2, 3, 5, 6, 8, 9, 8, 6, 7, 5, 2, 1, 1], hours: [6, 22], sources: ["claude", "folder", "written"],
    pairs: [
      ["Long run", ["{12-34} km today with {300-1400} metres up. Legs fine, {left knee sore on the way down|stomach not fine|slept badly|rain the whole way|shoes full of sand}."]],
      ["Knee after descents", ["My {left|right} knee hurts after {long|steep} descents, never on the flat. Is it the {shoes|hips|pace}?", "Pain only on descents points to the quads and hips braking late. Shorter steps downhill, and step-downs {two|three} times a week, usually turn it in {3-6} weeks."]],
      ["Fuel", ["How much should I eat on a {three|four|five} hour run? I ran empty at kilometre {17-29} again.", "Aim for {50|60|70} grams of carbohydrate an hour, from the first half hour. By the time you feel empty you're {40|60} minutes behind."]],
      ["Climbs", ["Tested walking every climb steeper than {12|15|18}%. Lost {1-4} minutes on the hour and felt twice as good after."]],
      ["Shoes", ["New shoes, {4|6|8} mm drop. {Great|Odd|Fine} on rock, {bad|fine|great} on mud.", "Give them {40|60|80} easy kilometres before a long day. A lower drop moves the work to your calves."]],
      ["Race time", ["The race is 45 km with {1900|2200|2400} metres of climbing. What's realistic for me?", "Going by your last three long runs, somewhere near seven hours. The second climb decides which side of it you land on."]],
      ["Resting pulse", ["Resting pulse is up {5-11} beats since {the weekend|Tuesday|the night shift}. Rest day or easy day?", "Rest. A raised pulse {two|three} mornings in a row is your body asking for it."]],
      ["Course practice", ["Ran the last {10-15} km of the course today, so the end feels known. The {bridge|steps|gravel road} comes sooner than I thought."]],
      ["Sleep", ["{5-8} hours of sleep before {24-34} km. I notice it on the {climbs|descents|last hour} more than anywhere."]],
    ],
    other: ["Coach: Keep Tuesday easy, really easy. You race on Saturday, not on Tuesday.", "Coach: Good week. Next one is shorter, even if you feel great."],
  },
  {
    name: "The novel", busy: [7, 6, 5, 4, 4, 3, 2, 3, 5, 6, 8, 9, 11, 9], hours: [21, 26], sources: ["claude", "folder", "folder", "written"],
    pairs: [
      ["Ilse's voice", ["Ilse would never say “{I'm sorry|I was afraid|thank you|I missed you|I was wrong}” out loud. She would {fix the boiler|make soup|count the spoons|sweep the step} instead."]],
      ["Slow chapter", ["Chapter {two|three|five|seven|nine} drags. Nothing changes between the {ferry|kitchen|funeral} and the {letter|storm|phone call}.", "It tells us what the kitchen scene already showed. Cut the {second phone call|walk home|dream} and the storm arrives {two|three|four} pages sooner."]],
      ["Flood dates", ["The flood happens in {March|the third week of March}, so the {orchard|school|garden} scene can't have blossoms yet.", "Then the river is still rising on Thursday, but in chapter {six|eight} Ilse remembers it falling on Wednesday. One of them has to move."]],
      ["Who knows first", ["What if the {brother|ferryman|neighbour|schoolteacher} already knows, and the reader finds out before Ilse does?", "Then the scene at the pier turns from sad to tense without changing a line of it."]],
      ["Word count", ["{320-1650} words tonight. {Most of them bad, two of them good|Better than yesterday|I like the last paragraph|The dialogue is finally dry enough|Deleted half of them}."]],
      ["Opening line", ["New opening: “The river came up on a Tuesday, which Ilse thought was typical.”", "Keep it. It works because of “typical”: it gives us Ilse before it gives us the flood."]],
      ["Too many names", ["There are {eleven|nine|fourteen} named people in the first {thirty|forty|fifty} pages. Who can go?", "The {aunt|baker|cousin} and the neighbour do the same job in the first half. Merging them loses nothing and gives the funeral a second meaning."]],
      ["Read this", ["Read chapter {one|three|five|eight|ten} and tell me where you stopped caring.", "At the {second letter|description of the barn|long goodbye}. Everything before it asks a question, and that part answers one nobody asked."]],
      ["Things that return", ["The {boat|letter|blue coat|broken clock} should come back at the end. It's only mentioned {once|twice} now."]],
      ["Research", ["How fast does a river like that rise? I need the water at the {step|window sill|second stair} by {midnight|dawn}.", "After three days of rain on snow, {10-35} cm an hour is believable. The sound changes before the water does."]],
      ["Cut lines", ["Cut from chapter {two|four|six|nine}, but too good to lose: {the bit about the drowned piano|the ferryman's three rules|the smell of wet flour|the list on the fridge}."]],
    ],
    other: ["Jonas, first reader: I believed the river more than I believed the brother. Let him want something.", "Jonas, first reader: Read it in one evening. I would lose the prologue."],
  },
  {
    name: "Bike repair", busy: [1, 0, 1, 3, 5, 6, 4, 3, 4, 3, 5, 3, 1, 1], hours: [9, 21], sources: ["chatgpt", "written"],
    pairs: [
      ["Chain skips", ["The chain skips in the {third|fourth|fifth|smallest} cog {under load|on hills|when I stand up}. New chain, old cassette. Is that it?", "Yes, that's how a new chain behaves on a worn cassette. Past {0.5|0.75}% stretch on the old chain, the cassette goes with it."]],
      ["Bottom bracket", ["Grinding from the bottom bracket {after rain|since I washed it|when I push hard}. It's a {threaded|press fit} one.", "Pull the crank and spin it by hand. If it feels gritty, replace the bearings. If it's smooth, clean and grease the pedal threads first."]],
      ["Truing a wheel", ["The {rear|front} wheel is {1-4} mm out of true after that {pothole|kerb}. Can I fix it on the bike?", "You can, with the brake pad as the gauge. A quarter turn at a time, and always in pairs."]],
      ["Brake bleed", ["The {front|rear} brake lever comes to the bar. I bled it {once|twice|three times} already.", "There's still air in the caliper. Take the pads out, tilt the bike until the hose climbs all the way, and tap it while you bleed."]],
      ["Workshop log", ["Fixed the old {Peugeot|Raleigh|Batavus|Koga}. It took {2-7} hours and {one|two|three} swear words per spoke."]],
      ["Parts bin", ["Parts bin now has {2-9} inner tubes, {1-4} chains and a {bell|saddle|derailleur|headset} I can't place."]],
      ["Tyres", ["{32|35|38|42} mm tyres at {2.5|3|3.5} bar: {faster than I expected|too harsh on the cobbles|perfect on gravel}."]],
    ],
  },
  {
    name: "Chess club", busy: [2, 3, 2, 2, 2, 1, 1, 0, 1, 3, 4, 4, 3, 3], hours: [17, 24], sources: ["claude-code", "chatgpt", "claude"],
    pairs: [
      ["Pairings script", ["Pair {12-28} players so nobody plays the same person twice in {a month|six weeks|a season}.", "The script tries the closest ratings first and backs out when it gets stuck. {12-28} players take {2-9} milliseconds."]],
      ["Bye bug", ["The pairings script gives {two|three} people a bye when the number is odd. Only one should get it.", "Fixed. The bye goes to whoever has had the fewest, and I added a test with {13|15|17|21} players."]],
      ["Rook endings", ["Lost another rook ending a pawn up, this time against {Ruth|Tomek|Mr Falk|a junior}. What do I keep missing?", "Your rook stood in front of the pawn again. Put it behind the pawn and the king has to do the work."]],
      ["Club night", ["Club night idea: everyone plays the same {strange position|gambit|famous ending} for {ten|fifteen} minutes, then we swap sides."]],
      ["Club page", ["We need a page with the {results|dates|ratings|photos} that Ruth can edit without calling me.", "It reads one spreadsheet, so Ruth edits the sheet and the page follows within {one|two} minutes."]],
      ["One opening", ["{Caro-Kann|French|Scandinavian} again tonight: {won|lost|drew} in {24-61} moves. I'm sticking with it for the season."]],
    ],
    other: ["Ruth: Can we start at seven from January? Half the juniors need to be home by nine.", "Ruth: Two new players on Thursday. Can they borrow a clock?"],
  },
];

/** How conversations carry on, whatever they are about. */
const FOLLOW: Pair[] = [
  ["That worked. {Write down why, so I don't ask again|Thanks|On to the next thing}.", "Good. The short version: change one thing at a time, and keep the change that made the difference."],
  ["Still the same after {two|three|four} tries. What else could it be?", "Go back to the last point where it was right and move halfway from there. It takes {three|four} more tries at most."],
  ["What would you do first if you only had {an hour|one evening|this weekend}?", "The part everything else waits for, even if it's the dull one. The rest can slip a week without hurting."],
  ["Is there a cheaper way to do that?", "Yes, and it gives you about {70|80|90}% of the result. I would start there and spend money only if you miss the rest."],
  ["Compare that with what I did in {spring|summer|autumn}.", "You were doing more at once then. This time there's one change, so you can tell what caused what."],
  ["I'm not sure I believe that. Why?", "Fair. It rests on one assumption, so test that first: it takes {ten|twenty} minutes and tells you which of us is right."],
  ["Give me the short version.", "Do less, do it earlier, and check it once at the end."],
  ["Let's go with the {first|second} one.", "Then that is settled. I would leave it alone for {two|three} weeks before judging it."],
  ["What did I forget?", "The boring part: a spare, and a note to yourself about how it goes back together."],
  ["Make that a list I can tick off.", "Here it is, {five|six|seven} short steps, in the order that saves you from doing anything twice."],
];

/** Conversations written out in full, because the notes and the first things people try lean on them. */
const SCENES: { project: string; title: string; source: string; ago: number; hour: number; lines: [Speaker, string][] }[] = [
  { project: "Greenhouse", title: "Rain barrel idea", source: "chatgpt", ago: 268, hour: 9, lines: [
    ["me", "What if the greenhouse watered itself from the rain barrel? No pump, no app, only height."],
    ["ai", "It can work. You need about half a metre of height, drip tape instead of emitters, and a cheap mechanical timer that opens at low pressure."],
    ["me", "Half a metre I have. I decided to try it on the left bench first and leave the right one on the tap, so I can compare."],
  ] },
  { project: "Greenhouse", title: "Barrel test, week three", source: "claude", ago: 61, hour: 18, lines: [
    ["me", "The barrel bench did better than the tap bench: 41 tomatoes against 33. The rain barrel stays, and I want the drip line on both benches next spring."],
    ["ai", "Then plan for a second barrel. Two benches in July need about 60 litres a day, and yours holds 200."],
  ] },
  { project: "Greenhouse", title: "Barrel and frost", source: "written", ago: 17, hour: 11, lines: [
    ["me", "Emptied the rain barrel before the frost and rolled up the drip line. The timer cracked last winter because water stayed in it."],
  ] },
  { project: "Synth build", title: "Why build one at all", source: "chatgpt", ago: 402, hour: 22, lines: [
    ["me", "I want to build a synth with one voice and no menus. If a sound needs a menu, it isn't in there."],
    ["ai", "Then every control has to earn its place. One oscillator, one filter, one envelope, and about nine knobs is where most people end up."],
    ["me", "Nine knobs. I decided: nine, and not one more."],
  ] },
  { project: "Synth build", title: "Ten knobs", source: "claude-code", ago: 24, hour: 23, lines: [
    ["me", "I broke my own rule. The synth has ten knobs now, because the drift knob is the best thing on it. Update the panel file."],
    ["ai", "Updated. The tenth knob sits on its own at the lower right, so the nine keep their grid. The cut file is exported again."],
  ] },
  { project: "Trail running", title: "Race report", source: "written", ago: 97, hour: 20, lines: [
    ["me", "Finished in 6:52. Walked every steep climb, ate every thirty minutes, and passed nineteen people on the last descent. The knee held."],
  ] },
  { project: "Trail running", title: "Next season", source: "claude", ago: 12, hour: 8, lines: [
    ["me", "For next year I want the 65 km race in June. The knee is fine since I do step-downs, so I can add one more long run a month."],
    ["ai", "With your autumn volume that is reachable. Hold 45 km a week through February, then add the second long run in March."],
  ] },
  { project: "The novel", title: "Who tells it", source: "claude", ago: 330, hour: 23, lines: [
    ["me", "Should Ilse tell the story herself? I keep starting again in first person and stopping after two pages."],
    ["ai", "You stop where she would have to explain a feeling. She doesn't explain, so first person fights her. Close third lets you say what she won't."],
    ["me", "That's it. Close third, past tense, and she never explains."],
  ] },
  { project: "The novel", title: "The ending", source: "claude", ago: 9, hour: 24, lines: [
    ["me", "I know the ending now. Ilse takes the ferry back alone, and the ferryman is the one telling the story. He has been the narrator from the start."],
    ["ai", "Then close third was his guess at her all along. You need two or three places early on where he gets her wrong."],
    ["me", "So chapter four changes: the ferryman narrates, and the reader should not notice until the pier."],
  ] },
  { project: "Night photography", title: "Twelve of the same dark", source: "written", ago: 210, hour: 23, lines: [
    ["me", "Idea: one place, once a month, always the same frame, for a year. The quarry, from the flat stone, 35 mm, facing north."],
  ] },
  { project: "Night photography", title: "Quarry, month seven", source: "claude", ago: 20, hour: 21, lines: [
    ["me", "Seventh quarry picture done. I am moving the series from the 35 mm to the 24 mm lens, because the winter sky needs the room."],
    ["ai", "Then crop the first six to match, or the change of lens becomes the story. From 24 mm to a 35 mm view leaves you about 11 megapixels."],
  ] },
  { project: "Spanish", title: "Goal for the year", source: "chatgpt", ago: 300, hour: 8, lines: [
    ["me", "By the end of the year I want to read one whole novel in Spanish without a dictionary. A short one counts."],
  ] },
  { project: "Spanish", title: "Finished it", source: "claude", ago: 15, hour: 22, lines: [
    ["me", "I finished the novel in Spanish! 180 pages, and I looked up four words. Next year I want to speak more, so one call with Marta every week."],
    ["ai", "¡Enhorabuena! Four words in 180 pages is reading, not studying. For the calls, bring one story each week and tell it without notes."],
  ] },
  { project: "Chess club", title: "Club starts earlier", source: "chatgpt", ago: 14, hour: 19, lines: [
    ["me", "From January club night starts at seven instead of eight. The pairings script has to be ready before that, and the page needs the new time."],
  ] },
];

const NOTES: { title: string; project: string; age: number; by: string; lines: [string, string | null][] }[] = [
  { title: "Watering plan", project: "Greenhouse", age: 200, by: "You", lines: [
    ["# How the greenhouse gets its water", null],
    ["The left bench runs from the rain barrel. The right bench stays on the tap, to compare the two.", "leave the right one on the tap"],
    ["The barrel needs half a metre of height and drip tape, not emitters.", "half a metre of height"],
    ["See [[Vegetables that did well]] for what grew where.", null],
  ] },
  { title: "Vegetables that did well", project: "Greenhouse", age: 70, by: "Claude", lines: [
    ["- Sungold was the earliest and carried the most.", "The Sungold are miles"],
    ["- Peppers stall when the nights drop below 13 degrees.", "They stall below"],
  ] },
  { title: "What the synth is", project: "Synth build", age: 180, by: "You", lines: [
    ["One voice, no menus, nine knobs.", "nine, and not one more"],
    ["If a sound needs a menu, it isn't in there.", "If a sound needs a menu"],
    ["- The envelope runs in a timer interrupt.", "timer interrupt"],
  ] },
  { title: "How Ilse speaks", project: "The novel", age: 90, by: "Claude", lines: [
    ["Ilse never explains a feeling. She does something with her hands instead.", "would never say"],
    ["The book is in close third person and past tense.", "Close third, past tense"],
    ["The opening line gives us her before it gives us the flood.", "came up on a Tuesday"],
    ["What the ferryman knows belongs in [[Order of the flood]].", null],
  ] },
  { title: "Order of the flood", project: "The novel", age: 40, by: "You", lines: [
    ["The river rises in the third week of March.", "third week of March"],
    ["Nothing is in blossom yet.", "blossoms"],
  ] },
  { title: "Race day rules", project: "Trail running", age: 60, by: "You", lines: [
    ["- Eat every thirty minutes, from the first half hour.", "ate every thirty minutes"],
    ["- Walk every steep climb.", "walking every climb"],
    ["- Short steps downhill, for the knee.", "Shorter steps downhill"],
  ] },
  { title: "Quarry series", project: "Night photography", age: 150, by: "You", lines: [
    ["One place, once a month, always the same frame, for a year.", "always the same frame, for a year"],
    ["The flat stone, 35 mm, facing north.", "from the flat stone"],
  ] },
  { title: "Spanish by December", project: "Spanish", age: 120, by: "Claude", lines: [
    ["The goal is one whole novel without a dictionary.", "one whole novel"],
    ["After “espero que” the verb takes the subjunctive.", "espero que"],
  ] },
];

/** What they said once, and the opposite they said later. */
const TURNS: { first: string; later: string; about: string; change: string; also?: { project: string; ago: number } }[] = [
  { first: "Nine knobs. I decided: nine, and not one more.", later: "I broke my own rule. The synth has ten knobs now, because the drift knob is the best thing on it.", about: "the knobs of the synth", change: "You wanted nine knobs and not one more. Later you made it ten." },
  { first: "The quarry, from the flat stone, 35 mm, facing north.", later: "I am moving the series from the 35 mm to the 24 mm lens, because the winter sky needs the room.", about: "the lens for the quarry photos", change: "You planned the quarry photos with the 35 mm lens. Later you moved the series to the 24 mm." },
  { first: "No calls in Spanish for me. I only want to read, and speaking can wait.", later: "Next year I want to speak more, so one call with Marta every week.", about: "speaking Spanish", change: "You only wanted to read Spanish and leave the speaking for later. Now you want to speak more.", also: { project: "Spanish", ago: 262 } },
];
/** Thoughts from different projects that come down to the same thing, for “What's next” to find. */
const ECHOES: [project: string, ago: number, text: string][] = [
  ["Greenhouse", 96, "On clear nights the glass loses its heat to the sky, and condensation drips on the seedlings before dawn."],
  ["Night photography", 41, "Clear nights are the ones that ruin me. The lens loses its heat to the open sky and condensation covers it long before dawn."],
  ["Greenhouse", 88, "A small heater under the seed trays beats warming all of the air. The surface only has to stay above the dew point."],
  ["Night photography", 37, "Dew forms when a surface falls below the dew point. So the heater doesn't have to be hot, only a little warmer than the air."],
  ["Chess club", 73, "The juniors lose endgames from fatigue. They spend all their energy on the opening and keep nothing in reserve."],
  ["Trail running", 29, "Blew up on the final climb. All my energy went into the opening kilometres, and there was no reserve against the fatigue."],
  ["Chess club", 66, "Teach pacing: a time budget for every stage of the game, written on the scoresheet before it starts."],
  ["Trail running", 24, "Pacing plan: an effort budget for every stage of the race, written on my wrist before it starts."],
  ["The novel", 58, "My dialogue is wooden. Real people interrupt, mumble and swallow their endings."],
  ["Spanish", 19, "Native speakers interrupt all the time and swallow their endings. Textbook dialogue sounds wooden after that."],
  ["The novel", 52, "Copied the rhythm of an argument I overheard on the tram. Eavesdropping beats inventing."],
  ["Spanish", 15, "Eavesdropping on the tram teaches me more rhythm than any podcast does."],
];

const DAY = 86400000;

export function fillSample(store: Store) {
  let seed = 20261;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const say = (s: string) => s.replace(/\{([^{}]+)\}/g, (_, body: string) => {
    const range = body.match(/^(\d+)-(\d+)$/);
    return range ? String(+range[1] + Math.floor(rnd() * (+range[2] - +range[1] + 1))) : pick(body.split("|"));
  });
  const who = (source: string) => ({ "claude-code": "Claude Code", chatgpt: "ChatGPT", claude: "Claude" } as Record<string, string>)[source] ?? "Assistant";
  const now = Date.now();
  const place = (daysAgo: number, hour: number) => {
    const d = new Date(now - daysAgo * DAY);
    d.setHours(hour, Math.floor(rnd() * 60), Math.floor(rnd() * 60), 0);
    return Math.min(d.getTime(), now - 600000 - rnd() * 7200000);
  };

  store.tx(() => {
    const folders = new Map(PROJECTS.map((p) => [p.name, store.makeFolder(p.name, "sample")]));
    let n = 0;

    const used = new Set<string>();
    /** A fresh wording of a pair, or nothing once its wordings have all been used. */
    const fresh = (pair: Pair) => {
      for (let i = 0; i < 6; i++) {
        const text = say(pair[0]);
        if (!used.has(text)) { used.add(text); return { text, reply: pair[1] && say(pair[1]) }; }
      }
      return null;
    };

    for (const p of PROJECTS) {
      const folderId = folders.get(p.name)!;
      p.busy.forEach((busy, m) => {
        const monthAgo = p.busy.length - 1 - m;
        const goal = Math.round(busy * 3);
        for (let kept = 0, tries = 0; kept < goal && tries < 200; tries++) {
          const [title, ...pairs] = pick(p.pairs);
          const first = fresh(pick(pairs));
          if (!first) continue;
          const solo = !first.reply;
          const source = pick(solo ? ["folder", "written", "folder"] : p.sources.filter((x) => x !== "folder" && x !== "written"));
          let ts = place(monthAgo * 30 + rnd() * 30, p.hours[0] + Math.floor(rnd() * (p.hours[1] - p.hours[0] + 1)));
          const threadId = solo ? null : store.thread(source, `s${++n}`, title);
          if (threadId) store.fileThread(threadId, folderId);
          const turns = [first, ...(solo ? [] : Array.from({ length: Math.floor(rnd() ** 2 * 4) }, () => { const f = pick(FOLLOW); return { text: say(f[0]), reply: say(f[1]!) }; }))];
          turns.forEach((turn, t) => {
            store.add({ source, sourceId: `m${solo ? ++n : n}-${t}`, threadId, speaker: "me", ts, folderId, text: turn.text, kind: solo ? "note" : "message" });
            kept++;
            if (!turn.reply) return;
            ts += 40000 + rnd() * 240000;
            store.add({ source, sourceId: `r${n}-${t}`, threadId, speaker: "ai", author: who(source), ts, folderId, text: turn.reply });
            ts += 60000 + rnd() * 900000;
            kept++;
          });
        }
      });
      p.other?.forEach((text, i) => store.add({ source: "folder", sourceId: `o${++n}`, speaker: "other", author: text.split(/[:,]/)[0], ts: place(20 + i * 70 + rnd() * 40, 18), folderId, text }));
    }

    for (const s of SCENES) {
      const folderId = folders.get(s.project)!;
      const solo = s.source === "written";
      const threadId = solo ? null : store.thread(s.source, `x${++n}`, s.title);
      if (threadId) store.fileThread(threadId, folderId);
      let ts = place(s.ago, s.hour);
      s.lines.forEach(([speaker, text], i) => {
        store.add({ source: s.source, sourceId: `x${n}-${i}-${s.ago}`, threadId, speaker, author: speaker === "ai" ? who(s.source) : undefined, ts, folderId, text });
        ts += 90000 + rnd() * 200000;
      });
    }

    // A few things nobody filed yet.
    ["Dentist says the crown can wait until spring.", "Gift idea for Dad: the old radio, repaired.", "Good word I overheard: “weatherwise”.",
      "The neighbours are away in the first week of January. Water their plants.", "Library card runs out this month.", "Why do all the clocks in the hallway disagree?"]
      .forEach((text, i) => store.add({ source: "written", sourceId: `u${i}`, speaker: "me", ts: place(3 + i * 11, 12 + i), text, kind: "note" }));

    // And some that wait to be done.
    ([["Greenhouse", 1, "- [ ] Water the lemon tree before the weekend"], ["Synth build", 3, "- [ ] Order the ribbon cable for the last board"], ["Bike repair", 5, "- [ ] Take the back wheel to the shop"], ["", 6, "- [ ] Return the library books"], ["Spanish", 9, "- [ ] Ask the teacher about the exam in spring"]] as const)
      .forEach(([project, ago, text], i) => store.add({ source: "written", sourceId: `w${i}`, speaker: "me", ts: place(ago, 9 + i), folderId: folders.get(project) ?? null, text, kind: "note" }));

    const all = store.list({}, 20000, 0, false);
    for (const note of NOTES) {
      const at = now - note.age * DAY;
      const lines = note.lines.map(([text, find]) => {
        const e = find ? all.find((x) => x.ts < at && x.text.toLowerCase().includes(find.toLowerCase())) : undefined;
        return { text, cites: e ? [e.id] : [], by: note.by };
      });
      store.saveNote({ title: note.title, lines, folderId: folders.get(note.project)!, by: note.by, at });
    }
    ECHOES.forEach(([project, ago, text], i) => store.add({ source: "written", sourceId: `e${i}`, speaker: "me", ts: place(ago, 9 + i), folderId: folders.get(project)!, text, kind: "note" }));
    // The other halves of these are in the chats above.
    TURNS.forEach((t, i) => { if (t.also) store.add({ source: "written", sourceId: `v${i}`, speaker: "me", ts: place(t.also.ago, 20), folderId: folders.get(t.also.project)!, text: t.first, kind: "note" }); });
    const mine = store.list({}, 20000, 0, false).filter((e) => e.speaker === "me");
    TURNS.forEach((t) => {
      const [a, b] = [t.first, t.later].map((text) => mine.find((e) => e.text.includes(text))!);
      applySwing(store, { do: "put", swing: { key: swingKey(a.id, b.id), a: { id: a.id, quote: t.first }, b: { id: b.id, quote: t.later }, about: t.about, change: t.change, by: "", at: now } });
    });
  });
}
