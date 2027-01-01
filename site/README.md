# Site

Static Astro build. Pages are prerendered from `../generated/catalog.json` and
`../data/categories.yaml`; the search box is a React island that calls the [API](../api). `/feed.xml` is an RSS feed of
the 50 most recently added tools, ordered by the `addedAt` the refresh keeps in the catalog.

`/changes/` lists the latest 200 entries of `../generated/events.json` by day, and
`/changes/feed.xml`, `/tools/<slug>/feed.xml` and `/categories/<key>/feed.xml` carry the latest 50
of the whole catalog, one tool and one category. On the page and in the catalog and category feeds,
the tools added on the same day form one entry ("298 tools added: ..."), listed after that day's other
changes, so a batch import does not bury them; a day with a single addition keeps its normal line,
and a tool's own feed is never grouped. Each item has a stable `guid` (the event, or the day for a
group of additions), so a reader does not show it twice when its commit link is filled in later.

`/compare/<a>-vs-<b>/` puts two tools side by side. A pair gets a page when the two sit on a
`replaces` edge or share a target, and when at least one of those relations carries a note;
archived repositories are left out. The slug pair is alphabetical, so a pair has one URL and
`/compare/<b>-vs-<a>/` is not a second copy of it: it answers 301 to the canonical spelling,
keeping the locale prefix. `pnpm build` writes the reversed spellings to
`generated/redirects.conf`, an nginx `map` the image drops in `conf.d`, and `nginx.conf` looks
the pair segment up in it. Only a pair that has a page is in the table, so an unknown one still
answers 404, and no canonical URL is a key, so a redirect never chains.

A category merged into another keeps its URLs: `/categories/<old>/` and everything under it answer
301 to the same path under the category that took its tools, in every locale. The pairs come from
`data/category-redirects.yaml`, which `pnpm validate` checks, and land in a second `map` in the same
file. A renamed tool keeps its URLs the same way: `data/tool-redirects.yaml` gives the old slug, the
tool that took it and the day the redirect ends. `pnpm build` writes the entries still active on
the build day to a third `map`, and nginx answers 301 on `/tools/<old>/` (every locale, with its
feed), `/tools/<old>.md`, `/og/tools/<old>.png`, `/badge/<old>.json` and the comparisons the new
tool is in, whichever side the old slug is on. An entry past its `until` is left out at the next
deploy. All of these redirects belong to nginx; `pnpm dev` and `pnpm preview` serve those URLs as 404.

```bash
pnpm install
pnpm dev
```

`PUBLIC_API_URL` sets the API the search calls, `/api` by default: the search calls the API on
the site's own origin, where the reverse proxy strips the prefix. It is read at build time.

`pnpm dev` proxies `/api` to the live site. Point `API_PROXY_TARGET` at another origin to use a
different instance, for example one that serves the API under `/api` locally.

The image is built from the repository root, because the build reads the catalog:

```bash
docker build -f site/Dockerfile -t awesome-alternatives-site .
docker run -p 8080:8080 awesome-alternatives-site
```

A release builds with `--build-arg PREVIOUS_IMAGE=ghcr.io/<owner>/site:latest`, and
`scripts/carry-assets.sh` adds the `/_astro/` files of that image to the new one, until a week after
the last release that built them. During a rollout, and for a tab left open, a page from one version
can then load its hashed assets from a pod running another. `/_astro/` is served as immutable and
everything else with `Cache-Control: no-cache`, so a browser revalidates a page before reusing it.
Without the build argument the image holds only its own assets.

nginx serves it on port 8080, with `/healthz` for probes. A page URL without its trailing slash
answers 301 to the slashed one, so every page lives at a single URL.

The image keeps only the gzip copy of each text file (`gzip_static always`), next to an empty
file of the same name that lets nginx resolve `index.html` and directory redirects. nginx
decompresses the copy on the fly (`gunzip on`) for a client that does not accept gzip. Keeping
both copies doubled the image. `scripts/smoke-image.sh <base-url>` checks a running image answers
the same body with and without gzip; CI runs it on every build.

`pnpm build` also writes `sitemap-index.xml` and fails when the sitemap misses a tool, a target or a
comparison from `generated/catalog.json`.

The Content-Security-Policy is split in two. Astro writes most of it as a `<meta>` tag on every
page (`security.csp` in `astro.config.mjs`, directives in `src/lib/csp.ts`), because only the
build knows the hashes of the inline scripts and styles it emits for islands. `connect-src`
follows `PUBLIC_API_URL`. What a `<meta>` policy cannot carry, `frame-ancestors`, is sent by
nginx along with the other security headers in `security-headers.conf`.
