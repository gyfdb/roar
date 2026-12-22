// makes parts of the page do things

import { storage } from "./settings";

// ─ Panels ────────────────────────────────────────────────────────────────────
export function focusPanel(name: "none" | "search") {
	(document.getElementById(`focus-${name}`) as HTMLInputElement).checked = true;
}

// same as $small and $standard in src/styles/_shared.scss
const small = matchMedia("(max-width: 673px)");
const standard = matchMedia("(min-width: 1111.01px)");

function initPanels() {
	// panels cover everything on small screens, so get out of the way of links
	document.querySelector("#nav-panel > section")?.addEventListener("click", (event) => {
		const link = (event.target as Element).closest("a");
		if (small.matches && link && isHere(link)) focusPanel("none");
	});
	standard.addEventListener("change", () => {
		const settings = document.getElementById("focus-settings") as HTMLInputElement;
		if (standard.matches && !settings.checked) focusPanel("none");
	});
}

/** Whether a link goes somewhere on this page. */
export const isHere = (link: HTMLAnchorElement) =>
	link.origin === location.origin && link.pathname === location.pathname;

// ─ Classes ───────────────────────────────────────────────────────────────────
function initClassSort() {
	const inputs = [...document.querySelectorAll<HTMLInputElement>("input[name=class-sort]")];
	if (!inputs.length) return;

	const lists = [...document.querySelectorAll(".class-container")].map((container) => {
		const tree = container.querySelector(".class-tree")!;
		const items = [...tree.querySelectorAll("li")].map((item) => ({
			item,
			parent: item.parentElement!,
			name: item.querySelector(".entity-link")!.textContent!.trim(),
		}));
		// present classes only give the removed ones some context
		const named = items
			.filter(({ item }) => container.id !== "removed-classes" || item.querySelector(":scope > .removed"))
			.sort((a, b) => a.name.localeCompare(b.name));
		return { tree, items, named };
	});

	const sort = (by: string) => {
		for (const { tree, items, named } of lists) {
			tree.replaceChildren();
			if (by === "Name") {
				tree.append(...named.map(({ item }) => item));
			} else {
				for (const { item, parent } of items) parent.append(item);
			}
		}
	};

	for (const input of inputs) {
		input.addEventListener("change", () => {
			sort(input.value);
			storage.set("ClassSort", input.value);
		});
	}
	const stored = storage.get("ClassSort");
	const current = inputs.find((input) => (stored ? input.value === stored : input.checked)) ?? inputs[0];
	current.checked = true;
	if (current.value !== "Tree") sort(current.value);
}

// ─ Updates ───────────────────────────────────────────────────────────────────
function initUpdates() {
	const expand = document.getElementById("expand-all") as HTMLInputElement | null;
	if (!expand) return;
	const updates = document.querySelectorAll<HTMLDetailsElement>("#update-list details");
	const reveal = () => {
		const target = document.getElementById(location.hash.slice(1));
		const update = target?.closest("details");
		if (!target || !update) return;
		update.open = true;
		target.scrollIntoView();
	};
	const expandAll = () => {
		for (const update of updates) update.open = expand.checked;
	};
	expand.addEventListener("change", expandAll);
	addEventListener("hashchange", reveal);
	if (expand.checked) expandAll();
	reveal();
}

export function initPage() {
	initPanels();
	initClassSort();
	initUpdates();
}
