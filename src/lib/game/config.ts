/**
 * The Notties game content. Shared by server and client (no secrets here).
 *
 * Theme: Vlad's lab under Robinhood City is leaking. Portal Crates wash up every couple of hours
 * holding one Fragment each. Collect one of every fragment, and the Lab can assemble you a
 * Nottie — which makes you "One of Us" and books your guaranteed mint spot.
 *
 * The in-game token is $NOTTIES. Earn it, spend it on chests and parts.
 */

export const POINTS_NAME = "$NOTTIES";
export const BRAND = {
  name: "The Notties",
  /** The main Notties site. The game links back to it. */
  site: "https://thenotties.xyz",
  /** Where this game lives. */
  app: "https://nottiesraid.fun",
  x: "https://x.com/thenottiesworld",
  xHandle: "@thenottiesworld",
  supply: 5760,
  city: "Robinhood City",
};

export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

/**
 * The eight parts match the eight trait layers of the real collection art (public/traits). Collect
 * one of each to assemble. Vlad's Book is not a part: it never drops from crates, isn't needed to
 * assemble, and only a few players will ever hold one.
 */
export type FragmentType = "background" | "shadow" | "body" | "shoes" | "outfit" | "mouth" | "eyes" | "gear" | "book";

export interface FragmentDef {
  type: FragmentType;
  name: string;
  rarity: Rarity;
  weight: number; // default drop weight (admin-editable in settings.drop_weights)
  pawn: number; // default buyback in $NOTTIES (admin-editable in settings.pawn_prices)
  blurb: string;
  /** Not a crate part: no drops, not in the recipe. */
  special?: boolean;
  /** Built into every Nottie (the shadow fits every character), so it isn't collected or traded. */
  fixed?: boolean;
}

export const FRAGMENTS: FragmentDef[] = [
  { type: "background", name: "Background", rarity: "common", weight: 24, pawn: 10, blurb: "The wall behind you. Grey, yellow, or that green that hurts to look at." },
  { type: "shadow", name: "Shadow", rarity: "common", weight: 0, pawn: 10, fixed: true, blurb: "Every Nottie came through the portal with one. Some came with the wrong one." },
  { type: "shoes", name: "Shoes", rarity: "uncommon", weight: 16, pawn: 10, blurb: "Sneakers, slippers or Timbs. Built for running from Vlad. Doubles as running toward snacks." },
  { type: "mouth", name: "Mouth", rarity: "uncommon", weight: 14, pawn: 15, blurb: "Smile, sulk, tongue out or vampire teeth. Decides your whole personality." },
  { type: "outfit", name: "Outfit", rarity: "uncommon", weight: 12, pawn: 15, blurb: "Jackets, capes, prison stripes, pampers. One pocket. Always something in it that isn't yours." },
  { type: "eyes", name: "Eyes", rarity: "rare", weight: 7, pawn: 30, blurb: "One eye, two eyes, three eyes, wooden eyes. Hood swears the goggles help." },
  { type: "gear", name: "Hand & Head", rarity: "epic", weight: 3.5, pawn: 75, blurb: "Sword, rose, snack pack or a head that's on fire. Whatever they grabbed on the way out." },
  { type: "body", name: "Body", rarity: "legendary", weight: 1.5, pawn: 150, blurb: "The Nottie itself. Nerd, fat, tall or mini, sometimes skeleton. Still warm from the portal. The last piece." },
  { type: "book", name: "Vlad's Book", rarity: "legendary", weight: 0, pawn: 500, special: true, blurb: "The real assembly instructions. Vlad wants it back. Almost nobody will ever hold one." },
];

export const FRAGMENT_BY_TYPE = Object.fromEntries(FRAGMENTS.map((f) => [f.type, f])) as Record<FragmentType, FragmentDef>;
export const FRAGMENT_TYPES = FRAGMENTS.map((f) => f.type);
/** The seven parts you collect from crates to assemble (not Vlad's Book, not the built-in shadow). */
export const PARTS = FRAGMENTS.filter((f) => !f.special && !f.fixed);
/** True for parts players actually collect, trade and buy (not Vlad's Book, not the built-in shadow). */
export const isPart = (t: string) => PARTS.some((f) => f.type === t);
export const PART_TYPES = PARTS.map((f) => f.type);

/** One of each part assembles a Nottie. Vlad's Book is not required. */
export const DEFAULT_RECIPE: Record<FragmentType, number> = {
  background: 1,
  shadow: 0, // built into every Nottie
  shoes: 1,
  mouth: 1,
  outfit: 1,
  eyes: 1,
  gear: 1,
  body: 1,
  book: 0,
};

export const RARITY_ORDER: Rarity[] = ["common", "uncommon", "rare", "epic", "legendary"];
export const RARITY_LABEL: Record<Rarity, string> = {
  common: "Common",
  uncommon: "Uncommon",
  rare: "Rare",
  epic: "Epic",
  legendary: "Legendary",
};
export const RARITY_COLOR: Record<Rarity, string> = {
  common: "#b8bea9",
  uncommon: "#8ad7ff",
  rare: "#cdff00",
  epic: "#d79cff",
  legendary: "#ffb347",
};

export const DEFAULT_SETTINGS = {
  claims_enabled: true,
  forge_enabled: true,
  trade_enabled: true,
  pawn_enabled: true,
  // Free timer crate (one every crate_cooldown_minutes). Off: after the welcome crate, crates are bought.
  timer_crates: false,
  crate_cooldown_minutes: 120,
  referral_qualify_claims: 0, // crates the recruit must open before the recruiter is paid (0 = none)
  pity_threshold: 10, // crates without a Rare+ before the next one is guaranteed Rare or better
  crate_price: 500, // $NOTTIES for a crate from the shop
  crate_buys_per_day: 1000, // cap per UTC day (effectively none)
  crate_buy_cooldown_minutes: 0, // 0 = buy crates any time
  shop_enabled: true,
  streak_bonus: [50, 60, 70, 80, 90, 100, 150], // daily roll call reward by streak day (repeats the last)
  // Recurring events run on the server's UTC clock, so every player sees the same thing at once.
  recurring_events: [
    { key: "shard_storm", name: "Portal Storm", kind: "shard_storm", days: [6, 0], start_hour: 0, end_hour: 24, effects: { drop_mult: { body: 2, gear: 1.5 } }, enabled: true },
    { key: "double_trouble", name: "Double $NOTTIES Hour", kind: "double_trouble", days: [1, 2, 3, 4, 5], start_hour: 20, end_hour: 21, effects: { points_mult: 2 }, enabled: true },
  ] as RecurringEvent[],
  // The mint is free. `price` stays in the shape so older saved rows still load; it always reads "Free".
  mint: { date: "", chain: "", price: "Free" },
  // Vlad's Book: max copies ever given out. 0 = no limit (anyone who earns it gets one).
  book_cap: 0,
  // Missions with a deadline pay in full until it, then late_reward_pct of the reward for
  // late_window_hours more, then disappear.
  // Missions a player must finish (after building their Nottie) before they can submit a wallet.
  wallet_tasks: ["follow_x", "like_post3", "rt_post3"] as string[],
  // Lab Escape: $NOTTIES per goo drop, and the most a player can earn from it per UTC day.
  // Who can see Lab Escape and the Gang Wars card while they're being tested. Empty = everyone.
  game_testers: [] as string[],
  // Master switch for Lab Escape (off = hidden for everyone, runs refused).
  runner_enabled: true,
  // Partner GTD claims on the Claim page (off = the page shows "paused" and nobody can claim).
  partner_claims_enabled: true,
  // Wallet submissions on the Wallet page (off = nobody can add a wallet; linked wallets stay).
  wallets_enabled: true,
  runner_goo_value: 10,
  runner_daily_cap: 10000,
  // Posting your Lab Escape score on X: once per UTC day.
  runner_share_reward: 700,
  late_reward_pct: 50,
  late_window_hours: 24,
  // Marketplace: buy parts directly with $NOTTIES. Rare parts cost a lot on purpose.
  market_enabled: true,
  market_prices: { background: 1500, shadow: 0, shoes: 2000, mouth: 2500, outfit: 3000, eyes: 5000, gear: 12000, body: 25000, book: 0 } as Record<FragmentType, number>,
  // Free crates sent to the mailbox: for a new player's first quote-post mission, and to the recruiter when a recruit plays.
  welcome_crates: 1,
  referral_crates: 0,
  // Optional: a mission a recruit must also finish (e.g. "engage the launch post") before the
  // recruiter is paid. Empty = opening crates is enough.
  referral_task: "like_post3",
  drop_weights: Object.fromEntries(FRAGMENTS.map((f) => [f.type, f.weight])) as Record<FragmentType, number>,
  pawn_prices: Object.fromEntries(FRAGMENTS.map((f) => [f.type, f.pawn])) as Record<FragmentType, number>,
  recipe: DEFAULT_RECIPE,
  points: {
    crate: 10,
    onboarding: 150,
    follow_x: 150,
    link_wallet: 150,
    daily_checkin: 50,
    daily_gift: 50,
    referral: 150,
    forge: 500,
    first_trade: 50,
  },
};
export type Settings = typeof DEFAULT_SETTINGS;

export type EventEffects = { drop_mult?: Partial<Record<FragmentType, number>>; points_mult?: number; cooldown_mult?: number };
export type RecurringEvent = { key: string; name: string; kind: string; days: number[]; start_hour: number; end_hour: number; effects: EventEffects; enabled: boolean };

export const EVENT_STYLE: Record<string, { color: string; blurb: string }> = {
  shard_storm: { color: "#ffb347", blurb: "Bodies drop twice as often. Hand & Head too, a bit." },
  double_trouble: { color: "#cdff00", blurb: "Every $NOTTIES reward is doubled." },
  rush_hour: { color: "#8ad7ff", blurb: "Crate timers run twice as fast." },
  custom: { color: "#d79cff", blurb: "Something weird is happening in the lab." },
};

export const FACTIONS = [
  { id: "robin", name: "Team Robin", motto: "Follow the leader. He insists.", img: "/characters/Robin.webp", color: "#cdff00" },
  { id: "hood", name: "Team Hood", motto: "What's yours is ours.", img: "/characters/Hood.webp", color: "#8ad7ff" },
  { id: "dild", name: "Team Dild", motto: "Nobody knows. That's the point.", img: "/characters/Dild.webp", color: "#d79cff" },
  { id: "woody", name: "Team Woody", motto: "Every corner. Twice.", img: "/characters/Woody.webp", color: "#ffb347" },
] as const;
export type FactionId = (typeof FACTIONS)[number]["id"];

export type PlayerStatus = "registered" | "collecting" | "ready" | "assembled" | "gtd" | "minted";
export const STATUS_LABEL: Record<PlayerStatus, string> = {
  registered: "Registered",
  collecting: "Collecting",
  ready: "Ready to Assemble",
  assembled: "One of Us",
  gtd: "GTD Locked",
  minted: "Minted",
};

export const ORIGINAL_FOUR = [
  { name: "Robin", line: "The self-appointed leader", img: "/characters/Robin.webp" },
  { name: "Hood", line: "The light-fingered one", img: "/characters/Hood.webp" },
  { name: "Dild", line: "The beautiful mystery", img: "/characters/Dild.webp" },
  { name: "Woody", line: "The restless explorer", img: "/characters/Woody.webp" },
];

export const TEASERS = ["202", "6", "248", "79", "329", "8", "221", "86"].map((n) => `/notties/${n}.webp`);

/**
 * Partner communities on the Claim page (the same flow as the Mochi site's MochiList). Holders of 1+ NFT from a
 * partner collection can claim one Notties allowlist spot. With a `contract`, the wallet is checked on-chain
 * (ERC-721 balanceOf) and the spot is confirmed instantly; without one, the team checks the wallet by hand.
 * Approved spots go on the allowlist as `collab-<id>`. One spot per player.
 */
export type CollabChain = "ethereum" | "robinhood";
export const COLLAB_CHAINS: Record<CollabChain, { name: string; explorer: string }> = {
  ethereum: { name: "Ethereum", explorer: "https://etherscan.io/address/" },
  robinhood: { name: "Robinhood Chain", explorer: "https://explorer.chain.robinhood.com/address/" },
};
export const COLLABS: { id: string; name: string; spots: number; hold: number; color: string; chain: CollabChain; contract: string; logo: string | null }[] = [
  { id: "wif-outlaws", name: "WIF Outlaws", spots: 120, hold: 1, color: "#ff8a3d", chain: "robinhood", contract: "0x12a4c7659a4b7c4a2870b5167c4f8b014c7fa690", logo: "/collections/wif-outlaws.jpg" },
  { id: "normies", name: "Normies", spots: 70, hold: 1, color: "#7ec8ff", chain: "ethereum", contract: "0x9eb6e2025b64f340691e424b7fe7022ffde12438", logo: "/collections/normies.jpg" },
  { id: "enter-the-anime", name: "Enter The Anime", spots: 90, hold: 1, color: "#ff5fa2", chain: "robinhood", contract: "0x08a72b0ad0ab7ffd1599d4b5a1b6373126ad0f68", logo: "/collections/enter-the-anime.avif" },
  // Cut to 31 on 2026-12-04 (6 claimed, 25 left).
  { id: "syndicate", name: "Syndicate", spots: 31, hold: 1, color: "#a78bfa", chain: "robinhood", contract: "0x88a85ef2c2fc428c2d22446572edf8622d6e4a96", logo: "/collections/syndicate.avif" },
  { id: "ccff00", name: "CCFF00", spots: 234, hold: 1, color: "#ccff00", chain: "robinhood", contract: "0x505a22ffed8d37ebe580ffd98d2cdb0021189146", logo: "/collections/ccff00.svg" },
  { id: "suited-ape-society", name: "Suited Ape Society", spots: 50, hold: 1, color: "#c9a26b", chain: "robinhood", contract: "0xe638f58c87258ece6c0eddc46f70327663635c69", logo: "/collections/suited-ape-society.avif" },
  { id: "soul-club", name: "Soul Club", spots: 85, hold: 1, color: "#5eead4", chain: "robinhood", contract: "0xd6889961584a42dc5d8196bd82a4c6d0f2b684c5", logo: "/collections/soul-club.jpg" },
  { id: "blokyz", name: "Blokyz", spots: 70, hold: 1, color: "#60a5fa", chain: "ethereum", contract: "0x86ffb7988913e85a5a07d459a5165ab1273cfe62", logo: "/collections/blokyz.jpg" },
  { id: "companion", name: "Companions", spots: 110, hold: 1, color: "#f472b6", chain: "robinhood", contract: "0x9224ab1dac093a8062119457c94a6c439e595a4c", logo: "/collections/companion.avif" },
  { id: "hood-vandalz", name: "Hood Vandalz", spots: 50, hold: 1, color: "#f87171", chain: "robinhood", contract: "0x05780625aec3b8dd36f1260c05d6d43d8040feab", logo: "/collections/hood-vandalz.avif" },
  { id: "onchain-hoodies", name: "OnChainHoodies", spots: 100, hold: 1, color: "#34d399", chain: "robinhood", contract: "0x9ec6c5b9f572a9b02138e553bc5f5882da735f45", logo: "/collections/onchain-hoodies.avif" },
  { id: "clay-stonkz", name: "Clay StonKz", spots: 50, hold: 1, color: "#fbbf24", chain: "robinhood", contract: "0xde0acefc89d4cf5f4ce45a4fb8a51aa355091b44", logo: "/collections/clay-stonks.jpg" },
  { id: "tmo", name: "TMO", spots: 70, hold: 1, color: "#818cf8", chain: "robinhood", contract: "0x0d58589536f442da1c192c89232448c23d8b41bb", logo: "/collections/tmo.jpg" },
  { id: "vamps", name: "Vamps", spots: 50, hold: 1, color: "#ef4444", chain: "robinhood", contract: "0x93a3ecadfe057b695fe3a98bbd4fd3e4557ca55d", logo: "/collections/vamps.jpg" },
  // No contract found yet: checked by hand in Admin → Review.
  { id: "zero-to-hero", name: "Zero to Hero", spots: 50, hold: 1, color: "#22d3ee", chain: "robinhood", contract: "", logo: null },
  { id: "vaultlings", name: "Vaultlings", spots: 70, hold: 1, color: "#a3e635", chain: "robinhood", contract: "0x23708e501cbeaa92f45183197c673fdabf993484", logo: "/collections/vaultlings.jpg" },
  { id: "ape-hood", name: "Ape Hood", spots: 50, hold: 1, color: "#cdff00", chain: "robinhood", contract: "0x47484196a99df52bf8fe53fb664c54821c13219d", logo: "/collections/ape-hood.jpg" },
];
/** Blurred "coming soon" partner cards after the live ones. */
export const COLLABS_COMING_SOON = 3;
/** The claim announcement players like, repost and comment on. Empty: the profile, and any post tagging us counts. */
export const CLAIM_POST = "https://x.com/thenottiesworld/status/2130262372790960268";
