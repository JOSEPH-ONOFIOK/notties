import "server-only";
import { GameError, query, withTx, type Q } from "../db";
import type { Settings } from "./config";
import { canPlayGame, getSettings, logRisk, requireActive, streakView, utcDay } from "./core";
import { awardBookIfEarned } from "./book";
import { pushFeed } from "./feed";
import { cached } from "../cache";
import { boostedPoints, sendMail } from "./mail";

export interface TaskRow {
  id: string;
  title: string;
  description: string;
  points: number;
  kind: "once" | "daily";
  verify: "auto" | "link" | "wallet" | "trade" | "gift_today" | "runner" | "manual";
  link: string | null;
  sort: number;
  active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  proof_hint: string | null;
  gives_book: boolean;
  crates: number;
}

const ONCE_DAY = "1970-01-01";

/** What a mission pays after its deadline (late_reward_pct of the full reward). */
export const latePoints = (points: number, settings: Settings) => Math.round((Number(points) * settings.late_reward_pct) / 100);

/**
 * SQL: the mission is open once it has started. A timed mission whose timer ran out stays
 * claimable as a normal mission, so the deadline doesn't close it. (The parameter is unused.)
 */
const OPEN = (p: string) => `and (starts_at is null or starts_at <= now()) and ${p}::int >= 0`;
const todayUtc = () => new Date().toISOString().slice(0, 10);

export async function listTasks(userId: string, username = "") {
  const settings = await getSettings();
  // Built-in missions are paid from Economy settings, so show that amount, not the table's.
  const all = await cached("tasks", 30_000, async () => (await query<TaskRow>("select * from tasks where active order by sort, id")).rows);
  const tasks = all.map((t) => (t.id in settings.points ? { ...t, points: Number(settings.points[t.id as keyof Settings["points"]]) } : t));
  const done = (await query<{ task_id: string; day: string; created_at: string }>("select task_id, day::text as day, created_at from task_completions where user_id = $1", [userId])).rows;
  const clicks = (await query<{ task_id: string; clicked_at: string }>("select task_id, clicked_at from task_clicks where user_id = $1", [userId])).rows;
  const subs = (await query<{ task_id: string; status: string }>("select task_id, status from task_submissions where user_id = $1", [userId])).rows;
  // The wallet mission only appears once the Nottie is built (wallets open last).
  const forged = (await query("select 1 from forge_completions where user_id = $1", [userId])).rows.length > 0;
  const today = todayUtc();
  return tasks
    .filter((t) => forged || t.verify !== "wallet")
    // Lab Escape missions only show to players who can see the game (testers while it's in testing).
    .filter((t) => t.verify !== "runner" || canPlayGame(username, settings))
    .filter((t) => !t.starts_at || new Date(t.starts_at) <= new Date())
    .map((t) => {
      // When a timed mission's timer runs out it simply becomes a normal mission (full reward).
      const expired = !!t.ends_at && Date.parse(t.ends_at) <= Date.now();
      const completed = done.some((d) => d.task_id === t.id && (t.kind === "once" || d.day === today));
      const clicked = clicks.find((c) => c.task_id === t.id)?.clicked_at ?? null;
      return { ...t, ends_at: expired ? null : t.ends_at, late: false, completed, clicked, submission: subs.find((x) => x.task_id === t.id)?.status ?? null };
    });
}

/** Record that the player opened a link task. The claim must come a few seconds later. */
export async function clickTask(userId: string, taskId: string) {
  await query("insert into task_clicks (user_id, task_id) values ($1,$2) on conflict (user_id, task_id) do update set clicked_at = least(task_clicks.clicked_at, now())", [userId, taskId]);
}

/** Fresh X accounts can't take the airdrop or the first free crate. */
export const MIN_X_AGE_DAYS = 30;

/** Internal: award a task inside an existing transaction (used by wallet linking, trades, etc.). */
export async function completeTask(q: Q, userId: string, taskId: string, settings: Settings, at = new Date(), reviewed = false) {
  // An approved proof pays even if the mission has since ended or been switched off.
  const t = (await q.query<TaskRow>(`select * from tasks where id = $1 ${reviewed ? "" : "and active"}`, [taskId])).rows[0];
  if (!t) throw new GameError("Task not available");
  // The airdrop (any mission worth 1,000+) needs an X account at least MIN_X_AGE_DAYS old, so fresh bot accounts can't farm it.
  const freshX = (await q.query("select 1 from users where id = $1 and x_created_at > now() - make_interval(days => $2)", [userId, MIN_X_AGE_DAYS])).rows.length > 0;
  if (freshX && Number(t.points) >= 1000) throw new GameError(`This one needs an X account at least ${MIN_X_AGE_DAYS} days old.`, 403);
  const day = t.kind === "daily" ? todayUtc() : ONCE_DAY;
  const ins = await q.query("insert into task_completions (user_id, task_id, day) values ($1,$2,$3) on conflict do nothing returning id", [userId, taskId, day]);
  if (!ins.rows.length) throw new GameError(t.kind === "daily" ? "Already checked in today" : "Already completed");
  let pts = taskId in settings.points ? Number(settings.points[taskId as keyof Settings["points"]]) : Number(t.points);
  if (taskId === "daily_checkin") {
    // Streak: consecutive UTC days of roll call. Reward climbs with the streak (settings.streak_bonus).
    const u = (await q.query<{ streak: number; best_streak: number; last_checkin: string | null }>("select streak, best_streak, last_checkin from users where id = $1 for update", [userId])).rows[0];
    const alive = streakView(u.streak, u.last_checkin).streak;
    const streak = alive + 1;
    const ladder = (settings.streak_bonus?.length ? settings.streak_bonus : [pts]).map(Number);
    pts = ladder[Math.min(streak, ladder.length) - 1] ?? pts;
    await q.query("update users set streak = $2, best_streak = greatest(best_streak, $2), last_checkin = $3 where id = $1", [userId, streak, utcDay()]);
    if (streak === 7 || streak === 30 || streak === 100) await pushFeed(q, userId, "streak", { days: streak });
  }
  // No late penalty: after its timer a mission is just a normal mission at full reward.
  const late = false;
  void at;
  // The reward goes to the mailbox: $NOTTIES (boosted now if an event is live) plus free crates.
  pts = await boostedPoints(q, pts, `task:${taskId}`);
  const crates = Math.max(0, Number(t.crates) || 0);
  await sendMail(q, userId, {
    kind: "reward",
    title: `Mission done${late ? " (late, half reward)" : ""}: ${t.title}`,
    body: crates ? "Claim it to add the crates to your Hunt page." : null,
    points: pts,
    crates,
    reason: `task:${taskId}`,
    idem: `task:${userId}:${taskId}:${day}`,
  });
  // New players earn their first crate by finishing their first quote-post mission (once). Their welcome
  // letter has no crate; players from before this change already got theirs with it.
  if (!freshX && t.verify === "link" && t.link?.startsWith("https://x.com/intent/post") && settings.welcome_crates > 0) {
    const owed = await q.query("select 1 from mail where user_id = $1 and idem_key = $2 and crates = 0", [userId, `welcome:${userId}`]);
    if (owed.rows.length) {
      await sendMail(q, userId, { kind: "reward", title: "Your first crate", body: "You posted, so here's your crate. Claim it and open it on the Hunt page.", crates: settings.welcome_crates, idem: `postcrate:${userId}` });
    }
  }
  if (taskId === "onboarding") await q.query("update users set onboarded = true where id = $1", [userId]);
  if (settings.referral_task && taskId === settings.referral_task) {
    const { checkReferralProgress } = await import("./referrals");
    const claims = (await q.query<{ claims: number }>("select claims from users where id = $1", [userId])).rows[0]?.claims ?? 0;
    await checkReferralProgress(q, userId, Number(claims), settings);
  }
  if (t.gives_book) await awardBookIfEarned(q, userId, settings);
  return { points: pts, crates };
}

/** Player-initiated claim. Checks the task's verification method before paying. */
export async function claimTask(userId: string, taskId: string) {
  return withTx(async (q) => {
    const settings = await getSettings(q);
    await requireActive(q, userId);
    const t = (await q.query<TaskRow>(`select * from tasks where id = $1 and active ${OPEN("$2")}`, [taskId, settings.late_window_hours])).rows[0];
    if (!t) throw new GameError("That mission has closed. Check the Earn page for new ones.");

    if (t.verify === "link") {
      const c = (await q.query<{ clicked_at: string }>("select clicked_at from task_clicks where user_id = $1 and task_id = $2", [userId, taskId])).rows[0];
      if (!c) throw new GameError("Open the link first");
      if (Date.now() - new Date(c.clicked_at).getTime() < 8_000) {
        await logRisk(q, userId, "fast_task", { task: taskId }, 1);
        throw new GameError("That was quick. Give it a moment, then claim.");
      }
    } else if (t.verify === "wallet") {
      const w = await q.query("select 1 from wallets where user_id = $1", [userId]);
      if (!w.rows.length) throw new GameError("Link a wallet first");
    } else if (t.verify === "trade") {
      const tr = await q.query("select 1 from trades where sender_id = $1 union all select 1 from trade_offers where status = 'filled' and (maker_id = $1 or taker_id = $1) limit 1", [userId]);
      if (!tr.rows.length) throw new GameError("Send or swap a card with someone first");
    } else if (t.verify === "runner") {
      const r = await q.query("select 1 from runner_runs where user_id = $1 and ended_at is not null and score > 0 limit 1", [userId]);
      if (!r.rows.length) throw new GameError("Play a Lab Escape run first, then claim");
    } else if (t.verify === "gift_today") {
      const g = await q.query("select 1 from trades where sender_id = $1 and created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' limit 1", [userId]);
      if (!g.rows.length) throw new GameError("Gift a card to someone today first (Trade → Gift a card)");
    } else if (t.verify === "manual") {
      throw new GameError("Submit your proof and the team will review it");
    }

    return completeTask(q, userId, taskId, settings);
  });
}

/** Proof for a manually reviewed task. Resubmitting is allowed after a rejection. */
export async function submitTask(userId: string, taskId: string, proof: string) {
  const p = proof.trim().slice(0, 500);
  if (p.length < 4) throw new GameError("Add a link or a short note as proof");
  return withTx(async (q) => {
    await requireActive(q, userId);
    const t = (await q.query<TaskRow>(`select * from tasks where id = $1 and active and verify = 'manual' ${OPEN("$2")}`, [taskId, (await getSettings(q)).late_window_hours])).rows[0];
    if (!t) throw new GameError("Task not available");
    const done = await q.query("select 1 from task_completions where user_id = $1 and task_id = $2", [userId, taskId]);
    if (done.rows.length) throw new GameError("Already completed");
    const cur = (await q.query<{ status: string }>("select status from task_submissions where user_id = $1 and task_id = $2", [userId, taskId])).rows[0];
    if (cur?.status === "pending") throw new GameError("Already submitted. Hang tight.");
    await q.query(
      `insert into task_submissions (user_id, task_id, proof) values ($1,$2,$3)
       on conflict (user_id, task_id) do update set proof = excluded.proof, status = 'pending', created_at = now(), reviewed_at = null, reviewed_by = null`,
      [userId, taskId, p],
    );
    return { status: "pending" };
  });
}

export async function reviewSubmission(admin: string, id: string, approve: boolean) {
  return withTx(async (q) => {
    const s = (await q.query<{ user_id: string; task_id: string; status: string; created_at: string }>("select user_id, task_id, status, created_at from task_submissions where id = $1 for update", [id])).rows[0];
    if (!s || s.status !== "pending") throw new GameError("Nothing to review");
    await q.query("update task_submissions set status = $2, reviewed_by = $3, reviewed_at = now() where id = $1", [id, approve ? "approved" : "rejected", admin]);
    // Judged by when they submitted, so a slow review doesn't cost them the full reward.
    let tooNew = false;
    if (approve) {
      try {
        await completeTask(q, s.user_id, s.task_id, await getSettings(q), new Date(s.created_at), true);
      } catch (e) {
        // Big rewards need an X account at least MIN_X_AGE_DAYS old: turn the approval into a rejection with the reason.
        if (!(e instanceof GameError) || e.status !== 403) throw e;
        tooNew = true;
        await q.query("update task_submissions set status = 'rejected' where id = $1", [id]);
      }
    }
    if (tooNew) {
      const t = (await q.query<{ title: string }>("select title from tasks where id = $1", [s.task_id])).rows[0];
      await sendMail(q, s.user_id, { kind: "review", title: `Not approved: ${t?.title ?? s.task_id}`, body: `Rewards this big need an X account at least ${MIN_X_AGE_DAYS} days old.`, idem: `review:${id}:${Date.now()}` });
      return { approved: false };
    }
    if (!approve) {
      const t = (await q.query<{ title: string }>("select title from tasks where id = $1", [s.task_id])).rows[0];
      await sendMail(q, s.user_id, { kind: "review", title: `Not approved: ${t?.title ?? s.task_id}`, body: "The team couldn't verify your proof. Fix it and submit again on the Mission Board.", idem: `review:${id}:${Date.now()}` });
    }
    return { approved: approve };
  });
}

export async function pendingSubmissions() {
  return (
    await query<{ id: string; username: string; user_id: string; task_id: string; title: string; proof: string; created_at: string }>(
      `select s.id, u.x_username as username, s.user_id, s.task_id, t.title, s.proof, s.created_at
         from task_submissions s join users u on u.id = s.user_id join tasks t on t.id = s.task_id
        where s.status = 'pending' order by s.id asc limit 500`,
    )
  ).rows;
}

/** Approve (or reject) every pending proof for one mission. Each runs on its own, so one bad row can't block the rest. */
export async function reviewAll(admin: string, taskId: string, approve: boolean) {
  const ids = (await query<{ id: string }>("select id::text from task_submissions where task_id = $1 and status = 'pending' order by id", [taskId])).rows;
  let ok = 0;
  let failed = 0;
  for (const { id } of ids) {
    try {
      const r = await reviewSubmission(admin, id, approve);
      if (!approve || r?.approved) ok++;
      else failed++;
    } catch {
      failed++;
    }
  }
  return { done: ok, failed };
}

/** Pending proofs per mission, for the review page header. */
export async function pendingByTask() {
  return (await query<{ task_id: string; title: string; points: number; n: number }>(
    "select s.task_id, t.title, t.points, count(*)::int as n from task_submissions s join tasks t on t.id = s.task_id where s.status = 'pending' group by s.task_id, t.title, t.points order by n desc",
  )).rows;
}
