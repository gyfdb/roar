import type { JSX } from "solid-js";
import { Glyph } from "../../icons";
import type { Update, Version as VersionInfo } from "../data";
import { updateLink, versionString } from "../data";

/**
 * Number of elements next to a heading. The client recounts what `of` selects
 * when settings hide some of them.
 */
export const Count = (props: { n: number; of?: string }) => (
	<span class="element-count" data-count={props.of}>
		{props.n}
	</span>
);

export const Feed = (props: { href: string }) => (
	<a class="runner-icon heading-icon" title="RSS feed" href={props.href}>
		<Glyph name="feed" />
	</a>
);

/** Docs that are already html, or a note that there's none. */
export const Docs = (props: { html?: string }) =>
	props.html?.trim() ? (
		<div class="docs" innerHTML={props.html} />
	) : (
		<div class="docs">
			<span class="no-desc" />
		</div>
	);

export const Tags = (props: { of: string[] }) => (
	<>{props.of.length > 0 && <div class="tags">Tags: [{props.of.join(", ")}]</div>}</>
);

export const Pair = (props: { name: string; children: JSX.Element }) => (
	<tr class="pair">
		<th class="name">{props.name}</th>
		<td class="value">{props.children}</td>
	</tr>
);

export const Version = (props: { of: VersionInfo }) => (
	<span class="version">
		<span class="prefix">v</span>
		<span class="gen">{props.of.Gen}</span>
		<span class="sep">.</span>
		<span class="ver">{props.of.Version}</span>
		<span class="sep">.</span>
		<span class="patch">{props.of.Patch}</span>
		<span class="sep">.</span>
		<span class="commit">{props.of.Commit}</span>
	</span>
);

export const Time = (props: { date: string }) => (
	<time datetime={props.date}>{props.date.slice(0, 16).replace("T", " ")}</time>
);

/** When an update came out, and a permanent link to it. */
export const UpdateHeading = (props: { of: Update }) => (
	<>
		<span class="change-list-toggle">
			<Time date={props.of.Date} /> (<Version of={props.of.Version} />)
		</span>{" "}
		<a class="permalink" title="Permanent link" href={updateLink(props.of)}>
			<span class="guid">{props.of.GUID}</span>
		</a>
	</>
);

export const updateTitle = (update: Update) =>
	`${update.Date}\n${versionString(update.Version)}\n${update.GUID}`;
