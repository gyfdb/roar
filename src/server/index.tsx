// turns paths into pages

import { renderToString } from "solid-js/web";
import { classIcons, index, newest, pageSlugs, recentUpdates, years } from "./data";
import { changelogFeed, updatesFeed } from "./feeds";
import type { Page } from "./layout";
import { ASSETS, Document } from "./layout";
import { ClassCatalog, EnumCatalog, Home, TypeCatalog } from "./pages/catalogs";
import { ClassNav, ClassPage, gatherClass } from "./pages/class";
import { Content, markdown, source } from "./pages/content";
import { ColorsPage, SearchDataPage } from "./pages/debug";
import { EnumNav, EnumPage, gatherEnum, TypePage } from "./pages/enum";
import { StatsPage } from "./pages/stats";
import { UpdatesNav, UpdatesPage, updatesIn } from "./pages/updates";

// ─ Pages ─────────────────────────────────────────────────────────────────────
function content(name: string, title: string, description: string, feed?: string): Page {
	return {
		path: `/${name}`,
		title,
		description,
		kind: "page",
		type: "page",
		feed,
		body: () => <Content title={title} html={markdown(source(name))} feed={feed} />,
	};
}

const page = { kind: "page", type: "page" } as const;
const section = { kind: "section" } as const;
const about = (name: string, type: string) => `Reference for the ${name} ${type}.`;

const updates = { type: "updates", description: "Updates to the Roblox engine API." } as const;

const list: Page[] = [
	{ path: "/", kind: "home", type: "page", body: () => <Home /> },
	{ path: "/class", ...section, type: "class", title: "Classes", description: "List of API classes.", body: () => <ClassCatalog /> },
	{ path: "/enum", ...section, type: "enum", title: "Enums", description: "List of API enums.", body: () => <EnumCatalog /> },
	{ path: "/type", ...section, type: "type", title: "Types", description: "List of API types.", body: () => <TypeCatalog /> },
	{
		path: "/updates",
		...section,
		...updates,
		title: "Updates",
		feed: "/updates.xml",
		nav: () => <UpdatesNav />,
		body: () => <UpdatesPage updates={recentUpdates({ months: 3 })} />,
	},
	...years.map((year): Page => ({
		path: `/updates/${year}`,
		kind: "page",
		...updates,
		title: year,
		nav: () => <UpdatesNav year={year} />,
		body: () => <UpdatesPage updates={updatesIn(newest, year)} year={year} />,
	})),

	...Object.keys(index.Class).map((name): Page => {
		let data: ReturnType<typeof gatherClass>;
		return {
			path: `/class/${pageSlugs.class.get(name)}`,
			kind: "page",
			type: "class",
			title: name,
			description: about(name, "class"),
			nav: () => <ClassNav name={name} data={(data ??= gatherClass(name))} />,
			body: () => <ClassPage name={name} data={(data ??= gatherClass(name))} />,
		};
	}),
	...Object.keys(index.Enum).map((name): Page => ({
		path: `/enum/${pageSlugs.enum.get(name)}`,
		kind: "page",
		type: "enum",
		title: name,
		description: about(name, "enum"),
		nav: () => <EnumNav data={gatherEnum(name)} />,
		body: () => <EnumPage name={name} data={gatherEnum(name)} />,
	})),
	...Object.keys(index.Type).map((name): Page => ({
		path: `/type/${pageSlugs.type.get(name)}`,
		kind: "page",
		type: "type",
		title: name,
		description: about(name, "type"),
		body: () => <TypePage name={name} />,
	})),

	content("about", "About", "About the Roblox API Reference."),
	content("search", "Search cheat sheet", "Cheat sheet for advanced searching."),
	content("changelog", "Changelog", "Summary of changes to the website.", "/changelog.xml"),
	content("404", "404", "File not found."),
	{ path: "/stats", ...page, title: "Statistics", description: "Aggregated statistics about the API.", body: () => <StatsPage pages={list.length} /> },
	{ path: "/debug/colors", ...page, type: "debug", title: "Colors", description: "Displays theme colors.", body: () => <ColorsPage /> },
	{ path: "/debug/search", ...page, type: "debug", title: "Search", description: "Renders the entire search database.", body: () => <SearchDataPage /> },
	{ path: "/debug/empty", ...page, type: "debug", title: "Empty", description: "This page intentionally left blank.", body: () => <article id="content" /> },
];

const pages = new Map(list.map((entry) => [entry.path, entry]));
export const paths = [...pages.keys()];

// ─ Files ─────────────────────────────────────────────────────────────────────
/** Which icon each class has, for the ones that aren't just their own name. */
function iconMap() {
	return JSON.stringify(
		Object.fromEntries(
			Object.entries(classIcons).filter(([name, [light, dark]]) => light !== name || dark !== name),
		),
	);
}

/** Names whose page had to be called something else. */
function redirects() {
	return Object.entries(pageSlugs)
		.flatMap(([section, slugs]) => [...slugs].map(([name, slug]) => [section, name.replace(/[<>]/g, ""), slug]))
		.filter(([, name, slug]) => name !== slug)
		.map(([section, name, slug]) => `/${section}/${name} /${section}/${slug} 302\n`)
		.join("");
}

/** Everything that isn't a page. */
export const files: Record<string, () => string> = {
	"/updates.xml": updatesFeed,
	"/changelog.xml": changelogFeed,
	"/icons.json": iconMap,
	"/_redirects": redirects,
};

// ─ Rendering ─────────────────────────────────────────────────────────────────
/** @param assets tags for the scripts and styles */
export function render(path: string, assets: string): string | undefined {
	const found = pages.get(path);
	if (!found) return undefined;
	const html = renderToString(() => <Document page={found} />);
	return `<!DOCTYPE html>${html.replace(ASSETS, () => assets)}`;
}
