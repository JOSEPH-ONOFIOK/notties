import { ClaimBoard } from "@/components/ClaimBoard";
import { PageTitle } from "@/components/ui";
import { collabBoard } from "@/lib/game/collabs";
import { COLLABS_COMING_SOON } from "@/lib/game/config";
import { currentPlayer } from "@/lib/player";

export const metadata = { title: "Claim" };

export default async function Claim() {
  const p = await currentPlayer();
  const collabs = await collabBoard(p.id);
  return (
    <>
      <PageTitle
        kicker="Partner claims"
        title="Claim your Notties spot"
        sub="Hold an NFT from one of our partner communities? Claim one of their Notties allowlist spots. Spots are first come, first served, and every wallet is checked by the team."
      />
      <ClaimBoard collabs={collabs} comingSoon={COLLABS_COMING_SOON} suspended={p.accountStatus !== "active"} />
    </>
  );
}
