import "server-only";
import { GameError, query, withTx } from "../db";
import { COLLABS } from "./config";
import { requireActive } from "./core";
import { sendMail } from "./mail";

export type CollabView = (typeof COLLABS)[number] & { taken: number; left: number; mine: { status: string; wallet: string } | null };

/** Every partner with spots taken (approved + pending), spots left, and this player's claim. */
export async function collabBoard(userId: string): Promise<CollabView[]> {
  const [counts, mine] = await Promise.all([
    query<{ collab_id: string; n: number }>("select collab_id, count(*)::int as n from collab_claims where status in ('pending','approved') group by collab_id"),
    query<{ collab_id: string; status: string; wallet: string }>("select collab_id, status, wallet from collab_claims where user_id = $1", [userId]),
  ]);
  return COLLABS.map((c) => {
    const taken = counts.rows.find((r) => r.collab_id === c.id)?.n ?? 0;
    const m = mine.rows.find((r) => r.collab_id === c.id);
    return { ...c, taken: Math.min(taken, c.spots), left: Math.max(0, c.spots - taken), mine: m ? { status: m.status, wallet: m.wallet } : null };
  });
}

/** Claim a partner spot with the wallet that holds the partner NFT. Pending until the team checks the wallet. */
export async function claimCollab(userId: string, collabId: string, wallet: string) {
  const c = COLLABS.find((x) => x.id === collabId);
  if (!c) throw new GameError("That partner isn't open");
  const { getAddress, isAddress } = await import("viem");
  const w = wallet.trim();
  if (!isAddress(w)) throw new GameError("Paste a valid wallet address (0x…)");
  const addr = getAddress(w);
  return withTx(async (q) => {
    await requireActive(q, userId);
    await q.query("select pg_advisory_xact_lock(hashtext($1))", [`collab:${c.id}`]);
    const cur = (await q.query<{ status: string }>("select status from collab_claims where user_id = $1 and collab_id = $2", [userId, c.id])).rows[0];
    if (cur && cur.status !== "rejected") throw new GameError(cur.status === "approved" ? "You already have this spot" : "Already claimed. Your wallet is being checked.");
    const taken = Number((await q.query<{ n: string }>("select count(*)::text as n from collab_claims where collab_id = $1 and status in ('pending','approved')", [c.id])).rows[0].n);
    if (taken >= c.spots) throw new GameError(`All ${c.spots} ${c.name} spots are taken`);
    const dup = await q.query("select 1 from collab_claims where collab_id = $1 and lower(wallet) = lower($2) and status <> 'rejected' and user_id <> $3", [c.id, addr, userId]);
    if (dup.rows.length) throw new GameError("That wallet already claimed this spot");
    await q.query(
      `insert into collab_claims (user_id, collab_id, wallet) values ($1,$2,$3)
       on conflict (user_id, collab_id) do update set wallet = excluded.wallet, status = 'pending', created_at = now(), reviewed_at = null, reviewed_by = null`,
      [userId, c.id, addr],
    );
    return { status: "pending" };
  });
}

/** Admin: approve (adds the wallet to the allowlist as collab-<id>) or reject one claim. */
export async function reviewCollabClaim(admin: string, id: string, approve: boolean) {
  return withTx(async (q) => {
    const r = (await q.query<{ user_id: string; collab_id: string; wallet: string; status: string }>("select user_id, collab_id, wallet, status from collab_claims where id = $1 for update", [id])).rows[0];
    if (!r || r.status !== "pending") throw new GameError("Nothing to review");
    const c = COLLABS.find((x) => x.id === r.collab_id);
    const name = c?.name ?? r.collab_id;
    await q.query("update collab_claims set status = $2, reviewed_at = now(), reviewed_by = $3 where id = $1", [id, approve ? "approved" : "rejected", admin]);
    if (approve) {
      await q.query(
        "insert into allowlist_entries (address, category, phase, allocation, note, added_by) values ($1, $2, 2, 1, $3, $4) on conflict (address, category) do nothing",
        [r.wallet, `collab-${r.collab_id}`, `${name} holder claim`, admin],
      );
      await sendMail(q, r.user_id, { kind: "system", title: `✅ Your ${name} spot is confirmed`, body: `We checked your wallet ${r.wallet.slice(0, 6)}…${r.wallet.slice(-4)} and it's on the Notties allowlist. See you at mint!`, idem: `collab:${id}:ok` });
    } else {
      await sendMail(q, r.user_id, { kind: "review", title: `Not approved: ${name} spot`, body: `We couldn't find a ${name} NFT in that wallet. Make sure it holds at least ${c?.hold ?? 1}, then claim again on the Claim page.`, idem: `collab:${id}:no:${Date.now()}` });
    }
    return { approved: approve };
  });
}

/** Admin: approve or reject every pending claim for one partner (each on its own). */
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

/** Admin: pending claims (with player) and per-partner totals. */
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
