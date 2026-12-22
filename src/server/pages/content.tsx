// pages written in markdown

import { readFileSync } from "node:fs";
import { Marked } from "marked";
import { Feed } from "../components/common";

const slug = (text: string) =>
	text
		.toLowerCase()
		.replace(/<[^>]*>|&\w+;/g, "")
		.replace(/[^\w\- ]/g, "")
		.replaceAll(" ", "-");

const marked = new Marked({
	renderer: {
		heading({ tokens, depth }) {
			const html = this.parser.parseInline(tokens);
			return `<h${depth} id="${slug(html)}">${html}</h${depth}>\n`;
		},
		link({ href, tokens }) {
			const outside = href.startsWith("http") ? ' rel="external" target="_blank"' : "";
			return `<a href="${href}"${outside}>${this.parser.parseInline(tokens)}</a>`;
		},
	},
});

export const markdown = (text: string) => marked.parse(text, { async: false });
export const source = (name: string) => readFileSync(`src/content/${name}.md`, "utf8").replaceAll("\r\n", "\n");

export const Content = (props: { title: string; html: string; feed?: string }) => (
	<article id="content">
		<header>
			<h1>
				{props.feed && <Feed href={props.feed} />}
				{props.title}
			</h1>
		</header>
		<div innerHTML={props.html} />
	</article>
);
