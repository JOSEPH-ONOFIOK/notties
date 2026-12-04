import { NextResponse } from "next/server";
import { GameError } from "@/lib/db";
import { adminIdentity } from "@/lib/game/admin";
import { checkWallet, claimCollab, collabBoard } from "@/lib/game/collabs";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { getXUser } from "@/lib/session";

// The Claim page needs no sign-in: anyone with a partner NFT can claim. Rate-limited per IP.
// While claims are paused (Admin → Overview), only admins can still go through the steps (to test).
const fail = (e: unknown) => {
  if (e instanceof GameError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
  console.error("[collab]", e);
  return NextResponse.json({ ok: false, error: "Something broke in the lab. Try again." }, { status: 500 });
};

export async function GET() {
  try {
    return NextResponse.json({ ok: true, board: await collabBoard() });
  } catch (e) {
    return fail(e);
  }
}

// POST { step: "wallet", collab, wallet, handle } → checks the wallet holds the partner NFT
// POST { step: "claim", collab, wallet, handle, link } → verifies the comment and confirms the GTD free mint
export async function POST(req: Request) {
  try {
    if (!(await rateLimit(`collab:${clientIp(req)}`, 20, 60_000))) throw new GameError("Too many tries. Wait a minute.", 429);
    const b = (await req.json().catch(() => ({}))) as { step?: string; collab?: string; wallet?: string; handle?: string; link?: string };
    if (!b.collab || !/^[a-z0-9-]{1,40}$/.test(b.collab)) throw new GameError("Bad partner");
    const [admin, x] = await Promise.all([adminIdentity().then(Boolean), getXUser()]);
    // Signed in with X: their username is proven (lets the real owner take back a claim made in their name).
    const session = x && /^\d+$/.test(x.id) ? { username: x.username } : null;
    if (b.step === "wallet") return NextResponse.json({ ok: true, result: await checkWallet(b.collab, String(b.wallet ?? ""), String(b.handle ?? ""), admin, session) });
    if (b.step === "claim") {
      const result = await claimCollab({ collab: b.collab, wallet: String(b.wallet ?? ""), handle: String(b.handle ?? ""), link: String(b.link ?? "") }, admin, session);
      return NextResponse.json({ ok: true, result, board: await collabBoard() });
    }
    throw new GameError("Unknown step");
  } catch (e) {
    return fail(e);
  }
}
