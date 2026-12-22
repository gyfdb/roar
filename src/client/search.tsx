import { createEffect, createMemo, createRoot, createSignal, For, Match, Show, Switch } from "solid-js";
import { render } from "solid-js/web";
import { docLink, hubLink } from "../links";
import type { Row } from "../search/database";
import type { Query } from "../search/query";
import { parse, plain } from "../search/query";
import type { Result } from "../search/search";
import { search } from "../search/search";
import { isSecured } from "../settings";
import type { Loaded } from "./database";
import { loadDatabase } from "./database";
import { RowLink, rowSecurities, rowStatuses } from "./entity";
import { focusPanel, isHere } from "./page";
import { hiddenStatuses, settings } from "./settings";

const DELAY = 500;       // ms to wait after typing
const LIMIT = 50;

// ─ State ─────────────────────────────────────────────────────────────────────
interface Search {
	text: string;
	query?: Query;
	results?: Result[];
	loaded?: Loaded;
	error?: string;
}

const [current, setCurrent] = createSignal<Search>();

async function find(text: string): Promise<Search> {
	try {
		const loaded = await loadDatabase();
		let query: Query;
		try {
			query = parse(text);
		} catch {
			query = plain(text);
		}
		return { text, query, loaded, results: search(loaded.db, query) };
	} catch (error) {
		console.error(error);
		return { text, error: error instanceof Error ? error.message : "Something went wrong." };
	}
}

async function show(text: string) {
	if (!text) {
		setCurrent(undefined);
		return;
	}
	const pending: Search = { text };
	setCurrent(pending);
	const found = await find(text);
	// could've been closed or changed by now
	if (current() === pending) setCurrent(found);
}

function isVisible(row: Row) {
	const statuses = rowStatuses(row);
	return !hiddenStatuses().some((name) => statuses.includes(name)) && !isSecured(settings.SecurityIdentity, rowSecurities(row));
}

// ─ Results ───────────────────────────────────────────────────────────────────
function Results() {
	const shown = createMemo(() => {
		const visible = current()?.results?.filter((result) => !("row" in result) || isVisible(result.row));
		const limit = current()?.query?.limit;
		return visible?.slice(0, limit === undefined || Number.isNaN(limit) ? LIMIT : Math.max(0, limit));
	});
	const click = (event: MouseEvent) => {
		const link = (event.target as Element).closest("a");
		if (link && isHere(link)) setCurrent(undefined);
	};
	return (
		<Show when={current()}>
			{(state) => (
				<section id="search-results" onClick={click}>
					<h2>Search results {shown() && `(${shown()!.length})`}</h2>
					<div>{state().text}</div>
					<Switch fallback={<p>Searching...</p>}>
						<Match when={state().error}>
							<p>Error: {state().error}</p>
						</Match>
						<Match when={shown()}>
							{(results) => (
								<ul>
									<For each={results()} fallback={<i>No results found.</i>}>
										{(result) => (
											<li title={`score: ${result.score}`}>
												{"row" in result ? (
													<RowLink row={result.row} icons={state().loaded!.icons} />
												) : (
													String(result.value)
												)}
											</li>
										)}
									</For>
								</ul>
							)}
						</Match>
					</Switch>
				</section>
			)}
		</Show>
	);
}

// ─ Page ──────────────────────────────────────────────────────────────────────
/** Shows ?q= from the address, or goes to the first result if there's a go. */
async function searchAddress() {
	const params = new URLSearchParams(location.search);
	const text = params.get("q");
	if (!text) return;
	const go = params.get("go") ?? (params.has("devhub") ? "hub" : undefined);
	const links = { hub: hubLink, doc: docLink } as Record<string, typeof hubLink>;
	if (go && Object.hasOwn(links, go)) {
		const first = (await find(text)).results?.find((result) => "row" in result && isVisible(result.row));
		if (first && "row" in first) {
			location.href = links[go](first.row.type, first.row.primary, first.row.secondary);
			return;
		}
	}
	await show(text);
}

export function initSearch() {
	const main = document.getElementById("root-main")!;
	const form = document.getElementById("search-form") as HTMLFormElement;
	const input = document.getElementById("search-input") as HTMLInputElement;
	const container = document.createElement("div");
	container.className = "search-container";
	main.before(container);
	render(() => <Results />, container);
	createRoot(() =>
		createEffect(() => {
			main.hidden = !!current();
			container.hidden = !current();
		}),
	);

	const focus = () => {
		focusPanel("search");
		input.focus();
		input.select();
	};
	let timer: ReturnType<typeof setTimeout>;
	const searchNow = () => {
		clearTimeout(timer);
		if (input.value !== (current()?.text ?? "")) void show(input.value);
	};

	document.addEventListener("keydown", (event) => {
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		const typing = (event.target as Element).closest?.("input:not([type=radio], [type=checkbox]), select, textarea");
		if (event.key === "Escape" && document.activeElement === input) {
			clearTimeout(timer);
			setCurrent(undefined);
			input.blur();
			focusPanel("none");
		} else if (event.key.toLowerCase() === "s" && !typing) {
			event.preventDefault();
			focus();
		}
	});
	input.addEventListener("focus", () => {
		focusPanel("search");
		searchNow();
	});
	input.addEventListener("input", () => {
		clearTimeout(timer);
		timer = setTimeout(searchNow, DELAY);
	});
	for (const state of document.querySelectorAll<HTMLInputElement>("input[name=focused-panel]")) {
		state.addEventListener("change", () => (state.id === "focus-search" ? focus() : setCurrent(undefined)));
	}

	// go to the first result
	form.addEventListener("submit", (event) => {
		event.preventDefault();
		container.querySelector("a")?.click();
	});

	if (input.value) {
		focus(); // kept from before a reload
	} else {
		void searchAddress();
	}
}
