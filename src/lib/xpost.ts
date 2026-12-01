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

export type PostPreview = { name: string; handle: string; avatar: string | null; text: string; image: string | null; created: string | null };

/** A public post's text, author and first image, for showing it on the page. Cached for 10 minutes. */
let previewCache: { id: string; at: number; data: PostPreview | null } | null = null;
export async function postPreview(id: string): Promise<PostPreview | null> {
  if (!id) return null;
  if (previewCache && previewCache.id === id && Date.now() - previewCache.at < 600_000) return previewCache.data;
  let data: PostPreview | null = null;
  try {
    const res = await fetch(`https://cdn.syndication.twimg.com/tweet-result?id=${id}&lang=en&token=${tokenFor(id)}`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
    const j = res.ok ? await res.json().catch(() => null) : null;
    if (j?.user?.screen_name) {
      const media = [...(j.mediaDetails ?? []), ...(j.photos ?? [])];
      data = {
        name: String(j.user.name ?? j.user.screen_name),
        handle: String(j.user.screen_name),
        avatar: j.user.profile_image_url_https ?? null,
        // drop the trailing t.co link to the media itself
        text: String(j.text ?? "").replace(/\s*https:\/\/t\.co\/\w+$/, ""),
        image: media[0]?.media_url_https ?? media[0]?.url ?? null,
        created: j.created_at ?? null,
      };
    }
  } catch {}
  previewCache = { id, at: Date.now(), data };
  return data;
}
