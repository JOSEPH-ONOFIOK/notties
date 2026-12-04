import "server-only";
import { GameError, query, withTx, type Q } from "../db";
import { CLAIM_POST, COLLAB_CHAINS, COLLABS } from "./config";
import { getSettings } from "./core";
import { nftBalance } from "./holdings";
import { sendMail } from "./mail";
import { postPreview, verifyClaimComment } from "../xpost";

/**
 * Partner claims (the Mochi flow, without signing in): anyone can open the Claim page.
 *   1. wallet + X username → we read the partner's contract on-chain (balanceOf) to check the wallet holds one
 *   2. follow @thenottiesworld, 3. like + repost the claim post (honour system, like Mochi)
 *   4. comment under the claim post, then submit the comment link: it must be a reply under the claim post
 *      written by that X username (checked through X's public embed data)
 * The final claim re-checks everything server-side and confirms the GTD free mint instantly (phase 1 allowlist).
 * Partners without a contract on file go to the team for a manual wallet check instead.
 * One GTD per X account and per wallet. If the X username plays Notties, they also get a Mailbox letter.
 */

type Collab = (typeof COLLABS)[number];
export type CollabView = Collab & { taken: number; left: number };

const ANNOUNCEMENT_ID = /\/status(?:es)?\/(\d+)/.exec(CLAIM_POST)?.[1] ?? "";
const WALLET = /^0x[0-9a-fA-F]{40}$/;
const HANDLE = /^@?(\w{1,15})$/;
const byId = (id: string | null | undefined) => COLLABS.find((c) => c.id === id);

async function counts(q?: Q) {
  const sql = "select collab_id, count(*)::int as n from collab_claims where status in ('pending','approved') group by collab_id";
  const rows = q ? (await q.query<{ collab_id: string; n: number }>(sql)).rows : (await query<{ collab_id: string; n: number }>(sql)).rows;
  return Object.fromEntries(rows.map((r) => [r.collab_id, r.n])) as Record<string, number>;
}

export const claimsPaused = async () => (await getSettings()).partner_claims_enabled === false;

/** What the Claim page shows: partners with spots left, the claim post, and whether claims are paused. */
export async function collabBoard() {
  const [n, post, paused] = await Promise.all([counts(), postPreview(ANNOUNCEMENT_ID), claimsPaused()]);
  const collabs: CollabView[] = COLLABS.map((c) => {
    const taken = Math.min(n[c.id] ?? 0, c.spots);
    return { ...c, taken, left: c.spots - taken };
  });
  return { collabs, claimPost: CLAIM_POST, post, paused };
}

const downMsg = (c: Collab) => `We couldn't reach ${COLLAB_CHAINS[c.chain].name} just now. Try again in a minute.`;

/** Does the wallet hold the partner NFT? null when the chain can't be read right now. */
async function holds(c: Collab, wallet: string): Promise<boolean | null> {
  if (!c.contract) return true; // no contract on file: checked by hand
  try {
    return (await nftBalance(c.chain, c.contract, wallet)) >= BigInt(c.hold);
  } catch {
    return null;
  }
}

function parse(collab: string, wallet: string, handle: string) {
  const c = byId(collab);
  if (!c) throw new GameError("That partner isn't open.");
  const w = wallet.trim();
  if (!WALLET.test(w)) throw new GameError("That isn't a valid wallet. It starts with 0x followed by 40 characters.");
  const h = HANDLE.exec(handle.trim())?.[1];
  if (!h) throw new GameError("Type your X username, like @yourname.");
  return { c, w, h };
}

const SIGN_IN_HINT = "If that wasn't you, sign in with X to prove it's your account and take it back.";

/**
 * Has this wallet or X username claimed already? A signed-in owner may replace an unverified claim made with
 * their username (someone typed it without signing in); returns that claim's id so it can be replaced.
 */
async function conflicts(q: Q | null, h: string, w: string, owner: boolean): Promise<string | null> {
  const sql = `select c.id::text, c.verified, lower(c.wallet) = lower($2) as by_wallet, c.collab_id, c.wallet
       from collab_claims c left join users u on u.id = c.user_id
      where c.status <> 'rejected' and (lower(c.wallet) = lower($2) or lower(coalesce(c.x_handle, u.x_username)) = lower($1))`;
  const rows = (q ? await q.query<{ id: string; verified: boolean; by_wallet: boolean }>(sql, [h, w]) : await query<{ id: string; verified: boolean; by_wallet: boolean }>(sql, [h, w])).rows;
  let replace: string | null = null;
  for (const r of rows) {
    if (r.by_wallet) throw new GameError("That wallet already claimed a GTD free mint.");
    if (owner && !r.verified) replace = r.id;
    else throw new GameError(owner ? `@${h} already claimed a GTD free mint.` : `@${h} already claimed a GTD free mint. ${SIGN_IN_HINT}`, 409);
  }
  return replace;
}

type Session = { username: string } | null;

/** Signed in with X: their username is proven and wins over whatever was typed. */
function identify(handle: string, session: Session) {
  return session ? session.username : handle;
}

/** Step 1: check the wallet holds the partner NFT (nothing is saved). */
export async function checkWallet(collab: string, wallet: string, handle: string, admin: boolean, session: Session = null) {
  if (!admin && (await claimsPaused())) throw new GameError("Claims are paused right now. Check back soon.", 503);
  const { c, w, h } = parse(collab, wallet, identify(handle, session));
  if (((await counts())[c.id] ?? 0) >= c.spots) throw new GameError(`All ${c.spots} ${c.name} spots are taken.`);
  await conflicts(null, h, w, !!session);
  const ok = await holds(c, w);
  if (ok === null) throw new GameError(downMsg(c), 503);
  if (!ok) throw new GameError(`This wallet doesn't hold a ${c.name} NFT.`);
  const { getAddress } = await import("viem");
  return { wallet: getAddress(w), handle: h };
}

/** Final step: verify the comment, re-check the wallet and confirm the GTD free mint. */
export async function claimCollab(input: { collab: string; wallet: string; handle: string; link: string }, admin: boolean, session: Session = null) {
  if (!admin && (await claimsPaused())) throw new GameError("Claims are paused right now. Check back soon.", 503);
  const { c, w, h } = parse(input.collab, input.wallet, identify(input.handle, session));
  const owner = !!session;
  await conflicts(null, h, w, owner);
  const post = await verifyClaimComment(String(input.link ?? ""), h, ANNOUNCEMENT_ID);
  if (!post.ok) throw new GameError(post.error);
  const ok = await holds(c, w);
  if (ok === null) throw new GameError(downMsg(c), 503);
  if (!ok) throw new GameError(`This wallet doesn't hold a ${c.name} NFT.`);
  const { getAddress } = await import("viem");
  const wallet = getAddress(w);
  const auto = !!c.contract;
  await withTx(async (q) => {
    await q.query("select pg_advisory_xact_lock(hashtext('collab-claims'))");
    const replace = await conflicts(q, h, wallet, owner);
    if (replace) {
      // The real owner signed in: drop the claim someone else made with their username.
      const old = (await q.query<{ wallet: string; collab_id: string }>("update collab_claims set status = 'rejected', reviewed_at = now(), reviewed_by = 'replaced-by-owner' where id = $1 returning wallet, collab_id", [replace])).rows[0];
      if (old) await q.query("delete from allowlist_entries where lower(address) = lower($1) and category = $2", [old.wallet, `collab-${old.collab_id}`]);
    }
    if (((await counts(q))[c.id] ?? 0) >= c.spots) throw new GameError(`All ${c.spots} ${c.name} spots were just taken.`);
    // Link the claim to their Notties account when the X username plays the game.
    const user = (await q.query<{ id: string }>("select id::text from users where lower(x_username) = lower($1) and status = 'active' limit 1", [h])).rows[0];
    await q.query(
      `insert into collab_claims (user_id, x_handle, collab_id, wallet, comment_link, status, verified, reviewed_at, reviewed_by)
       values ($1, $2, $3, $4, $5, $6, $7, ${auto ? "now()" : "null"}, ${auto ? "'chain'" : "null"})`,
      [user?.id ?? null, h, c.id, wallet, post.link, auto ? "approved" : "pending", owner],
    );
    if (auto) await grant(q, user?.id ?? null, c, wallet, "chain");
  });
  return { status: auto ? "approved" : "pending", collab: c.id, wallet, handle: h };
}

/** Put the wallet on the GTD list (phase 1, like the Forge GTD) and tell the player if they play Notties. */
async function grant(q: Q, userId: string | null, c: Collab, wallet: string, by: string) {
  await q.query("insert into allowlist_entries (address, category, phase, allocation, note, added_by) values ($1, $2, 1, 1, $3, $4) on conflict (address, category) do nothing", [
    wallet,
    `collab-${c.id}`,
    `${c.name} holder: GTD free mint`,
    by,
  ]);
  if (userId)
    await sendMail(q, userId, {
      kind: "system",
      title: `✅ Your GTD free mint is confirmed`,
      body: `You claimed through ${c.name}. Wallet ${wallet.slice(0, 6)}…${wallet.slice(-4)} has a guaranteed free Notties mint. See you at mint!`,
      idem: `collab:${userId}:${c.id}:ok`,
    });
}

/** Admin: approve or reject a claim waiting for a manual wallet check. */
export async function reviewCollabClaim(admin: string, id: string, approve: boolean) {
  return withTx(async (q) => {
    const r = (await q.query<{ user_id: string | null; collab_id: string; wallet: string; status: string }>("select user_id::text, collab_id, wallet, status from collab_claims where id = $1 for update", [id])).rows[0];
    if (!r || r.status !== "pending") throw new GameError("Nothing to review");
    const c = byId(r.collab_id);
    await q.query("update collab_claims set status = $2, reviewed_at = now(), reviewed_by = $3 where id = $1", [id, approve ? "approved" : "rejected", admin]);
    if (approve && c) await grant(q, r.user_id, c, r.wallet, admin);
    if (!approve && r.user_id) {
      await sendMail(q, r.user_id, {
        kind: "review",
        title: `Not approved: ${c?.name ?? r.collab_id} spot`,
        body: `We couldn't find a ${c?.name ?? "partner"} NFT in that wallet. Check the wallet and claim again on the Claim page.`,
        idem: `collab:${id}:no:${Date.now()}`,
      });
    }
    return { approved: approve };
  });
}

/** Admin: approve or reject every waiting claim for one partner (each on its own). */
export async function reviewAllCollab(admin: string, collabId: string, approve: boolean) {
  const ids = (await query<{ id: string }>("select id::text from collab_claims where collab_id = $1 and status = 'pending' order by id", [collabId])).rows;
  let done = 0;
  let failed = 0;
  for (const { id } of ids) {
    try {
      await reviewCollabClaim(admin, id, approve);
      done++;
    } catch {
      failed++;
    }
  }
  return { done, failed };
}

/** Admin: waiting claims (manual partners) and per-partner totals. */
export async function pendingCollabClaims() {
  const [rows, totals] = await Promise.all([
    query<{ id: string; user_id: string | null; username: string; collab_id: string; wallet: string; created_at: string }>(
      `select c.id::text, c.user_id::text, coalesce(c.x_handle, u.x_username) as username, c.collab_id, c.wallet, c.created_at
         from collab_claims c left join users u on u.id = c.user_id where c.status = 'pending' order by c.id limit 1000`,
    ),
    query<{ collab_id: string; pending: number; approved: number }>(
      "select collab_id, count(*) filter (where status = 'pending')::int as pending, count(*) filter (where status = 'approved')::int as approved from collab_claims group by collab_id",
    ),
  ]);
  return { rows: rows.rows, totals: totals.rows };
}
