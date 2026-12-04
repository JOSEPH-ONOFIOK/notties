import { ClaimBoard } from "@/components/ClaimBoard";
import { collabBoard } from "@/lib/game/collabs";
import { COLLABS_COMING_SOON } from "@/lib/game/config";
import { redirect } from "next/navigation";
import { adminIdentity } from "@/lib/game/admin";
import { currentPlayer } from "@/lib/player";

export const metadata = { title: "Claim" };

export default async function Claim() {
  // Admins only for now.
  if (!(await adminIdentity())) redirect("/dashboard");
  const p = await currentPlayer();
  const board = await collabBoard(p.id);
  return <ClaimBoard initial={board} handle={p.username} comingSoon={COLLABS_COMING_SOON} suspended={p.accountStatus !== "active"} />;
}
