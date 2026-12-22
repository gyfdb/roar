// pages for working on the site itself, nothing links to these

const colors = [
	...["canvas", "elevated", "recessed", "base", "tint", "control", "interact", "fill"],
	...["line", "line-strong", "hairline", "focus"],
	...["text-default", "text-strong", "text-subtle", "text-placeholder"],
	...["brand", "brand-ring", "brand-tint", "text-brand", "link"],
	...["accent-tint", "text-accent", "gold-tint", "text-gold"],
	...["success-tint", "text-success", "danger-tint", "text-danger"],
];

const Box = (props: { level: string }) => (
	<div class={`status-box ${props.level}`}>
		<span class="header">Lede.</span> Description.
	</div>
);

export const ColorsPage = () => (
	<article id="content">
		<header>
			<h1>Colors</h1>
		</header>
		<div class="swatches">
			{colors.map((name) => (
				<div style={`--swatch:var(--${name})`}>{name}</div>
			))}
		</div>
		<h2>Status boxes</h2>
		<div class="status-list">
			<Box level="high" />
			<Box level="medium" />
			<Box level="low" />
		</div>
		<h2>Text</h2>
		{[1, 2, 3, 4, 5, 6].map((n) => (
			<div innerHTML={`<h${n}>Heading ${n}</h${n}>`} />
		))}
		<p>
			Text, <a href="#top">a link</a>, <code>code</code>, <kbd>S</kbd> and tags:{" "}
			<span class="history-tag added">600</span> <span class="history-tag changed">601</span>{" "}
			<span class="history-tag removed">602</span>
		</p>
	</article>
);

// the client fills this in
export const SearchDataPage = () => (
	<article id="content">
		<header>
			<h1>Search</h1>
		</header>
		<p id="search-data">
			<noscript>Displaying search data requires JavaScript.</noscript>
		</p>
	</article>
);
