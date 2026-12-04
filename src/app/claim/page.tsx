import Image from "next/image";
import Link from "next/link";
import { ClaimBoard } from "@/components/ClaimBoard";
import { adminIdentity } from "@/lib/game/admin";
import { collabBoard } from "@/lib/game/collabs";
import { COLLABS_COMING_SOON } from "@/lib/game/config";
import { getXUser } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Claim a GTD free mint", description: "Hold an NFT from one of our partner communities? Claim a GTD free Notties mint." };

// Public: no sign-in needed. While claims are paused, only admins see the board.
export default async function Claim() {
  const [board, admin, x] = await Promise.all([collabBoard(), adminIdentity(), getXUser()]);
  const signedIn = x && /^\d+$/.test(x.id) ? x.username : null;
  return (
    <main className="mx-auto max-w-6xl px-3 py-5 sm:px-4 sm:py-8">
      <div className="mb-4 flex items-center gap-3">
        <Link href="/" className="flex items-center gap-2">
          <Image src="/brand/logo.png" alt="" width={36} height={37} />
          <span className="display text-lg">The Notties</span>
        </Link>
        <Link href="/dashboard" className="ml-auto text-sm font-bold text-accent hover:underline">
          Play the game →
        </Link>
      </div>
      {board.paused && !admin ? (
        <div className="card mx-auto max-w-lg p-8 text-center">
          <div className="display text-3xl">Claims are paused</div>
          <p className="mt-2 text-muted">Partner GTD claims are closed for a moment. Check back soon.</p>
        </div>
      ) : (
        <>
          {board.paused && <div className="mb-3 rounded-xl border-2 border-black bg-warn px-3 py-2 text-sm font-bold text-black">Admin preview: claims are paused for everyone else.</div>}
          <ClaimBoard initial={board} comingSoon={COLLABS_COMING_SOON} signedIn={signedIn} />
        </>
      )}
    </main>
  );
}
