import type { JSX } from "solid-js";
import { Glyph } from "../icons";
import { headScript, visibilityStyle } from "../settings";
import { LINKS, SITE_URL, TITLE } from "../site";

export interface Page {
	path: string;
	/** Goes in front of the site's title */
	title?: string;
	description?: string;
	kind: "home" | "section" | "page";
	type: "class" | "enum" | "type" | "updates" | "debug" | "page";
	/** Path of the page's rss feed */
	feed?: string;
	/** Contents of the panel on the left */
	nav?: () => JSX.Element;
	body: () => JSX.Element;
}

/** Gets swapped for the scripts and styles, which only the build knows. */
export const ASSETS = '<meta name="assets">';

// ─ Parts ─────────────────────────────────────────────────────────────────────
const sections = [
	["/class", "Classes"],
	["/enum", "Enums"],
	["/type", "Types"],
	["/updates", "Updates"],
];

const Focuser = (props: { focus: string; icon: "nav" | "search" | "close" | "settings"; label: string; js?: boolean }) => (
	<label
		for={`focus-${props.focus}`}
		class={`${props.focus}-focuser runner-item${props.js ? " js" : ""}`}
		title={props.label}
	>
		<span class="runner-icon">
			<Glyph name={props.icon} />
		</span>
	</label>
);

const Logo = () => (
	<a class="runner-icon logo" href="/" title={TITLE}>
		<img src="/favicon.svg" alt="" />
	</a>
);

// reversed, see component/collapsing-title.scss
const SiteTitle = () => (
	<h1 class="runner-button">
		<a class="collapsing-title" href="/">
			<span />
			<span>Reference</span>
			<span>API</span>
			<span>Roblox</span>
		</a>
	</h1>
);

const Outside = (props: { href: string; class?: string; children: JSX.Element }) => (
	<a class={props.class} href={props.href} target="_blank" rel="external">
		{props.children}
	</a>
);

const PanelStates = () => (
	<>
		{["none", "nav", "root", "search", "settings"].map((name) => (
			<input type="radio" class="panel-state" name="focused-panel" id={`focus-${name}`} checked={name === "none"} />
		))}
	</>
);

const RootPanel = () => (
	<section id="root-panel" class="panel left hide-standard">
		<header class="prime stick">
			<Focuser focus="nav" icon="nav" label="Contents" />
			<Logo />
			<SiteTitle />
			<Focuser focus="none" icon="close" label="Close" />
		</header>
		<section>
			<h2>Engine API</h2>
			<ul>
				{sections.map(([href, name]) => (
					<li>
						<a href={href}>{name}</a>
					</li>
				))}
			</ul>
			<h2>Website</h2>
			<ul>
				<li><a href="/about">About</a></li>
				<li><a href="/search">Search</a></li>
				<li><a href="/stats">Statistics</a></li>
				<li><a href="/changelog">Changelog</a></li>
				<li><Outside href={LINKS.repo}>Develop</Outside></li>
				<li><Outside href={LINKS.issues}>Issues</Outside></li>
			</ul>
			<h2>Related</h2>
			<ul>
				<li><Outside href={LINKS.creatorhub}>Creator Hub</Outside></li>
				<li><Outside href={LINKS.roblox}>Roblox</Outside></li>
			</ul>
		</section>
	</section>
);

const Header = (props: { nav: boolean; path: string }) => (
	<header id="root-header" class="prime stick">
		<Focuser focus={props.nav ? "nav" : "root"} icon="nav" label="Contents" />
		<Logo />
		<SiteTitle />
		<nav class="runner-item">
			{sections.map(([href, name]) => (
				<a href={href} aria-current={`${props.path}/`.startsWith(`${href}/`) ? "page" : undefined}>
					{name}
				</a>
			))}
		</nav>
		<aside id="search" class="runner-item">
			<form id="search-form" class="runner-item js">
				<label class="runner-button">
					<input id="search-input" type="search" placeholder="Press S to search" aria-label="Search" />
				</label>
			</form>
			<noscript>
				<span id="no-search">Searching requires JavaScript.</span>
			</noscript>
		</aside>
		<Focuser focus="search" icon="search" label="Search" />
		<Focuser focus="none" icon="close" label="Close" />
		<Focuser focus="settings" icon="settings" label="Settings" js />
	</header>
);

const NavPanel = (props: { children: JSX.Element }) => (
	<nav id="nav-panel" class="panel left except standard">
		<header class="prime stick">
			<label for="focus-root" class="root-focuser runner-button">
				<h2 class="link">← Reference</h2>
			</label>
			<Focuser focus="none" icon="close" label="Close" />
		</header>
		<section>{props.children}</section>
	</nav>
);

// the client renders the settings into this
const SettingsPanel = () => (
	<section id="settings-panel" class="panel right js">
		<header class="prime stick">
			<h2 class="runner-button">Settings</h2>
			<Focuser focus="none" icon="close" label="Close" />
		</header>
		<section />
	</section>
);

const Footer = () => (
	<footer id="root-footer" class="prime">
		<nav>
			<a href="/">Main</a>
			<a href="/updates">Updates</a>
			<a href="/about">About</a>
			<a href="/search">Search</a>
			<a href="/stats">Stats</a>
			<a href="/changelog">Changelog</a>
			<Outside href={LINKS.repo}>Develop</Outside>
			<Outside href={LINKS.issues}>Issues</Outside>
			<Outside href={LINKS.creatorhub}>CreatorHub</Outside>
			<Outside href={LINKS.roblox}>Roblox</Outside>
		</nav>
		<span class="license">
			Website is licensed under <a href="/about#licenses">CC BY-SA-4.0</a>.
		</span>
		<span class="publication">
			<Glyph name="ana" /> 2018–2024 <a href={LINKS.author}>Anaminus</a>
		</span>
	</footer>
);

// ─ Document ──────────────────────────────────────────────────────────────────
export function Document(props: { page: Page }) {
	const { page } = props;
	const title = page.title ? `${page.title} | ${TITLE}` : TITLE;
	const description = page.description ?? "Reference for the Roblox engine API.";
	return (
		<html class="Auto" lang="en-us" dir="ltr">
			<head>
				<meta charset="utf-8" />
				<meta name="viewport" content="minimum-scale=1, initial-scale=1, width=device-width" />
				<title>{title}</title>
				<meta name="description" content={description} />
				<meta name="twitter:card" content="summary" />
				<meta property="og:type" content="website" />
				<meta property="og:title" content={title} />
				<meta property="og:description" content={description} />
				<meta property="og:image" content={`${SITE_URL}/favicon-512x512.png`} />
				<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
				<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
				<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
				{page.feed && <link rel="alternate" type="application/rss+xml" href={page.feed} />}
				<script innerHTML={headScript} />
				<style innerHTML={visibilityStyle()} />
				<meta name="assets" />
			</head>
			<body id="top" class={`kind-${page.kind} type-${page.type}`}>
				<PanelStates />
				<RootPanel />
				<Header nav={!!page.nav} path={page.path} />
				<main id="root-main" class="prime">
					{page.nav && <NavPanel>{page.nav()}</NavPanel>}
					{page.body()}
				</main>
				<div class="top-nav">
					<a href="#top" aria-label="Top" />
				</div>
				<SettingsPanel />
				<Footer />
			</body>
		</html>
	);
}
