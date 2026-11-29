import Link from "next/link";
import { PageTitle, fmtDate } from "@/components/ui";
import { botScores, funnelCollectors, BOT_SIGNALS, BOT_THRESHOLD } from "@/lib/game/admin";

export default async function Bots() {
  const [all, funnels] = await Promise.all([botScores(), funnelCollectors()]);
  const removed = all.filter((r) => r.bot).length;
  const rows = all.filter((r) => !r.bot);
  const bots = rows.filter((r) => r.score >= BOT_THRESHOLD);
  const real = rows.length - bots.length;
  const counts = Object.fromEntries(Object.keys(BOT_SIGNALS).map((k) => [k, rows.filter((r) => r.signals.includes(k)).length]));
  return (
    <>
      <PageTitle
        kicker="Admin"
        title="Bot check"
        sub={`${rows.length.toLocaleString()} players: ${real.toLocaleString()} look real, ${bots.length.toLocaleString()} might be bots (score ${BOT_THRESHOLD}+). ${removed.toLocaleString()} bot-farm accounts already removed (suspended, hidden from admin). Signals, not proof.`}
        right={
          <div className="flex flex-wrap gap-2">
            <a href="/api/admin?export=real" className="btn text-sm">Real players (CSV)</a>
            <a href="/api/admin?export=bots" className="btn btn-ghost text-sm">Bots + suspects (CSV)</a>
          </div>
        }
      />
      <div className="card mb-6 p-5">
        <div className="display text-xl">How the score works</div>
        <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
          {Object.entries(BOT_SIGNALS).map(([k, s]) => (
            <li key={k} className="flex gap-2">
              <b className="w-8 shrink-0 text-accent">+{s.pts}</b>
              <span className="flex-1">{s.label}</span>
              <span className="tabular-nums text-muted">{counts[k].toLocaleString()}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="card mb-6 p-5">
        <div className="display text-xl">Funnels ({funnels.length})</div>
        <p className="mt-1 text-sm text-muted">Players receiving $NOTTIES from 5+ new accounts (under 7 days old) that each sent away half or more of what they earned. The usual sign of a bot farm cashing out.</p>
        {funnels.length === 0 ? <p className="mt-2 text-sm text-muted">None right now.</p> : (
          <ul className="mt-3 divide-y divide-border text-sm">
            {funnels.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3 py-2">
                <Link href={`/admin/players/${f.id}`} className="font-bold hover:text-accent">@{f.x_username}</Link>
                <span className="text-muted">{f.senders} senders</span>
                <span className="tabular-nums">{Number(f.total).toLocaleString()} $NOTTIES in</span>
                {f.status !== "active" && <span className="text-xs text-error">{f.status}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="display mb-2 text-xl">Possible bots still active ({bots.length.toLocaleString()})</div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-muted">
            <tr>
              <th className="p-3">Player</th>
              <th className="p-3">Score</th>
              <th className="p-3">Why</th>
              <th className="p-3">Joined</th>
              <th className="p-3">Points</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {bots.slice(0, 500).map((r) => (
              <tr key={r.id}>
                <td className="p-3">
                  <Link href={`/admin/players/${r.id}`} className="font-bold hover:text-accent">@{r.x_username}</Link>
                </td>
                <td className="p-3 font-bold tabular-nums text-error">{r.score}</td>
                <td className="p-3 text-xs text-muted">{r.signals.map((k) => k.replace(/_/g, " ")).join(", ")}</td>
                <td className="p-3 text-muted">{fmtDate(r.created_at)}</td>
                <td className="p-3 tabular-nums">{Number(r.points).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {bots.length > 500 && <p className="p-3 text-xs text-muted">Showing the top 500. Download the CSV for all of them.</p>}
      </div>
    </>
  );
}
