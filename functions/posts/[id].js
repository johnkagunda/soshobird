/**
 * Cloudflare Pages Function: functions/posts/[id].js
 *
 * Intercepts GET /posts/{id} requests.
 * - Social crawlers (Facebook, WhatsApp, Telegram, Twitter) receive
 *   HTML with full Open Graph / Twitter Card metadata injected into <head>.
 * - Normal browser visitors receive the same HTML so the React Native Web
 *   SPA loads normally and handles client-side routing.
 *
 * The function fetches the post from Supabase using the anon key (safe —
 * RLS allows public SELECT on posts) and inlines only the metadata fields
 * needed for previews. No private data is exposed.
 */

// ── Helpers ────────────────────────────────────────────────────────────────

/** Escape characters that could break HTML attributes or content. */
function esc(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, '&#39;');
}

/** Build a public Supabase Storage URL for an image path. */
function imageUrl(supabaseUrl, bucket, path) {
  if (!path) return null;
  // Already a full URL
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${supabaseUrl}/storage/v1/object/public/${bucket}/${path}`;
}

/** Validate that a URL is safe to use as an og:image. */
function isValidImageUrl(url) {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch (_) {
    return false;
  }
}

/** Build the OG-enriched HTML page. */
function buildHtml(spaHtml, meta) {
  const ogTags = `
    <!-- Dynamic Open Graph / Social Preview — injected by Cloudflare Pages Function -->
    <title>${esc(meta.title)}</title>
    <meta name="description" content="${esc(meta.description)}" />
    <link rel="canonical" href="${esc(meta.url)}" />

    <!-- Open Graph -->
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="KagundaFlash" />
    <meta property="og:url" content="${esc(meta.url)}" />
    <meta property="og:title" content="${esc(meta.title)}" />
    <meta property="og:description" content="${esc(meta.description)}" />
    ${meta.image ? `<meta property="og:image" content="${esc(meta.image)}" />
    <meta property="og:image:secure_url" content="${esc(meta.image)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />` : ''}

    <!-- Twitter Card -->
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(meta.title)}" />
    <meta name="twitter:description" content="${esc(meta.description)}" />
    ${meta.image ? `<meta name="twitter:image" content="${esc(meta.image)}" />` : ''}
    <!-- End Social Preview -->`;

  // Inject just before </head> so we don't duplicate existing static tags
  if (spaHtml.includes('</head>')) {
    return spaHtml.replace('</head>', `${ogTags}\n  </head>`);
  }
  // Fallback: prepend to <body>
  return spaHtml.replace('<body>', `<head>${ogTags}</head><body>`);
}

// ── Main handler ──────────────────────────────────────────────────────────

export async function onRequestGet(context) {
  const { request, env, params } = context;
  const postId = params.id;

  // ── Environment variables (set in Cloudflare Pages dashboard) ────────────
  const SUPABASE_URL  = env.SUPABASE_URL  || env.EXPO_PUBLIC_SUPABASE_URL;
  const SUPABASE_KEY  = env.SUPABASE_ANON_KEY || env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  const SITE_URL      = env.SITE_URL || 'https://kagundaflash.co.ke';
  const DEFAULT_IMAGE = env.DEFAULT_OG_IMAGE || `${SITE_URL}/icon.png`;

  // ── Serve non-crawler requests directly from static assets ──────────────
  // Cloudflare Pages serves index.html for all unmatched routes anyway,
  // but we still need to add OG tags for crawlers.
  // We always inject OG tags — the SPA app still boots normally.

  // ── Fetch the post from Supabase ─────────────────────────────────────────
  let post = null;

  if (SUPABASE_URL && SUPABASE_KEY && postId) {
    try {
      const apiUrl = `${SUPABASE_URL}/rest/v1/posts?id=eq.${encodeURIComponent(postId)}&select=id,title,content,images,topic&limit=1`;
      const response = await fetch(apiUrl, {
        headers: {
          'apikey': SUPABASE_KEY,
          'Authorization': `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (response.ok) {
        const rows = await response.json();
        if (Array.isArray(rows) && rows.length > 0) {
          post = rows[0];
        }
      }
    } catch (err) {
      // Supabase fetch failed — fall through to default meta
      console.error('[OG Function] Supabase error:', err?.message);
    }
  }

  // ── Build metadata ────────────────────────────────────────────────────────
  const canonicalUrl = `${SITE_URL}/posts/${postId}`;

  let meta;
  if (post) {
    // Derive description: truncate content to 155 chars
    const rawDesc = post.content
      ? post.content.replace(/\n+/g, ' ').trim().slice(0, 155) + (post.content.length > 155 ? '…' : '')
      : (post.topic ? `${post.topic} — KagundaFlash` : 'Read the latest stories on KagundaFlash.');

    // Resolve cover image
    let coverImage = DEFAULT_IMAGE;
    if (Array.isArray(post.images) && post.images.length > 0) {
      const raw = imageUrl(SUPABASE_URL, 'media', post.images[0]);
      if (isValidImageUrl(raw)) coverImage = raw;
    }

    meta = {
      title: post.title ? `${post.title} — KagundaFlash` : 'KagundaFlash',
      description: rawDesc,
      image: coverImage,
      url: canonicalUrl,
    };
  } else {
    // Post not found or Supabase unavailable — serve generic meta
    meta = {
      title: 'KagundaFlash — Kenya\'s Latest News',
      description: 'Read the latest news, politics, sports and entertainment on KagundaFlash.',
      image: DEFAULT_IMAGE,
      url: canonicalUrl,
    };
  }

  // ── Fetch the SPA index.html from static assets ───────────────────────────
  let spaHtml = '';
  try {
    // env.ASSETS is the Cloudflare Pages asset binding
    if (env.ASSETS) {
      const indexReq = new Request(`${SITE_URL}/index.html`, { headers: request.headers });
      const indexRes = await env.ASSETS.fetch(indexReq);
      spaHtml = await indexRes.text();
    }
  } catch (_) {
    // If ASSETS binding is unavailable, build a minimal HTML shell
  }

  // If we couldn't get the real index.html, build a minimal shell
  // that still loads the app via the entry JS bundle
  if (!spaHtml) {
    spaHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
</head>
<body>
  <div id="root"></div>
  <script>window.location.href = window.location.href;</script>
</body>
</html>`;
  }

  // ── Inject OG tags and return ─────────────────────────────────────────────
  const html = buildHtml(spaHtml, meta);

  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // Allow crawlers to cache for 10 minutes; browsers revalidate
      'Cache-Control': 'public, max-age=600, s-maxage=600',
      'X-Robots-Tag': 'index, follow',
    },
  });
}
