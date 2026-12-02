import { createHash } from "node:crypto"
import Image from "next/image"
import { Metadata } from "next"
import { ArrowRight } from "@icons"
import { StoreBadges } from "@/components/download"
import { WEBSITE } from "@/global"
import { getRecipePreview, localeOf, type RecipePreview } from "@/server/recipe-preview"

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ lang?: string | string[] }>
}

const FALLBACK_TITLE = "A recipe in " + WEBSITE.NAME
const FALLBACK_DESCRIPTION = "Someone shared a recipe with you on " + WEBSITE.NAME + "."

/** Past this, link crawlers cut the description themselves, mid-word. */
const DESCRIPTION_MAX = 160

/**
 * `text` cut at the last word that fits `DESCRIPTION_MAX`, with an ellipsis when anything was cut.
 *
 * Only ordinary whitespace is flattened: the non-breaking spaces French puts before `!` and inside
 * « » stay, so a preview never wraps with a line starting on `!`. A last space in the first half
 * would leave next to nothing (a short word, then a long link), so the cut is then made mid-word.
 * What would dangle before the ellipsis (an opening « or bracket, an ellipsis already there) goes.
 */
const _trim = (text: string) => {
  const flat = text.replace(/[ \t\r\n]+/g, " ").trim()
  if (flat.length <= DESCRIPTION_MAX) return flat

  /** A space right after the room left for the ellipsis still ends a whole word. */
  const lastSpace = flat.lastIndexOf(" ", DESCRIPTION_MAX - 1)
  const cut =
    lastSpace >= DESCRIPTION_MAX / 2
      ? flat.slice(0, lastSpace)
      : flat.slice(0, DESCRIPTION_MAX - 1).replace(/[\uD800-\uDBFF]$/, "")
  return cut.replace(/[\s.,;:!?…«(\[“"'-]+$/, "") + "…"
}

/**
 * Changes when the cover does. Crawlers and the CDN keep the image by its address for a week, so a
 * regenerated cover would otherwise preview as the old one until then.
 */
const _coverVersion = (coverUrl: string) => createHash("sha1").update(coverUrl).digest("hex").slice(0, 8)

/** The site's own picture, `src/app/opengraph-image.jpg`, with the text of its `.alt.txt`. */
const FALLBACK_IMAGE = {
  url: "/opengraph-image.jpg",
  width: 1200,
  height: 630,
  alt: "Cuisko's red panda chef cooking in a sunny kitchen beside a phone showing the app's week of planned meals",
}

/**
 * The link preview a messaging app draws: "Cuisko: <recipe name>", its description trimmed to a
 * line or two (the fixed line when it has none), and its cover with the app icon when it
 * has one (`og/route.ts`). Anything else, from a recipe without a cover to a backend that did not
 * answer, previews with the site's own picture.
 *
 * Both images are named on every outcome. A page that sets `openGraph` replaces the layout's whole
 * block, images included, so leaving `images` out would leave the preview with no picture at all,
 * and `type` and `siteName` are repeated for the same reason. `twitter.images` is set rather than
 * left for Next to copy.
 *
 * `?lang=` is the sharer's language, added by the app; without it the title is the English one.
 */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ id }, { lang }] = await Promise.all([params, searchParams])
  const result = await getRecipePreview(id, localeOf(lang))

  const preview = result.status === "found" ? result.preview : undefined
  const title = preview ? `${WEBSITE.NAME}: ${preview.title}` : FALLBACK_TITLE
  const description = (preview?.description && _trim(preview.description)) || FALLBACK_DESCRIPTION
  const image = preview?.coverImageLargeUrl
    ? { url: `/r/${encodeURIComponent(id)}/og?v=${_coverVersion(preview.coverImageLargeUrl)}`, width: 1200, height: 630, alt: preview.title }
    : FALLBACK_IMAGE

  return {
    title,
    description,
    robots: { index: false },
    openGraph: { type: "website", siteName: WEBSITE.NAME, title, description, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  }
}

/**
 * The dish as the app draws it: the cut-out plate on its soft shadow when the recipe has one, else
 * the cover photo, else the mascot. Plain `<img>`, not `next/image`: the pictures live on the
 * backend's storage, a host this site does not list for its optimizer.
 */
const Dish = ({ preview }: { preview?: RecipePreview }) => {
  if (preview?.plateImageLargeUrl)
    return (
      <figure className="relative w-56 sm:w-80 aspect-square">
        <Image
          src="/assets/plates/shadow.webp"
          alt=""
          width={512}
          height={512}
          className="absolute inset-0 scale-[1.18] translate-x-[4%] translate-y-[7%] opacity-55 pointer-events-none"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview.plateImageLargeUrl} alt={preview.title} className="relative size-full object-contain" />
      </figure>
    )

  if (preview?.coverImageLargeUrl)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={preview.coverImageLargeUrl}
        alt={preview.title}
        className="w-64 sm:w-80 aspect-square rounded-[2.5rem] object-cover border-4 border-white shadow-xl rotate-[-2deg]"
      />
    )

  return (
    <Image
      src="/assets/mascot/winking-head.webp"
      alt=""
      width={910}
      height={950}
      priority
      className="w-36 sm:w-44 drop-shadow-xl"
    />
  )
}

/**
 * Where a shared recipe link lands when the app did not open it: Cuisko is not installed, or the
 * installed build predates the link. It shows the dish and its name, nothing more of the recipe
 * (ADR 0014 in ../cuisko), then the way in: a large "Open in Cuisko" for someone who has the app,
 * and the store badges for someone who does not.
 *
 * On iOS Safari the scheme link shows an "address is invalid" alert when the app is missing, which
 * is why the badges sit right under it, introduced by "Don't have the app?".
 */
export default async function SharedRecipePage({ params, searchParams }: Props) {
  const [{ id }, { lang }] = await Promise.all([params, searchParams])
  const result = await getRecipePreview(id, localeOf(lang))
  const preview = result.status === "found" ? result.preview : undefined

  return (
    <main className="relative overflow-hidden bg-screen px-4 sm:px-6 -mt-4 sm:mt-0 sm:pt-2 pb-24">
      <div className="glow size-[800px] -top-[400px] -left-[350px] opacity-10" />
      <div className="h-14 mb-10 md:mb-16" />
      <div className="relative max-w-xl mx-auto flex flex-col items-center text-center">
        <Dish preview={preview} />

        <p className="mt-8 sm:mt-10 text-sm font-semibold text-muted">
          {preview ? `A recipe shared on ${WEBSITE.NAME}` : `Shared on ${WEBSITE.NAME}`}
        </p>
        <h1 className="mt-2 font-display text-3xl md:text-4xl leading-1.1 text-balance">
          {preview?.title ?? `A recipe is waiting for you in ${WEBSITE.NAME}`}
        </h1>

        <a
          href={`${WEBSITE.APP_SCHEME_URL}recipe/${encodeURIComponent(id)}`}
          className="group mt-6 sm:mt-10 min-w-xs inline-flex w-fit items-center justify-between gap-8 rounded-full border-2 border-white/20 bg-primary-500 hover:bg-primary-300 text-white pl-6 pr-2 py-2 text-lg font-bold shadow-lifted transition-colors text-left leading-snug"
        >
          Open in {WEBSITE.NAME}
          <span className="shrink-0 size-12 rounded-full bg-white/25 flex items-center justify-center transition-transform group-hover:translate-x-0.5">
            <ArrowRight size={24} strokeWidth={2.4} />
          </span>
        </a>

        <div className="mt-10 w-full max-w-sm border-t border-neutral-900/10 pt-8 flex flex-col items-center">
          <h2 className="font-display text-2xl">Don&apos;t have the app?</h2>
          <p className="mt-2 text-neutral-900/70">Get {WEBSITE.NAME}, then open this link again.</p>
          <StoreBadges className="mt-6 justify-center" />
        </div>
      </div>
    </main>
  )
}
