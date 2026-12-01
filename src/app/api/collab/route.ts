import { handler, json } from "@/lib/api";
import { GameError } from "@/lib/db";
import { claimCollab, collabBoard } from "@/lib/game/collabs";

export const GET = handler({ name: "collab" }, async (user) => ({ collabs: await collabBoard(user.id) }));

export const POST = handler({ name: "collab", limit: [10, 60_000] }, async (user, req) => {
  const b = await json<{ collab?: string; wallet?: string }>(req);
  if (!b.collab || !/^[a-z0-9-]{1,40}$/.test(b.collab)) throw new GameError("Bad partner");
  return { result: await claimCollab(user.id, b.collab, String(b.wallet ?? "")) };
});
