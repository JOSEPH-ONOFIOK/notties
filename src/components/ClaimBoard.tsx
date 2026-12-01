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

function Bar({ pct, color = "#000080" }: { pct: number; color?: string }) {
  return (
    <div className="r98-sunken r98-progress">
      <div style={{ width: `${Math.max(0, Math.min(100, pct))}%`, ["--seg" as string]: color }} />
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
      <span className="r98-sunken r98-check">{ok ? "✔" : ""}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[21px] leading-none">
          {n}. {title}
        </div>
        {!locked && !ok && children && <div className="mt-2">{children}</div>}
      </div>
    </li>
  );
}

export function ClaimBoard({ initial, handle, comingSoon, suspended }: { initial: Board; handle: string; comingSoon: number; suspended: boolean }) {
  const [board, setBoard] = useState(initial);
  const [open, setOpen] = useState<string | null>(null);
  const totalSpots = board.collabs.reduce((n, c) => n + c.spots, 0);
  const totalTaken = board.collabs.reduce((n, c) => n + c.taken, 0);
  const mine = board.mine;
  const mineCollab = board.collabs.find((c) => c.id === mine?.collab_id);
  const current = board.collabs.find((c) => c.id === open) ?? null;

  return (
    <div className={`r98 r98-crt ${pixel.variable} ${body.variable}`}>
      <div className="r98-window">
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
          <span>★ WELCOME TO THE NOTTIES CLAIM CENTER ★ HOLD 1 NFT FROM A PARTNER COMMUNITY → CLAIM 1 NOTTIES ALLOWLIST SPOT ★ WALLETS ARE CHECKED ON-CHAIN ★ FIRST COME, FIRST SERVED ★ ONE SPOT PER PLAYER ★</span>
        </div>

        <div className="p-3 sm:p-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="r98-pixel text-[17px] leading-snug sm:text-[24px]">Claim your Notties spot</h1>
              <p className="mt-2 max-w-2xl text-[20px]">Hold an NFT from one of our partner communities? Pick it below, prove it with your wallet, and lock in a Notties allowlist spot.</p>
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
                <div className="r98-pixel text-[11px]">{mine.status === "approved" ? "✔ SPOT CONFIRMED" : "⌛ CHECKING YOUR WALLET"}</div>
                <div className="mt-1 text-[19px]">
                  {mine.status === "approved"
                    ? `You claimed through ${mineCollab.name}. ${mine.wallet.slice(0, 6)}…${mine.wallet.slice(-4)} is on the Notties allowlist.`
                    : `You claimed through ${mineCollab.name}. The team is checking ${mine.wallet.slice(0, 6)}…${mine.wallet.slice(-4)} by hand. You'll get a letter.`}
                </div>
              </div>
            </div>
          )}

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {board.collabs.map((c) => (
              <div key={c.id} className="r98-window min-w-0">
                <TitleBar>{c.id.toUpperCase().replace(/-/g, "_").slice(0, 16)}.NFT</TitleBar>
                <div className="p-3">
                  <div className="flex items-center gap-3">
                    <Logo c={c} size={64} />
                    <div className="min-w-0 flex-1">
                      <div className="r98-pixel truncate text-[11px] leading-snug">{c.name}</div>
                      <div className="mt-1 text-[18px]">
                        Hold {c.hold} · {c.spots} spots
                      </div>
                      <div className="mt-0.5 inline-block bg-black px-1.5 text-[15px] text-[#ccff00]">{c.contract ? `⛓ ${CHAIN[c.chain]}` : "✋ MANUAL CHECK"}</div>
                    </div>
                  </div>
                  <div className="mt-3 flex justify-between text-[18px]">
                    <span>{c.taken} claimed</span>
                    <span>{c.left ? `${c.left} left` : "FULL"}</span>
                  </div>
                  <Bar pct={(c.taken / c.spots) * 100} color={c.left ? "#000080" : "#800000"} />
                  <button
                    className={`r98-btn mt-3 w-full ${!mine && c.left ? "r98-go" : ""}`}
                    disabled={!!mine || !c.left || suspended}
                    onClick={() => {
                      sfx.click();
                      setOpen(c.id);
                    }}
                  >
                    {mine?.collab_id === c.id ? (mine.status === "approved" ? "✔ Claimed" : "⌛ Pending") : mine ? "One spot per player" : c.left ? "▶ Claim spot" : "All spots taken"}
                  </button>
                </div>
              </div>
            ))}
            {Array.from({ length: comingSoon }, (_, i) => (
              <div key={`soon-${i}`} className="r98-window min-w-0" aria-label="Coming soon">
                <TitleBar>UNKNOWN_{String(i + 1).padStart(2, "0")}.NFT</TitleBar>
                <div className="p-3">
                  <div className="r98-sunken relative h-[150px] overflow-hidden">
                    <div className="r98-static absolute inset-0 blur-[1px]" />
                    <div className="absolute inset-0 grid place-items-center">
                      <span className="r98-pixel r98-blink bg-black px-3 py-2 text-[11px] text-[#ccff00]">COMING SOON</span>
                    </div>
                  </div>
                  <button className="r98-btn mt-3 w-full" disabled>
                    Locked
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="flex gap-[3px] px-[3px] pb-[3px] text-[17px]">
          <div className="r98-sunken flex-1 px-2 py-0.5" style={{ background: "transparent" }}>
            {suspended ? "Account under review" : mine ? "Spot claimed" : "Ready"}
          </div>
          <div className="r98-sunken px-2 py-0.5" style={{ background: "transparent" }}>
            @{handle}
          </div>
        </div>
      </div>

      {current && <Wizard key={current.id} c={current} board={board} setBoard={setBoard} handle={handle} onClose={() => setOpen(null)} />}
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
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[rgba(0,128,128,0.55)] p-2 sm:p-6" onClick={onClose}>
      <div className="r98-window w-full max-w-[640px]" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Claim through ${c.name}`}>
        <TitleBar onClose={onClose}>Claim Wizard - {c.name}</TitleBar>
        <div className="flex flex-col sm:flex-row">
          {/* the classic wizard side panel */}
          <div className="hidden w-[170px] shrink-0 flex-col items-center gap-3 bg-[linear-gradient(180deg,#000080,#1084d0)] p-4 text-center text-white sm:flex">
            <Logo c={c} size={110} />
            <div className="r98-pixel text-[10px] leading-relaxed">{c.name}</div>
            <div className="text-[17px] text-[#ccff00]">{c.contract ? `⛓ ${CHAIN[c.chain]}` : "✋ manual check"}</div>
          </div>
          <div className="min-w-0 flex-1 p-4">
            {done ? (
              <div>
                <div className="r98-pixel text-[13px] leading-snug">{done.status === "approved" ? "Setup complete!" : "Almost there!"}</div>
                <p className="mt-3 text-[20px]">
                  {done.status === "approved"
                    ? `Your Notties spot is confirmed through ${c.name}. ${done.wallet.slice(0, 6)}…${done.wallet.slice(-4)} is on the allowlist. A letter is in your Mailbox.`
                    : `Every step is done. ${c.name} wallets are checked by the team, so your spot is held while we look at ${done.wallet.slice(0, 6)}…${done.wallet.slice(-4)}. You'll get a letter once it's confirmed.`}
                </p>
                <div className="mt-4">
                  <Bar pct={100} color="#008000" />
                </div>
                <div className="mt-4 flex justify-end">
                  <button className="r98-btn r98-go" onClick={onClose}>
                    Finish
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="r98-pixel text-[10px] leading-relaxed">Complete each step to claim your spot.</div>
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
                    <div className="mt-1 text-[17px] text-[#404040]">{c.contract ? `We read the ${c.name} contract on ${c.chain === "robinhood" ? "Robinhood Chain" : "Ethereum"} to check you hold ${c.hold}.` : `We check ${c.name} wallets by hand once you finish.`}</div>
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
                    <div className="mt-1 text-[17px] text-[#404040]">{postId ? "Reply under our post" : `Post from @${handle} and tag @thenottiesworld`}, saying you claimed. Then paste the link:</div>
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
                <div className="mt-5 flex justify-end gap-2 border-t border-[#808080] pt-3">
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
