import { NextResponse } from "next/server"

// NASA APOD proxy.
// Robustness notes:
// - Falls back to the public DEMO_KEY when NASA_API_KEY is not set, so a
//   missing env var no longer takes the whole section down (DEMO_KEY is
//   rate-limited, so a personal key in the hosting env is still better).
// - Never caches upstream errors: a transient NASA 429/500 used to be
//   stored by the fetch cache (revalidate: 86400) and served all day.
// - If today's entry fails, serves yesterday's instead of an error.
async function fetchApod(key: string, date?: string) {
  const params = new URLSearchParams({ api_key: key, thumbs: "true" })
  if (date) params.set("date", date)
  const res = await fetch(`https://api.nasa.gov/planetary/apod?${params}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) throw new Error(`NASA error: ${res.status}`)
  const data = await res.json()
  if (!data?.media_type || !data?.url) throw new Error("NASA returned no media")
  return data
}

export async function GET() {
  const key = process.env.NASA_API_KEY || "DEMO_KEY"
  try {
    const data = await fetchApod(key)
    return NextResponse.json(data, {
      headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" },
    })
  } catch {
    try {
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
      const data = await fetchApod(key, yesterday)
      return NextResponse.json(
        { ...data, stale: true },
        { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } }
      )
    } catch (err) {
      return NextResponse.json(
        { error: `APOD unavailable: ${String(err)}` },
        { status: 502, headers: { "Cache-Control": "no-store" } }
      )
    }
  }
}
