import { handler, json } from "@/lib/api";
import { GameError } from "@/lib/db";
import { collabBoard, collabStep } from "@/lib/game/collabs";
import { adminIdentity } from "@/lib/game/admin";

// Admins only while the Claim page is hidden.
const gate = async () => {
  if (!(await adminIdentity())) throw new GameError("Not open right now", 404);
};


export const GET = handler({ name: "collab" }, async (user) => {
  await gate();
  return { board: await collabBoard(user.id) };
});

// POST { step, ... }: wallet { collab, wallet } · follow · engage { action: like|repost } · comment { link } · claim
export const POST = handler({ name: "collab", limit: [20, 60_000] }, async (user, req) => {
  await gate();
  const b = await json<{ step?: string; collab?: string; wallet?: string; action?: string; link?: string }>(req);
  switch (b.step) {
    case "wallet":
      if (!b.collab || !/^[a-z0-9-]{1,40}$/.test(b.collab)) throw new GameError("Bad partner");
      return { board: await collabStep(user.id, user.x_username, { step: "wallet", collab: b.collab, wallet: String(b.wallet ?? "") }) };
    case "follow":
    case "claim":
      return { board: await collabStep(user.id, user.x_username, { step: b.step }) };
    case "engage":
      if (b.action !== "like" && b.action !== "repost") throw new GameError("Unknown action");
      return { board: await collabStep(user.id, user.x_username, { step: "engage", action: b.action }) };
    case "comment":
      return { board: await collabStep(user.id, user.x_username, { step: "comment", link: String(b.link ?? "") }) };
    default:
      throw new GameError("Unknown step");
  }
});
