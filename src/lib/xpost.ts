import "server-only";

// Reads a public X post through X's public embed data (what X's own embeds use). No API key; public posts only.
// Ported from the Mochi site.
const US = ["thenottiesworld"];
const POST_LINK = /(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/(\w{1,15})\/status(?:es)?\/(\d+)/i;

type PublicPost = { author: string; text: string; replyTo?: string };
export type PostCheck = { ok: true; link: string } | { ok: false; error: string };

const tokenFor = (id: string) => ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");

async function fetchPost(id: string): Promise<PublicPost | null> {
  const res = await fetch(`https://cdn.syndication.twimg.com/tweet-result?id=${id}&lang=en&token=${tokenFor(id)}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const j = await res.json().catch(() => null);
  if (!j?.user?.screen_name || typeof j.text !== "string") return null;
  return { author: String(j.user.screen_name), text: j.text, replyTo: j.in_reply_to_status_id_str ?? undefined };
}

/**
 * The claim comment: their own post saying they claimed. Under the claim announcement when there is one
 * (`announcementId`), otherwise any post of theirs that tags @thenottiesworld.
 */
export async function verifyClaimComment(link: string, handle: string, announcementId: string): Promise<PostCheck> {
  const m = POST_LINK.exec(link.trim());
  if (!m) return { ok: false, error: "Paste the link to your post. It looks like x.com/you/status/123…" };
  let post: PublicPost | null;
  try {
    post = await fetchPost(m[2]);
  } catch {
    return { ok: false, error: "We couldn't reach X just now. Try again in a minute." };
  }
  if (!post) return { ok: false, error: "We couldn't find that post. Make sure your account is public and the link is right." };
  if (post.author.toLowerCase() !== handle.toLowerCase()) return { ok: false, error: `That post is from @${post.author}. Post from your own account, @${handle}.` };
  if (announcementId) {
    if (post.replyTo !== announcementId) return { ok: false, error: "That isn't a comment on our claim post. Reply directly under it." };
  } else if (!new RegExp(`@(${US.join("|")})\\b`, "i").test(post.text)) {
    return { ok: false, error: "Your post needs to tag @thenottiesworld." };
  }
  if (!/claim/i.test(post.text)) return { ok: false, error: "Your post needs to say you claimed your Notties spot." };
  return { ok: true, link: `https://x.com/${post.author}/status/${m[2]}` };
}
