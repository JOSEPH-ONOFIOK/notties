import "server-only";
import { GameError, query, withTx, type Q } from "../db";
import { CLAIM_POST, COLLAB_CHAINS, COLLABS } from "./config";
import { getSettings, requireActive } from "./core";
import { nftBalance } from "./holdings";
import { sendMail } from "./mail";
import { postPreview, verifyClaimComment } from "../xpost";

/**
 * Partner claims, the same flow as the Mochi site's MochiList:
 *   1. wallet   → we read the partner's contract on-chain (balanceOf) to check they hold one
 *   2. follow   → @thenottiesworld
 *   3. engage   → like + repost the claim post
 *   4. comment  → their own post saying they claimed (verified through X's public embed data)
 * Then the wallet is checked again and the spot is confirmed instantly and added to the allowlist.
 * Partners without a contract on file go to the team for a manual wallet check instead.
 * One spot per player; a wallet can only hold one spot.
 */

type Collab = (typeof COLLABS)[number];
export type CollabView = Collab & { taken: number; left: number };
export type CollabProgress = { collab_id: string | null; wallet: string | null; followed: boolean; liked: boolean; reposted: boolean; comment_link: string | null };
export type MyClaim = { collab_id: string; wallet: string; status: string } | null;

const ANNOUNCEMENT_ID = /\/status(?:es)?\/(\d+)/.exec(CLAIM_POST)?.[1] ?? "";
const WALLET = /^0x[0-9a-fA-F]{40}$/;
const byId = (id: string | null | undefined) => COLLABS.find((c) => c.id === id);

async function counts(q?: Q) {
  const sql = "select collab_id, count(*)::int as n from collab_claims where status in ('pending','approved') group by collab_id";
  const rows = q ? (await q.query<{ collab_id: string; n: number }>(sql)).rows : (await query<{ collab_id: string; n: number }>(sql)).rows;
  return Object.fromEntries(rows.map((r) => [r.collab_id, r.n])) as Record<string, number>;
}

/** Everything the Claim page needs: partners with spots left, this player's steps and their spot. */
export async function collabBoard(userId: string) {
  const [n, prog, mine, post] = await Promise.all([
    counts(),
    query<CollabProgress>("select collab_id, wallet, followed, liked, reposted, comment_link from collab_progress where user_id = $1", [userId]),
    query<{ collab_id: string; wallet: string; status: string }>("select collab_id, wallet, status from collab_claims where user_id = $1 and status <> 'rejected' order by id desc limit 1", [userId]),
    postPreview(ANNOUNCEMENT_ID),
  ]);
  const collabs: CollabView[] = COLLABS.map((c) => {
    const taken = Math.min(n[c.id] ?? 0, c.spots);
    return { ...c, taken, left: c.spots - taken };
  });
  return { collabs, progress: prog.rows[0] ?? null, mine: (mine.rows[0] ?? null) as MyClaim, claimPost: CLAIM_POST, post, paused: (await getSettings()).partner_claims_enabled === false };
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

type Step = { step: "wallet"; collab: string; wallet: string } | { step: "follow" } | { step: "engage"; action: "like" | "repost" } | { step: "comment"; link: string } | { step: "claim" };

/** Move the player one step through the claim. Returns the fresh board (and an error message to show, if any). */
export async function collabStep(userId: string, handle: string, s: Step) {
  if ((await getSettings()).partner_claims_enabled === false) throw new GameError("Claims are paused right now. Check back soon.", 503);
  const done = (await query("select 1 from collab_claims where user_id = $1 and status <> 'rejected'", [userId])).rows.length > 0;
  if (done) throw new GameError("You already claimed your GTD free mint.");
  const row = (await query<CollabProgress>("select collab_id, wallet, followed, liked, reposted, comment_link from collab_progress where user_id = $1", [userId])).rows[0];
  // A partner that's since been removed: their wallet step starts over.
  const p = row && !byId(row.collab_id) ? { ...row, collab_id: null, wallet: null, comment_link: null } : row;
  const c = byId(s.step === "wallet" ? s.collab : p?.collab_id);
  const save = (patch: Partial<CollabProgress>) =>
    query(
      `insert into collab_progress (user_id, collab_id, wallet, followed, liked, reposted, comment_link, updated_at) values ($1,$2,$3,$4,$5,$6,$7, now())
       on conflict (user_id) do update set collab_id = excluded.collab_id, wallet = excluded.wallet, followed = excluded.followed, liked = excluded.liked, reposted = excluded.reposted, comment_link = excluded.comment_link, updated_at = now()`,
      [userId, patch.collab_id ?? p?.collab_id ?? null, patch.wallet ?? p?.wallet ?? null, patch.followed ?? p?.followed ?? false, patch.liked ?? p?.liked ?? false, patch.reposted ?? p?.reposted ?? false, patch.comment_link ?? p?.comment_link ?? null],
    );

  switch (s.step) {
    case "wallet": {
      if (!c) throw new GameError("That partner isn't open.");
      const w = s.wallet.trim();
      if (!WALLET.test(w)) throw new GameError("That isn't a valid wallet. It starts with 0x followed by 40 characters.");
      const n = await counts();
      if ((n[c.id] ?? 0) >= c.spots) throw new GameError(`All ${c.spots} ${c.name} spots are taken.`);
      const used = await query("select 1 from collab_claims where lower(wallet) = lower($1) and status <> 'rejected' and user_id <> $2", [w, userId]);
      if (used.rows.length) throw new GameError("That wallet already claimed a GTD free mint.");
      const h = await holds(c, w);
      if (h === null) throw new GameError(downMsg(c), 503);
      if (!h) throw new GameError(`This wallet doesn't hold a ${c.name} NFT.`);
      const { getAddress } = await import("viem");
      await save({ collab_id: c.id, wallet: getAddress(w) });
      break;
    }
    case "follow":
      if (!p?.wallet) throw new GameError("Check your wallet first.");
      await save({ followed: true });
      break;
    case "engage":
      if (!p?.wallet) throw new GameError("Check your wallet first.");
      if (!p.followed) throw new GameError("Follow @thenottiesworld first.");
      await save(s.action === "like" ? { liked: true } : { reposted: true });
      break;
    case "comment": {
      if (!p?.wallet) throw new GameError("Check your wallet first.");
      if (!p.followed) throw new GameError("Follow @thenottiesworld first.");
      if (!p.liked || !p.reposted) throw new GameError("Like and repost our post first.");
      const r = await verifyClaimComment(String(s.link ?? ""), handle, ANNOUNCEMENT_ID);
      if (!r.ok) throw new GameError(r.error);
      await save({ comment_link: r.link });
      break;
    }
    case "claim":
      break;
  }

  // Every step done: check the wallet again and confirm the spot.
  const now = (await query<CollabProgress>("select collab_id, wallet, followed, liked, reposted, comment_link from collab_progress where user_id = $1", [userId])).rows[0];
  if (now?.wallet && byId(now.collab_id) && now.followed && now.liked && now.reposted && now.comment_link) await confirm(userId, now);
  return collabBoard(userId);
}

async function confirm(userId: string, p: CollabProgress) {
  const c = byId(p.collab_id)!;
  const h = await holds(c, p.wallet!);
  if (h === null) throw new GameError(downMsg(c), 503);
  if (!h) throw new GameError(`Your wallet no longer holds a ${c.name} NFT. Check another wallet in step 1.`);
  const auto = !!c.contract;
  await withTx(async (q) => {
    await requireActive(q, userId);
    await q.query("select pg_advisory_xact_lock(hashtext('collab-claims'))");
    if ((await q.query("select 1 from collab_claims where user_id = $1 and status <> 'rejected'", [userId])).rows.length) return;
    if (((await counts(q))[c.id] ?? 0) >= c.spots) throw new GameError(`All ${c.spots} ${c.name} spots were just taken.`);
    if ((await q.query("select 1 from collab_claims where lower(wallet) = lower($1) and status <> 'rejected'", [p.wallet])).rows.length) throw new GameError("That wallet was just used by another player. Check another wallet in step 1.");
    await q.query(
      `insert into collab_claims (user_id, collab_id, wallet, status, reviewed_at, reviewed_by) values ($1,$2,$3,$4, ${auto ? "now()" : "null"}, ${auto ? "'chain'" : "null"})
       on conflict (user_id, collab_id) do update set wallet = excluded.wallet, status = excluded.status, created_at = now(), reviewed_at = excluded.reviewed_at, reviewed_by = excluded.reviewed_by`,
      [userId, c.id, p.wallet, auto ? "approved" : "pending"],
    );
    if (auto) await grant(q, userId, c, p.wallet!, "chain");
  });
}

/** Put the wallet on the GTD list (phase 1, like the Forge GTD) and tell the player. */
async function grant(q: Q, userId: string, c: Collab, wallet: string, by: string) {
  await q.query("insert into allowlist_entries (address, category, phase, allocation, note, added_by) values ($1, $2, 1, 1, $3, $4) on conflict (address, category) do nothing", [
    wallet,
    `collab-${c.id}`,
    `${c.name} holder: GTD free mint`,
    by,
  ]);
  await sendMail(q, userId, { kind: "system", title: `✅ Your GTD free mint is confirmed`, body: `You claimed through ${c.name}. Wallet ${wallet.slice(0, 6)}…${wallet.slice(-4)} has a guaranteed free Notties mint. See you at mint!`, idem: `collab:${userId}:${c.id}:ok` });
}

/** Admin: approve or reject a claim waiting for a manual wallet check. */
export async function reviewCollabClaim(admin: string, id: string, approve: boolean) {
  return withTx(async (q) => {
    const r = (await q.query<{ user_id: string; collab_id: string; wallet: string; status: string }>("select user_id, collab_id, wallet, status from collab_claims where id = $1 for update", [id])).rows[0];
    if (!r || r.status !== "pending") throw new GameError("Nothing to review");
    const c = byId(r.collab_id);
    await q.query("update collab_claims set status = $2, reviewed_at = now(), reviewed_by = $3 where id = $1", [id, approve ? "approved" : "rejected", admin]);
    if (approve && c) await grant(q, r.user_id, c, r.wallet, admin);
    if (!approve) {
      // Let them try again from step 1 with another wallet.
      await q.query("update collab_progress set wallet = null, comment_link = null where user_id = $1", [r.user_id]);
      await sendMail(q, r.user_id, { kind: "review", title: `Not approved: ${c?.name ?? r.collab_id} spot`, body: `We couldn't find a ${c?.name ?? "partner"} NFT in that wallet. Check the wallet and claim again on the Claim page.`, idem: `collab:${id}:no:${Date.now()}` });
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
    query<{ id: string; user_id: string; username: string; collab_id: string; wallet: string; created_at: string }>(
      `select c.id::text, c.user_id::text, u.x_username as username, c.collab_id, c.wallet, c.created_at
         from collab_claims c join users u on u.id = c.user_id where c.status = 'pending' order by c.id limit 1000`,
    ),
    query<{ collab_id: string; pending: number; approved: number }>(
      "select collab_id, count(*) filter (where status = 'pending')::int as pending, count(*) filter (where status = 'approved')::int as approved from collab_claims group by collab_id",
    ),
  ]);
  return { rows: rows.rows, totals: totals.rows };
}
