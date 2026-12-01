"use client";

import { useEffect, useState } from "react";
import { Press_Start_2P, VT323 } from "next/font/google";
import { api } from "@/lib/client";
import { sfx } from "@/lib/sfx";
import type { CollabProgress, CollabView, MyClaim } from "@/lib/game/collabs";
import "@/app/(game)/claim/retro.css";

const pixel = Press_Start_2P({ weight: "400", subsets: ["latin"], variable: "--font-r98-pixel", display: "swap" });
const body = VT323({ weight: "400", subsets: ["latin"], variable: "--font-r98-body", display: "swap" });

type Board = { collabs: CollabView[]; progress: CollabProgress | null; mine: MyClaim; claimPost: string };

const CHAIN: Record<string, string> = { ethereum: "ETH", robinhood: "RH CHAIN" };
const FOLLOW = "https://x.com/intent/follow?screen_name=thenottiesworld";
const PROFILE = "https://x.com/thenottiesworld";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function Logo({ c, size }: { c: CollabView; size: number }) {
  return (
    <div className="r98-sunken grid shrink-0 place-items-center overflow-hidden p-[3px]" style={{ width: size, height: size }}>
      {c.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.logo} alt="" width={size - 6} height={size - 6} className="h-full w-full object-cover" />
      ) : (
        <div className="r98-pixel grid h-full w-full place-items-center text-[13px] text-black" style={{ background: c.color }}>
          {initials(c.name)}
        </div>
      )}
    </div>
  );
}

function Bar({ pct, color }: { pct: number; color?: string }) {
  return (
    <div className="r98-sunken r98-progress">
      <div style={{ width: `${Math.max(0, Math.min(100, pct))}%`, ...(color ? { ["--seg" as string]: color } : {}) }} />
    </div>
  );
}

function TitleBar({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
  return (
    <div className="r98-title r98-pixel">
      <span className="min-w-0 truncate">{children}</span>
      <div className="r98-ctl">
        <span aria-hidden>_</span>
        <span aria-hidden>□</span>
        {onClose ? (
          <button type="button" onClick={onClose} aria-label="Close" className="contents">
            <span>×</span>
          </button>
        ) : (
          <span aria-hidden>×</span>
        )}
      </div>
    </div>
  );
}

function Row({ n, ok, locked, title, children }: { n: number; ok: boolean; locked: boolean; title: string; children?: React.ReactNode }) {
  return (
    <li className={`flex gap-3 ${locked ? "opacity-50" : ""}`}>
      <span className={`r98-sunken r98-check ${ok ? "on" : ""}`}>{ok ? "✔" : ""}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[21px] leading-none">
          {n}. {title}
        </div>
        {!locked && !ok && children && <div className="mt-2">{children}</div>}
      </div>
    </li>
  );
}

// Logos on a spiral arm, the coming-soon slots at the outer end. Fractional steps draw the arm.
function spiralAt(i: number, n: number) {
  const angle = 0.6 + (i * 8.4) / (n - 1);
  const r = 8 + (34 * i) / (n - 1);
  // Rounded so the server and browser render identical style strings.
  return { x: Math.round((50 + r * Math.cos(angle)) * 100) / 100, y: Math.round((50 + r * Math.sin(angle)) * 100) / 100 };
}

function Orbit({ collabs, soon, hot, picked, spinKey, onPick }: { collabs: CollabView[]; soon: number; hot: string | null; picked: string | null; spinKey: number; onPick: (id: string) => void }) {
  const n = collabs.length + soon;
  const arm = Array.from({ length: 121 }, (_, k) => {
    const p = spiralAt(-0.6 + (k / 120) * (n - 1 + 1.2), n);
    return `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  }).join(" ");
  const size = (i: number) => Math.round((7 + (8 * i) / (n - 1)) * 100) / 100;
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[460px]">
      {/* faint orbit rings behind the arm */}
      <svg viewBox="0 0 100 100" className="r98-orbit-ring absolute inset-0 h-full w-full" aria-hidden>
        {[18, 30, 42].map((r) => (
          <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="#cdff00" strokeOpacity={0.12} strokeWidth={0.4} strokeDasharray="1 2" />
        ))}
      </svg>
      <div key={spinKey} className={`absolute inset-0 ${spinKey ? "r98-spin" : ""}`}>
        <svg viewBox="0 0 100 100" className={`absolute inset-0 h-full w-full transition-opacity duration-500 ${picked ? "opacity-0" : ""}`} aria-hidden>
          <polyline points={arm} fill="none" stroke="#cdff00" strokeOpacity={0.45} strokeWidth={0.7} strokeDasharray="1.6 1.8" strokeLinecap="round" />
        </svg>
        {collabs.map((c, k) => {
          const i = soon + k;
          const p = spiralAt(i, n);
          const me = picked === c.id;
          const lit = hot === c.id;
          const dim = (!!picked && !me) || (!!hot && !lit && !picked);
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onPick(c.id)}
              title={c.name}
              aria-label={`Claim through ${c.name}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-700 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
              style={{ left: `${me ? 50 : p.x}%`, top: `${me ? 50 : p.y}%`, width: `${me ? 38 : lit ? Math.round(size(i) * 135) / 100 : size(i)}%`, zIndex: me || lit ? 10 : 1, opacity: dim ? 0.35 : 1 }}
            >
              <div className={spinKey ? "r98-unspin" : "r98-float"} style={{ animationDelay: spinKey ? undefined : `${-i * 0.6}s` }}>
                <div className={`aspect-square w-full overflow-hidden rounded-full border-[3px] border-black bg-[#0b0e07] ${me || lit ? "shadow-[0_0_0_3px_#cdff00,0_5px_0_3px_#000,0_0_40px_8px_rgba(205,255,0,0.45)]" : "shadow-[0_4px_0_#000]"}`}>
                  {c.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.logo} alt="" width={160} height={160} className="h-full w-full object-cover" />
                  ) : (
                    <div className="r98-pixel grid h-full w-full place-items-center text-[10px] text-black" style={{ background: c.color }}>
                      {initials(c.name)}
                    </div>
                  )}
                </div>
              </div>
            </button>
          );
        })}
        {Array.from({ length: soon }, (_, i) => {
          const p = spiralAt(i, n);
          return (
            <div key={`soon-${i}`} className="absolute -translate-x-1/2 -translate-y-1/2 transition-opacity duration-500" style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${size(i)}%`, opacity: picked ? 0.15 : 0.8 }} aria-hidden>
              <div className={spinKey ? "r98-unspin" : "r98-float"} style={{ animationDelay: spinKey ? undefined : `${-i * 0.6}s` }}>
                <div className="r98-static grid aspect-square w-full place-items-center overflow-hidden rounded-full border-[3px] border-black shadow-[0_4px_0_#000]">
                  <span className="r98-pixel bg-black px-1 text-[9px] text-[#cdff00]">?</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ClaimBoard({ initial, handle, comingSoon, suspended }: { initial: Board; handle: string; comingSoon: number; suspended: boolean }) {
  const [board, setBoard] = useState(initial);
  const [open, setOpen] = useState<string | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [spinKey, setSpinKey] = useState(0);
  const totalSpots = board.collabs.reduce((n, c) => n + c.spots, 0);
  const totalTaken = board.collabs.reduce((n, c) => n + c.taken, 0);
  const mine = board.mine;
  const mineCollab = board.collabs.find((c) => c.id === mine?.collab_id);
  const current = board.collabs.find((c) => c.id === open) ?? null;
  const canClaim = (c: CollabView) => !mine && c.left > 0 && !suspended;

  // Pick a community: the orbit spins, its logo flies to the centre, then the wizard opens.
  function pick(id: string) {
    const c = board.collabs.find((x) => x.id === id);
    if (!c || !canClaim(c)) return;
    sfx.click();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPicked(id);
    if (still) return setOpen(id);
    setSpinKey((k) => k + 1);
    setTimeout(() => setOpen(id), 1100);
  }
  function close() {
    setOpen(null);
    setPicked(null);
    setSpinKey(0);
  }

  return (
    <div className={`r98 ${pixel.variable} ${body.variable}`}>
      <div className="r98-window r98-crt">
        <TitleBar>💾 PARTNER_CLAIMS.EXE</TitleBar>
        <div className="r98-menu" aria-hidden>
          <span>
            <u>F</u>ile
          </span>
          <span>
            <u>E</u>dit
          </span>
          <span>
            <u>V</u>iew
          </span>
          <span>
            <u>H</u>elp
          </span>
        </div>
        <div className="r98-marquee r98-pixel" aria-hidden>
          <span>★ WELCOME TO THE NOTTIES CLAIM CENTER ★ HOLD A PARTNER NFT → CLAIM 1 NOTTIES ALLOWLIST SPOT ★ WALLETS ARE CHECKED ON-CHAIN ★ FIRST COME, FIRST SERVED ★ ONE SPOT PER PLAYER ★</span>
        </div>

        <div className="p-3 sm:p-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="r98-pixel text-[16px] leading-snug text-[#cdff00] sm:text-[22px]">Claim your Notties spot</h1>
              <p className="mt-2 max-w-2xl text-[20px] text-[#b3baa3]">Hold NFTs from one of our partner communities? Pick it, prove it with your wallet, and lock in a Notties allowlist spot.</p>
            </div>
            <div className="r98-sunken w-full px-3 py-2 sm:w-64">
              <div className="flex justify-between text-[18px]">
                <span>Spots claimed</span>
                <span>
                  {totalTaken}/{totalSpots}
                </span>
              </div>
              <Bar pct={(totalTaken / totalSpots) * 100} />
            </div>
          </div>

          {mine && mineCollab && (
            <div className="r98-raised mt-4 flex flex-wrap items-center gap-3 p-3">
              <Logo c={mineCollab} size={44} />
              <div className="min-w-0 flex-1">
                <div className="r98-pixel text-[11px] text-[#cdff00]">{mine.status === "approved" ? "✔ SPOT CONFIRMED" : "⌛ CHECKING YOUR WALLET"}</div>
                <div className="mt-1 text-[19px]">
                  {mine.status === "approved"
                    ? `You claimed through ${mineCollab.name}. ${mine.wallet.slice(0, 6)}…${mine.wallet.slice(-4)} is on the Notties allowlist.`
                    : `You claimed through ${mineCollab.name}. The team is checking ${mine.wallet.slice(0, 6)}…${mine.wallet.slice(-4)}. You'll get a letter.`}
                </div>
              </div>
            </div>
          )}

          <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
            {/* the communities, orbiting */}
            <div className="r98-sunken relative overflow-hidden p-2 sm:p-4">
              <div className="r98-pixel absolute left-3 top-3 z-[2] text-[9px] text-[#cdff00]/70">C:\NOTTIES\PARTNERS</div>
              <Orbit collabs={board.collabs} soon={comingSoon} hot={hot} picked={picked} spinKey={spinKey} onPick={pick} />
            </div>

            {/* their names, at the side */}
            <div className="r98-window">
              <TitleBar>DIR /PARTNERS</TitleBar>
              <ul className="divide-y-2 divide-black">
                {board.collabs.map((c) => {
                  const mineHere = mine?.collab_id === c.id;
                  return (
                    <li key={c.id} className={`flex items-center gap-3 px-3 py-2 transition-colors ${hot === c.id ? "bg-[#2b3600]" : ""}`} onMouseEnter={() => setHot(c.id)} onMouseLeave={() => setHot(null)}>
                      <Logo c={c} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="r98-pixel truncate text-[10px] leading-snug">{c.name}</span>
                          <span className="shrink-0 text-[16px] text-[#b3baa3]">{c.contract ? (c.chain === "robinhood" ? "RH" : "ETH") : ""}</span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[17px] text-[#b3baa3]">
                          <span className="shrink-0">Hold {c.hold}</span>
                          <div className="min-w-0 flex-1">
                            <Bar pct={(c.taken / c.spots) * 100} color={c.left ? undefined : "#ff8f83"} />
                          </div>
                          <span className="w-[62px] shrink-0 text-right">{c.left ? `${c.left} left` : "FULL"}</span>
                        </div>
                      </div>
                      <button className={`r98-btn shrink-0 !px-3 ${canClaim(c) ? "r98-go" : ""}`} disabled={!canClaim(c)} onClick={() => pick(c.id)} onFocus={() => setHot(c.id)} onBlur={() => setHot(null)}>
                        {mineHere ? (mine?.status === "approved" ? "✔" : "⌛") : c.left ? "Claim" : "Full"}
                      </button>
                    </li>
                  );
                })}
                {comingSoon > 0 && (
                  <li className="flex items-center gap-3 px-3 py-2.5" aria-label={`${comingSoon} more partners coming soon`}>
                    <div className="flex shrink-0 -space-x-3">
                      {Array.from({ length: comingSoon }, (_, i) => (
                        <div key={i} className="r98-static h-9 w-9 rounded-full border-2 border-black" />
                      ))}
                    </div>
                    <span className="min-w-0 flex-1 text-[18px] text-[#b3baa3]">+{comingSoon} more partners</span>
                    <span className="r98-pixel r98-blink shrink-0 bg-black px-2 py-1 text-[9px] text-[#cdff00]">COMING SOON</span>
                  </li>
                )}
              </ul>
            </div>
          </div>
        </div>
        <div className="flex gap-2 border-t-2 border-black bg-[#262b1b] px-3 py-1 text-[17px] text-[#b3baa3]">
          <span className="flex-1">{suspended ? "Account under review" : mine ? "Spot claimed" : "Ready"}</span>
          <span>@{handle}</span>
        </div>
      </div>

      {current && <Wizard key={current.id} c={current} board={board} setBoard={setBoard} handle={handle} onClose={close} />}
    </div>
  );
}

function Wizard({ c, board, setBoard, handle, onClose }: { c: CollabView; board: Board; setBoard: (b: Board) => void; handle: string; onClose: () => void }) {
  const p = board.progress;
  const sameCollab = p?.collab_id === c.id;
  const walletOk = sameCollab && !!p?.wallet;
  const followed = !!p?.followed;
  const liked = !!p?.liked;
  const reposted = !!p?.reposted;
  const commented = sameCollab && !!p?.comment_link;
  const done = board.mine?.collab_id === c.id ? board.mine : null;
  const [wallet, setWallet] = useState(sameCollab ? (p?.wallet ?? "") : "");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const postId = /\/status(?:es)?\/(\d+)/.exec(board.claimPost)?.[1] ?? "";
  const claimText = `Just claimed my Notties spot through ${c.name} 🟢\n\nSee you at mint @thenottiesworld`;
  const likeUrl = postId ? `https://x.com/intent/like?tweet_id=${postId}` : PROFILE;
  const repostUrl = postId ? `https://x.com/intent/retweet?tweet_id=${postId}` : PROFILE;
  const commentUrl = `https://x.com/intent/post?text=${encodeURIComponent(claimText)}${postId ? `&in_reply_to=${postId}` : ""}`;

  async function step(name: string, payload: Record<string, unknown>) {
    setBusy(name);
    setErr(null);
    try {
      const r = await api<{ board: Board }>("/api/collab", payload);
      setBoard(r.board);
      sfx.click();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }
  const openX = (url: string) => window.open(url, "_blank", "noopener,noreferrer");
  const progress = [walletOk, followed, liked && reposted, commented].filter(Boolean).length;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/75 p-2 sm:p-6" onClick={onClose}>
      <div className="r98-window w-full max-w-[640px]" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Claim through ${c.name}`}>
        <TitleBar onClose={onClose}>Claim Wizard - {c.name}</TitleBar>
        <div className="flex flex-col sm:flex-row">
          {/* the classic wizard side panel */}
          <div className="hidden w-[170px] shrink-0 flex-col items-center gap-3 bg-[repeating-linear-gradient(180deg,rgba(0,0,0,0.22)_0_1px,transparent_1px_3px),#cdff00] border-r-[3px] border-black text-black p-4 text-center text-white sm:flex">
            <Logo c={c} size={110} />
            <div className="r98-pixel text-[10px] leading-relaxed">{c.name}</div>
            <div className="bg-black px-1.5 text-[17px] text-[#cdff00]">{c.contract ? `⛓ ${CHAIN[c.chain]}` : "✋ manual check"}</div>
          </div>
          <div className="min-w-0 flex-1 p-4">
            {done ? (
              <div>
                <div className="r98-pixel text-[13px] leading-snug text-[#cdff00]">{done.status === "approved" ? "Setup complete!" : "Almost there!"}</div>
                <p className="mt-3 text-[20px]">
                  {done.status === "approved"
                    ? `Your Notties spot is confirmed through ${c.name}. ${done.wallet.slice(0, 6)}…${done.wallet.slice(-4)} is on the allowlist. A letter is in your Mailbox.`
                    : `Every step is done. ${c.name} wallets are checked by the team, so your spot is held while we look at ${done.wallet.slice(0, 6)}…${done.wallet.slice(-4)}. You'll get a letter once it's confirmed.`}
                </p>
                <div className="mt-4">
                  <Bar pct={100} />
                </div>
                <div className="mt-4 flex justify-end">
                  <button className="r98-btn r98-go" onClick={onClose}>
                    Finish
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="r98-pixel text-[10px] leading-relaxed text-[#cdff00]">Complete each step to claim your spot.</div>
                <div className="mt-2">
                  <Bar pct={(progress / 4) * 100} />
                </div>
                <ol className="mt-4 space-y-4">
                  <Row n={1} ok={walletOk} locked={false} title={`Check your ${c.name} wallet`}>
                    <form
                      className="flex flex-col gap-2 sm:flex-row"
                      onSubmit={(e) => {
                        e.preventDefault();
                        step("wallet", { step: "wallet", collab: c.id, wallet });
                      }}
                    >
                      <input className="r98-input" value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="0x… wallet that holds it" spellCheck={false} autoComplete="off" />
                      <button className="r98-btn shrink-0" disabled={!wallet.trim() || !!busy}>
                        {busy === "wallet" ? (c.contract ? "Scanning…" : "Saving…") : "Check"}
                      </button>
                    </form>
                    <div className="mt-1 text-[17px] text-[#b3baa3]">{c.contract ? `We read the ${c.name} contract on ${c.chain === "robinhood" ? "Robinhood Chain" : "Ethereum"} to check you hold ${c.hold}.` : `We check ${c.name} wallets by hand once you finish.`}</div>
                  </Row>
                  <Row n={2} ok={followed} locked={!walletOk} title="Follow @thenottiesworld">
                    <button
                      className="r98-btn"
                      disabled={!!busy}
                      onClick={() => {
                        openX(FOLLOW);
                        step("follow", { step: "follow" });
                      }}
                    >
                      Follow on X
                    </button>
                  </Row>
                  <Row n={3} ok={liked && reposted} locked={!walletOk || !followed} title="Like and repost our post">
                    <div className="flex flex-wrap gap-2">
                      <button
                        className="r98-btn"
                        disabled={liked || !!busy}
                        onClick={() => {
                          openX(likeUrl);
                          step("like", { step: "engage", action: "like" });
                        }}
                      >
                        {liked ? "✔ Liked" : "♥ Like"}
                      </button>
                      <button
                        className="r98-btn"
                        disabled={reposted || !!busy}
                        onClick={() => {
                          openX(repostUrl);
                          step("repost", { step: "engage", action: "repost" });
                        }}
                      >
                        {reposted ? "✔ Reposted" : "⟲ Repost"}
                      </button>
                    </div>
                  </Row>
                  <Row n={4} ok={commented} locked={!walletOk || !followed || !liked || !reposted} title={postId ? "Comment that you claimed" : "Post that you claimed"}>
                    <button className="r98-btn" onClick={() => openX(commentUrl)}>
                      ✎ {postId ? "Write the comment" : "Write the post"}
                    </button>
                    <div className="mt-1 text-[17px] text-[#b3baa3]">{postId ? "Reply under our post" : `Post from @${handle} and tag @thenottiesworld`}, saying you claimed. Then paste the link:</div>
                    <form
                      className="mt-2 flex flex-col gap-2 sm:flex-row"
                      onSubmit={(e) => {
                        e.preventDefault();
                        step("comment", { step: "comment", link });
                      }}
                    >
                      <input className="r98-input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://x.com/you/status/…" spellCheck={false} autoComplete="off" />
                      <button className="r98-btn shrink-0" disabled={!link.trim() || !!busy}>
                        {busy === "comment" ? "Checking…" : "Verify"}
                      </button>
                    </form>
                  </Row>
                </ol>
                {err && (
                  <div className="r98-raised mt-4 flex items-start gap-3 p-3" role="alert">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#c00] text-[20px] font-bold text-white">!</span>
                    <div className="min-w-0 flex-1 text-[19px]">{err}</div>
                  </div>
                )}
                <div className="mt-5 flex justify-end gap-2 border-t-2 border-black pt-3">
                  {walletOk && followed && liked && reposted && commented && (
                    <button className="r98-btn r98-go" disabled={!!busy} onClick={() => step("claim", { step: "claim" })}>
                      Confirm my spot
                    </button>
                  )}
                  <button className="r98-btn" onClick={onClose}>
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
