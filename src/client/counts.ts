// recounts what's left on the page after settings hide some of it

import { createEffect, createRoot, on } from "solid-js";
import { defaults } from "../settings";
import { hiddenStatuses, settings } from "./settings";

const visible = (selector: string) =>
	[...document.querySelectorAll(selector)].filter((element) => getComputedStyle(element).display !== "none").length;

function update() {
	// backwards, so anything nested gets hidden before what it's in
	const hideable = [...document.querySelectorAll<HTMLElement>("[data-hide-with]")].reverse();
	for (const element of hideable) element.hidden = false;
	for (const element of hideable) element.hidden = visible(element.dataset.hideWith!) === 0;

	for (const element of document.querySelectorAll<HTMLElement>("[data-count]")) {
		element.textContent = String(visible(element.dataset.count!));
	}
}

export function initCounts() {
	createRoot(() => {
		// it's already right when nothing is hidden
		const untouched = settings.SecurityIdentity === defaults.SecurityIdentity && hiddenStatuses().length === 0;
		createEffect(on(() => [settings.SecurityIdentity, ...hiddenStatuses()], update, { defer: untouched }));
	});

	const filter = document.querySelector<HTMLInputElement>("#history .filter-input");
	filter?.addEventListener("change", update);
	if (filter?.checked) update(); // browsers remember it
}
