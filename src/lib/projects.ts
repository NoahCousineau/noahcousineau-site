import projectsData from "@/content/projects.json";

export type ProjectImage = {
  file: string;
  w: number | null;
  h: number | null;
  alt: string;
  dims: string;
};

export type ProjectSection = {
  heading: string;
  caption: string;
};

export type ProjectCredit = { role: string; names: string[] };

export type ProjectMediaCell =
  | { type: "image"; file: string; alt?: string; w?: number; h?: number; scale?: number; colWidth?: number; fit?: boolean; cropAspect?: string }
  | { type: "video"; src: string; aspect?: string; scale?: number; colWidth?: number; fit?: boolean; silent?: boolean }
  | { type: "youtube"; id: string; poster?: string; aspect?: string; scale?: number; colWidth?: number };

export type ProjectMediaRow = {
  cells: ProjectMediaCell[];
  aspect?: string;
  gapped?: boolean;
  /** Draw the hairline divider between this row's cells. Default true.
   *  See MediaRow.seam in ProjectGroup for why it is a row flag. */
  seam?: boolean;
};

export type ProjectGroupData = {
  descriptor: string;
  /* WHAT A SCREEN READER HEARS FOR THIS SECTION'S IMAGES (2026-11-09).
     Every work image on every project page carried `alt=""` — marked
     decorative, when on a case-study page the images ARE the case study.
     One description per section rather than per image: it is accurate for
     every picture in the section, it is one line to keep true when the
     images change, and a per-image `alt` on a cell still wins where a
     picture deserves its own. */
  imageAlt?: string;
  rows: ProjectMediaRow[];
  bgColor?: string;
};

/**
 * New template fields (Sprouts is the reference build — see
 * illustrator-artboard-build skill / the "Project Page - Sprouts" artboard).
 * Optional so the other 12 projects can keep using the old generic
 * ProjectScaffold placeholder layout until their own artboards land;
 * work/[slug]/page.tsx renders the new template whenever `pageData` is set.
 */
export type ProjectPageData = {
  heroImage: string;
  credits: ProjectCredit[];
  statement: { lead: string; emphasis: string; tail: string };
  paragraph: string | string[];
  groups: ProjectGroupData[];
};

export type Project = {
  slug: string;
  title: string;
  /* THE SAME NAME, WRITTEN OUT RATHER THAN SHOUTED (2026-10-19). Noah, on
     the project page's header bar: "make sure these are in title case. It
     should be 'Corita Art Center' for example, not 'CORITA ART CENTER'."

     A separate field rather than a transform of `title`, because no
     transform gets these right: lowercasing and re-capitalising turns
     "SoCAL EARTH" into "Socal Earth", and CSS `capitalize` leaves existing
     capitals alone and so changes nothing at all. And a separate field
     rather than restyling `title`, because that string is the hero's
     wordmark and its capitals are the stylisation there. */
  titleCase?: string;
  /* A SHORT DESCRIPTION WRITTEN FOR SHARING (2026-11-09), rather than the
     first 160 characters of `intro`, which cut mid-word — the Sprouts page
     advertised itself as ending "...and not be just ano". */
  metaDescription?: string;
  /* The share card's picture, when the `cover` is not usable as one — SoCal
     Earth's cover is an SVG, which the social platforms do not render. */
  ogImage?: string;
  disciplines: string[];
  intro: string;
  protected: boolean;
  sections: ProjectSection[];
  videos: string[];
  cover: string | null;
  images: ProjectImage[];
  pageData?: ProjectPageData;
};

/* The homepage grid's hover videos used to be listed here. They now live in
   `lib/gridLoops.ts`, as short muted loops served from the repo rather than
   full exports from the video CDN — see that file. The old map had also gone
   stale: its socal-earth entry pointed at a "No Sound" cut that is not on the
   blob store at all and had been 404ing. `HOVER_FALLBACK` went with it; it
   had no readers. */

export const projects = projectsData as Project[];

/** Path to an asset inside /public for a given project. */
export function assetPath(slug: string, file: string) {
  return `/assets/${slug}/${file}`;
}

export function getProject(slug: string): Project | undefined {
  return projects.find((p) => p.slug === slug);
}

export function getAllSlugs(): string[] {
  return projects.map((p) => p.slug);
}

/** Previous / next for in-page project navigation, wrapping around. */
export function getAdjacent(slug: string) {
  const i = projects.findIndex((p) => p.slug === slug);
  if (i === -1) return { prev: undefined, next: undefined };
  return {
    prev: projects[(i - 1 + projects.length) % projects.length],
    next: projects[(i + 1) % projects.length],
  };
}

/* IS THIS PATH A PROJECT PAGE? (2026-11-10)
   Project pages moved from /work/<slug> to /<slug>, so "am I on a project"
   is no longer a prefix test — a bare slug at the root looks exactly like
   /about or /work until you check it against the real list. Everything that
   used to ask `pathname.startsWith("/work/")` asks this instead.

   Takes the whole pathname rather than a slug so no caller has to remember
   to strip the leading slash, and so a nested path (/foo/bar) is rejected
   rather than silently matching on its first segment. */
export function projectSlugFromPath(pathname: string): string | null {
  const m = /^\/([^/]+)\/?$/.exec(pathname);
  if (!m) return null;
  const slug = m[1];
  return getProject(slug) ? slug : null;
}
