// Local postcards: walk a mile in a city and that city's postcard arrives.
// Elsewhere never asks the phone where it is. The walker types the city they're walking in (Settings,
// "Where you're walking"), the typed city stays on the phone, and miles logged while it's set count
// toward that city's postcard. Only the postcard itself is saved to the account, like any other postcard.
// Rough location checked on the phone (Charlie's other option) comes later, with new landing and privacy
// wording, because the landing page promises no location.

// Miles to walk in a city before its postcard arrives.
export const LOCAL_MILES = 1;

// Each postcard: id (always "l-" + a short slug), the city as shown, other names people type for it,
// a shape drawn in a 100 x 100 box like the hidden vessels, and the postcard's title and text.
export const LOCAL = [
  { id: "l-chicago", city: "Chicago", also: ["chi", "chicago il", "chitown", "chi town"], name: "Chicago star",
    d: "M50 6L59.5 33.5L88.1 28L69 50L88.1 72L59.5 66.5L50 94L40.5 66.5L11.9 72L31 50L11.9 28L40.5 33.5Z",
    card: ["You walked in Chicago.", "In 1900 the city turned the Chicago River around, so it flows away from Lake Michigan, where Chicago gets its drinking water."] },
  { id: "l-newyork", city: "New York", also: ["new york city", "nyc", "ny", "manhattan", "brooklyn", "queens", "the bronx", "bronx", "staten island"], name: "Brooklyn Bridge",
    d: "M24 30L30 18L36 30V84H24Z M64 30L70 18L76 30V84H64Z M4 62H96V67H4Z M30 21Q50 52 70 21V24Q50 55 30 24Z M4 58Q17 40 30 21V24Q18 43 4 61Z M96 58Q83 40 70 21V24Q82 43 96 61Z",
    card: ["You walked in New York.", "A year after the Brooklyn Bridge opened in 1883, P. T. Barnum led 21 elephants across it to show New Yorkers it was safe."] },
  { id: "l-sanfrancisco", city: "San Francisco", also: ["sf", "san fran", "frisco"], name: "Golden Gate",
    d: "M26 18H34V86H26Z M66 18H74V86H66Z M2 64H98V69H2Z M30 19Q50 58 70 19V22Q50 61 30 22Z M2 50Q16 40 30 19V22Q17 43 2 53Z M98 50Q84 40 70 19V22Q83 43 98 53Z",
    card: ["You walked in San Francisco.", "The Golden Gate Bridge's color, International Orange, was chosen after its architect saw the steel arrive painted in a red primer."] },
  { id: "l-losangeles", city: "Los Angeles", also: ["la", "l a", "hollywood"], name: "The hills",
    d: "M2 92L30 48L46 62L66 34L98 92Z M22 64H26V70H22Z M29 61H33V67H29Z M36 58H40V64H36Z M43 61H47V67H43Z M50 56H54V62H50Z M57 52H61V58H57Z M64 48H68V54H64Z M71 52H75V58H71Z M78 57H82V63H78Z",
    card: ["You walked in Los Angeles.", "The Hollywood sign first read HOLLYWOODLAND. It went up in 1923 to sell house lots, and lost its last four letters in 1949."] },
  { id: "l-seattle", city: "Seattle", also: ["sea"], name: "Space Needle",
    d: "M48 96L46 40H54L52 96Z M28 34Q50 22 72 34L64 40H36Z M47 10H53V24H47Z M49 2H51V10H49Z M40 96L46 60H48L44 96Z M60 96L54 60H52L56 96Z",
    card: ["You walked in Seattle.", "The Space Needle went up in about a year for the 1962 World's Fair, whose theme was life in the 21st century."] },
  { id: "l-denver", city: "Denver", also: ["mile high city"], name: "The mile-high step",
    d: "M10 90H90V96H10Z M20 80H90V90H20Z M30 70H90V80H30Z M40 60H90V70H40Z M50 50H90V60H50Z M58 30Q74 14 90 30V50H58Z",
    card: ["You walked in Denver.", "One step on the west side of the Colorado State Capitol is marked as exactly one mile above sea level."] },
  { id: "l-austin", city: "Austin", also: ["atx"], name: "Congress Avenue bat",
    d: "M50 34C46 34 44 38 44 42C36 36 24 34 10 40C18 44 22 50 22 58C28 52 36 52 42 56C44 62 48 66 50 70C52 66 56 62 58 56C64 52 72 52 78 58C78 50 82 44 90 40C76 34 64 36 56 42C56 38 54 34 50 34Z M46 35L43 26L49 32Z M54 35L57 26L51 32Z",
    card: ["You walked in Austin.", "On summer evenings, more than a million Mexican free-tailed bats pour out from under the Congress Avenue Bridge to hunt."] },
  { id: "l-scottsdale", city: "Scottsdale", also: ["phoenix", "tempe"], name: "The 16th hole",
    d: "M46 10H49V84H46Z M49 10L78 20L49 30Z M14 84Q48 74 86 84Q48 94 14 84Z",
    card: ["You walked in Scottsdale.", "During the Phoenix Open, grandstands close in all the way around the par-3 16th at TPC Scottsdale, and it becomes the loudest hole in golf."] },
  { id: "l-miami", city: "Miami", also: ["miami beach", "mia"], name: "Palm",
    d: "M48 96Q52 70 48 44H52Q56 70 54 96Z M50 44C40 30 24 30 12 38C26 34 38 38 50 46Z M50 44C60 30 76 30 88 38C74 34 62 38 50 46Z M50 44C44 28 32 18 20 18C32 24 42 32 50 46Z M50 44C56 28 68 18 80 18C68 24 58 32 50 46Z",
    card: ["You walked in Miami.", "Miami is often called the only major American city founded by a woman. Julia Tuttle talked Henry Flagler into running his railroad south to it."] },
  { id: "l-toronto", city: "Toronto", also: ["the six", "the 6ix"], name: "CN Tower",
    d: "M49 2H51V20H49Z M47 20H53L54 46H46Z M38 46H62L60 54H40Z M45 54H55L58 96H42Z",
    card: ["You walked in Toronto.", "The CN Tower was the tallest freestanding structure in the world for more than thirty years after it opened in 1976."] },
  { id: "l-mexicocity", city: "Mexico City", also: ["cdmx", "ciudad de mexico", "df"], name: "Stepped pyramid",
    d: "M10 92H90V84H82V74H72V64H62V54H38V64H28V74H18V84H10Z M44 54V44H56V54Z",
    card: ["You walked in Mexico City.", "The city sits on the bed of Lake Texcoco, where the Aztecs built Tenochtitlan on an island, and parts of it still sink a little every year."] },
  { id: "l-london", city: "London", also: ["ldn"], name: "Elizabeth Tower",
    d: "M38 92V34H62V92Z M36 26H64V34H36Z M42 14H58V26H42Z M50 2L58 14H42Z",
    card: ["You walked in London.", "Big Ben is the bell, not the tower. The tower was named Elizabeth Tower in 2012, for Queen Elizabeth II's Diamond Jubilee."] },
  { id: "l-dublin", city: "Dublin", also: ["baile atha cliath"], name: "Ha'penny Bridge",
    d: "M4 60Q50 34 96 60V66Q50 42 4 66Z M2 66H98V72H2Z M10 72H16V92H10Z M84 72H90V92H84Z",
    card: ["You walked in Dublin.", "The Ha'penny Bridge over the Liffey takes its name from the halfpenny toll that people once paid to cross it."] },
  { id: "l-paris", city: "Paris", also: [], name: "The torch",
    d: "M44 92H56L58 52H42Z M38 44H62L58 52H42Z M50 8C58 18 60 26 56 34C54 38 46 38 44 34C40 26 42 18 50 8Z M40 38H60V44H40Z",
    card: ["You walked in Paris.", "Paris has its own Statue of Liberty, a smaller copy that stands on a narrow island in the Seine, facing west toward New York."] },
  { id: "l-tokyo", city: "Tokyo", also: ["shibuya", "shinjuku"], name: "The crossing",
    d: "M10 14H90V22H10Z M10 30H90V38H10Z M10 46H90V54H10Z M10 62H90V70H10Z M10 78H90V86H10Z",
    card: ["You walked in Tokyo.", "When the lights change at Shibuya Crossing, every direction gets a walk signal at once, and a few thousand people can cross together."] },
  { id: "l-sydney", city: "Sydney", also: ["syd"], name: "The Coathanger",
    d: "M4 70H96V75H4Z M10 70Q50 0 90 70H82Q50 16 18 70Z M6 54H14V70H6Z M86 54H94V70H86Z",
    card: ["You walked in Sydney.", "Locals call the Sydney Harbour Bridge the Coathanger, and people have been climbing over its arch on guided walks since 1998."] },
];

// Turns whatever someone typed into a lookup key: lower case, no accents, no punctuation, single spaces.
export const cityKey = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

// The local postcard for a typed city, or null when Elsewhere doesn't have one yet.
export function findLocal(typed) {
  const k = cityKey(typed);
  if (!k) return null;
  return LOCAL.find((l) => cityKey(l.city) === k || l.also.some((a) => cityKey(a) === k)) || null;
}
