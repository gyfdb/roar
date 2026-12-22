import { SITE_URL } from "../site";
import type { Update } from "./data";
import { changeEntity, changeType, recentUpdates, summarizeChanges, updateLink, versionString } from "./data";
import { markdown, source } from "./pages/content";

const escape = (text: string) =>
	text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const absolute = (html: string) => html.replaceAll('href="/', `href="${SITE_URL}/`);

interface Item {
	title: string;
	link: string;
	description: string;
	guid: string;
	date: Date;
	html: string;
}

function feed(title: string, description: string, page: string, path: string, items: Item[]) {
	const body = items.map(
		(item) => `
		<item>
			<title>${escape(item.title)}</title>
			<link>${SITE_URL}${item.link}</link>
			<description>${escape(item.description)}</description>
			<guid isPermaLink="false">${item.guid}</guid>
			<pubDate>${item.date.toUTCString()}</pubDate>
			<content:encoded><![CDATA[${absolute(item.html)}]]></content:encoded>
		</item>`,
	);
	return `<?xml version="1.0" encoding="utf-8" standalone="yes" ?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
	<channel>
		<title>${title}</title>
		<link>${SITE_URL}${page}</link>
		<description>${description}</description>
		<language>en-us</language>
		<atom:link href="${SITE_URL}${path}" rel="self" type="application/rss+xml"/>${body.join("")}
	</channel>
</rss>
`;
}

function updateHtml(update: Update) {
	const items = summarizeChanges(update).map((change) => {
		const { type, primary, secondary } = changeEntity(change);
		const name = escape(secondary ? `${primary}.${secondary}` : primary);
		return `<li><a href="${updateLink(update)}-${change.Index}">${changeType(change)} ${type} ${name}</a></li>`;
	});
	return `<ul>${items.join("")}</ul><a href="${updateLink(update)}">All changes</a>`;
}

export const updatesFeed = () =>
	feed(
		"Roblox API Reference",
		"Updates to Roblox engine API.",
		"/updates",
		"/updates.xml",
		recentUpdates({ years: 1 })
			.filter((update) => update.ChangesCount > 0)
			.map((update) => ({
				title: versionString(update.Version),
				link: updateLink(update),
				description: `${update.ChangesCount} revision${update.ChangesCount === 1 ? "" : "s"} to the API.`,
				guid: update.GUID,
				date: new Date(update.Date),
				html: updateHtml(update),
			})),
	);

export const changelogFeed = () => {
	const [text, links] = [source("changelog"), source("changelog").match(/^\[[^\]]+\]: .*$/gm) ?? []];
	return feed(
		"Roblox API Reference Changelog",
		"Changes to the Roblox API Reference website.",
		"/changelog",
		"/changelog.xml",
		text
			.split(/^## /m)
			.filter((section) => /^\d{4}-\d\d-\d\d\n/.test(section))
			.map((section) => {
				const date = section.slice(0, 10);
				return {
					title: date,
					link: `/changelog#${date}`,
					description: `Changes on ${date}.`,
					guid: `changelog-${date}`,
					date: new Date(date),
					// links can be defined anywhere in the page
					html: markdown(`${section.slice(11)}\n\n${links.join("\n")}`),
				};
			}),
	);
};
