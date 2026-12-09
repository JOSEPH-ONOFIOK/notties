import "server-only";
import type { Q } from "./db";
import { DEFAULT_SETTINGS } from "./game/config";

export const SCHEMA_SQL = `
create table if not exists settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists users (
  id bigserial primary key,
  x_id text unique not null,
  x_username text not null,
  display_name text,
  avatar_url text,
  ref_code text unique not null,
  referred_by bigint references users(id),
  status text not null default 'active',
  points bigint not null default 0,
  lifetime_points bigint not null default 0,
  next_claim_at timestamptz,
  claims int not null default 0,
  onboarded boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists users_username_idx on users (lower(x_username));

create table if not exists wallets (
  id bigserial primary key,
  user_id bigint not null references users(id),
  address text unique not null,
  is_primary boolean not null default true,
  verified_at timestamptz not null default now()
);
create index if not exists wallets_user_idx on wallets (user_id);

create table if not exists wallet_nonces (
  user_id bigint primary key references users(id),
  nonce text not null,
  created_at timestamptz not null default now()
);

create table if not exists inventory (
  user_id bigint not null references users(id),
  type text not null,
  qty int not null default 0 check (qty >= 0),
  primary key (user_id, type)
);

create table if not exists fragment_ledger (
  id bigserial primary key,
  user_id bigint not null references users(id),
  type text not null,
  delta int not null,
  reason text not null,
  ref_id text,
  idem_key text unique,
  created_at timestamptz not null default now()
);
create index if not exists fragment_ledger_user_idx on fragment_ledger (user_id, created_at desc);

create table if not exists crate_claims (
  id bigserial primary key,
  user_id bigint not null references users(id),
  type text not null,
  rarity text not null,
  points int not null default 0,
  idem_key text unique,
  created_at timestamptz not null default now()
);
create index if not exists crate_claims_user_idx on crate_claims (user_id, created_at desc);

create table if not exists point_transactions (
  id bigserial primary key,
  user_id bigint not null references users(id),
  delta bigint not null,
  reason text not null,
  ref_id text,
  idem_key text unique,
  created_at timestamptz not null default now()
);
create index if not exists point_tx_user_idx on point_transactions (user_id, created_at desc);

create table if not exists referrals (
  id bigserial primary key,
  referrer_id bigint not null references users(id),
  referee_id bigint unique not null references users(id),
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  verified_at timestamptz
);
create index if not exists referrals_referrer_idx on referrals (referrer_id);

create table if not exists tasks (
  id text primary key,
  title text not null,
  description text not null,
  points int not null,
  kind text not null,
  verify text not null,
  link text,
  sort int not null default 0,
  active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz
);

create table if not exists task_completions (
  id bigserial primary key,
  user_id bigint not null references users(id),
  task_id text not null references tasks(id),
  day date not null,
  created_at timestamptz not null default now(),
  unique (user_id, task_id, day)
);

create table if not exists task_clicks (
  user_id bigint not null references users(id),
  task_id text not null,
  clicked_at timestamptz not null default now(),
  primary key (user_id, task_id)
);

create table if not exists trades (
  id bigserial primary key,
  sender_id bigint not null references users(id),
  recipient_id bigint not null references users(id),
  type text not null,
  qty int not null,
  idem_key text unique,
  created_at timestamptz not null default now()
);
create index if not exists trades_sender_idx on trades (sender_id, created_at desc);
create index if not exists trades_recipient_idx on trades (recipient_id, created_at desc);

create table if not exists forge_completions (
  id bigserial primary key,
  user_id bigint unique not null references users(id),
  recipe jsonb not null,
  nottie_seed int not null,
  created_at timestamptz not null default now()
);

create table if not exists mint_eligibility (
  id bigserial primary key,
  user_id bigint not null references users(id),
  category text not null,
  phase int not null default 1,
  allocation int not null default 1,
  status text not null default 'approved',
  created_at timestamptz not null default now(),
  unique (user_id, category)
);

create table if not exists pawn_sales (
  id bigserial primary key,
  user_id bigint not null references users(id),
  type text not null,
  qty int not null,
  points int not null,
  created_at timestamptz not null default now()
);

create table if not exists risk_events (
  id bigserial primary key,
  user_id bigint references users(id),
  kind text not null,
  detail jsonb,
  severity int not null default 1,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists risk_user_idx on risk_events (user_id, created_at desc);

create table if not exists admin_actions (
  id bigserial primary key,
  admin text not null,
  action text not null,
  target text,
  detail jsonb,
  created_at timestamptz not null default now()
);
-- ── v2: streaks, pity, factions, shop, events, offers, feed, roles, allowlist, snapshots ──
alter table users add column if not exists streak int not null default 0;
alter table users add column if not exists best_streak int not null default 0;
alter table users add column if not exists last_checkin date;
alter table users add column if not exists pity int not null default 0;
alter table users add column if not exists faction text;
-- When the player's X account was made (from X at sign-in). Fresh accounts can't take the big starter rewards.
alter table users add column if not exists x_created_at timestamptz;
-- Bot-farm accounts: suspended and hidden from admin lists, counts and exports.
alter table users add column if not exists bot boolean not null default false;

-- Partner allowlist claims (Claim page): one per player per partner, one wallet per partner.
create table if not exists collab_claims (
  id bigserial primary key,
  user_id bigint not null references users(id),
  collab_id text not null,
  wallet text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text,
  unique (user_id, collab_id)
);
create unique index if not exists collab_claims_wallet_idx on collab_claims (collab_id, lower(wallet)) where status <> 'rejected';
create index if not exists collab_claims_status_idx on collab_claims (status, collab_id);
-- Claims without signing in (2026-12-04): the X username and comment link are stored on the claim; user_id is
-- set only when that X username plays Notties.
alter table collab_claims alter column user_id drop not null;
alter table collab_claims add column if not exists x_handle text;
alter table collab_claims add column if not exists comment_link text;
create index if not exists collab_claims_handle_idx on collab_claims (lower(x_handle));
-- True when the claim was made signed in with that X account (proven owner). Unverified claims on a username
-- can be replaced by the real owner signing in.
alter table collab_claims add column if not exists verified boolean not null default false;
-- Where each player is in the partner claim steps (wallet → follow → like + repost → comment).
create table if not exists collab_progress (
  user_id bigint primary key references users(id),
  collab_id text,
  wallet text,
  followed boolean not null default false,
  liked boolean not null default false,
  reposted boolean not null default false,
  comment_link text,
  updated_at timestamptz not null default now()
);

alter table crate_claims add column if not exists source text not null default 'timer';
alter table crate_claims add column if not exists event text;

alter table tasks add column if not exists proof_hint text;
-- A task that earns Vlad's Book (together with an assembled Nottie).
alter table tasks add column if not exists gives_book boolean not null default false;

create table if not exists rate_limits (
  key text primary key,
  n int not null,
  reset_at timestamptz not null
);

create table if not exists events (
  id bigserial primary key,
  name text not null,
  kind text not null,
  effects jsonb not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists events_time_idx on events (starts_at, ends_at);

create table if not exists trade_offers (
  id bigserial primary key,
  maker_id bigint not null references users(id),
  give_type text not null,
  give_qty int not null check (give_qty > 0),
  want_type text not null,
  want_qty int not null check (want_qty > 0),
  target_id bigint references users(id),
  status text not null default 'open',
  taker_id bigint references users(id),
  idem_key text unique,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists trade_offers_open_idx on trade_offers (status, created_at desc);

create table if not exists feed (
  id bigserial primary key,
  user_id bigint references users(id),
  kind text not null,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists feed_time_idx on feed (id desc);

create table if not exists admins (
  x_username text primary key,
  role text not null,
  added_by text,
  created_at timestamptz not null default now()
);

create table if not exists allowlist_entries (
  id bigserial primary key,
  address text not null,
  category text not null,
  phase int not null default 2,
  allocation int not null default 1,
  note text,
  added_by text,
  created_at timestamptz not null default now(),
  unique (address, category)
);

create table if not exists snapshots (
  id bigserial primary key,
  label text not null,
  roots jsonb not null,
  counts jsonb not null,
  created_by text,
  created_at timestamptz not null default now()
);
create table if not exists snapshot_entries (
  snapshot_id bigint not null references snapshots(id),
  address text not null,
  phase int not null,
  allocation int not null,
  sources text not null,
  primary key (snapshot_id, address, phase)
);

create table if not exists task_submissions (
  id bigserial primary key,
  user_id bigint not null references users(id),
  task_id text not null references tasks(id),
  proof text not null,
  status text not null default 'pending',
  reviewed_by text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (user_id, task_id)
);

-- ── v3: mailbox, crates from missions, timed rounds ──
-- Free crates waiting to be opened (from mission rewards, recruits, the welcome gift).
alter table users add column if not exists crates int not null default 0;
-- false = the address was pasted in, not proven with a signature.
alter table wallets add column if not exists signed boolean not null default true;
-- How many crates a mission pays on top of its $NOTTIES.
alter table tasks add column if not exists crates int not null default 0;
alter table tasks alter column crates set default 0;

create table if not exists mail (
  id bigserial primary key,
  user_id bigint not null references users(id),
  kind text not null,
  title text not null,
  body text,
  points int not null default 0,
  crates int not null default 0,
  reason text,
  part text,
  read_at timestamptz,
  claimed_at timestamptz,
  idem_key text unique,
  created_at timestamptz not null default now()
);
create index if not exists mail_user_idx on mail (user_id, id desc);

-- Live chat (any player) and announcements (team only).
create table if not exists chat_messages (
  id bigserial primary key,
  channel text not null,
  user_id bigint references users(id),
  author text not null,
  body text not null,
  deleted boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists chat_channel_idx on chat_messages (channel, id desc);

-- Player-to-player market: "sell" = a card listed for $NOTTIES (card held in escrow);
-- "buy" = a $NOTTIES offer for a card (the $NOTTIES held in escrow).
create table if not exists market_listings (
  id bigserial primary key,
  kind text not null,
  user_id bigint not null references users(id),
  type text not null,
  price int not null check (price > 0),
  status text not null default 'open',
  taker_id bigint references users(id),
  idem_key text unique,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists market_open_idx on market_listings (status, kind, type, price);

-- Lab Escape (the runner game): one row per run. Rewards are capped per player per UTC day.
create table if not exists runner_runs (
  id bigserial primary key,
  user_id bigint not null references users(id),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  score int not null default 0,
  goo int not null default 0,
  reward int not null default 0,
  day date not null default (now() at time zone 'utc')::date
);
create index if not exists runner_day_idx on runner_runs (day, score desc);
create index if not exists runner_user_idx on runner_runs (user_id, id desc);
create table if not exists runner_shares (
  user_id bigint not null references users(id),
  day date not null,
  clicked_at timestamptz not null default now(),
  claimed_at timestamptz,
  primary key (user_id, day)
);

-- Gang Wars: a timed race between the four gangs. The winning gang gets an airdrop + a full set of parts.
create table if not exists gang_wars (
  id bigserial primary key,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  airdrop int not null default 500000,
  status text not null default 'live',
  winner text,
  rewarded int not null default 0,
  created_by text,
  created_at timestamptz not null default now()
);
`;

const TASKS = [
  {
    id: "onboarding",
    title: "Report for trouble",
    description: "Complete onboarding. You're in Robinhood City now. Act natural.",
    points: DEFAULT_SETTINGS.points.onboarding,
    kind: "once",
    verify: "auto",
    link: null,
    sort: 1,
  },
  {
    id: "follow_x",
    title: "Follow the trouble",
    description: "Follow @thenottiesworld on X. That's where the sirens go off first.",
    points: DEFAULT_SETTINGS.points.follow_x,
    kind: "once",
    verify: "link",
    link: "https://x.com/intent/follow?screen_name=thenottiesworld",
    sort: 2,
  },
  {
    id: "read_origin",
    title: "Read the file on Vlad",
    description: "Read the origin story. Know who you're stealing from.",
    points: 15,
    kind: "once",
    verify: "link",
    link: "/wiki",
    sort: 3,
  },
  {
    id: "link_wallet",
    title: "Link a getaway wallet",
    description: "Add your wallet address. It's where your Nottie gets delivered.",
    points: DEFAULT_SETTINGS.points.link_wallet,
    kind: "once",
    verify: "wallet",
    link: "/wallet",
    sort: 4,
  },
  {
    id: "like_post",
    title: "Like this tweet",
    description: "Like our pinned \"Notties Raid is live\" post on X. Final step before your wallet.",
    points: 150,
    kind: "once",
    verify: "link",
    link: "https://x.com/thenottiesworld/status/2122676459995087292",
    sort: 4,
  },
  {
    id: "rt_post",
    title: "Retweet this tweet",
    description: "Repost our pinned \"Notties Raid is live\" post on X. Final step before your wallet.",
    points: 150,
    kind: "once",
    verify: "link",
    link: "https://x.com/thenottiesworld/status/2122676459995087292",
    sort: 4,
  },

  {
    id: "daily_checkin",
    title: "Daily roll call",
    description: "Show up once a day. Vlad counts heads at midnight UTC.",
    points: DEFAULT_SETTINGS.points.daily_checkin,
    kind: "daily",
    verify: "auto",
    link: null,
    sort: 5,
  },
  {
    id: "daily_gift",
    title: "Daily gift",
    description: "Send one of your spare cards to another player today. Someone out there needs it.",
    points: DEFAULT_SETTINGS.points.daily_gift,
    kind: "daily",
    verify: "gift_today",
    link: "/trade",
    sort: 6,
  },
  {
    id: "first_trade",
    title: "Pass it along",
    description: "Send a spare fragment to another player. Sharing is a crime we endorse.",
    points: 20,
    kind: "once",
    verify: "trade",
    link: "/trade",
    sort: 6,
  },
];

/** Bump when the default economy changes enough that live settings should be reset to it, once. */
/** Link of the post players quote for the 5k airdrop. */
const AIRDROP_POST: string = "https://x.com/thenottiesworld/status/2125593252438986914";
const ECONOMY_VERSION = 19;
const ECONOMY_KEYS = ["drop_weights", "points", "streak_bonus", "crate_price", "crate_buys_per_day", "crate_buy_cooldown_minutes", "timer_crates", "referral_crates", "market_prices", "wallet_tasks", "referral_qualify_claims", "referral_task", "runner_goo_value", "runner_daily_cap", "runner_share_reward"] as const;

export async function SEED(q: Q) {
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await q.query(`insert into settings (key, value) values ($1, $2::jsonb) on conflict (key) do nothing`, [key, JSON.stringify(value)]);
  }
  // One-time launch reset (2026-11-21): delete every player except @thenottiesworld so the game
  // starts clean. Guarded by a settings flag so it runs exactly once.
  const reset = (await q.query("select 1 from settings where key = 'reset_users_v1'")).rows.length > 0;
  if (!reset) {
    const gone = "(select id from users where lower(x_username) <> 'thenottiesworld')";
    const jobs = [
      `update users set referred_by = null where referred_by in ${gone}`,
      `delete from referrals where referrer_id in ${gone} or referee_id in ${gone}`,
      `delete from trade_offers where maker_id in ${gone} or taker_id in ${gone} or target_id in ${gone}`,
      `delete from trades where sender_id in ${gone} or recipient_id in ${gone}`,
      `delete from market_listings where user_id in ${gone} or taker_id in ${gone}`,
      `delete from runner_runs where user_id in ${gone}`,
      `delete from runner_shares where user_id in ${gone}`,
      ...["feed", "chat_messages", "mail", "task_submissions", "task_completions", "task_clicks", "forge_completions", "mint_eligibility", "pawn_sales", "risk_events", "point_transactions", "fragment_ledger", "crate_claims", "inventory", "wallets", "wallet_nonces"].map((t) => `delete from ${t} where user_id in ${gone}`),
      `delete from users where id in ${gone}`,
    ];
    for (const sql of jobs) await q.query(sql);
    await q.query("insert into settings (key, value) values ('reset_users_v1', 'true'::jsonb) on conflict (key) do nothing");
  }

  // One-time (2026-11-24): Lab Escape goes public. Clear the testers list and reset the tester's
  // (@xmartsol) game data so he starts fresh: runs, score share, the Play Lab Escape mission, and
  // the $NOTTIES earned while testing.
  const gamePublic = (await q.query("select 1 from settings where key = 'game_public_v1'")).rows.length > 0;
  if (!gamePublic) {
    await q.query(`insert into settings (key, value) values ('game_testers', '[]'::jsonb) on conflict (key) do update set value = excluded.value`);
    const t = (await q.query<{ id: string }>("select id from users where lower(x_username) = 'xmartsol'")).rows[0];
    if (t) {
      const earned = Number((await q.query<{ n: string }>("select coalesce(sum(delta),0)::text as n from point_transactions where user_id = $1 and reason in ('runner', 'runner_share', 'mail:task:play_runner')", [t.id])).rows[0].n);
      if (earned > 0) {
        await q.query("insert into point_transactions (user_id, delta, reason, idem_key) values ($1, $2, 'game_test_reset', $3) on conflict (idem_key) do nothing", [t.id, -earned, `gametest:${t.id}`]);
        await q.query("update users set points = greatest(0, points - $2), lifetime_points = greatest(0, lifetime_points - $2) where id = $1", [t.id, earned]);
      }
      await q.query("delete from runner_runs where user_id = $1", [t.id]);
      await q.query("delete from runner_shares where user_id = $1", [t.id]);
      await q.query("delete from task_completions where user_id = $1 and task_id = 'play_runner'", [t.id]);
      await q.query("delete from mail where user_id = $1 and idem_key like $2", [t.id, `task:${t.id}:play_runner:%`]);
    }
    await q.query("insert into settings (key, value) values ('game_public_v1', 'true'::jsonb) on conflict (key) do nothing");
  }

  // One-time (2026-11-24): pause Lab Escape. Switch it back on in Admin → Lab Escape (game).
  const paused = (await q.query("select 1 from settings where key = 'game_paused_v1'")).rows.length > 0;
  if (!paused) {
    await q.query(`insert into settings (key, value) values ('runner_enabled', 'false'::jsonb) on conflict (key) do update set value = excluded.value`);
    await q.query("insert into settings (key, value) values ('game_paused_v1', 'true'::jsonb) on conflict (key) do nothing");
  }

  // v2 economy ($NOTTIES): bigger rewards, crates bought hourly, rarer Body and Hand & Head.
  // Applied once to existing databases; admin edits after that are kept.
  const ver = Number((await q.query<{ value: unknown }>("select value from settings where key = 'economy_version'")).rows[0]?.value ?? 1);
  if (ver < ECONOMY_VERSION) {
    // Only for databases older than v19: later bumps must not overwrite admin-edited economy settings.
    if (ver < 19) for (const k of ECONOMY_KEYS) {
      await q.query(`insert into settings (key, value, updated_at) values ($1, $2::jsonb, now()) on conflict (key) do update set value = excluded.value, updated_at = now()`, [k, JSON.stringify(DEFAULT_SETTINGS[k])]);
    }
    await q.query(`insert into settings (key, value) values ('economy_version', $1::jsonb) on conflict (key) do update set value = excluded.value`, [JSON.stringify(ECONOMY_VERSION)]);
    // Built-in task rewards follow the new economy too.
    await q.query("update tasks set points = 100 where id = 'read_origin' and points = 15");
    // v3: the welcome crate is the only free one. Missions pay $NOTTIES only.
    if (ver < 3) await q.query("update tasks set crates = 0");
    // v6: the "comment on the launch post" mission is gone.
    if (ver < 6) await q.query("update tasks set active = false where id = 'comment_post'");
    // v9: missions pay 150 instead of 100.
    if (ver < 9) await q.query("update tasks set points = 150 where points = 100");
    // v10: missions for the second tweet (like, retweet, quote with a ready-made line).
    if (ver < 10) {
      const add = [
        ["like_post2", "Like the new tweet", "Like our latest post on X.", "https://x.com/thenottiesworld/status/2124186158343086332", 5],
        ["rt_post2", "Retweet the new tweet", "Retweet our latest post on X.", "https://x.com/thenottiesworld/status/2124186158343086332", 5],
        ["quote_post2", "Quote the new tweet", "Quote our latest post with the ready-made line (or your own).", "https://x.com/intent/post?text=Vlad%27s+lab+is+leaking+%F0%9F%91%80+Collecting+parts%2C+trading+my+doubles+and+locking+a+free+mint+spot+with+%40thenottiesworld.+Come+cause+trouble+%F0%9F%9F%A2&url=https%3A%2F%2Fx.com%2Fthenottiesworld%2Fstatus%2F2124186158343086332", 5],
      ];
      for (const [id, title, description, link, sort] of add) {
        await q.query(
          "insert into tasks (id, title, description, points, kind, verify, link, sort, active) values ($1,$2,$3,150,'once','link',$4,$5,true) on conflict (id) do nothing",
          [id, title, description, link, sort],
        );
      }
    }
    // v11: the new tweet's missions are timed (24h for full reward), plus a comment mission.
    if (ver < 11) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active) values ('comment_post2', 'Comment on the new tweet', 'Drop a comment on our latest post on X.', 150, 'once', 'link', $1, 5, true) on conflict (id) do nothing",
        ["https://x.com/thenottiesworld/status/2124186158343086332"],
      );
      await q.query("update tasks set starts_at = now(), ends_at = now() + interval '24 hours', active = true where id in ('like_post2', 'rt_post2', 'quote_post2', 'comment_post2')");
    }
    // v12: those missions run 8 hours, and every registered player gets a letter about them.
    if (ver < 12) {
      await q.query("update tasks set ends_at = coalesce(starts_at, now()) + interval '8 hours' where id in ('like_post2', 'rt_post2', 'quote_post2', 'comment_post2')");
      await q.query(
        `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
         select id, 'system', 'A new timed mission is live', 'Like, retweet, quote and comment on our new post. Complete them quick to earn $NOTTIES before the timer runs out.', now(), 'bc:post2:' || id
           from users where status = 'active' on conflict (idem_key) do nothing`,
      );
    }
    // v13: third post (GTD free mint), timed 8h, and everyone gets a letter.
    if (ver < 13) {
      const add = [
        ["like_post3", "Like the free mint post", "Like our \"NOTTIES GTD FREE MINT\" post on X."],
        ["rt_post3", "Retweet the free mint post", "Retweet our \"NOTTIES GTD FREE MINT\" post on X."],
        ["comment_post3", "Drop your wallet on the free mint post", "Reply to our \"NOTTIES GTD FREE MINT\" post with your wallet address."],
      ];
      for (const [id, title, description] of add) {
        await q.query(
          "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at) values ($1,$2,$3,150,'once','link',$4,5,true, now(), now() + interval '8 hours') on conflict (id) do nothing",
          [id, title, description, "https://x.com/thenottiesworld/status/2124504031427166217"],
        );
      }
      await q.query(
        `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
         select id, 'system', 'A new timed mission is live', 'Like, retweet and drop your wallet on our new free mint post. Complete them quick to earn $NOTTIES before the timer runs out.', now(), 'bc:post3:' || id
           from users where status = 'active' on conflict (idem_key) do nothing`,
      );
    }
    // v14: free mint post gets a QRT mission; all four close in 12 hours. Letter to everyone.
    if (ver < 14) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active) values ('quote_post3', 'Quote the free mint post', 'Quote our \"NOTTIES GTD FREE MINT\" post with the ready-made line (or your own).', 150, 'once', 'link', $1, 5, true) on conflict (id) do nothing",
        ["https://x.com/intent/post?text=Want+a+NOTTIES+GTD+FREE+MINT%3F+%F0%9F%9F%A2+Earning+%24NOTTIES%2C+opening+crates+and+forging+my+Nottie+on+nottiesraid.fun+with+%40thenottiesworld&url=https%3A%2F%2Fx.com%2Fthenottiesworld%2Fstatus%2F2124504031427166217"],
      );
      await q.query("update tasks set title = 'Comment on the free mint post' where id = 'comment_post3'");
      await q.query("update tasks set starts_at = now(), ends_at = now() + interval '12 hours', active = true where id in ('like_post3', 'rt_post3', 'comment_post3', 'quote_post3')");
      await q.query(
        `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
         select id, 'system', 'A new timed mission is live', 'Comment, like, retweet and quote our free mint post. 12 hours to grab them. Complete them quick to earn $NOTTIES.', now(), 'bc:post3b:' || id
           from users where status = 'active' on conflict (idem_key) do nothing`,
      );
    }
    // v15: retire the earlier tweet missions; wallet steps and referrals now use the free mint post.
    if (ver < 15) {
      await q.query("update tasks set active = false where id in ('like_post', 'rt_post', 'comment_post', 'like_post2', 'rt_post2', 'quote_post2', 'comment_post2')");
      await q.query(`insert into settings (key, value) values ('wallet_tasks', '["follow_x","like_post3","rt_post3"]'::jsonb) on conflict (key) do update set value = excluded.value`);
      await q.query(`insert into settings (key, value) values ('referral_task', '"like_post3"'::jsonb) on conflict (key) do update set value = excluded.value`);
    }
    // v17: a mission to play Lab Escape (only shown to players who can see the game).
    if (ver < 17) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active) values ('play_runner', 'Play Lab Escape', 'Run from Vlad''s lab: finish one run in Lab Escape, then claim.', 150, 'once', 'runner', '/play', 3, true) on conflict (id) do nothing",
      );
    }
    // v18: the "breaking out of Vlad's Lab tomorrow" teaser post: like, retweet, comment (12h) + letter.
    if (ver < 18) {
      const add = [
        ["like_post4", "Like the teaser post", "Like our \"Something is breaking out of Vlad's Lab\" post on X."],
        ["rt_post4", "Retweet the teaser post", "Retweet our \"Something is breaking out of Vlad's Lab\" post on X."],
        ["comment_post4", "Comment on the teaser post", "Drop your wallet in the replies of our \"Something is breaking out of Vlad's Lab\" post."],
      ];
      for (const [id, title, description] of add) {
        await q.query(
          "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at) values ($1,$2,$3,150,'once','link',$4,5,true, now(), now() + interval '12 hours') on conflict (id) do nothing",
          [id, title, description, "https://x.com/thenottiesworld/status/2125322019269161118"],
        );
      }
      await q.query(
        `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
         select id, 'system', 'A new timed mission is live', 'Follow, like, retweet and comment on our new teaser post. 12 hours to grab them. Complete them quick to earn $NOTTIES.', now(), 'bc:post4:' || id
           from users where status = 'active' on conflict (idem_key) do nothing`,
      );
    }
    // v19: quote-retweet mission for the teaser post, same timer as the others + letter.
    if (ver < 19) {
      await q.query(
        `insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at)
         select 'quote_post4', 'Quote the teaser post', 'Quote retweet our "Something is breaking out of Vlad''s Lab" post with the ready-made line (or your own).', 150, 'once', 'link', $1, 5, true,
                coalesce((select starts_at from tasks where id = 'like_post4'), now()), coalesce((select ends_at from tasks where id = 'like_post4'), now() + interval '12 hours')
         on conflict (id) do nothing`,
        ["https://x.com/intent/post?text=Something+is+breaking+out+of+Vlad%27s+Lab+%F0%9F%91%80%F0%9F%A7%AA+Run.+Dodge.+Collect.+Earn+%24NOTTIES+with+%40thenottiesworld&url=https%3A%2F%2Fx.com%2Fthenottiesworld%2Fstatus%2F2125322019269161118"],
      );
      await q.query(
        `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
         select id, 'system', 'New timed mission: quote the teaser post', 'Quote retweet our new teaser post to earn 150 $NOTTIES. Complete it quick before the timer runs out.', now(), 'bc:post4q:' || id
           from users where status = 'active' on conflict (idem_key) do nothing`,
      );
    }
    // v7: the launch tweet is out. Point the missions at it and bring back the comment mission.
    if (ver < 7) {
      await q.query("update tasks set title = 'Follow Notties' where id = 'follow_x'");
      await q.query("update tasks set title = 'Like this tweet', description = 'Like our \"Notties Raid is live\" tweet on X.', link = $1 where id = 'like_post'", ["https://x.com/thenottiesworld/status/2122676459995087292"]);
      await q.query("update tasks set title = 'Retweet this tweet', description = 'Retweet our \"Notties Raid is live\" tweet on X.', link = $1 where id = 'rt_post'", ["https://x.com/thenottiesworld/status/2122676459995087292"]);
      await q.query(
        `insert into tasks (id, title, description, points, kind, verify, link, sort, active) values ('comment_post', 'Comment on this tweet', 'Drop a comment on our \"Notties Raid is live\" tweet on X.', 150, 'once', 'link', $1, 4, true)
         on conflict (id) do update set title = excluded.title, description = excluded.description, link = excluded.link, active = true`,
        ["https://x.com/thenottiesworld/status/2122676459995087292"],
      );
    }
  }
  // 20k $NOTTIES giveaway (2026-11-23): like / retweet / quote, 300 each, 24h timer, letter to everyone.
  // Has its own one-time flag instead of an ECONOMY_VERSION bump, so admin economy edits are kept.
  // The giveaway post link isn't out yet, so the missions point at the X profile for now.
  const giveaway = (await q.query("select 1 from settings where key = 'giveaway_missions_v1'")).rows.length > 0;
  if (!giveaway) {
    const profile = "https://x.com/thenottiesworld";
    const quoteText = "Entering the 20k $NOTTIES giveaway 🟢 Completing missions on nottiesraid.fun with @thenottiesworld";
    const add = [
      ["like_giveaway", "Like the giveaway post", "Like our \"20k $NOTTIES GIVEAWAY\" post on X.", profile],
      ["rt_giveaway", "Retweet the giveaway post", "Retweet our \"20k $NOTTIES GIVEAWAY\" post on X.", profile],
      ["quote_giveaway", "Quote the giveaway post", "Quote our \"20k $NOTTIES GIVEAWAY\" post with the ready-made line (or your own).", `https://x.com/intent/post?text=${encodeURIComponent(quoteText)}`],
    ];
    for (const [id, title, description, link] of add) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at) values ($1,$2,$3,300,'once','link',$4,4,true, now(), now() + interval '24 hours') on conflict (id) do nothing",
        [id, title, description, link],
      );
    }
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', '20k $NOTTIES giveaway missions are live', 'Like, retweet and quote our giveaway post. 300 $NOTTIES each, and 24 hours to grab them.', now(), 'bc:giveaway1:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
    await q.query("insert into settings (key, value) values ('giveaway_missions_v1', 'true'::jsonb) on conflict (key) do nothing");
  }
  // The giveaway post is out: point the missions at it (timers untouched) and send everyone a second letter.
  const giveaway2 = (await q.query("select 1 from settings where key = 'giveaway_missions_v2'")).rows.length > 0;
  if (!giveaway2) {
    const post = "https://x.com/thenottiesworld/status/2124871892448469289";
    const quoteText = "Entering the 20k $NOTTIES giveaway 🟢 Completing missions on nottiesraid.fun with @thenottiesworld";
    await q.query("update tasks set link = $1 where id in ('like_giveaway', 'rt_giveaway')", [post]);
    await q.query("update tasks set link = $1 where id = 'quote_giveaway'", [
      `https://x.com/intent/post?text=${encodeURIComponent(quoteText)}&url=${encodeURIComponent(post)}`,
    ]);
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'The 20k $NOTTIES giveaway post is live: missions updated', 'Like, retweet and quote the giveaway post. 300 $NOTTIES each. Complete the missions before the timer runs out.', now(), 'bc:giveaway2:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
    await q.query("insert into settings (key, value) values ('giveaway_missions_v2', 'true'::jsonb) on conflict (key) do nothing");
  }
  // Giveaway comment mission: 300, closes at the same time as the other giveaway missions. Letter to everyone.
  const giveaway3 = (await q.query("select 1 from settings where key = 'giveaway_missions_v3'")).rows.length > 0;
  if (!giveaway3) {
    await q.query(
      `insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at)
       select 'comment_giveaway', 'Comment on the giveaway post', 'Drop a comment on our "20k $NOTTIES GIVEAWAY" post on X.', 300, 'once', 'link', $1, 4, true,
              now(), coalesce((select ends_at from tasks where id = 'like_giveaway'), now() + interval '24 hours')
       on conflict (id) do nothing`,
      ["https://x.com/thenottiesworld/status/2124871892448469289"],
    );
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'New giveaway mission: comment on the post', 'Drop a comment on the 20k $NOTTIES giveaway post for another 300 $NOTTIES. It closes with the other giveaway missions, so be quick.', now(), 'bc:giveaway3:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
    await q.query("insert into settings (key, value) values ('giveaway_missions_v3', 'true'::jsonb) on conflict (key) do nothing");
  }
  // 2026-11-25: Lab Escape back on (one-time; the admin switch still works after this).
  const resumed = (await q.query("select 1 from settings where key = 'game_resumed_v1'")).rows.length > 0;
  if (!resumed) {
    await q.query(`insert into settings (key, value) values ('runner_enabled', 'true'::jsonb) on conflict (key) do update set value = excluded.value`);
    await q.query("insert into settings (key, value) values ('game_resumed_v1', 'true'::jsonb) on conflict (key) do nothing");
  }
  // 2026-11-25: today's timed missions (follow / like / retweet / quote / comment, 150 each, 12h) + letter to everyone.
  const post5 = (await q.query("select 1 from settings where key = 'post5_missions_v1'")).rows.length > 0;
  if (!post5) {
    const post = "https://x.com/thenottiesworld/status/2125530445299208542";
    const quoteText = "Playing Notties Raid and earning $NOTTIES with @thenottiesworld 🟢 nottiesraid.fun";
    const add = [
      ["follow_post5", "Follow @thenottiesworld", "Follow Notties on X so you don't miss a post.", "https://x.com/intent/follow?screen_name=thenottiesworld"],
      ["like_post5", "Like today's post", "Like our newest post on X.", post],
      ["rt_post5", "Retweet today's post", "Retweet our newest post on X.", post],
      ["quote_post5", "Quote today's post", "Quote retweet our newest post with the ready-made line (or your own).", `https://x.com/intent/post?text=${encodeURIComponent(quoteText)}&url=${encodeURIComponent(post)}`],
      ["comment_post5", "Comment on today's post", "Drop a comment on our newest post on X.", post],
    ];
    for (const [id, title, description, link] of add) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at) values ($1,$2,$3,150,'once','link',$4,5,true, now(), now() + interval '12 hours') on conflict (id) do nothing",
        [id, title, description, link],
      );
    }
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'Today''s timed missions are live', 'Follow, like, retweet, quote and comment on our newest post. 150 $NOTTIES each. Complete them quick before the 12 hour timer is up.', now(), 'bc:post5:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
    await q.query("insert into settings (key, value) values ('post5_missions_v1', 'true'::jsonb) on conflict (key) do nothing");
  }
  // 2026-11-25: pause Lab Escape again and take down today's post missions (both can be switched back on in Admin).
  const paused2 = (await q.query("select 1 from settings where key = 'game_paused_v2'")).rows.length > 0;
  if (!paused2) {
    await q.query(`insert into settings (key, value) values ('runner_enabled', 'false'::jsonb) on conflict (key) do update set value = excluded.value`);
    await q.query("update tasks set active = false where id in ('follow_post5', 'like_post5', 'rt_post5', 'quote_post5', 'comment_post5')");
    await q.query("insert into settings (key, value) values ('game_paused_v2', 'true'::jsonb) on conflict (key) do nothing");
  }
  // 5k airdrop: quote our post with the ready-made line, then claim 5,000 $NOTTIES once. Goes out with
  // an announcement and a letter to everyone. Does nothing until AIRDROP_POST holds the post's link.
  const airdrop = (await q.query("select 1 from settings where key = 'airdrop_5k_v1'")).rows.length > 0;
  if (AIRDROP_POST && !airdrop) {
    const quoteText = "i just claimed 5k notties for my @thenottiesworld gtd free mint";
    await q.query(
      `insert into tasks (id, title, description, points, kind, verify, link, sort, active)
       values ('airdrop_5k', 'Claim the 5k $NOTTIES airdrop', 'Quote our post on X with the ready-made line, then come back and claim 5,000 $NOTTIES.', 5000, 'once', 'link', $1, 0, true) on conflict (id) do nothing`,
      [`https://x.com/intent/post?text=${encodeURIComponent(quoteText)}&url=${encodeURIComponent(AIRDROP_POST)}`],
    );
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'New mission: claim your 5k $NOTTIES airdrop', 'Everyone gets 5,000 $NOTTIES. Open the airdrop mission, quote our post with the ready-made line, then come back and claim.', now(), 'bc:airdrop5k:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
    await q.query("insert into chat_messages (channel, user_id, author, body) values ('announce', null, 'The Notties', $1)", [
      "🪂 5K $NOTTIES AIRDROP IS LIVE\n\nEveryone can claim 5,000 $NOTTIES.\n\n1. Go to Missions and open \"Claim the 5k $NOTTIES airdrop\"\n2. Quote our post with the ready-made line\n3. Come back and tap Claim. Your $NOTTIES land in your Mailbox.",
    ]);
    await q.query("insert into settings (key, value) values ('airdrop_5k_v1', 'true'::jsonb) on conflict (key) do nothing");
  }
  // 2026-11-25: Lab Escape back on and Gang Wars started (3 days, 500,000 $NOTTIES pool). One-time; skips the war
  // (and its announcement + letter) if one is already live.
  const warLive = await q.query("insert into settings (key, value) values ('game_war_live_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (warLive.rows.length) {
    await q.query(`insert into settings (key, value) values ('runner_enabled', 'true'::jsonb) on conflict (key) do update set value = excluded.value`);
    const war = (
      await q.query<{ id: string }>(
        "insert into gang_wars (starts_at, ends_at, airdrop, created_by) select now(), now() + interval '3 days', 500000, 'system' where not exists (select 1 from gang_wars where status = 'live') returning id",
      )
    ).rows[0];
    if (war) {
      await q.query("insert into chat_messages (channel, user_id, author, body) values ('announce', null, 'The Notties', $1)", [
        "⚔️ LAB ESCAPE IS BACK AND GANG WARS HAVE STARTED!\n\nYou now run as your gang's character: Robin, Hood, Dild or Woody.\n\nFor the next 3 days, every $NOTTIES you earn and every Lab Escape point you score counts for your gang. The winning gang's players split 500,000 $NOTTIES evenly AND each get all 7 parts to assemble a Nottie.\n\nPick your gang, play and recruit your friends!",
      ]);
      await q.query(
        `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
         select id, 'system', '⚔️ Lab Escape is back and Gang Wars have started', 'You now run as your gang''s character. For 3 days, every $NOTTIES you earn and every Lab Escape point counts for your gang. The winning gang''s players split 500,000 $NOTTIES and each get all 7 parts to assemble.', now(), 'bc:war:' || $1::text || ':' || id
           from users where status = 'active' on conflict (idem_key) do nothing`,
        [String(war.id)],
      );
    }
  }
  // 2026-11-25: wipe Gang Wars and put every player in a gang, evenly (one-time, one atomic statement).
  // Old gangs and wars are kept in gang_reset_backup. Past wars are removed; the live war restarts from zero
  // with the same end time. Gangs are drafted snake-style by lifetime $NOTTIES so size and strength match.
  await q.query("create table if not exists gang_reset_backup (kind text not null, ref text not null, data jsonb, saved_at timestamptz not null default now())");
  await q.query(`
    with f as (
      insert into settings (key, value) values ('gang_reset_v1', 'true'::jsonb) on conflict (key) do nothing returning key
    ), b1 as (
      insert into gang_reset_backup (kind, ref, data) select 'user', id::text, to_jsonb(faction) from users where exists (select 1 from f)
    ), b2 as (
      insert into gang_reset_backup (kind, ref, data) select 'war', g.id::text, to_jsonb(g) from gang_wars g where exists (select 1 from f)
    ), d1 as (
      delete from gang_wars where status <> 'live' and exists (select 1 from f)
    ), w1 as (
      update gang_wars set starts_at = now() where status = 'live' and exists (select 1 from f)
    ), d2 as (
      delete from feed where kind = 'faction' and exists (select 1 from f)
    ), r as (
      select id, row_number() over (order by (status = 'active') desc, lifetime_points desc, id) - 1 as n from users
    )
    update users u
       set faction = (array['robin','hood','dild','woody'])[1 + (case when (r.n / 4) % 2 = 0 then r.n % 4 else 3 - r.n % 4 end)::int]
      from r where r.id = u.id and exists (select 1 from f)`);
  // 2026-11-25: normal timed missions for the airdrop post (like / retweet / comment, 150 each, 12h) + letter;
  // the teaser post's missions come down. (Quoting this post is the airdrop mission.)
  const post6 = await q.query("insert into settings (key, value) values ('post6_missions_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (post6.rows.length) {
    const post = "https://x.com/thenottiesworld/status/2125593252438986914";
    await q.query("update tasks set active = false where id in ('like_post4', 'rt_post4', 'comment_post4', 'quote_post4')");
    for (const [id, title, description] of [
      ["like_post6", "Like the airdrop post", "Like our newest post on X."],
      ["rt_post6", "Retweet the airdrop post", "Retweet our newest post on X."],
      ["comment_post6", "Comment on the airdrop post", "Drop a comment on our newest post on X."],
    ]) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at) values ($1,$2,$3,150,'once','link',$4,1,true, now(), now() + interval '12 hours') on conflict (id) do nothing",
        [id, title, description, post],
      );
    }
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'New timed missions are live', 'Like, retweet and comment on our newest post. 150 $NOTTIES each. Complete them quick before the 12 hour timer is up.', now(), 'bc:post6:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
  }
  // 2026-11-25: tell everyone about the new even gangs (letter names the player's own team) and reword the airdrop.
  const teamsTold = await q.query("insert into settings (key, value) values ('gang_reset_told_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (teamsTold.rows.length) {
    await q.query("update tasks set description = 'Post on X and tag @thenottiesworld: quote our post with the ready-made line, then come back and claim 5,000 $NOTTIES.' where id = 'airdrop_5k'");
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', '⚔️ You''re on Team ' || initcap(faction) || ' now',
              'We reset Gang Wars and made all four teams even. Scores start from zero, and you''re ' || initcap(faction) || ' in Lab Escape. Every $NOTTIES you earn counts, including the 5k airdrop: just post and tag @thenottiesworld to claim it.',
              now(), 'bc:gangreset:' || id
         from users where status = 'active' and faction is not null on conflict (idem_key) do nothing`,
    );
    await q.query("insert into chat_messages (channel, user_id, author, body) values ('announce', null, 'The Notties', $1)", [
      "⚔️ GANG WARS RESET: NEW EVEN TEAMS\n\nEveryone has been put in a team automatically so all four are even, and scores start from zero. You may have switched teams: check your mailbox to see yours. Your team's character is your runner in Lab Escape.\n\nThe war ends Nov 28 at 14:04 UTC. Every $NOTTIES you earn counts for your team, including the 5k airdrop. To claim it, just post and tag @thenottiesworld.",
    ]);
  }
  // 2026-11-26: like + comment missions for the new post (150 each, 12h timer) + letter to everyone.
  const post7 = await q.query("insert into settings (key, value) values ('post7_missions_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (post7.rows.length) {
    const post = "https://x.com/thenottiesworld/status/2125900265933123970";
    for (const [id, title, description] of [
      ["like_post7", "Like today's post", "Like our newest post on X."],
      ["comment_post7", "Comment on today's post", "Drop a comment on our newest post on X."],
    ]) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at) values ($1,$2,$3,150,'once','link',$4,1,true, now(), now() + interval '12 hours') on conflict (id) do nothing",
        [id, title, description, post],
      );
    }
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'New timed missions are live', 'Like and comment on our newest post. 150 $NOTTIES each. Complete them quick before the 12 hour timer is up.', now(), 'bc:post7:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
  }
  // Bot farm cleanup (2026-11-26): @TaDinhNhat1 and @BomHoang4943 signed up 4,300+ scripted accounts through their
  // invite links. Suspend them all (rewards paused, GTD revoked, out of Gang Wars and the leaderboard), then tell everyone.
  const purge = await q.query("insert into settings (key, value) values ('bot_purge_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (purge.rows.length) {
    const sus = await q.query<{ id: string }>(
      `with farm as (
         select id from users where x_username in ('TaDinhNhat1', 'BomHoang4943')
         union select id from users where referred_by in (select id from users where x_username in ('TaDinhNhat1', 'BomHoang4943'))
       ) update users set status = 'suspended' where id in (select id from farm) and status = 'active' returning id`,
    );
    const ids = sus.rows.map((r) => r.id);
    if (ids.length) {
      await q.query("update mint_eligibility set status = 'revoked' where user_id = any($1::bigint[])", [ids]);
      await q.query("update referrals set status = 'held' where referrer_id = any($1::bigint[]) and status = 'pending'", [ids]);
      await q.query("insert into admin_actions (admin, action, target, detail) values ('system', 'bot_purge', 'TaDinhNhat1,BomHoang4943', $1)", [JSON.stringify({ suspended: ids.length, ids })]);
      await q.query(
        `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
         select id, 'system', 'Your account is suspended', 'This account joined through a bot farm, so rewards are paused and it no longer counts in Gang Wars or the leaderboard. If you are a real player, message @thenottiesworld on X and we will review it.', now(), 'bc:botpurge:sus:' || id
           from users where id = any($1::bigint[]) on conflict (idem_key) do nothing`,
        [ids],
      );
    }
    const n = ids.length.toLocaleString("en-US");
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', '🧹 We removed ' || $1 || ' bot accounts', 'A bot farm signed up ' || $1 || ' fake accounts today. They are all suspended: their $NOTTIES, Gang Wars points and leaderboard spots no longer count, and they get no GTD. Gang Wars and the leaderboard are now real players only. Keep playing!', now(), 'bc:botpurge:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
      [n],
    );
    await q.query("insert into chat_messages (channel, user_id, author, body) values ('announce', null, 'The Notties', $1)", [
      `🧹 BOT CLEANUP\nA bot farm signed up ${n} fake accounts today. All of them are now suspended: no rewards, no GTD, and they no longer count in Gang Wars or the leaderboard.\nGang Wars is real players only now. Invite rewards are capped at 20 per day, and the 5k airdrop needs an X account at least 30 days old.\nReal player caught by mistake? Message @thenottiesworld on X.`,
    ]);
  }

  // Admin cleanup after the bot purge: flag the farm accounts as bots so admin lists, counts and exports skip them,
  // clear their review-queue flags and drop their public feed items.
  const botFlag = await q.query("insert into settings (key, value) values ('bot_flag_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (botFlag.rows.length) {
    await q.query(
      `update users set bot = true where status = 'suspended' and (
         x_username in ('TaDinhNhat1', 'BomHoang4943')
         or referred_by in (select id from users where x_username in ('TaDinhNhat1', 'BomHoang4943'))
         or exists (select 1 from risk_events r where r.user_id = users.id and r.kind = 'farm_invite'))`,
    );
    await q.query("update risk_events set resolved = true where not resolved and user_id in (select id from users where bot)");
    await q.query("delete from feed where user_id in (select id from users where bot)");
  }

  // 2026-11-27: follow + like + retweet + comment missions for the airdrop/forge post (12h timer), with a letter.
  const post8 = await q.query("insert into settings (key, value) values ('post8_missions_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (post8.rows.length) {
    const post = "https://x.com/thenottiesworld/status/2126343006206726194";
    for (const [id, title, description, link] of [
      ["follow_post8", "Follow @thenottiesworld", "Follow Notties on X so you don't miss a post.", "https://x.com/intent/follow?screen_name=thenottiesworld"],
      ["like_post8", "Like today's post", "Like our newest post on X.", post],
      ["rt_post8", "Retweet today's post", "Retweet our newest post on X.", post],
      ["comment_post8", "Comment on today's post", "Drop a comment on our newest post on X.", post],
    ]) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at) values ($1,$2,$3,150,'once','link',$4,1,true, now(), now() + interval '12 hours') on conflict (id) do nothing",
        [id, title, description, link],
      );
    }
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'New timed missions are live', '$NOTTIES will be airdropped to everyone registered on nottiesraid.fun. Go ahead and forge your Notties 🫡 Follow, like, retweet and comment on our newest post: 150 $NOTTIES each. Complete them quick before the 12 hour timer is up.', now(), 'bc:post8:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
    await q.query("insert into chat_messages (channel, user_id, author, body) values ('announce', null, 'The Notties', $1)", [
      `🪂 $NOTTIES will be airdropped to everyone registered on nottiesraid.fun\nGo ahead and forge your Notties 🫡\nNew timed missions: follow, like, retweet and comment on our newest post. 150 $NOTTIES each, 12 hours only.\n${post}`,
    ]);
  }

  // Second bot farm (2026-11-29): @Ledinhluan2308 signed up 150+ scripted accounts that drained their airdrop and
  // mission rewards to it. @GerrySandham invited all three farm leaders. Suspend them as bots and tell everyone.
  const purge2 = await q.query("insert into settings (key, value) values ('bot_purge_v2', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (purge2.rows.length) {
    const sus = await q.query<{ id: string }>(
      `with farm as (
         select id from users where x_username in ('Ledinhluan2308', 'GerrySandham')
         union select id from users where referred_by = (select id from users where x_username = 'Ledinhluan2308')
       ) update users set status = 'suspended', bot = true where id in (select id from farm) and status = 'active' returning id`,
    );
    const ids = sus.rows.map((r) => r.id);
    if (ids.length) {
      await q.query("update mint_eligibility set status = 'revoked' where user_id = any($1::bigint[])", [ids]);
      await q.query("update referrals set status = 'held' where referrer_id = any($1::bigint[]) and status = 'pending'", [ids]);
      await q.query("update risk_events set resolved = true where not resolved and user_id = any($1::bigint[])", [ids]);
      await q.query("delete from feed where user_id = any($1::bigint[])", [ids]);
      await q.query("insert into admin_actions (admin, action, target, detail) values ('system', 'bot_purge', 'Ledinhluan2308,GerrySandham', $1)", [JSON.stringify({ suspended: ids.length, ids })]);
      await q.query(
        `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
         select id, 'system', 'Your account is suspended', 'This account is part of a bot farm, so rewards are paused and it no longer counts in Gang Wars or the leaderboard. If you are a real player, message @thenottiesworld on X and we will review it.', now(), 'bc:botpurge2:sus:' || id
           from users where id = any($1::bigint[]) on conflict (idem_key) do nothing`,
        [ids],
      );
      const n = ids.length.toLocaleString("en-US");
      await q.query(
        `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
         select id, 'system', '🧹 ' || $1 || ' more bot accounts removed', 'We caught another bot farm and suspended ' || $1 || ' accounts. Their $NOTTIES and Gang Wars points no longer count, and they get no GTD. Thanks for playing fair!', now(), 'bc:botpurge2:' || id
           from users where status = 'active' on conflict (idem_key) do nothing`,
        [n],
      );
      await q.query("insert into chat_messages (channel, user_id, author, body) values ('announce', null, 'The Notties', $1)", [
        `🧹 ANOTHER BOT FARM REMOVED\n${n} accounts that were farming rewards and funnelling them to one account are now suspended. No rewards, no GTD, no Gang Wars points.\nReal player caught by mistake? Message @thenottiesworld on X.`,
      ]);
    }
  }

  // 2026-11-29: missions for the new post, the 5k sign-up airdrop taken down, a 2-crate drop for every player,
  // and a 10k timed mission: write a detailed post with your invite link and submit it for review.
  const post9 = await q.query("insert into settings (key, value) values ('post9_missions_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (post9.rows.length) {
    const post = "https://x.com/thenottiesworld/status/2127037306766819374";
    await q.query("update tasks set active = false where id = 'airdrop_5k'");
    for (const [id, title, description] of [
      ["like_post9", "Like today's post", "Like our newest post on X."],
      ["rt_post9", "Retweet today's post", "Retweet our newest post on X."],
      ["comment_post9", "Comment on today's post", "Drop a comment on our newest post on X."],
    ]) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at) values ($1,$2,$3,150,'once','link',$4,1,true, now(), now() + interval '12 hours') on conflict (id) do nothing",
        [id, title, description, post],
      );
    }
    await q.query(
      `insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at, proof_hint)
       values ('detailed_post_10k', 'Write a solid post about Notties: 10,000 $NOTTIES',
               'Make a solid, detailed post on X about Notties Raid (the game, the Forge, Gang Wars, the free mint) and add your invite link from the Recruit page. Paste the link to your post below. We review every post: low-effort ones are rejected.',
               10000, 'once', 'manual', null, 0, true, now(), now() + interval '24 hours', 'Link to your post on X')
       on conflict (id) do nothing`,
    );
    // Crate drop: 2 crates for every active player, claimed from the Mailbox.
    await q.query(
      `insert into mail (user_id, kind, title, body, crates, idem_key)
       select id, 'gift', '🎁 Crate drop: 2 free crates', 'A little drop from the team. Claim them here and open them on the Hunt page.', 2, 'bc:cratedrop1:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'New missions: 10,000 $NOTTIES for your best post', 'Write a solid, detailed post about Notties with your invite link and submit it in Missions for 10,000 $NOTTIES (24 hours). Also new: like, retweet and comment on our newest post, 150 $NOTTIES each (12 hours).', now(), 'bc:post9:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
    await q.query("insert into chat_messages (channel, user_id, author, body) values ('announce', null, 'The Notties', $1)", [
      `🎁 CRATE DROP: every player just got 2 free crates. Claim them in your Mailbox.\n\n✍️ NEW 10K MISSION: write a solid, detailed post about Notties, add your invite link (Recruit page) and submit the link in Missions. 10,000 $NOTTIES for approved posts. 24 hours only.\n\nPlus like, retweet and comment on our newest post: 150 $NOTTIES each.\n${post}`,
    ]);
  }

  // Gang Wars #2 (2026-11-29). War #1 paid Team Robin automatically, but 35 of the 135 winners were bot-farm
  // accounts suspended since. Their share goes to the real winners as a gift. Then a fresh 3-day war starts.
  const war2 = await q.query("insert into settings (key, value) values ('gang_war2_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (war2.rows.length) {
    const prev = (await q.query<{ id: string; airdrop: number; winner: string | null; rewarded: number }>("select id::text, airdrop, winner, rewarded from gang_wars where status = 'done' order by id desc limit 1")).rows[0];
    if (prev?.winner && prev.rewarded > 0) {
      const winners = (await q.query<{ id: string; bot: boolean; status: string }>(
        "select u.id::text, u.bot, u.status from point_transactions p join users u on u.id = p.user_id where p.reason = 'gangwar' and p.ref_id = $1",
        [prev.id],
      )).rows;
      const real = winners.filter((w) => w.status === "active" && !w.bot);
      const share = Math.floor(prev.airdrop / prev.rewarded);
      const gift = real.length ? Math.floor((share * (winners.length - real.length)) / real.length) : 0;
      if (gift > 0) {
        const name = { robin: "Team Robin", hood: "Team Hood", dild: "Team Dild", woody: "Team Woody" }[prev.winner] ?? "your gang";
        await q.query(
          `insert into mail (user_id, kind, title, body, points, reason, idem_key)
           select id, 'gift', '🏆 Winner''s gift: +' || $2 || ' $NOTTIES', 'Thanks for fighting for ' || $3 || '. We removed the bots that grabbed part of the Gang Wars pool and split their share between the real winners. Claim it here.', $4, 'gangwar_gift', 'wargift:' || $5 || ':' || id
             from users where id = any($1::bigint[]) on conflict (idem_key) do nothing`,
          [real.map((w) => w.id), gift.toLocaleString("en-US"), name, gift, prev.id],
        );
      }
    }
    const nw = (await q.query<{ id: string }>(
      "insert into gang_wars (starts_at, ends_at, airdrop, created_by) select now(), now() + interval '3 days', 500000, 'system' where not exists (select 1 from gang_wars where status = 'live') returning id::text",
    )).rows[0];
    if (nw) {
      await q.query("insert into chat_messages (channel, user_id, author, body) values ('announce', null, 'The Notties', $1)", [
        "⚔️ GANG WARS ARE BACK: ROUND 2!\nTeam Robin won round 1 and the winners got their prize: $NOTTIES + all 7 parts. The real winners also got a gift from the bots' share 🏆\nThe board is reset to zero. For the next 3 days every $NOTTIES you earn and every Lab Escape point counts for your gang.\nThe winning gang splits 500,000 $NOTTIES + everyone gets all 7 parts to assemble a Nottie. Bots are out, so it's real players only. Go!",
      ]);
      await q.query(
        `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
         select id, 'system', '⚔️ Gang Wars round 2 has started', 'The board is reset to zero. For 3 days, every $NOTTIES you earn and every Lab Escape point counts for your gang. Winning gang splits 500,000 $NOTTIES + all 7 parts.', now(), 'bc:war:' || $1 || ':' || id
           from users where status = 'active' on conflict (idem_key) do nothing`,
        [nw.id],
      );
    }
  }

  // 2026-11-30: like + retweet + comment missions for the new post (12h timer), with a letter.
  const post10 = await q.query("insert into settings (key, value) values ('post10_missions_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (post10.rows.length) {
    const post = "https://x.com/thenottiesworld/status/2127377118376149469";
    for (const [id, title, description] of [
      ["like_post10", "Like today's post", "Like our newest post on X."],
      ["rt_post10", "Retweet today's post", "Retweet our newest post on X."],
      ["comment_post10", "Comment on today's post", "Drop a comment on our newest post on X."],
    ]) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at) values ($1,$2,$3,150,'once','link',$4,1,true, now(), now() + interval '12 hours') on conflict (id) do nothing",
        [id, title, description, post],
      );
    }
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'New timed missions are live', 'Like, retweet and comment on our newest post. 150 $NOTTIES each. Complete them quick before the 12 hour timer is up.', now(), 'bc:post10:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
  }

  // 2026-11-30: comment missions now need proof. Players paste the link to their comment, it shows Pending,
  // and the $NOTTIES are released when an admin approves it in Admin → Review.
  const proofComments = await q.query("insert into settings (key, value) values ('comment_proof_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (proofComments.rows.length) {
    await q.query(
      `update tasks set verify = 'manual', proof_hint = 'Link to your comment on X',
              description = 'Drop a comment on our newest post on X, then paste the link to your comment and tap Verify. We check it and release your $NOTTIES.'
        where id = 'comment_post10'`,
    );
  }

  // 2026-12-01: @xmartsol joins the admin team as a moderator (review proofs and claims, missions, suspensions).
  const xmart = await q.query("insert into settings (key, value) values ('admin_xmartsol_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (xmart.rows.length) {
    await q.query("insert into admins (x_username, role, added_by) values ('xmartsol', 'moderator', 'system') on conflict (x_username) do nothing");
    await q.query("insert into admin_actions (admin, action, target, detail) values ('system', 'set_admin_role', 'xmartsol', $1)", [JSON.stringify({ role: "moderator" })]);
  }

  // 2026-12-01: reset the partner claims made before launch (the Claim page isn't public yet) and move any
  // partner allowlist rows to phase 1: partner spots are GTD free mints, not whitelist.
  const collabReset = await q.query("insert into settings (key, value) values ('collab_reset_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (collabReset.rows.length) {
    const gone = await q.query<{ user_id: string; wallet: string; collab_id: string }>("delete from collab_claims returning user_id::text, wallet, collab_id");
    await q.query("delete from collab_progress");
    for (const g of gone.rows) {
      await q.query("delete from allowlist_entries where lower(address) = lower($1) and category = $2", [g.wallet, `collab-${g.collab_id}`]);
      await q.query(
        "insert into mail (user_id, kind, title, body, claimed_at, idem_key) values ($1, 'system', 'Your early claim was reset', 'Partner claims are not open yet, so the claim you made was reset. When they open, you can claim your GTD free mint again.', now(), $2) on conflict (idem_key) do nothing",
        [g.user_id, `collabreset:${g.user_id}`],
      );
    }
    await q.query("insert into admin_actions (admin, action, target, detail) values ('system', 'collab_reset', 'collab_claims', $1)", [JSON.stringify({ removed: gone.rows })]);
    await q.query("update allowlist_entries set phase = 1 where category like 'collab-%'");
  }

  // 2026-12-01: partner claims open to everyone. Announcement + letter.
  const claimOpen = await q.query("insert into settings (key, value) values ('claim_open_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (claimOpen.rows.length) {
    await q.query("insert into chat_messages (channel, user_id, author, body) values ('announce', null, 'The Notties', $1)", [
      "🎁 PARTNER GTD CLAIMS ARE OPEN\nHold NFTs from WIF Outlaws, Normies, Enter The Anime, Syndicate, CCFF00, Suited Ape Society, Soul Club, Blokyz or Companions? Claim a GTD free Notties mint on the new Claim page.\nCheck your wallet, follow, like + repost, comment, done. One per holder, first come first served.\nWe're not affiliated with these projects, we're just giving out spots to their holders.",
    ]);
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', '🎁 Partner GTD claims are open', 'Hold NFTs from one of our partner communities? Open the Claim page in the menu and claim a GTD free Notties mint. One per holder, first come first served.', now(), 'bc:claimopen:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
  }

  // 2026-12-01: the claim announcement post. Like + retweet + comment missions (12h); the comment needs its link
  // and an admin approval. Letter to everyone.
  const post11 = await q.query("insert into settings (key, value) values ('post11_missions_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (post11.rows.length) {
    const post = "https://x.com/thenottiesworld/status/2127765105094127996";
    for (const [id, title, description, verify, hint] of [
      ["like_post11", "Like today's post", "Like our newest post on X.", "link", null],
      ["rt_post11", "Retweet today's post", "Retweet our newest post on X.", "link", null],
      ["comment_post11", "Comment on today's post", "Drop a comment on our newest post on X, then paste the link to your comment and tap Verify. We check it and release your $NOTTIES.", "manual", "Link to your comment on X"],
    ]) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at, proof_hint) values ($1,$2,$3,150,'once',$4,$5,1,true, now(), now() + interval '12 hours', $6) on conflict (id) do nothing",
        [id, title, description, verify, post, hint],
      );
    }
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'New timed missions are live', 'Like, retweet and comment on our newest post. 150 $NOTTIES each. Complete them quick before the 12 hour timer is up. Holding a partner NFT? This is also the post for your GTD claim on the Claim page.', now(), 'bc:post11:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
  }

  // 2026-12-01: quote missions no longer pre-fill a line. Players write their own quote; the link keeps only our post.
  const ownWords = await q.query("insert into settings (key, value) values ('quote_own_words_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (ownWords.rows.length) {
    await q.query("update tasks set link = regexp_replace(link, 'text=[^&]*&?', '') where link like 'https://x.com/intent/post?%text=%'");
    await q.query("update tasks set description = 'Quote our post on X with your own words, then come back and claim.' where link like 'https://x.com/intent/post?url=%' and description ilike '%ready-made line%'");
  }

  // 2026-12-04: pause partner claims while the new partners and numbers go in (switch back on in Admin → Overview).
  const claimPause = await q.query("insert into settings (key, value) values ('claim_pause_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (claimPause.rows.length) {
    await q.query("insert into settings (key, value) values ('partner_claims_enabled', 'false'::jsonb) on conflict (key) do update set value = excluded.value");
  }

  // 2026-12-04: claims no longer need signing in. Fill the X username on claims made while they did.
  const handles = await q.query("insert into settings (key, value) values ('collab_handles_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (handles.rows.length) {
    await q.query("update collab_claims c set x_handle = u.x_username from users u where u.id = c.user_id and c.x_handle is null");
  }

  // 2026-12-04: claims made before the no-sign-in change were all made signed in with X, so they're verified.
  const verifiedOld = await q.query("insert into settings (key, value) values ('collab_verified_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (verifiedOld.rows.length) {
    await q.query("update collab_claims set verified = true where user_id is not null and comment_link is null");
  }

  // 2026-12-04: partner claims back on (new partners and numbers are in).
  const claimResume = await q.query("insert into settings (key, value) values ('claim_resume_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (claimResume.rows.length) {
    await q.query("insert into settings (key, value) values ('partner_claims_enabled', 'true'::jsonb) on conflict (key) do update set value = excluded.value");
  }

  // 2026-12-04: new claim post. Like + retweet + comment missions (12h; the comment needs its link and an admin
  // approval) and a letter to everyone.
  const post12 = await q.query("insert into settings (key, value) values ('post12_missions_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (post12.rows.length) {
    const post = "https://x.com/thenottiesworld/status/2128862610670195041";
    for (const [id, title, description, verify, hint] of [
      ["like_post12", "Like today's post", "Like our newest post on X.", "link", null],
      ["rt_post12", "Retweet today's post", "Retweet our newest post on X.", "link", null],
      ["comment_post12", "Comment on today's post", "Drop a comment on our newest post on X, then paste the link to your comment and tap Verify. We check it and release your $NOTTIES.", "manual", "Link to your comment on X"],
    ]) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at, proof_hint) values ($1,$2,$3,150,'once',$4,$5,1,true, now(), now() + interval '12 hours', $6) on conflict (id) do nothing",
        [id, title, description, verify, post, hint],
      );
    }
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'New timed missions are live', 'Like, retweet and comment on our newest post. 150 $NOTTIES each. Complete them quick before the 12 hour timer is up. Holding a partner NFT? This is also the post for your GTD claim on the Claim page.', now(), 'bc:post12:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
  }

  // 2026-12-05: new post (also the claim post). Like + retweet + comment missions (12h; comment needs proof) + letter.
  const post13 = await q.query("insert into settings (key, value) values ('post13_missions_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (post13.rows.length) {
    const post = "https://x.com/thenottiesworld/status/2129199528851222686";
    for (const [id, title, description, verify, hint] of [
      ["like_post13", "Like today's post", "Like our newest post on X.", "link", null],
      ["rt_post13", "Retweet today's post", "Retweet our newest post on X.", "link", null],
      ["comment_post13", "Comment on today's post", "Drop a comment on our newest post on X, then paste the link to your comment and tap Verify. We check it and release your $NOTTIES.", "manual", "Link to your comment on X"],
    ]) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at, proof_hint) values ($1,$2,$3,150,'once',$4,$5,1,true, now(), now() + interval '12 hours', $6) on conflict (id) do nothing",
        [id, title, description, verify, post, hint],
      );
    }
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'New timed missions are live', 'Like, retweet and comment on our newest post. 150 $NOTTIES each. Complete them quick before the 12 hour timer is up. Holding a partner NFT? This is also the post for your GTD claim on the Claim page.', now(), 'bc:post13:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
  }

  // 2026-12-07: new post (also the claim post). Like + retweet + comment missions (12h; comment needs proof) + letter.
  const post14 = await q.query("insert into settings (key, value) values ('post14_missions_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (post14.rows.length) {
    const post = "https://x.com/thenottiesworld/status/2129969234147189180";
    for (const [id, title, description, verify, hint] of [
      ["like_post14", "Like today's post", "Like our newest post on X.", "link", null],
      ["rt_post14", "Retweet today's post", "Retweet our newest post on X.", "link", null],
      ["comment_post14", "Comment on today's post", "Drop a comment on our newest post on X, then paste the link to your comment and tap Verify. We check it and release your $NOTTIES.", "manual", "Link to your comment on X"],
    ]) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at, proof_hint) values ($1,$2,$3,150,'once',$4,$5,1,true, now(), now() + interval '12 hours', $6) on conflict (id) do nothing",
        [id, title, description, verify, post, hint],
      );
    }
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'New timed missions are live', 'Like, retweet and comment on our newest post. 150 $NOTTIES each. Complete them quick before the 12 hour timer is up. Holding a partner NFT? This is also the post for your GTD claim on the Claim page.', now(), 'bc:post14:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
  }

  // 2026-12-08: new post (also the claim post). Like + retweet + comment missions (12h; comment needs proof) + letter.
  const post15 = await q.query("insert into settings (key, value) values ('post15_missions_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (post15.rows.length) {
    const post = "https://x.com/thenottiesworld/status/2130262372790960268";
    for (const [id, title, description, verify, hint] of [
      ["like_post15", "Like today's post", "Like our newest post on X.", "link", null],
      ["rt_post15", "Retweet today's post", "Retweet our newest post on X.", "link", null],
      ["comment_post15", "Comment on today's post", "Drop a comment on our newest post on X, then paste the link to your comment and tap Verify. We check it and release your $NOTTIES.", "manual", "Link to your comment on X"],
    ]) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at, proof_hint) values ($1,$2,$3,150,'once',$4,$5,1,true, now(), now() + interval '12 hours', $6) on conflict (id) do nothing",
        [id, title, description, verify, post, hint],
      );
    }
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'New timed missions are live', 'Like, retweet and comment on our newest post. 150 $NOTTIES each. Complete them quick before the 12 hour timer is up. Holding a partner NFT? This is also the post for your GTD claim on the Claim page.', now(), 'bc:post15:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
  }

  // 2026-12-08: close partner claims and wallet submissions (switch back on in Admin → Overview).
  const closeAll = await q.query("insert into settings (key, value) values ('close_claims_wallets_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (closeAll.rows.length) {
    await q.query("insert into settings (key, value) values ('partner_claims_enabled', 'false'::jsonb) on conflict (key) do update set value = excluded.value");
    await q.query("insert into settings (key, value) values ('wallets_enabled', 'false'::jsonb) on conflict (key) do update set value = excluded.value");
  }

  // 2026-12-08: mint date post (Dec 10 on OpenSea, checker tomorrow). Like + retweet + comment missions (12h; comment
  // needs proof), an announcement and a letter. Claims are closed, so this isn't the Claim page post.
  const post16 = await q.query("insert into settings (key, value) values ('post16_missions_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (post16.rows.length) {
    const post = "https://x.com/thenottiesworld/status/2130333433163391271";
    for (const [id, title, description, verify, hint] of [
      ["like_post16", "Like the mint date post", "Like our mint date post on X.", "link", null],
      ["rt_post16", "Retweet the mint date post", "Retweet our mint date post on X.", "link", null],
      ["comment_post16", "Comment on the mint date post", "Drop a comment on our mint date post on X, then paste the link to your comment and tap Verify. We check it and release your $NOTTIES.", "manual", "Link to your comment on X"],
    ]) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at, proof_hint) values ($1,$2,$3,150,'once',$4,$5,1,true, now(), now() + interval '12 hours', $6) on conflict (id) do nothing",
        [id, title, description, verify, post, hint],
      );
    }
    await q.query("insert into chat_messages (channel, user_id, author, body) values ('announce', null, 'The Notties', $1)", [
      `📅 Notties mint: December 10th, only on OpenSea. The GTD checker drops tomorrow. New timed missions are live on the Mission Board: like, retweet and comment on the post for 150 $NOTTIES each (12 hours). ${post}`,
    ]);
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'Mint date is set: December 10th', 'Notties mint on December 10th, only on OpenSea. The GTD checker drops tomorrow. New timed missions are live: like, retweet and comment on the mint date post for 150 $NOTTIES each. Complete them before the 12 hour timer is up.', now(), 'bc:post16:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
  }

  // 2026-12-08: gift one Body card to @0xcynthiaE (team request) + a letter.
  const giftBody = await q.query("insert into settings (key, value) values ('gift_body_cynthia_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (giftBody.rows.length) {
    const u = (await q.query<{ id: string }>("select id::text from users where lower(x_username) = '0xcynthiae' and status = 'active' limit 1")).rows[0];
    if (u) {
      const ins = await q.query("insert into fragment_ledger (user_id, type, delta, reason, ref_id, idem_key) values ($1, 'body', 1, 'admin', 'Gift from the team', 'gift:body:cynthia') on conflict (idem_key) do nothing returning id", [u.id]);
      if (ins.rows.length) {
        await q.query("insert into inventory (user_id, type, qty) values ($1, 'body', 1) on conflict (user_id, type) do update set qty = inventory.qty + 1", [u.id]);
        await q.query("insert into mail (user_id, kind, title, body, claimed_at, idem_key) values ($1, 'system', '🎁 A Body from the team', 'We dropped a Body card into your collection. Head to the Forge to build your Nottie.', now(), 'gift:body:cynthia') on conflict (idem_key) do nothing", [u.id]);
      }
    }
  }

  // 2026-12-08: wallet submissions are closed; the team adds @0xcynthiaE's wallet by hand and confirms their GTD.
  const cynWallet = await q.query("insert into settings (key, value) values ('cynthia_wallet_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (cynWallet.rows.length) {
    const u = (await q.query<{ id: string }>("select id::text from users where lower(x_username) = '0xcynthiae' and status = 'active' limit 1")).rows[0];
    if (u) {
      const w = await q.query("insert into wallets (user_id, address, is_primary, signed) values ($1, '0xccDFB05737c7e819aB3378ac919f606D76C617Dd', true, false) on conflict (address) do nothing returning id", [u.id]);
      if (w.rows.length) {
        await q.query("update wallets set is_primary = false where user_id = $1 and lower(address) <> lower('0xccDFB05737c7e819aB3378ac919f606D76C617Dd')", [u.id]);
        await q.query("insert into mint_eligibility (user_id, category, phase, allocation, status) values ($1,'forge',1,1,'approved') on conflict (user_id, category) do update set status = 'approved'", [u.id]);
        await q.query("insert into mail (user_id, kind, title, body, claimed_at, idem_key) values ($1, 'system', '✅ Your GTD spot is confirmed', 'Your Nottie is built and the team added your wallet 0xccDF…17Dd. Your guaranteed free mint spot is locked. See you at mint on December 10th!', now(), 'gtd:cynthia') on conflict (idem_key) do nothing", [u.id]);
      }
    }
  }

  // 2026-12-08: team request: build @Dextervqsm's Nottie (complete forge). Like a normal forge, but the team supplies
  // the parts: one full recipe is gifted and consumed, so the cards they already hold stay. GTD approved + a letter.
  const dexForge = await q.query("insert into settings (key, value) values ('dexter_forge_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (dexForge.rows.length) {
    const u = (await q.query<{ id: string }>("select id::text from users where lower(x_username) = 'dextervqsm' and status = 'active' limit 1")).rows[0];
    const done = u && (await q.query("select 1 from forge_completions where user_id = $1", [u.id])).rows.length > 0;
    if (u && !done) {
      const saved = (await q.query<{ value: Record<string, number> }>("select value from settings where key = 'recipe'")).rows[0]?.value;
      // Same as the game: only current card types, and Shadow / Vlad's Book are never part of it.
      const recipe = Object.fromEntries(Object.keys(DEFAULT_SETTINGS.recipe).map((k) => [k, k === "shadow" || k === "book" ? 0 : Number(saved?.[k] ?? DEFAULT_SETTINGS.recipe[k as keyof typeof DEFAULT_SETTINGS.recipe])])) as Record<string, number>;
      const seed = 1 + Math.floor(Math.random() * 999_999);
      const f = (await q.query<{ id: string }>("insert into forge_completions (user_id, recipe, nottie_seed) values ($1, $2, $3) returning id::text", [u.id, JSON.stringify(recipe), seed])).rows[0];
      for (const [type, n] of Object.entries(recipe)) {
        if (!(n > 0)) continue;
        await q.query("insert into fragment_ledger (user_id, type, delta, reason, ref_id, idem_key) values ($1, $2, $3, 'admin', 'Team forge', $4) on conflict (idem_key) do nothing", [u.id, type, n, `teamforge:${f.id}:${type}:in`]);
        await q.query("insert into fragment_ledger (user_id, type, delta, reason, ref_id, idem_key) values ($1, $2, $3, 'forge', $4, $5) on conflict (idem_key) do nothing", [u.id, type, -n, f.id, `forge:${f.id}:${type}`]);
      }
      await q.query("insert into mint_eligibility (user_id, category, phase, allocation, status) values ($1,'forge',1,1,'approved') on conflict (user_id, category) do update set status = 'approved'", [u.id]);
      await q.query("insert into feed (user_id, kind, data) values ($1, 'forge', $2)", [u.id, JSON.stringify({ seed })]);
      await q.query("insert into mail (user_id, kind, title, body, claimed_at, idem_key) values ($1, 'system', '🧪 Your Nottie is built', 'The team fired up the Lab for you. Your Nottie is assembled and your GTD free mint spot is approved. See you at mint on December 10th!', now(), 'teamforge:dexter') on conflict (idem_key) do nothing", [u.id]);
    }
  }

  // 2026-12-08: wallet submissions are closed; the team adds @black_luc1d's wallet by hand and confirms their GTD.
  const lucWallet = await q.query("insert into settings (key, value) values ('black_luc1d_wallet_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (lucWallet.rows.length) {
    const addr = "0xEF046C8554Ae15dEbd20082094d63C450405fa02";
    const u = (await q.query<{ id: string }>("select id::text from users where lower(x_username) = 'black_luc1d' and status = 'active' limit 1")).rows[0];
    if (u) {
      const w = await q.query("insert into wallets (user_id, address, is_primary, signed) values ($1, $2, true, false) on conflict (address) do nothing returning id", [u.id, addr]);
      if (w.rows.length) {
        await q.query("update wallets set is_primary = false where user_id = $1 and lower(address) <> lower($2)", [u.id, addr]);
        await q.query("insert into mint_eligibility (user_id, category, phase, allocation, status) values ($1,'forge',1,1,'approved') on conflict (user_id, category) do update set status = 'approved'", [u.id]);
        await q.query("insert into mail (user_id, kind, title, body, claimed_at, idem_key) values ($1, 'system', '✅ Your GTD spot is confirmed', 'Your Nottie is built and the team added your wallet 0xEF04…fa02. Your guaranteed free mint spot is locked. See you at mint on December 10th!', now(), 'gtd:black_luc1d') on conflict (idem_key) do nothing", [u.id]);
      }
    }
  }

  // 2026-12-08: team adds a second wallet for @IREOLUWAKITAN__ (their first one stays the main/mint wallet).
  const ireWallet = await q.query("insert into settings (key, value) values ('ireoluwakitan_wallet2_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (ireWallet.rows.length) {
    const u = (await q.query<{ id: string }>("select id::text from users where lower(x_username) = 'ireoluwakitan__' and status = 'active' limit 1")).rows[0];
    if (u) await q.query("insert into wallets (user_id, address, is_primary, signed) values ($1, '0x904f9805E6680977c433fa0Ac1F19843FB870312', false, false) on conflict (address) do nothing", [u.id]);
  }

  // 2026-12-09: gift one Body card to @FredricksOG (team request) + a letter.
  const giftFred = await q.query("insert into settings (key, value) values ('gift_body_fredricks_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (giftFred.rows.length) {
    const u = (await q.query<{ id: string }>("select id::text from users where lower(x_username) = 'fredricksog' and status = 'active' limit 1")).rows[0];
    if (u) {
      const ins = await q.query("insert into fragment_ledger (user_id, type, delta, reason, ref_id, idem_key) values ($1, 'body', 1, 'admin', 'Gift from the team', 'gift:body:fredricks') on conflict (idem_key) do nothing returning id", [u.id]);
      if (ins.rows.length) {
        await q.query("insert into inventory (user_id, type, qty) values ($1, 'body', 1) on conflict (user_id, type) do update set qty = inventory.qty + 1", [u.id]);
        await q.query("insert into mail (user_id, kind, title, body, claimed_at, idem_key) values ($1, 'system', '🎁 A Body from the team', 'We dropped a Body card into your collection. Head to the Forge to build your Nottie.', now(), 'gift:body:fredricks') on conflict (idem_key) do nothing", [u.id]);
      }
    }
  }

  // 2026-12-09: wallet submissions are closed, so players posted their wallets in live chat. The team adds the 19 that
  // weren't linked yet. Built a Nottie: GTD confirmed letter. Not yet: wallet saved, build your Nottie to lock a spot.
  const chatWallets = await q.query("insert into settings (key, value) values ('chat_wallets_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (chatWallets.rows.length) {
    for (const [name, addr] of [
      ["GGorje85", "0x67dd274cb4d4FC95Cfc7eC098EfA202fA09fea59"],
      ["Time24hofficial", "0x156d89db453Aa8C6A65a8dd76119A79Bb6F507DD"],
      ["Doughknoot", "0x127A07db265D5618E94cB3BE2DF8DBE5cBEf7Bd6"],
      ["TrunksonX", "0xc8B119661727e25b1b87Bc33555Bc862B152cD37"],
      ["linlin39139", "0xc45a9D23d2f7687B8a82A2DfAD47EB40e8A9b4d4"],
      ["0xAwi", "0xdc2EEbf8012AAdce36E1Ae4E614Adc027918456D"],
      ["deanhollis99", "0x0ee4f619c0Dd2634b2A2A9c8Bd22e78024e94792"],
      ["AnggiBinance96", "0x75CD2256d5bAF687cC920b6c778065289414a530"],
      ["Ten_zama", "0x9d7677078A6b134D8D8f99BEE4a8B00b1a26DEBf"],
      ["rosewestern205", "0x5290220F6c834734B974bDDA379d262550316Bef"],
      ["nintenc010", "0x65719E6A8341DC49c4C6a3e539F88fE221B70b75"],
      ["ayothagoaat", "0x799B13992f1d5C1A0D4FA7eF00C317AbA599a977"],
      ["natan00902371", "0x84CF1f30b0606b5e27BCE8B63555D29D2e61e472"],
      ["Deanrado", "0x572CE9d826F6e6bd287805216f0C1Fc80d412796"],
      ["FredricksOG", "0x3FE515Cb12F02f12BA012135E73F0D2FA1AE3752"],
      ["larhlarhhh", "0x573b0FF557Fa90037EE40331b874C4A6BDB48B67"],
      ["mariusloptv", "0xf98b517Ab98A6608B3415d115D80B484619d27E5"],
      ["JoshOla0", "0xee3cF297ccb9c0Aea936c8135FAB0238735AF57f"],
      ["ULBFixed", "0x3f286cC85F53d1fb7Fe9Ada4Abd030f01ee45228"],
    ]) {
      const u = (await q.query<{ id: string; forged: boolean }>("select id::text, exists (select 1 from forge_completions f where f.user_id = users.id) as forged from users where lower(x_username) = lower($1) and status = 'active' limit 1", [name])).rows[0];
      if (!u) continue;
      const primary = !(await q.query("select 1 from wallets where user_id = $1 and is_primary", [u.id])).rows.length;
      const w = await q.query("insert into wallets (user_id, address, is_primary, signed) values ($1, $2, $3, false) on conflict (address) do nothing returning id", [u.id, addr, primary]);
      if (!w.rows.length) continue;
      const short = `${addr.slice(0, 6)}…${addr.slice(-4)}`;
      if (u.forged) {
        await q.query("insert into mint_eligibility (user_id, category, phase, allocation, status) values ($1,'forge',1,1,'approved') on conflict (user_id, category) do update set status = 'approved'", [u.id]);
        await q.query("insert into mail (user_id, kind, title, body, claimed_at, idem_key) values ($1, 'system', '✅ Your GTD spot is confirmed', $2, now(), $3) on conflict (idem_key) do nothing", [u.id, `Your Nottie is built and the team added the wallet you posted in chat (${short}). Your guaranteed free mint spot is locked. See you at mint on December 10th!`, `chatwallet:${u.id}`]);
      } else {
        await q.query("insert into mail (user_id, kind, title, body, claimed_at, idem_key) values ($1, 'system', '👛 Your wallet is saved', $2, now(), $3) on conflict (idem_key) do nothing", [u.id, `The team added the wallet you posted in chat (${short}). Build your Nottie in the Forge to lock your GTD free mint spot.`, `chatwallet:${u.id}`]);
      }
    }
  }

  // 2026-12-09: team request: remove the 79 registration wallets with 0 ETH and no transactions on Ethereum,
  // Robinhood Chain and Base (likely throwaway wallets). Players who had another wallet get that one as their main wallet.
  const zeroWallets = await q.query("insert into settings (key, value) values ('remove_zero_wallets_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (zeroWallets.rows.length) {
    const list = [
      "0xacae95939fac52181bfa0084e20ce74b508d29bc",
      "0xfc313356e42ab1a1798ddccf7a156b7adea9e08c",
      "0x7aa474a1d10911388eb97e99c96d8bdd4fdffcc3",
      "0xf365acbed882bdf1452898df1582c1a450590774",
      "0xb489217e627ac57d454007b2d866ae7c981ff5f2",
      "0xbd3a9a033bdbce275853d7fe10bb5c6e5d14f760",
      "0xc6b48b6d6969b3db5f778803f17c669613cab99d",
      "0x0cc886924d3f8993f7fc9a46231e405cd321fd93",
      "0xb2f134dd4e31768c2c3b280cab22b8db1bd884a5",
      "0xa484bbd2236c1211d37c47813651da62c05235c0",
      "0x7d627c0cb4693560df3fa0ff0c6255c178dd117d",
      "0x75cd2256d5baf687cc920b6c778065289414a530",
      "0x5fdceb2d3cabae70474e8338171e784da832c106",
      "0x7a8b0b59e7afd5075a9623627c5a2a0a2effdb21",
      "0xa96990b00e79d4af01c25240e51a92390126fc89",
      "0xcf84230404eeb8533b36c1fb35041cb8bfca9d8b",
      "0x8790b93aa35c923ae3e8a1d5e0ead3c5ac5229f9",
      "0x7c72cfc5fd697da43766fa4569693744c9b8ca02",
      "0x7e64ae4fa8c8398d8a7e7fabed3cd2b43549c78d",
      "0x6a4ca87547922bf1d6c7011b50cd73e4c75d596d",
      "0x7153069e1759f4f440a8f07780edab584ed0f318",
      "0x173dd85eacf2a9561a59344ea88455a9a674f5e8",
      "0x3ae05dba543bfd8b20100fd81f37bd3b1a2afaf6",
      "0x40b5293d4d38484fda1ae8d1375cedd0bd7c3530",
      "0xa6416a0c363d6f32c07664936a556742a1c59bf1",
      "0x42709f35bf0553ae2076b5cf1ca29dc9cbf9c7c6",
      "0x01779179b886523348cd0c3a626a3b4358454a68",
      "0x2116ea9785aac404af3f162b9362eeb8a22eecaa",
      "0x47fe916e4f991f6013b12edc9d929c6f255c1cd6",
      "0xbc34439f8004e07f1f4d71e4cc82282806e3214f",
      "0x4831fc93ae4fad004ee7cbe746c306cdd937dce1",
      "0x4f402aecd5e0a7d3b387c1735e7f8baf37719e31",
      "0xd26e433ba7cc86ed6414f1cca097fac976f830ea",
      "0x5f28d1fc33b55b6e87bb1608b478744da1149fce",
      "0xe00f9ea73d7a0126d1bb753f0b0137ddbb0578a0",
      "0xe3c220bd6bffbc81e7f4c700880c01f1ab47e49a",
      "0x4d454ef0ecc77f4561790b4c6c75d4bb8a9a33aa",
      "0xdb2fd6c9195b8308d2a6e12e48f51d766b91ac3b",
      "0xfb682354a153c48dabf0952571aeee91a00e1b9f",
      "0xb18c81f8b7b5203ebb14e26435dcc2d171374924",
      "0x0e7715522827f98eab20d1e9b057011b3950e212",
      "0x9abd8231d8225c3f27d6682ebad6b8be014f7244",
      "0x46bd6d2e53c5f111b53c44c43d919a21e93a2d77",
      "0x4ffe145fe656121d81e62302b15d784eb217ed6c",
      "0xfd8d169ff84819d7c3ea202c1b028bfabfda5d4e",
      "0x8c2f3ee671b2dad3e66c36c68eb2f2faf360dbd5",
      "0x657bf8afcde12afa66d80b5bb72adf5cf4c44288",
      "0x8d884e5f7f56c916068c92e84297a58ca060417b",
      "0xed0f97d07178b4db2243e83875e866de33de59fe",
      "0xf7e743d103f1e9d60a9dd5c2a1531c66ed254128",
      "0x2221eabd3289e0cf3749b908bd93ffc393f5b695",
      "0x19646859d4134cd47796598892f2c523d42cc3c6",
      "0x262282f17f65f6d848edbcdca03de0d6dfcfa8a4",
      "0x10e6b2f2bd78438f80afd4d74ab99af387ffb3d4",
      "0x39c2d957de10ed14ab36cf57e9a7d188838f97b6",
      "0x61f2dac70e4a45c3e45124dd174b88fdb9470aa1",
      "0x126f353d7f3e258bb8d64181e4f31f33c832d401",
      "0x1f25cf2bc8d0bf2e2a089fdcd0a0bf9ac8a2e549",
      "0x6cbadeb7a4c52a933bb234b328330f5a4ac6df87",
      "0x690c0ed67cbf98861b7793185afecc714c4b5892",
      "0x8ca18594af320e95116fb67a9ccf8370ff2bf3bd",
      "0x6f4b337cc43e5863cdc1a8efe972360535ba8776",
      "0xbbae88ede19370f5196985aad60dd1fe264d34b5",
      "0x5f8e36487319f1ce75c102f6fe3d4536c9f434fb",
      "0xe5895f9b1c83b11d4818669fe7f3269d7adc97f7",
      "0x52e91b5fc8d0412fb1c36bd4861e65dc4ad7fbe6",
      "0x47c2054e40557ab52f0dce699a2a50d7d798e3fe",
      "0x0ed390e51df3ba97fa22b15d4f81a204fb4bd166",
      "0x32075a62810e83413dca91f7a44d91d78bc3cfd4",
      "0x85771b6c9987bc3d6ff50084a76fa63db2d64eeb",
      "0x214a581ec17e0141ec549f94b8a66b9834388caf",
      "0x147ab9abd502caa5119aed66e3d9e00cad5f5ba6",
      "0x255bc17d2a7ac79f6ea24363941cc8b26e269165",
      "0xdcb2bc3d721de2fbef2df64b2a73dfb89bec8952",
      "0x3fc3ed0f8bcfd82797d25220fb638c7490f92205",
      "0xd6a23b5b1f567ba1b543ad85ab1070d23ce1e7a0",
      "0xb5bf9ac1d9b39685fad850554db716ad15fef7bf",
      "0x804c43ed073ae70be7e5b4a79de23fe61bb6f702",
      "0x8365a3c40f5518f3afc83c4565288d0b9874c6fb",
    ];
    const gone = await q.query<{ user_id: string }>("delete from wallets where lower(address) = any($1::text[]) returning user_id::text", [list]);
    const users = [...new Set(gone.rows.map((r) => r.user_id))];
    if (users.length)
      await q.query(
        `update wallets w set is_primary = true where w.id in (
           select distinct on (user_id) id from wallets where user_id = any($1::bigint[]) order by user_id, verified_at desc)
         and not exists (select 1 from wallets p where p.user_id = w.user_id and p.is_primary)`,
        [users],
      );
  }

  // 2026-12-09: "live on OpenSea, mint tomorrow" post. Like + retweet + comment missions (12h; comment needs proof),
  // an announcement and a letter.
  const post17 = await q.query("insert into settings (key, value) values ('post17_missions_v1', 'true'::jsonb) on conflict (key) do nothing returning key");
  if (post17.rows.length) {
    const post = "https://x.com/thenottiesworld/status/2130687432404127998";
    for (const [id, title, description, verify, hint] of [
      ["like_post17", "Like today's post", "Like our newest post on X.", "link", null],
      ["rt_post17", "Retweet today's post", "Retweet our newest post on X.", "link", null],
      ["comment_post17", "Comment on today's post", "Drop a comment on our newest post on X, then paste the link to your comment and tap Verify. We check it and release your $NOTTIES.", "manual", "Link to your comment on X"],
    ]) {
      await q.query(
        "insert into tasks (id, title, description, points, kind, verify, link, sort, active, starts_at, ends_at, proof_hint) values ($1,$2,$3,150,'once',$4,$5,1,true, now(), now() + interval '12 hours', $6) on conflict (id) do nothing",
        [id, title, description, verify, post, hint],
      );
    }
    await q.query("insert into chat_messages (channel, user_id, author, body) values ('announce', null, 'The Notties', $1)", [
      `🌊 The Notties are officially live on OpenSea: 5,760 troublemakers, one home. Mint is tomorrow. https://opensea.io/collection/thenotties New timed missions on the Mission Board: like, retweet and comment on today's post for 150 $NOTTIES each (12 hours). ${post}`,
    ]);
    await q.query(
      `insert into mail (user_id, kind, title, body, claimed_at, idem_key)
       select id, 'system', 'The Notties are live on OpenSea', 'Our collection page is live on OpenSea and mint is tomorrow. New timed missions are live: like, retweet and comment on today''s post for 150 $NOTTIES each. Complete them before the 12 hour timer is up.', now(), 'bc:post17:' || id
         from users where status = 'active' on conflict (idem_key) do nothing`,
    );
  }

  for (const t of TASKS) {
    await q.query(
      `insert into tasks (id, title, description, points, kind, verify, link, sort)
       values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (id) do nothing`,
      [t.id, t.title, t.description, t.points, t.kind, t.verify, t.link, t.sort],
    );
  }
}
