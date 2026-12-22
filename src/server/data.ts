// everything the generator writes to data/, and lookups on top of it

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { EntityType } from "../links";
import { pageLink, sanitize } from "../links";

// ─ Dump ──────────────────────────────────────────────────────────────────────
export interface TypeRef {
	Category: string;
	Name: string;
	Optional?: boolean;
}

export interface Parameter {
	Type: TypeRef;
	Name: string;
	Optional: boolean;
	Default: string;
}

interface Tagged {
	Tags: string[];
	PreferredDescriptor: { Name: string; ThreadSafety: string };
}

export type MemberType = "Property" | "Function" | "Event" | "Callback";

export interface Member extends Tagged {
	MemberType: MemberType;
	ThreadSafety: string;
	Security?: string;
	// Property
	ReadSecurity?: string;
	WriteSecurity?: string;
	CanLoad?: boolean;
	CanSave?: boolean;
	Category?: string;
	Default?: string;
	ValueType?: TypeRef;
	// Function, Event, Callback
	Parameters?: Parameter[];
	ReturnType?: TypeRef[];
}

export interface Class extends Tagged {
	Superclass: string;
	MemoryCategory: string;
	Members: Record<string, Member>;
}

export interface EnumItem extends Tagged {
	Value: number;
	Index: number;
	LegacyNames: string[];
}

export interface Enum extends Tagged {
	Items: Record<string, EnumItem>;
}

// ─ Index ─────────────────────────────────────────────────────────────────────
export interface Related {
	Removed: boolean;
	Class: string;
	Member: string;
	Kind: string;
	Index: number;
	Type: TypeRef;
}

export interface ClassIndex {
	Name: string;
	Removed: boolean;
	HasRemoved: boolean;
	Subclasses: string[] | null;
	Superclasses: string[] | null; // closest first
	Related: Related[] | null;
}

export interface MemberIndex {
	Class: string;
	Name: string;
	MemberType: MemberType;
	Removed: boolean;
}

export interface EnumIndex {
	Name: string;
	Removed: boolean;
	ItemsByIndex: string[] | null;
	Related: Related[] | null;
}

export interface EnumItemIndex {
	Enum: string;
	Name: string;
	Removed: boolean;
}

export interface TypeIndex {
	Name: string;
	Category: string;
	Removed: boolean;
	Related: Related[] | null;
}

interface Index {
	RootClasses: string[];
	MemberTypes: MemberType[];
	Class: Record<string, ClassIndex>;
	Member: Record<string, Record<string, MemberIndex>>;
	Enum: Record<string, EnumIndex>;
	EnumItem: Record<string, Record<string, EnumItemIndex>>;
	Type: Record<string, TypeIndex>;
	MaxYear: number;
	MinYear: number;
}

// ─ History ───────────────────────────────────────────────────────────────────
export interface Version {
	Gen: number;
	Version: number;
	Patch: number;
	Commit: number;
}

export interface Update {
	GUID: string;
	Date: string;
	Version: Version;
	ChangesStart: number;
	ChangesCount: number;
}

type Fields = Record<string, unknown>;

export interface Change {
	Update: number;
	Index: number; // within the update
	Action: {
		Type: -1 | 0 | 1;
		Element: Exclude<EntityType, "Type">;
		Primary: string;
		Secondary?: string;
		Fields?: Fields;
	};
	Prev?: Fields;
}

interface History {
	Update: Update[];
	Change: Change[];
	Object: {
		Class: Record<string, number[]>;
		Member: Record<string, Record<string, number[]>>;
		Enum: Record<string, number[]>;
		EnumItem: Record<string, Record<string, number[]>>;
		Type: Record<string, number[]>;
	};
}

// ─ Docs ──────────────────────────────────────────────────────────────────────
// already html
export interface Doc {
	Summary?: string;
	Description?: string;
}

interface Docs {
	Class: Record<string, Doc>;
	Member: Record<string, Record<string, Doc>>;
	Enum: Record<string, Doc>;
	EnumItem: Record<string, Record<string, Doc>>;
}

// ─ Loading ───────────────────────────────────────────────────────────────────
function load<T>(name: string): T {
	const path = resolve("data", name);
	try {
		return JSON.parse(readFileSync(path, "utf8"));
	} catch (cause) {
		throw new Error(`Couldn't read ${path}. Run "bun run generate" first.`, { cause });
	}
}

export const dump = load<{ Classes: Record<string, Class>; Enums: Record<string, Enum> }>("Dump.json");
export const index = load<Index>("Index.json");
export const history = load<History>("History.json");
export const docs = load<Docs>("Docs.json");
/** Light and dark icon of each class. */
export const classIcons = load<Record<string, [string, string]>>("Icons.json");

// ─ Entities ──────────────────────────────────────────────────────────────────
export interface Entity {
	type: EntityType;
	primary: string;
	secondary?: string;
}

export const isMember = (type: EntityType): type is MemberType =>
	type === "Property" || type === "Function" || type === "Event" || type === "Callback";

export const memberDump = (cls: string, name: string): Member | undefined => dump.Classes[cls]?.Members[name];

export const member = (m: { Class: string; Name: string; MemberType: MemberType }): Entity => ({
	type: m.MemberType,
	primary: m.Class,
	secondary: m.Name,
});

export const cls = (name: string): Entity => ({ type: "Class", primary: name });
export const enm = (name: string): Entity => ({ type: "Enum", primary: name });
export const typ = (name: string): Entity => ({ type: "Type", primary: name });
export const item = (i: { Enum: string; Name: string }): Entity => ({
	type: "EnumItem",
	primary: i.Enum,
	secondary: i.Name,
});

export function relatedEntity(r: Related): Entity {
	if (!r.Member) return cls(r.Class);
	return { type: index.Member[r.Class][r.Member].MemberType, primary: r.Class, secondary: r.Member };
}

/** The entity behind a value's type. */
export function typeEntity(type: TypeRef): Entity {
	if (type.Category === "Class") return cls(type.Name);
	return type.Category === "Enum" ? enm(type.Name) : typ(type.Name);
}

/** Tags and security of an entity, whatever kind it is. */
export function entityDump(e: Entity): (Tagged & Partial<Member>) | undefined {
	switch (e.type) {
		case "Class":
			return dump.Classes[e.primary];
		case "Enum":
			return dump.Enums[e.primary];
		case "EnumItem":
			return dump.Enums[e.primary]?.Items[e.secondary!];
		case "Type":
			return undefined;
		default:
			return memberDump(e.primary, e.secondary!);
	}
}

export function entityIndex(e: Entity): { Removed: boolean } | undefined {
	switch (e.type) {
		case "Class":
		case "Enum":
		case "Type":
			return index[e.type][e.primary];
		case "EnumItem":
			return index.EnumItem[e.primary]?.[e.secondary!];
		default:
			return index.Member[e.primary]?.[e.secondary!];
	}
}

const statusTags = {
	Deprecated: "deprecated",
	Hidden: "hidden",
	NotBrowsable: "unbrowsable",
	NotScriptable: "unscriptable",
};

/** Classes that say what state an entity is in. */
export function status(e: Entity): string {
	const found = entityDump(e);
	const out: string[] = [];
	for (const [tag, name] of Object.entries(statusTags)) {
		if (found?.Tags.includes(tag)) out.push(name);
	}
	for (const security of new Set([found?.ReadSecurity, found?.WriteSecurity, found?.Security])) {
		if (security && security !== "None") out.push(`sec-${security}`);
	}
	if (entityIndex(e)?.Removed) out.push("removed");
	return out.join(" ");
}

// ─ Pages ─────────────────────────────────────────────────────────────────────
/**
 * File names for each entity. Some names only differ by casing, which breaks on
 * Windows and macs, so any after the first get a number.
 */
function slugs(entries: Record<string, { Removed: boolean }>) {
	const taken = new Map<string, number>();
	const names = Object.keys(entries).sort((a, b) => +entries[a].Removed - +entries[b].Removed || (a < b ? -1 : 1));
	return new Map(
		names.map((name) => {
			const slug = sanitize(name);
			const count = (taken.get(slug.toLowerCase()) ?? 0) + 1;
			taken.set(slug.toLowerCase(), count);
			return [name, count > 1 ? `${slug}-${count}` : slug];
		}),
	);
}

export const pageSlugs = { class: slugs(index.Class), enum: slugs(index.Enum), type: slugs(index.Type) };

export function link(e: Entity) {
	const section = e.type === "Enum" || e.type === "EnumItem" ? "enum" : e.type === "Type" ? "type" : "class";
	return pageLink(e.type, e.primary, e.secondary, pageSlugs[section].get(e.primary));
}

// ─ Updates ───────────────────────────────────────────────────────────────────
export const newest = history.Update.toReversed();
/** Date an update came out, in the timezone it came out in. */
export const year = (update: Update) => update.Date.slice(0, 4);
export const years = [...new Set(newest.map(year))];

export const versionString = (v: Version) => `v${v.Gen}.${v.Version}.${v.Patch}.${v.Commit}`;
export const updateLink = (update: Update) => `/updates/${year(update)}#${update.GUID}`;
export const changesOf = (update: Update) =>
	history.Change.slice(update.ChangesStart, update.ChangesStart + update.ChangesCount);

/** Updates within some time before the latest one that changed anything. */
export function recentUpdates(before: { years?: number; months?: number; days?: number }) {
	const start = new Date(newest.find((update) => update.ChangesCount > 0)!.Date);
	start.setUTCFullYear(
		start.getUTCFullYear() - (before.years ?? 0),
		start.getUTCMonth() - (before.months ?? 0),
		start.getUTCDate() - (before.days ?? 0),
	);
	return newest.filter((update) => new Date(update.Date) > start);
}

export const changeType = (change: Change) =>
	change.Action.Type < 0 ? "Remove" : change.Action.Type > 0 ? "Add" : "Change";

/** Name of the field that changed. There's only ever one. */
export const changeField = (change: Change) =>
	change.Action.Type === 0 ? Object.keys(change.Action.Fields ?? {})[0] : undefined;

export const changeEntity = ({ Action }: Change): Entity => ({
	type: Action.Element,
	primary: Action.Primary,
	secondary: Action.Secondary || undefined,
});

/**
 * Pairs changes to added or removed classes and enums with the changes of their
 * members, which come right after.
 */
export function groupChanges(changes: Change[]) {
	const groups: { change: Change; children?: Change[] }[] = [];
	for (const change of changes) {
		const last = groups.at(-1);
		if (last?.children && last.change.Action.Primary === change.Action.Primary) {
			last.children.push(change);
			continue;
		}
		const parent = change.Action.Type !== 0 && ["Class", "Enum"].includes(change.Action.Element);
		groups.push({ change, children: parent ? [] : undefined });
	}
	return groups;
}

/** Short version of an update, without members and repeats of the same entity. */
export function summarizeChanges(update: Update) {
	let prev: Change | undefined;
	return groupChanges(changesOf(update))
		.map((group) => group.change)
		.filter((change) => {
			const [a, b] = [change.Action, prev?.Action];
			const same = b && !a.Type && !b.Type && a.Primary === b.Primary && a.Secondary === b.Secondary;
			if (!same) prev = change;
			return !same;
		});
}
