// what the settings are, shared by the prerenderer and the client

// ─ Security ──────────────────────────────────────────────────────────────────
export const identities = ["All", "Server", "CoreScript", "BuiltinPlugin", "Command", "Plugin", "Script"] as const;
export type Identity = (typeof identities)[number];

// which identities can access what, in the same order as above
const permissions: Record<string, number[]> = {
	//                       ALL SVR CSC BPL CMD PLG SCR
	None:                  [ 1 , 1 , 1 , 1 , 1 , 1 , 1 ],
	RobloxPlaceSecurity:   [ 1 , 1 , 1 , 1 , 1 , 1 , 0 ],
	PluginSecurity:        [ 1 , 1 , 1 , 1 , 1 , 1 , 0 ],
	LocalUserSecurity:     [ 1 , 1 , 1 , 0 , 1 , 0 , 0 ],
	RobloxScriptSecurity:  [ 1 , 1 , 1 , 1 , 0 , 0 , 0 ],
	RobloxSecurity:        [ 1 , 1 , 0 , 0 , 0 , 0 , 0 ],
	NotAccessibleSecurity: [ 1 , 0 , 0 , 0 , 0 , 0 , 0 ],
};

export function canAccess(identity: Identity, security: string | undefined) {
	const allowed = permissions[security || "None"];
	return !allowed || allowed[identities.indexOf(identity)] === 1;
}

/** Something with several securities only needs access to one of them. */
export const isSecured = (identity: Identity, securities: string[]) =>
	securities.length > 0 && !securities.some((security) => canAccess(identity, security));

// ─ Settings ──────────────────────────────────────────────────────────────────
export interface Settings {
	Theme: "Auto" | "Light" | "Dark";
	SecurityIdentity: Identity;
	ExpandMembers: boolean;
	ShowDeprecated: boolean;
	ShowNotBrowsable: boolean;
	ShowNotScriptable: boolean;
	ShowHidden: boolean;
	ShowRemoved: boolean;
}

export const defaults: Settings = {
	Theme: "Auto",
	SecurityIdentity: "All",
	ExpandMembers: false,
	ShowDeprecated: true,
	ShowNotBrowsable: true,
	ShowNotScriptable: true,
	ShowHidden: true,
	ShowRemoved: true,
};

/** Settings that hide something, and the class of what they hide. */
export const statuses = {
	ShowDeprecated: "deprecated",
	ShowNotBrowsable: "unbrowsable",
	ShowNotScriptable: "unscriptable",
	ShowHidden: "hidden",
	ShowRemoved: "removed",
} as const;

// ─ Head ──────────────────────────────────────────────────────────────────────
/** Applies the stored settings before anything is painted. */
export const headScript = `(function(r,s){try{s=localStorage}catch(e){s={}}
r.className=s.Theme||"Auto";
r.dataset.js="";
r.dataset.identity=s.SecurityIdentity||"All";
r.dataset.hide=${JSON.stringify(Object.entries(statuses))}.filter(function(x){return s[x[0]]==="false"}).map(function(x){return x[1]}).join(" ")
})(document.documentElement)`.replaceAll("\n", "");

/** Rules for hiding entities, going by what headScript sets. */
export function visibilityStyle() {
	const hidden = Object.values(statuses).map((status) => {
		const root = `[data-hide~=${status}]`;
		return `${root} .set.${status}{display:none}${root} .class-tree .set.${status}+ul{padding-left:0;border-left:none}`;
	});
	const names = Object.keys(permissions);
	const secured = identities.map((identity) => {
		const denied = names.filter((name) => !canAccess(identity, name));
		// something with both read and write security only needs one of them
		const allowed = names.filter((name) => canAccess(identity, name)).map((name) => `:not(.sec-${name})`).join("");
		const selector = denied.map((name) => `[data-identity=${identity}] .set.sec-${name}${allowed}`).join(",");
		return selector && `${selector}{display:none}`;
	});
	return [...hidden, ...secured].join("");
}
