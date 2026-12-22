import type { JSX } from "solid-js";
import { createEffect, createRoot, For, on } from "solid-js";
import { createStore } from "solid-js/store";
import { render } from "solid-js/web";
import type { Settings } from "../settings";
import { defaults, identities, statuses } from "../settings";

// ─ Storage ───────────────────────────────────────────────────────────────────
const names = Object.keys(defaults) as (keyof Settings)[];

function parse<K extends keyof Settings>(name: K, stored: string | null): Settings[K] {
	if (stored === null) return defaults[name];
	return (typeof defaults[name] === "boolean" ? stored === "true" : stored) as Settings[K];
}

/** Local storage throws when cookies are blocked. */
export const storage = {
	get(name: string) {
		try {
			return localStorage.getItem(name);
		} catch {
			return null;
		}
	},
	set(name: string, value: string) {
		try {
			localStorage.setItem(name, value);
		} catch {
			// only lasts for this page then
		}
	},
};

const [settings, setSettings] = createStore(
	Object.fromEntries(names.map((name) => [name, parse(name, storage.get(name))])) as unknown as Settings,
);
export { settings };

function change<K extends keyof Settings>(name: K, value: Settings[K]) {
	setSettings(name, value);
	storage.set(name, String(value));
}

/** Names of statuses that are being hidden. */
export const hiddenStatuses = () =>
	(Object.keys(statuses) as (keyof typeof statuses)[]).filter((name) => !settings[name]).map((name) => statuses[name]);

// ─ Menu ──────────────────────────────────────────────────────────────────────
type Toggle = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

const toggles: [name: Toggle, text: string, about: string][] = [
	["ExpandMembers", "Expand all members", "If enabled, inherited member sections in member index are expanded by default."],
	["ShowDeprecated", "Show deprecated", "Sets visibility of entities with the Deprecated tag."],
	["ShowNotBrowsable", "Show unbrowsable", "Sets visibility of entities with the NotBrowsable tag."],
	["ShowNotScriptable", "Show unscriptable", "Sets visibility of entities with the NotScriptable tag."],
	["ShowHidden", "Show hidden", "Sets visibility of entities with the Hidden tag."],
	["ShowRemoved", "Show removed", "Sets visibility of entities that are not present in the current revision of the API."],
];

const Group = (props: { name: string; children: JSX.Element }) => (
	<fieldset>
		<legend>{props.name}</legend>
		{props.children}
	</fieldset>
);

const Menu = () => (
	<form>
		<Group name="Appearance">
			<div class="radio" title="Controls the preferred color scheme.">
				<For each={["Auto", "Light", "Dark"] as const}>
					{(theme) => (
						<>
							<input
								type="radio"
								id={`setting-Theme-${theme}`}
								name="Theme"
								checked={settings.Theme === theme}
								onChange={() => change("Theme", theme)}
							/>
							<label for={`setting-Theme-${theme}`}>{theme}</label>
						</>
					)}
				</For>
			</div>
		</Group>
		<Group name="Visibility">
			<div class="select" title="Sets visibility according to context in which entities can be accessed.">
				<select
					id="setting-SecurityIdentity"
					onChange={(event) => change("SecurityIdentity", event.currentTarget.value as Settings["SecurityIdentity"])}
				>
					<For each={identities}>
						{(identity) => <option selected={settings.SecurityIdentity === identity}>{identity}</option>}
					</For>
				</select>
				<label for="setting-SecurityIdentity">Permission</label>
			</div>
			<For each={toggles}>
				{([name, text, about]) => (
					<div class="checkbox" title={about}>
						<input
							type="checkbox"
							id={`setting-${name}`}
							checked={settings[name]}
							onChange={(event) => change(name, event.currentTarget.checked)}
						/>
						<label for={`setting-${name}`}>{text}</label>
					</div>
				)}
			</For>
		</Group>
	</form>
);

// ─ Page ──────────────────────────────────────────────────────────────────────
function expandMembers(expand: boolean) {
	for (const input of document.querySelectorAll<HTMLInputElement>(".inherited-members input")) {
		input.checked = expand;
	}
}

export function initSettings() {
	const panel = document.querySelector("#settings-panel > section");
	if (panel) render(() => <Menu />, panel);

	// keep up with other tabs, no name means everything got cleared
	window.addEventListener("storage", (event: StorageEvent) => {
		for (const name of names) {
			if (event.key === null || event.key === name) setSettings(name, parse(name, event.newValue));
		}
	});

	// the script in the head does this first, so nothing flashes
	const root = document.documentElement;
	createRoot(() => {
		createEffect(() => {
			root.className = settings.Theme;
			root.dataset.identity = settings.SecurityIdentity;
			root.dataset.hide = hiddenStatuses().join(" ");
		});
		createEffect(on(() => settings.ExpandMembers, expandMembers, { defer: true }));
	});
	// expanding moves the page around, so not when going to something in particular
	if (settings.ExpandMembers && !document.getElementById(location.hash.slice(1))) expandMembers(true);
}
