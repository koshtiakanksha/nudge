/** Common US stores and apps, and the kind of category each belongs in. The user's own corrections come first. */
import { loggable } from "./categories";
import type { NudgeState } from "./state";

type Kind = "groceries" | "eating" | "fun" | "shopping" | "gas" | "travel" | "health";

// One name each, with other spellings after "=". Spaces, hyphens and apostrophes don't matter.
const STORES: Record<Kind, string> = {
  groceries: `walmart, hy-vee, aldi=aldis, costco, trader joes=trader joe=trader, whole foods, kroger=krogers, safeway, publix, wegmans, heb, meijer,
    sams club=sams, food lion, giant eagle, giant, stop and shop=stop shop, shoprite, albertsons, ralphs, vons, winco, sprouts, fresh thyme, jewel osco=jewel,
    harris teeter, piggly wiggly, winn dixie, fred meyer, king soopers, fareway, schnucks, hannaford, market basket, lidl, food 4 less, save a lot,
    grocery outlet, h mart, 99 ranch, patel brothers, instacart, amazon fresh, bjs, weee, price chopper, stater bros, smart and final`,
  eating: `starbucks=starbux=sbux, dunkin=dunkin donuts, mcdonalds=mcdonald=mcd, chipotle, subway, taco bell, burger king, wendys, chick fil a, five guys,
    panera=panera bread, panda express, dominos, pizza hut, papa johns, little caesars, kfc, popeyes, arbys, sonic, dairy queen=dq, jimmy johns, jersey mikes,
    qdoba, shake shack, in n out=n out, whataburger, culvers, raising canes=canes, wingstop, buffalo wild wings=bww, applebees, chilis, olive garden, ihop,
    dennys, waffle house, cracker barrel, texas roadhouse, cheesecake factory, red lobster, outback, cava, sweetgreen, noodles and company, zaxbys, bojangles,
    jack in the box=jack the box, white castle, tim hortons, dutch bros, peets, caribou coffee, krispy kreme, insomnia cookies, crumbl, baskin robbins,
    cold stone, jamba, kung fu tea, gong cha, doordash, uber eats, grubhub, postmates, 7-eleven, wawa`,
  fun: `netflix, hulu, disney plus=disney, hbo max=hbo, spotify, apple music, youtube premium=youtube, paramount plus, peacock, prime video, crunchyroll, twitch,
    steam, playstation=psn, xbox, nintendo, roblox, epic games, amc, regal, cinemark, ticketmaster, stubhub, seatgeek, eventbrite, live nation, fandango,
    dave and busters, topgolf, audible, patreon`,
  shopping: `amazon, target, best buy, tj maxx, marshalls, ross, burlington, kohls, macys, nordstrom, jcpenney=jcp, old navy, gap, h&m, zara, uniqlo, forever 21,
    urban outfitters, american eagle, hollister, abercrombie, shein, temu, etsy, ebay, nike, adidas, foot locker, dsw, lululemon, sephora, ulta,
    bath and body works=bath body works, victorias secret, ikea, home depot, lowes, wayfair, homegoods, hobby lobby, michaels, staples, office depot, dollar tree,
    dollar general, family dollar, five below, big lots, barnes and noble=barnes noble, gamestop, apple store, dicks sporting goods=dicks, rei, petsmart, petco,
    goodwill, poshmark, depop, menards`,
  gas: `shell, exxon, mobil, chevron, bp, texaco, sunoco, marathon, valero, conoco, phillips 66, caseys, kum and go=kum go, quiktrip=qt, racetrac, speedway,
    circle k, sheetz, bucees, kwik trip`,
  travel: "uber, lyft, amtrak, greyhound, megabus, parkmobile, zipcar, delta, southwest, airbnb, expedia",
  health: "cvs, walgreens, rite aid, planet fitness, great clips, sport clips, supercuts",
};

const EVERYDAY_WORDS: Partial<Record<Kind, string>> = {
  groceries: "grocery=groceries",
  eating: "coffee, pizza, breakfast, brunch, lunch, dinner, boba, burger, sushi, tacos=taco, takeout, cafe, snacks=snack",
  fun: "movie=movies, concert",
  gas: "gas, fuel",
  travel: "bus, train, taxi, parking",
  health: "pharmacy, haircut",
};

/** Found by name, so it still works with categories the user made or renamed. The first pattern that fits wins. */
const CATEGORY_NAMES: Record<Kind, RegExp[]> = {
  groceries: [/grocer/, /\bfood\b/],
  eating: [/eating|dining|restaurant|take-?out/, /\bfood\b/],
  fun: [/\bfun\b|entertain|leisure|hobb/, /subscri|stream/],
  shopping: [/^(?!.*grocer).*(shop|cloth)/],
  gas: [/\bgas\b|fuel/, /transport|transit|travel|commut|\bcar\b/],
  travel: [/transport|transit|travel|commut|\brides?\b/],
  health: [/health|pharm|medic|personal care|toiletr/],
};

/** How names are compared: "Chick-fil-A", "chick fil a" and "chickfila" are the same. */
export const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

export interface Store {
  name: string;
  kind: Kind;
}

/** Every spelling, squashed, and the store it means. */
export const BUILT_IN: ReadonlyMap<string, Store> = new Map(
  [STORES, EVERYDAY_WORDS].flatMap((list) =>
    (Object.entries(list) as [Kind, string][]).flatMap(([kind, names]) =>
      names.split(",").flatMap((entry) => {
        const spellings = entry.trim().split("=");
        return spellings.map((spelling): [string, Store] => [squash(spelling), { name: spellings[0], kind }]);
      })
    )
  )
);

export const STORE_COUNT = Object.values(STORES).join(",").split(",").length;

/** The user's category for a kind of store, or null if they don't have one like it. */
export function categoryOfKind(state: NudgeState, kind: Kind): string | null {
  const options = loggable(state).filter((c) => c.type === "spending");
  for (const pattern of CATEGORY_NAMES[kind]) {
    const match = options.find((c) => pattern.test(c.name.toLowerCase()));
    if (match) return match.id;
  }
  return null;
}
