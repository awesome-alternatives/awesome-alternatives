# Changelog

All notable changes to `api` will be documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/).

## [2027.1.6] - 2027-01-02

### Breaking Changes

- feat(catalog)!: rename banned to delisted (#645)

## [2027.1.5] - 2027-01-02

### Refactoring

- refactor: resolve two SonarQube new-code issues (#644)

## [2027.1.4] - 2027-01-01

### Bug Fixes

- perf(api): compute the catalog vectors when the image is built (#638)

## [2027.1.3] - 2027-01-01

### Bug Fixes

- perf(ci): build the site image once and cache API dependencies (#636)

## [2027.1.2] - 2027-01-01

### Bug Fixes

- fix(api): read advisories that carry both url and html_url (#634)

## [0.28.2] - 2026-12-08

### Bug Fixes

- fix(api): return no tools for a query nothing in the catalog answers (#548)

## [0.28.1] - 2026-12-05

### Bug Fixes

- fix(api): bump dependencies to clear cargo audit advisories (#550)

## [0.28.0] - 2026-10-10

### Features

- feat(api): accept a merged category slug in the category filter (#427)

## [0.27.1] - 2026-10-10

### Bug Fixes

- fix(runner): push with the private app so the public one only reads (#417)

## [0.27.0] - 2026-10-10

### Features

- feat(search): filter on how a tool deploys (#411)

## [0.26.0] - 2026-10-07

### Features

- feat(catalog): let an entry be banned with a reason (#398)

## [0.25.1] - 2026-10-07

### Bug Fixes

- fix(api): use try_update in tests, fetch_update is deprecated (#402)

## [0.25.0] - 2026-10-06

### Features

- feat(api): read GitHub with the dispatch app's installation token (#383)

## [0.24.0] - 2026-10-06

### Features

- feat: relicense the code under AGPL-3.0 and the catalog data under CC BY-SA 4.0 (#345)

## [0.23.0] - 2026-10-06

### Features

- feat: rank maintainer-verified tools first within the same fit (#339)

## [0.22.0] - 2026-10-05

### Features

- feat(api): accept releases read from a package registry (#318)

## [0.21.0] - 2026-10-05

### Features

- feat(api): read search qualifiers in Portuguese, Japanese and Indonesian (#305)

## [0.20.1] - 2026-09-26

### Bug Fixes

- perf(api): rebuild the search index only for what changed, and let searches through between batches (#253)

## [0.20.0] - 2026-09-26

### Features

- feat(api): serve the catalog as an MCP server at /api/mcp (#236)

## [0.19.0] - 2026-09-25

### Features

- feat(site): say whether an owner is an organisation or a person (#231)

## [0.18.1] - 2026-09-25

### Bug Fixes

- fix(api): bound the search caches by bytes and hash queries into their keys (#218)

## [0.18.0] - 2026-09-25

### Features

- feat: show the star sparkline in search results and tool lists (#212)

## [0.17.1] - 2026-09-25

### Bug Fixes

- fix(api): finish a refresh dispatch even when its request is dropped (#194)

## [0.17.0] - 2026-09-25

### Features

- feat(api): serve a tool's daily history from TimescaleDB (#185)

## [0.16.4] - 2026-09-24

### Bug Fixes

- fix(security): allowlist URL schemes, cap upstream bodies, pin base images, ignore .env (#182)

## [0.16.3] - 2026-09-24

### Bug Fixes

- fix(api): cap the cost of search per /64, per process and per day of Jev calls (#181)

## [0.16.2] - 2026-09-24

### Bug Fixes

- fix(api): shed search load beyond a concurrency limit and time out slow requests (#180)

## [0.16.1] - 2026-09-24

### Bug Fixes

- fix(api): rate-limit the detail routes and never cache a GitHub refusal as no advisories (#179)

## [0.16.0] - 2026-09-24

### Features

- feat(catalog): say how a self-hosted tool is deployed (#168)

## [0.15.0] - 2026-09-24

### Features

- feat(api): trigger a targeted refresh on a release webhook or a maintainer's OIDC call (#166)

## [0.14.0] - 2026-09-24

### Features

- feat: search by what a tool can do, with each result saying which asked-for capabilities it has (#158)

## [0.13.1] - 2026-09-24

### Refactoring

- refactor(api): let the cache own the read-through for search (#155)

## [0.13.0] - 2026-09-24

### Features

- feat: link each replacement to the replacing project's official migration guide (#153)

## [0.12.0] - 2026-09-23

### Features

- feat: turn maintained, self-hostable and open source in a query into filters the page applies (#141)

## [0.11.0] - 2026-09-23

### Features

- feat: let a closed product be a target, starting with AI coding and chat tools (#140)

## [0.10.0] - 2026-09-23

### Features

- feat: page search results instead of claiming a count that is not on screen (#124)

## [0.9.0] - 2026-09-23

### Features

- feat(api): page GET /v1/tools instead of answering with the whole catalog (#119)

## [0.8.2] - 2026-09-23

### Bug Fixes

- fix(api): let only the configured origins read an API response (#106)

## [0.8.1] - 2026-09-22

### Bug Fixes

- fix(api): honour X-Forwarded-For only from a trusted peer (#100)

## [0.8.0] - 2026-09-22

### Features

- feat(api): search the catalog in any language the site speaks (#86)

## [0.7.0] - 2026-09-22

### Features

- feat(api): share the README, security and search caches through Valkey (#58)

## [0.6.1] - 2026-09-22

### Bug Fixes

- perf(api): embed the catalog in batches and bound the detail caches by bytes (#50)

## [0.6.0] - 2026-09-22

### Features

- feat(catalog): verify through an .awesome-alternatives file and list monorepo tools by path (#47)

## [0.5.1] - 2026-09-22

### Bug Fixes

- fix(site): handle API failures and missing JavaScript in search (#43)

## [0.5.0] - 2026-09-22

### Features

- feat(api): serve each tool's README and security report (#33)

## [0.4.0] - 2026-09-22

### Features

- feat(site): brutalist redesign, with repository topics on tool pages (#28)

## [0.3.0] - 2026-09-22

### Features

- feat(api): search with a local embedding model, Jev only as a fallback (#9)

## [0.2.1] - 2026-09-22

### Bug Fixes

- fix(api): keep Cargo.lock in step with the released version (#7)

## [0.2.0] - 2026-09-22

### Features

- feat(api): serve the catalog with Jev-backed natural-language search (#3)
