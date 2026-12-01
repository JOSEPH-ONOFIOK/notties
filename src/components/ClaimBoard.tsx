"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { TbBrandX, TbCheck, TbClock, TbLock, TbWallet, TbX } from "react-icons/tb";
import { api } from "@/lib/client";
import { sfx } from "@/lib/sfx";
import type { CollabView } from "@/lib/game/collabs";

const FOLLOW_URL = "https://x.com/intent/follow?screen_name=thenottiesworld";
const FOLLOW_KEY = "nt_claim_followed";

function initials(name: string) {
  return name
    .replace(/\(.*\)/, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

export function ClaimBoard({ collabs, comingSoon, suspended }: { collabs: CollabView[]; comingSoon: number; suspended: boolean }) {
  const [open, setOpen] = useState<CollabView | null>(null);
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {collabs.map((c) => (
          <CollabCard key={c.id} c={c} onClaim={() => setOpen(c)} />
        ))}
        {Array.from({ length: comingSoon }, (_, i) => (
          <div key={`soon-${i}`} className="card relative overflow-hidden p-5" aria-label="Coming soon">
            <div className="pointer-events-none select-none blur-[6px]">
              <div className="flex items-center gap-3">
                <div className="h-14 w-14 rounded-2xl border-[3px] border-black bg-raised" />
                <div className="flex-1">
                  <div className="h-5 w-32 rounded bg-raised" />
                  <div className="mt-2 h-3 w-20 rounded bg-raised" />
                </div>
              </div>
              <div className="mt-5 h-3 w-full rounded-full bg-raised" />
              <div className="mt-5 h-10 w-full rounded-xl bg-raised" />
            </div>
            <div className="absolute inset-0 grid place-items-center bg-black/30">
              <span className="display flex items-center gap-1.5 rounded-full border-[3px] border-black bg-warn px-4 py-1.5 text-sm tracking-wider text-black shadow-[0_3px_0_#000]">
                <TbLock size={15} /> Coming soon
              </span>
            </div>
          </div>
        ))}
      </div>
      {open && <ClaimSheet c={open} suspended={suspended} onClose={() => setOpen(null)} />}
    </>
  );
}

function CollabCard({ c, onClaim }: { c: CollabView; onClaim: () => void }) {
  const pct = Math.round((c.taken / c.spots) * 100);
  const status = c.mine?.status;
  return (
    <div className="card flex min-w-0 flex-col p-5">
      <div className="flex items-center gap-3">
        <div className="display grid h-14 w-14 shrink-0 place-items-center rounded-2xl border-[3px] border-black text-lg text-black shadow-[0_3px_0_#000]" style={{ background: c.color }}>
          {initials(c.name)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="display truncate text-xl leading-tight">{c.name}</div>
          <div className="text-xs font-bold text-muted">Hold {c.hold} NFT · {c.spots} spots</div>
        </div>
      </div>
      <div className="mt-4">
        <div className="flex justify-between text-xs font-bold">
          <span className="text-muted">{c.taken} claimed</span>
          <span className={c.left ? "text-accent" : "text-error"}>{c.left ? `${c.left} left` : "Full"}</span>
        </div>
        <div className="mt-1 h-3 overflow-hidden rounded-full border-2 border-black bg-black/60">
          <div className="h-full" style={{ width: `${pct}%`, background: c.color }} />
        </div>
      </div>
      <div className="mt-4">
        {status === "approved" ? (
          <div className="display flex items-center justify-center gap-1.5 rounded-xl border-[3px] border-black bg-accent py-2 text-sm text-black">
            <TbCheck size={16} /> Spot confirmed
          </div>
        ) : status === "pending" ? (
          <div className="display flex items-center justify-center gap-1.5 rounded-xl border-[3px] border-black bg-warn py-2 text-sm text-black" title={c.mine?.wallet}>
            <TbClock size={16} /> Pending check
          </div>
        ) : c.left ? (
          <button
            className="btn btn-accent w-full"
            onClick={() => {
              sfx.click();
              onClaim();
            }}
          >
            {status === "rejected" ? "Try again" : "Claim spot"}
          </button>
        ) : (
          <div className="display flex items-center justify-center rounded-xl border-[3px] border-black bg-raised py-2 text-sm text-muted">All spots taken</div>
        )}
      </div>
    </div>
  );
}

function Step({ n, ok, title, children }: { n: number; ok: boolean; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className={`display grid h-8 w-8 shrink-0 place-items-center rounded-full border-[3px] border-black text-sm ${ok ? "bg-accent text-black" : "bg-raised text-muted"}`}>{ok ? <TbCheck size={16} /> : n}</span>
      <div className="min-w-0 flex-1">
        <div className="font-bold">{title}</div>
        <div className="mt-1.5">{children}</div>
      </div>
    </li>
  );
}

function ClaimSheet({ c, suspended, onClose }: { c: CollabView; suspended: boolean; onClose: () => void }) {
  const router = useRouter();
  // The sheet only opens after a click, so reading localStorage on first render is safe.
  const [followed, setFollowed] = useState(() => {
    try {
      return localStorage.getItem(FOLLOW_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [holds, setHolds] = useState(false);
  const [wallet, setWallet] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const validWallet = /^0x[0-9a-fA-F]{40}$/.test(wallet.trim());
  const ready = followed && holds && validWallet && !suspended;

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/collab", { collab: c.id, wallet: wallet.trim() });
      sfx.click();
      setDone(true);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }


  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/70 p-0 sm:place-items-center sm:p-4" onClick={onClose}>
      <div className="card max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-b-none p-5 sm:rounded-b-[inherit] sm:p-6" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Claim ${c.name} spot`}>
        <div className="flex items-start gap-3">
          <div className="display grid h-12 w-12 shrink-0 place-items-center rounded-2xl border-[3px] border-black text-base text-black" style={{ background: c.color }}>
            {initials(c.name)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-accent">Claim your spot</div>
            <div className="display text-2xl leading-tight">{c.name}</div>
            <div className="text-xs text-muted">{c.left} of {c.spots} spots left</div>
          </div>
          <button onClick={onClose} className="btn btn-ghost !min-h-[36px] !px-2" aria-label="Close">
            <TbX size={18} />
          </button>
        </div>

        {done ? (
          <div className="mt-6 text-center">
            <div className="display mx-auto grid h-14 w-14 place-items-center rounded-full border-[3px] border-black bg-warn text-black">
              <TbClock size={26} />
            </div>
            <div className="display mt-3 text-2xl">Claim sent!</div>
            <p className="mt-1 text-sm text-muted">Your spot is held while we check that your wallet holds a {c.name} NFT. You&apos;ll get a letter in your Mailbox once it&apos;s confirmed.</p>
            <button className="btn btn-accent mt-5 w-full" onClick={onClose}>
              Done
            </button>
          </div>
        ) : (
          <>
            <ol className="mt-5 space-y-5">
              <Step n={1} ok={followed} title="Follow @thenottiesworld on X">
                <a
                  href={FOLLOW_URL}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => {
                    setFollowed(true);
                    try {
                      localStorage.setItem(FOLLOW_KEY, "1");
                    } catch {}
                  }}
                  className="btn btn-ghost !min-h-[38px] text-sm"
                >
                  <TbBrandX size={16} /> {followed ? "Following" : "Follow"}
                </a>
              </Step>
              <Step n={2} ok={holds} title={`Hold at least ${c.hold} ${c.name} NFT`}>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-muted">
                  <input type="checkbox" checked={holds} onChange={(e) => setHolds(e.target.checked)} className="!m-0 !h-5 !min-h-0 !w-5 shrink-0 !p-0 accent-[#cdff00]" />
                  I hold {c.hold === 1 ? "one" : c.hold} in the wallet below
                </label>
              </Step>
              <Step n={3} ok={validWallet} title="Paste the wallet that holds it">
                <div className="relative">
                  <TbWallet size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                  <input value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" className="!pl-9 font-mono text-sm" />
                </div>
                {wallet && !validWallet && <div className="mt-1 text-xs font-bold text-error">That doesn&apos;t look like a wallet address.</div>}
              </Step>
            </ol>
            {err && <div className="mt-4 text-sm font-bold text-error">{err}</div>}
            {suspended && <div className="mt-4 text-sm font-bold text-error">This account is under review, so it can&apos;t claim right now.</div>}
            <button className="btn btn-accent mt-5 w-full" disabled={!ready || busy} onClick={submit}>
              {busy ? "Claiming…" : "Claim my spot"}
            </button>
            <p className="mt-2 text-center text-xs text-muted">One spot per player per partner. We check every wallet before it goes on the allowlist.</p>
          </>
        )}
      </div>
    </div>
  );
}
