# roar

Generates the Roblox API Reference, a website with every class, enum and type in the Roblox engine and how they've changed since 2011.

This is a port of [Anaminus' roar](https://github.com/robloxapi/roar), which is Go and Hugo. I wanted it on Cloudflare, so the generator is Rust now and the site is [Solid](https://www.solidjs.com).

## Running it

You'll need Rust, git, [Bun](https://bun.sh) and Node 22.19 or newer. Everything runs on Bun other than the upload, Cloudflare's CLI wants Node for that.

```powershell
bun install
bun run generate
bun run dev
```

`bun run generate` gets the latest API and docs, and has to run at least once before anything else works. Only the last few builds and anything newer than what's in `data/history.json.gz` get downloaded, so keep that file committed. Starting over with `--fresh` means going through every build Roblox ever put out.

The other sources can be local folders too, see `bun run generate --help`.

## Deploying

```powershell
bunx cf auth login
bun run deploy
```

It goes to [rapi.barkafterbark.com](https://rapi.barkafterbark.com). To put it somewhere else, change both `src/site.ts` and `cloudflare.config.ts`.

## Updating

`.github/workflows/update.yml` does it. Every 3 hours it looks for new builds, docs or icons, and if there's anything it generates, tests, deploys and commits the new history. Pushing to `main` deploys too.

It needs two repository secrets:

- `CLOUDFLARE_API_TOKEN`, made from the "Edit Cloudflare Workers" template
- `CLOUDFLARE_ACCOUNT_ID`, which `bunx cf auth whoami` shows

The site has a `sources.json` with the commits it was made from, that's how it knows if something's new. Deploying by hand leaves that out, so the next check deploys again.

Builds come from [setup-rbxcdn's archive](https://github.com/setup-rbxcdn/build-archive). It's a fork of [RobloxAPI's](https://github.com/RobloxAPI/build-archive) with builds that one missed, and proper dumps for 0.726 to 0.729. If a dump older than the last few builds ever gets fixed, run the workflow by hand with "Go through every build again" on.

## How it works

- `generator` turns API dumps, creator docs and Studio's icons into `data`, plus the search database.
- `src/server` has every page as Solid components. `plugins/prerender.ts` runs them during the build, so what gets deployed is only html.
- `src/client` is what runs in the browser: search, settings and a few things that make pages nicer.
- `src/styles` has the looks, going by my Aalto design system. The colors are in `themes`, and `/debug/colors` shows them.
- `src/search` is the query language and database reader, tests are in `test`.

`bun run check` and `bun test` check the site, `cargo test` in `generator` checks the rest.

## License

MIT, same as the original. The content of the website is [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and the docs on it come from [creator-docs](https://github.com/Roblox/creator-docs).
