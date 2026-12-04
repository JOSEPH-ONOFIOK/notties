"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Press_Start_2P, VT323 } from "next/font/google";
import { api } from "@/lib/client";
import { sfx } from "@/lib/sfx";
import type { CollabView } from "@/lib/game/collabs";
import type { PostPreview } from "@/lib/xpost";
import "@/app/claim/retro.css";

const pixel = Press_Start_2P({ weight: "400", subsets: ["latin"], variable: "--font-r98-pixel", display: "swap" });
const body = VT323({ weight: "400", subsets: ["latin"], variable: "--font-r98-body", display: "swap" });

type Board = { collabs: CollabView[]; claimPost: string; post: PostPreview | null; paused: boolean };
type Done = { collab: string; wallet: string; handle: string; status: string };

// A finished claim is remembered on this device, so the page shows it on the next visit.
const DONE_KEY = "nt_claim_done";
const doneListeners = new Set<() => void>();
function readDone(): string | null {
  try {
    return localStorage.getItem(DONE_KEY);
  } catch {
    return null;
  }
}
function saveDone(d: Done) {
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify(d));
  } catch {}
  doneListeners.forEach((f) => f());
}
function useDone(): Done | null {
  const raw = useSyncExternalStore(
    (f) => {
      doneListeners.add(f);
      return () => doneListeners.delete(f);
    },
    readDone,
    () => null,
  );
  try {
    return raw ? (JSON.parse(raw) as Done) : null;
  } catch {
    return null;
  }
}

const CHAIN: Record<string, string> = { ethereum: "ETH", robinhood: "RH CHAIN" };
const FOLLOW = "https://x.com/intent/follow?screen_name=thenottiesworld";
const PROFILE = "https://x.com/thenottiesworld";
// Sign in with X and come straight back to the Claim page.
const LOGIN = "/api/x/login?next=/claim";

function initials(name: string) {
  // First letters of the capitalised words: "Zero to Hero" → ZH.
  const caps = name.split(/\s+/).filter((w) => /^[A-Z0-9]/.test(w)).map((w) => w[0]);
  return (caps.length ? caps : [name[0]]).slice(0, 2).join("").toUpperCase();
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

/** The announcement post, shown right in the step so players see what to like, repost and comment on. */
function PostCard({ post, url }: { post: PostPreview; url: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className="r98-sunken mt-2 block p-3 text-[#f4f7eb] hover:outline hover:outline-2 hover:outline-[#cdff00]">
      <div className="flex items-center gap-2">
        {post.avatar && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.avatar} alt="" width={36} height={36} className="h-9 w-9 rounded-full border-2 border-black" />
        )}
        <div className="min-w-0 flex-1 leading-none">
          <div className="truncate text-[18px] font-bold">{post.name}</div>
          <div className="truncate text-[16px] text-[#b3baa3]">@{post.handle}</div>
        </div>
        <span className="text-[20px]" aria-hidden>
          𝕏
        </span>
      </div>
      <p className="mt-2 whitespace-pre-line break-words text-[18px] leading-tight">{post.text}</p>
      {post.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.image} alt="" className="mt-2 max-h-[260px] w-full border-2 border-black object-cover" />
      )}
      <div className="mt-2 text-[16px] text-[#cdff00]">Open on X ↗</div>
    </a>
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

// The partners on Vlad's lab radar: two orbit rings turning opposite ways around the Notties portal,
// a sweep circling the screen, and coming-soon partners as faint blips. Picking one locks on and pulls it in.
function ringPos(k: number, count: number, r: number, offset: number) {
  const a = offset + (k / count) * Math.PI * 2;
  // Rounded so the server and browser render identical style strings.
  return { x: Math.round((50 + r * Math.cos(a)) * 100) / 100, y: Math.round((50 + r * Math.sin(a)) * 100) / 100 };
}

function Radar({ collabs, soon, hot, picked, onPick }: { collabs: CollabView[]; soon: number; hot: string | null; picked: string | null; onPick: (id: string) => void }) {
  // Roughly 40% on the inner ring; tiles shrink a little as the rings fill up.
  const inner = collabs.slice(0, Math.max(1, Math.min(7, Math.round(collabs.length * 0.38))));
  const outer = collabs.slice(inner.length);
  const tile = collabs.length > 12 ? 12.5 : 15;
  const rings = [
    { items: inner, r: 23, size: tile, cls: "r98-ring-cw", offset: -Math.PI / 2 },
    { items: outer, r: 40, size: tile, cls: "r98-ring-ccw", offset: -Math.PI / 2 + 0.35 },
  ];
  const paused = !!hot || !!picked;
  const pickedC = collabs.find((c) => c.id === picked);
  return (
    <div className={`r98-radar relative mx-auto aspect-square w-full max-w-[460px] ${paused ? "r98-paused" : ""}`}>
      {/* the screen: range rings, crosshair and the sweep */}
      <div className="absolute inset-[3%] overflow-hidden rounded-full border-[3px] border-black bg-[radial-gradient(circle,#1d2610_0%,#0b0e07_70%)] shadow-[inset_0_0_40px_rgba(205,255,0,0.12),0_6px_0_#000]">
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
          {[14, 24, 33, 42].map((r) => (
            <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="#cdff00" strokeOpacity={0.16} strokeWidth={0.35} />
          ))}
          <line x1="50" y1="4" x2="50" y2="96" stroke="#cdff00" strokeOpacity={0.12} strokeWidth={0.3} />
          <line x1="4" y1="50" x2="96" y2="50" stroke="#cdff00" strokeOpacity={0.12} strokeWidth={0.3} />
          {Array.from({ length: 36 }, (_, i) => {
            const a = (i / 36) * Math.PI * 2;
            const r1 = i % 3 ? 46 : 44;
            return <line key={i} x1={(50 + r1 * Math.cos(a)).toFixed(2)} y1={(50 + r1 * Math.sin(a)).toFixed(2)} x2={(50 + 47.5 * Math.cos(a)).toFixed(2)} y2={(50 + 47.5 * Math.sin(a)).toFixed(2)} stroke="#cdff00" strokeOpacity={0.3} strokeWidth={0.4} />;
          })}
        </svg>
        <div className="r98-sweep absolute inset-0" aria-hidden />
      </div>
      {/* coming soon: faint blips between the rings */}
      {Array.from({ length: soon }, (_, k) => {
        const p = ringPos(k, soon, 32, 0.4);
        return (
          <div key={`soon-${k}`} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${p.x}%`, top: `${p.y}%`, width: "6%", opacity: picked ? 0.2 : 1 }} aria-hidden>
            <div className="r98-blip r98-static grid aspect-square w-full place-items-center rounded-full border-2 border-black" style={{ animationDelay: `${k * 0.45}s` }}>
              <span className="r98-pixel text-[7px] text-black">?</span>
            </div>
          </div>
        );
      })}
      {/* the two orbits */}
      {rings.map((ring, ri) => (
        <div key={ri} className={`absolute inset-0 ${ring.cls}`}>
          {ring.items.map((c, k) => {
            const p = ringPos(k, ring.items.length, ring.r, ring.offset);
            const lit = hot === c.id || picked === c.id;
            const dim = (!!picked && picked !== c.id) || (!!hot && !lit);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onPick(c.id)}
                title={c.name}
                aria-label={`Claim through ${c.name}`}
                className="absolute -translate-x-1/2 -translate-y-1/2 transition-[opacity,width] duration-300"
                style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${lit ? Math.round(ring.size * 125) / 100 : ring.size}%`, zIndex: lit ? 10 : 1, opacity: picked === c.id ? 0 : dim ? 0.35 : 1 }}
              >
                {/* counter-rotate so each logo stays upright while its ring turns */}
                <div className={ring.cls === "r98-ring-cw" ? "r98-ring-ccw" : "r98-ring-cw"}>
                  <div className={`aspect-square w-full overflow-hidden rounded-[22%] border-[3px] border-black bg-[#0b0e07] ${lit ? "shadow-[0_0_0_3px_#cdff00,0_4px_0_3px_#000,0_0_30px_6px_rgba(205,255,0,0.5)]" : "shadow-[0_4px_0_#000]"}`}>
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
        </div>
      ))}
      {/* the portal in the middle: Notties, or the partner you locked on to */}
      <div className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 transition-[width] duration-500" style={{ width: pickedC ? "34%" : "17%" }}>
        <div className={`r98-portal aspect-square w-full overflow-hidden rounded-full border-[3px] border-black ${pickedC ? "bg-[#0b0e07]" : "bg-[#cdff00]"}`}>
          {pickedC?.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={pickedC.id} src={pickedC.logo} alt="" width={200} height={200} className="r98-lock h-full w-full object-cover" />
          ) : pickedC ? (
            <div key={pickedC.id} className="r98-lock r98-pixel grid h-full w-full place-items-center text-[12px] text-black" style={{ background: pickedC.color }}>
              {initials(pickedC.name)}
            </div>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/brand/logo.png" alt="Notties" width={120} height={124} className="h-full w-full object-contain p-[14%]" />
          )}
        </div>
      </div>
      {pickedC && <div className="r98-pixel absolute bottom-[4%] left-1/2 z-20 -translate-x-1/2 bg-black px-2 py-1 text-[9px] text-[#cdff00]">LOCKED: {pickedC.name.toUpperCase()}</div>}
    </div>
  );
}

export function ClaimBoard({ initial, comingSoon, signedIn = null }: { initial: Board; comingSoon: number; signedIn?: string | null }) {
  const [board, setBoard] = useState(initial);
  const [open, setOpen] = useState<string | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const totalSpots = board.collabs.reduce((n, c) => n + c.spots, 0);
  const totalTaken = board.collabs.reduce((n, c) => n + c.taken, 0);
  const done = useDone();
  const mine = done ? { collab_id: done.collab, wallet: done.wallet, status: done.status } : null;
  const mineCollab = board.collabs.find((c) => c.id === mine?.collab_id);
  const current = board.collabs.find((c) => c.id === open) ?? null;
  const canClaim = (c: CollabView) => !mine && c.left > 0;

  // Pick a community: the orbit spins, its logo flies to the centre, then the wizard opens.
  function pick(id: string) {
    const c = board.collabs.find((x) => x.id === id);
    if (!c || !canClaim(c)) return;
    sfx.click();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPicked(id);
    if (still) return setOpen(id);
    setTimeout(() => setOpen(id), 900);
  }
  function close() {
    setOpen(null);
    setPicked(null);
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
          <span>★ WELCOME TO THE NOTTIES CLAIM CENTER ★ HOLD A PARTNER NFT → CLAIM 1 GTD FREE NOTTIES MINT (NOT A WHITELIST) ★ WALLETS ARE CHECKED ON-CHAIN ★ FIRST COME, FIRST SERVED ★ ONE GTD PER HOLDER ★ NOT AFFILIATED WITH THESE PROJECTS, JUST GIVING OUT SPOTS ★</span>
        </div>

        <div className="p-3 sm:p-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="r98-pixel text-[16px] leading-snug text-[#cdff00] sm:text-[22px]">Claim a GTD free mint</h1>
              <p className="mt-2 max-w-2xl text-[20px] text-[#b3baa3]">Hold NFTs from one of these communities? Pick it, prove it with your wallet, and claim a guaranteed (GTD) free Notties mint. One per holder. Not a whitelist.</p>
              <p className="mt-2 inline-block border-2 border-black bg-black px-2 py-0.5 text-[17px] text-[#ffd166]">⚠ We&apos;re not affiliated with any of these projects. We&apos;re just giving out spots to their holders.</p>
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
                <div className="r98-pixel text-[11px] text-[#cdff00]">{mine.status === "approved" ? "✔ GTD CONFIRMED" : "⌛ CHECKING YOUR WALLET"}</div>
                <div className="mt-1 text-[19px]">
                  {mine.status === "approved"
                    ? `You claimed through ${mineCollab.name}. ${mine.wallet.slice(0, 6)}…${mine.wallet.slice(-4)} has a GTD free mint.`
                    : `You claimed through ${mineCollab.name}. The team is checking ${mine.wallet.slice(0, 6)}…${mine.wallet.slice(-4)} by hand.`}
                </div>
              </div>
            </div>
          )}

          <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
            {/* the communities, orbiting */}
            <div className="r98-sunken relative overflow-hidden p-2 sm:p-4">
              <div className="r98-pixel absolute left-3 top-3 z-[2] text-[9px] text-[#cdff00]/70">C:\NOTTIES\PARTNERS</div>
              <Radar collabs={board.collabs} soon={comingSoon} hot={hot} picked={picked} onPick={pick} />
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
          <span className="flex-1">{mine ? "GTD claimed on this device" : "Ready"}</span>
          <span>nottiesraid.fun</span>
        </div>
      </div>

      {current && <Wizard key={current.id} c={current} board={board} setBoard={setBoard} signedIn={signedIn} onClose={close} />}
    </div>
  );
}

function Wizard({ c, board, setBoard, signedIn, onClose }: { c: CollabView; board: Board; setBoard: (b: Board) => void; signedIn: string | null; onClose: () => void }) {
  // No sign-in: the steps live here, and the final claim re-checks everything on the server.
  const [wallet, setWallet] = useState("");
  const [handle, setHandle] = useState(signedIn ?? "");
  const [walletOk, setWalletOk] = useState(false);
  const [followed, setFollowed] = useState(false);
  const [liked, setLiked] = useState(false);
  const [reposted, setReposted] = useState(false);
  const [link, setLink] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const commented = !!done;
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const postId = /\/status(?:es)?\/(\d+)/.exec(board.claimPost)?.[1] ?? "";
  const postUrl = postId ? `https://x.com/thenottiesworld/status/${postId}` : PROFILE;
  const likeUrl = postId ? `https://x.com/intent/like?tweet_id=${postId}` : PROFILE;
  const repostUrl = postId ? `https://x.com/intent/retweet?tweet_id=${postId}` : PROFILE;
  const commentUrl = postId ? `https://x.com/intent/post?in_reply_to=${postId}` : "https://x.com/intent/post";

  async function call<T>(name: string, payload: Record<string, unknown>): Promise<T | null> {
    setBusy(name);
    setErr(null);
    try {
      const r = await api<T>("/api/collab", payload);
      sfx.click();
      return r;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong");
      return null;
    } finally {
      setBusy(null);
    }
  }
  async function checkWallet() {
    const r = await call<{ result: { wallet: string; handle: string } }>("wallet", { step: "wallet", collab: c.id, wallet, handle });
    if (!r) return;
    setWallet(r.result.wallet);
    setHandle(r.result.handle);
    setWalletOk(true);
  }
  async function claim() {
    const r = await call<{ result: Done; board: Board }>("comment", { step: "claim", collab: c.id, wallet, handle, link });
    if (!r) return;
    setBoard(r.board);
    setDone(r.result);
    saveDone(r.result);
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
                    ? `Your GTD free mint is confirmed through ${c.name}. ${done.wallet.slice(0, 6)}…${done.wallet.slice(-4)} is on the GTD list for @${done.handle}.`
                    : `Every step is done. ${c.name} wallets are checked by the team, so your spot is held while we look at ${done.wallet.slice(0, 6)}…${done.wallet.slice(-4)}.`}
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
                <div className="r98-pixel text-[10px] leading-relaxed text-[#cdff00]">Complete each step to claim your GTD free mint.</div>
                <div className="mt-2">
                  <Bar pct={(progress / 4) * 100} />
                </div>
                <ol className="mt-4 space-y-4">
                  <Row n={1} ok={walletOk} locked={false} title={`Your X username and ${c.name} wallet`}>
                    <form
                      className="flex flex-col gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        checkWallet();
                      }}
                    >
                      {signedIn ? (
                        <div className="r98-sunken px-3 py-1.5 text-[19px]">
                          <span className="text-[#cdff00]">✔</span> Signed in with X as <b className="font-normal text-[#cdff00]">@{signedIn}</b>
                        </div>
                      ) : (
                        <>
                          <input className="r98-input" value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@your X username" spellCheck={false} autoComplete="off" autoCapitalize="none" />
                          <a href={LOGIN} className="self-start text-[17px] text-[#cdff00] underline">
                            or sign in with X instead
                          </a>
                        </>
                      )}
                      <input className="r98-input" value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="0x… wallet that holds it" spellCheck={false} autoComplete="off" />
                      <button className="r98-btn self-start" disabled={!wallet.trim() || !handle.trim() || !!busy}>
                        {busy === "wallet" ? (c.contract ? "Scanning…" : "Saving…") : "Check"}
                      </button>
                    </form>
                    <div className="mt-1 text-[17px] text-[#b3baa3]">{c.contract ? `We read the ${c.name} contract on ${c.chain === "robinhood" ? "Robinhood Chain" : "Ethereum"} to check you hold ${c.hold}.` : `We check ${c.name} wallets by hand once you finish.`}</div>
                  </Row>
                  <Row n={2} ok={followed} locked={!walletOk} title="Follow @thenottiesworld">
                    <a href={PROFILE} target="_blank" rel="noreferrer" className="block truncate text-[18px] text-[#cdff00] underline">
                      x.com/thenottiesworld
                    </a>
                    <button
                      className="r98-btn r98-go mt-2"
                      disabled={!!busy}
                      onClick={() => {
                        openX(FOLLOW);
                        setFollowed(true);
                      }}
                    >
                      Follow on X
                    </button>
                  </Row>
                  <Row n={3} ok={liked && reposted} locked={!walletOk || !followed} title="Like and repost the announcement post">
                    <a href={postUrl} target="_blank" rel="noreferrer" className="block truncate text-[18px] text-[#cdff00] underline">
                      {postUrl.replace("https://", "")}
                    </a>
                    {board.post && <PostCard post={board.post} url={postUrl} />}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        className="r98-btn"
                        disabled={liked || !!busy}
                        onClick={() => {
                          openX(likeUrl);
                          setLiked(true);
                        }}
                      >
                        {liked ? "✔ Liked" : "♥ Like"}
                      </button>
                      <button
                        className="r98-btn"
                        disabled={reposted || !!busy}
                        onClick={() => {
                          openX(repostUrl);
                          setReposted(true);
                        }}
                      >
                        {reposted ? "✔ Reposted" : "⟲ Repost"}
                      </button>
                    </div>
                  </Row>
                  <Row n={4} ok={commented} locked={!walletOk || !followed || !liked || !reposted} title="Comment on the post, then submit your comment link">
                    <a href={postUrl} target="_blank" rel="noreferrer" className="block truncate text-[18px] text-[#cdff00] underline">
                      {postUrl.replace("https://", "")}
                    </a>
                    <div className="mt-2 text-[17px] text-[#b3baa3]">Write your own comment under the post, anything you like.</div>
                    <button className="r98-btn r98-go mt-2" onClick={() => openX(commentUrl)}>
                      ✎ Comment on X
                    </button>
                    <div className="mt-2 text-[17px] text-[#b3baa3]">Then paste the link to your comment (it must be from @{handle || "your account"}):</div>
                    <form
                      className="mt-1 flex flex-col gap-2 sm:flex-row"
                      onSubmit={(e) => {
                        e.preventDefault();
                        claim();
                      }}
                    >
                      <input className="r98-input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://x.com/you/status/…" spellCheck={false} autoComplete="off" />
                      <button className="r98-btn shrink-0" disabled={!link.trim() || !!busy}>
                        {busy === "comment" ? "Checking…" : "Submit"}
                      </button>
                    </form>
                  </Row>
                </ol>
                {err && (
                  <div className="r98-raised mt-4 flex items-start gap-3 p-3" role="alert">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#c00] text-[20px] font-bold text-white">!</span>
                    <div className="min-w-0 flex-1 text-[19px]">
                      {err}
                      {!signedIn && /sign in with X/i.test(err) && (
                        <a href={LOGIN} className="r98-btn r98-go mt-2 inline-flex items-center">
                          Sign in with X
                        </a>
                      )}
                    </div>
                  </div>
                )}
                <div className="mt-5 flex justify-end gap-2 border-t-2 border-black pt-3">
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
