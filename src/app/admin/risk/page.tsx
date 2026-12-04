import Link from "next/link";
import { PageTitle, fmtDateTime } from "@/components/ui";
import { riskQueue } from "@/lib/game/admin";
import { ResolveButton } from "@/components/admin/Controls";
import { CollabAllButtons, CollabButtons, ReviewAllButtons, ReviewButtons } from "@/components/admin/More";
import { pendingCollabClaims } from "@/lib/game/collabs";
import { COLLAB_CHAINS, COLLABS } from "@/lib/game/config";
import { pendingByTask, pendingSubmissions } from "@/lib/game/tasks";

const EXPLAIN: Record<string, string> = {
  early_claim: "Hit the claim endpoint before cooldown ended (the browser disables the button, so repeats mean scripting).",
  trade_burst: "30+ outbound transfers in an hour.",
  duplicate_forge: "Tried to assemble a second time.",
  fast_task: "Claimed a link task within seconds of opening it.",
  wallet_reuse: "Tried to link a wallet already owned by another player.",
  new_x_account: "X account younger than 14 days at sign-up. Informational.",
  farm_invite: "Signed up through a suspended player's invite link, so it started suspended. Restore it if it's a real player.",
  swap_pair: "The same two accounts keep swapping with each other (5+ in a day).",
};

export default async function Risk() {
  const [rows, subs, groups, collab] = await Promise.all([riskQueue(200), pendingSubmissions(), pendingByTask(), pendingCollabClaims()]);
  const total = groups.reduce((n, g) => n + g.n, 0);
  return (
    <>
      <PageTitle kicker="Admin" title="Review queue" sub="Signals, not verdicts. Look at the player's history before suspending. Suspension pauses rewards and revokes GTD until restored." />
      <div className="card mb-6 p-5">
        <div className="display text-xl">Mission proofs to review ({total})</div>
        <p className="mt-1 text-sm text-muted">Players pasted a link to their post or comment. Open it, check it&apos;s real, then approve: the $NOTTIES go to their Mailbox. Rejected players get a note and can submit again.</p>
        {total === 0 && <p className="mt-2 text-sm text-muted">Nothing waiting.</p>}
        {groups.map((g) => (
          <div key={g.task_id} className="mt-4 rounded-xl border-2 border-black/60 p-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="font-bold">{g.title}</div>
                <div className="text-xs text-muted">{g.n} waiting · {Number(g.points).toLocaleString()} $NOTTIES each</div>
              </div>
              <ReviewAllButtons taskId={g.task_id} count={g.n} title={g.title} />
            </div>
            <ul className="mt-2 divide-y-2 divide-black/60">
              {subs.filter((s) => s.task_id === g.task_id).map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <Link href={`/admin/players/${s.user_id}`} className="font-bold hover:text-accent">@{s.username}</Link>
                  {/^https?:\/\//.test(s.proof) ? <a href={s.proof} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-accent underline">{s.proof}</a> : <span className="min-w-0 flex-1 truncate">{s.proof}</span>}
                  <span className="text-xs text-muted">{fmtDateTime(s.created_at)}</span>
                  <ReviewButtons id={s.id} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="card mb-6 p-5">
        <div className="display text-xl">Partner claims ({collab.rows.length})</div>
        <p className="mt-1 text-sm text-muted">Partners with a contract on file are checked on-chain and confirmed automatically. Partners without one land here: open the wallet on the explorer, check it holds the NFT, then approve. The wallet gets a GTD free mint (phase 1, listed as collab-&lt;partner&gt; in the allowlist) and the player gets a letter.</p>
        {COLLABS.map((c) => {
          const t = collab.totals.find((x) => x.collab_id === c.id);
          const list = collab.rows.filter((r) => r.collab_id === c.id);
          if (!t) return null;
          return (
            <div key={c.id} className="mt-4 rounded-xl border-2 border-black/60 p-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-bold">{c.name}</div>
                  <div className="text-xs text-muted">{t.pending} waiting · {t.approved} / {c.spots} confirmed · {c.contract ? "auto (on-chain)" : "manual check"}</div>
                </div>
                {list.length > 0 && <CollabAllButtons collab={c.id} count={list.length} name={c.name} />}
              </div>
              {list.length > 0 && (
                <ul className="mt-2 divide-y-2 divide-black/60">
                  {list.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                      {r.user_id ? <Link href={`/admin/players/${r.user_id}`} className="font-bold hover:text-accent">@{r.username}</Link> : <a href={`https://x.com/${r.username}`} target="_blank" rel="noreferrer" className="font-bold hover:text-accent">@{r.username} ↗</a>}
                      <a href={`${COLLAB_CHAINS[c.chain].explorer}${r.wallet}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-mono text-xs text-accent underline">{r.wallet}</a>
                      <span className="text-xs text-muted">{fmtDateTime(r.created_at)}</span>
                      <CollabButtons id={r.id} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      <div className="display mb-2 text-xl">Flags</div>
      <div className="card divide-y divide-border">
        {rows.length === 0 && <p className="p-6 text-sm text-muted">Nothing flagged. Suspiciously quiet.</p>}
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${r.severity >= 2 ? "bg-[#2e0f0c] text-error" : "bg-[#2e2600] text-warn"}`}>{r.kind}</span>
            <Link href={`/admin/players/${r.user_id}`} className="font-bold hover:text-accent">
              @{r.username ?? "?"}
            </Link>
            <span className="text-xs text-muted">{r.n} open</span>
            <span className="w-full text-xs text-muted sm:w-auto sm:flex-1">{EXPLAIN[r.kind] ?? JSON.stringify(r.detail)}</span>
            <span className="text-xs text-muted">{fmtDateTime(r.created_at)}</span>
            <ResolveButton riskId={r.id} />
          </div>
        ))}
      </div>
    </>
  );
}
