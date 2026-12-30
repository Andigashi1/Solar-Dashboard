import { NextResponse } from "next/server"

// NASA retired the legacy api.nasa.gov APOD endpoint in December 2026.
// APOD now comes from science.nasa.gov's WordPress API, which needs no key.
// Important field difference: in the new feed, `url`/`permalink` point to
// the article page and `hdurl` is the direct media file (for videos, a
// frame image). This route maps that back to the shape Apod.tsx expects.
const APOD_FEED = "https://science.nasa.gov/wp-json/wp/v2/apod-basic/?per_page=2"

type ApodFeedEntry = {
  date?: unknown
  title?: unknown
  permalink?: unknown
  media_type?: unknown
  explanation?: unknown
  credit?: unknown
  copyright?: unknown
  url?: unknown
  hdurl?: unknown
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  copy: "©",
  reg: "®",
  deg: "°",
  times: "×",
  minus: "−",
}

function decodeEntities(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith("#")) {
      const codePoint = entity[1].toLowerCase() === "x"
        ? Number.parseInt(entity.slice(2), 16)
        : Number.parseInt(entity.slice(1), 10)
      return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : match
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match
  })
}

function stripHtml(value: unknown) {
  if (typeof value !== "string") return ""
  return decodeEntities(
    value
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<\/(p|div|li)>/gi, " ")
      .replace(/<[^>]*>/g, "")
  )
    .replace(/\s+/g, " ")
    .trim()
}

function cleanExplanation(value: unknown) {
  return stripHtml(value)
    .replace(/^Explanation:\s*/i, "")
    .replace(/\s*Tomorrow['’]s picture:.*$/i, "")
    .trim()
}

function asUrl(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null
  try {
    const url = new URL(value)
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null
  } catch {
    return null
  }
}

function mapEntry(entry: ApodFeedEntry) {
  const title = stripHtml(entry.title)
  const date = typeof entry.date === "string" ? entry.date.trim() : ""
  const explanation = cleanExplanation(entry.explanation)
  const mediaType = entry.media_type
  const mediaUrl = asUrl(entry.hdurl)
  const articleUrl = asUrl(entry.permalink) ?? asUrl(entry.url)
  const copyright = stripHtml(entry.copyright) || stripHtml(entry.credit)

  if (!title || !date || !explanation || (mediaType !== "image" && mediaType !== "video")) {
    return null
  }

  if (mediaType === "image") {
    if (!mediaUrl) return null
    return {
      title,
      date,
      explanation,
      media_type: mediaType,
      url: mediaUrl,
      hdurl: mediaUrl,
      ...(copyright ? { copyright } : {}),
    }
  }

  if (!articleUrl) return null
  return {
    title,
    date,
    explanation,
    media_type: mediaType,
    url: articleUrl,
    ...(mediaUrl ? { thumbnail_url: mediaUrl } : {}),
    ...(copyright ? { copyright } : {}),
  }
}

export async function GET() {
  try {
    const res = await fetch(APOD_FEED, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) throw new Error(`NASA error: ${res.status}`)

    const feed: unknown = await res.json()
    if (!Array.isArray(feed)) throw new Error("NASA returned an invalid APOD feed")

    for (const [index, entry] of feed.entries()) {
      if (!entry || typeof entry !== "object") continue
      const data = mapEntry(entry as ApodFeedEntry)
      if (!data) continue

      return NextResponse.json(
        index === 0 ? data : { ...data, stale: true },
        {
          headers: {
            "Cache-Control": index === 0
              ? "public, s-maxage=3600, stale-while-revalidate=86400"
              : "public, s-maxage=600, stale-while-revalidate=3600",
          },
        }
      )
    }

    throw new Error("NASA returned no usable APOD entry")
  } catch (err) {
    return NextResponse.json(
      { error: `APOD unavailable: ${String(err)}` },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    )
  }
}
