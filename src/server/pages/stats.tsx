import type { JSX } from "solid-js";
import type { Entity, Member } from "../data";
import { cls, dump, entityIndex, enm, history, index, isMember, item, member, typ } from "../data";
import { Count, UpdateHeading } from "../components/common";
import { EntityList } from "../components/entity";

const { MemberTypes } = index;

// every entity along with its dump, types don't have one
const classes = Object.keys(index.Class).map(cls);
const members = Object.values(index.Member).flatMap((all) => Object.values(all).map(member));
const enums = Object.keys(index.Enum).map(enm);
const items = Object.values(index.EnumItem).flatMap((all) => Object.values(all).map(item));
const types = Object.keys(index.Type).map(typ);
const secondary = [...members, ...items];
const all = [...classes, ...enums, ...types, ...secondary];

const memberOf = (e: Entity): Member => dump.Classes[e.primary].Members[e.secondary!];
const typed = (type: string) => members.filter((e) => e.type === type);
const callable = members.filter((e) => memberOf(e).Parameters);
const memberCount = (name: string) => Object.keys(index.Member[name] ?? {}).length;

// ─ Tables ────────────────────────────────────────────────────────────────────
const Table = (props: { columns: string[]; children: JSX.Element }) => (
	<table class="stats">
		<thead>
			<tr>
				{props.columns.map((column) => (
					<th>{column}</th>
				))}
			</tr>
		</thead>
		<tbody>{props.children}</tbody>
	</table>
);

/** How many of some entities are still there. */
function Totals(props: { name: string; of: Entity[] }) {
	const removed = props.of.filter((e) => entityIndex(e)?.Removed).length;
	return (
		<tr>
			<td>{props.name}</td>
			<td class="r">{props.of.length - removed}</td>
			<td class="r">{removed}</td>
			<td class="r">{props.of.length}</td>
		</tr>
	);
}

/** Splits entities by some of their values, an entity can have several. */
function Breakdown(props: { name: string; of: Entity[]; by: (e: Entity) => (string | undefined)[] }) {
	const groups = new Map<string, Entity[]>();
	for (const e of props.of) {
		for (const value of new Set(props.by(e))) {
			if (value === undefined) continue;
			groups.set(value, [...(groups.get(value) ?? []), e]);
		}
	}
	return (
		<Table columns={[props.name, "Present", "Removed", "Total"]}>
			{[...groups]
				.sort(([a], [b]) => (a < b ? -1 : 1))
				.map(([value, of]) => (
					<Totals name={value} of={of} />
				))}
		</Table>
	);
}

/** Entities that have the most, or least, of something. */
function Record(props: { name: string; of: Entity[]; by: (e: Entity) => number; least?: boolean }) {
	const values = props.of.map(props.by);
	const best = values.reduce((a, b) => (props.least ? Math.min(a, b) : Math.max(a, b)), props.least ? Infinity : 0);
	const found = props.of.filter((_, i) => values[i] === best);
	return (
		<tr>
			<td>{props.name}</td>
			<td class="r">
				{best}
				{found.length > 1 && ` (${found.length})`}
			</td>
			<td>
				<EntityList of={found} />
			</td>
		</tr>
	);
}

/** Longest or shortest names. */
function Names(props: { least?: boolean }) {
	const word = props.least ? "shortest" : "longest";
	const params = callable.flatMap((e) => memberOf(e).Parameters!.map((param) => ({ e, name: param.Name })));
	const lengths = params.map((param) => param.name.length);
	const best = lengths.reduce((a, b) => (props.least ? Math.min(a, b) : Math.max(a, b)));
	const found = params.filter((param) => param.name.length === best);
	const primary = (e: Entity) => e.primary.length;
	const second = (e: Entity) => e.secondary!.length;
	return (
		<>
			<Record name={`${word} class name`} of={classes} by={primary} least={props.least} />
			{MemberTypes.map((type) => (
				<Record name={`${word} ${type.toLowerCase()} name`} of={typed(type)} by={second} least={props.least} />
			))}
			<tr>
				<td>{word} parameter name</td>
				<td class="r">
					{best}
					{found.length > 1 && ` (${found.length})`}
				</td>
				<td>
					<EntityList of={found.map((param) => param.e)} note={(i) => found[i].name} />
				</td>
			</tr>
			<Record name={`${word} enum name`} of={enums} by={primary} least={props.least} />
			<Record name={`${word} enum item name`} of={items} by={second} least={props.least} />
			<Record name={`${word} type name`} of={types} by={primary} least={props.least} />
			<Record
				name={`${word} full name`}
				of={secondary}
				by={(e) => e.primary.length + e.secondary!.length}
				least={props.least}
			/>
		</>
	);
}

// ─ Page ──────────────────────────────────────────────────────────────────────
function changeCount(e: Entity) {
	const { Object: objects } = history;
	if (e.type === "EnumItem") return objects.EnumItem[e.primary]?.[e.secondary!]?.length ?? 0;
	if (isMember(e.type)) return objects.Member[e.primary]?.[e.secondary!]?.length ?? 0;
	return objects[e.type][e.primary]?.length ?? 0;
}

const tagsOf = (e: Entity) => {
	if (e.type === "Class") return dump.Classes[e.primary].Tags;
	if (e.type === "Enum") return dump.Enums[e.primary].Tags;
	return e.type === "EnumItem" ? dump.Enums[e.primary].Items[e.secondary!].Tags : memberOf(e).Tags;
};

export function StatsPage(props: { pages: number }) {
	const { Update: updates, Change: changes } = history;
	const most = Math.max(...updates.map((update) => update.ChangesCount));
	const superclasses = (e: Entity) => index.Class[e.primary].Superclasses ?? [];
	return (
		<article id="content">
			<header>
				<h1>Statistics</h1>
			</header>
			<p>This page displays aggregated statistics about the API.</p>

			<h2>Entities</h2>
			<Table columns={["Type", "Present", "Removed", "Total"]}>
				<Totals name="classes" of={classes} />
				{MemberTypes.map((type) => (
					<Totals name={type === "Property" ? "properties" : `${type.toLowerCase()}s`} of={typed(type)} />
				))}
				<Totals name="members" of={members} />
				<Totals name="enums" of={enums} />
				<Totals name="enum items" of={items} />
				<Totals name="types" of={types} />
				<Totals name="all" of={all} />
			</Table>
			<Table columns={["Statistic", "Value", "Note"]}>
				<Record name="most superclasses" of={classes} by={(e) => superclasses(e).length} />
				<Record name="most subclasses" of={classes} by={(e) => index.Class[e.primary].Subclasses?.length ?? 0} />
				<Record name="most members" of={classes} by={(e) => memberCount(e.primary)} />
				<Record
					name="most inherited members"
					of={classes}
					by={(e) => [e.primary, ...superclasses(e)].reduce((sum, name) => sum + memberCount(name), 0)}
				/>
				<Record name="most parameters" of={callable} by={(e) => memberOf(e).Parameters!.length} />
				<Record name="most returns" of={callable} by={(e) => memberOf(e).ReturnType?.length ?? 0} />
				<Record name="most enum items" of={enums} by={(e) => Object.keys(index.EnumItem[e.primary] ?? {}).length} />
				<Record name="most-used type" of={types} by={(e) => index.Type[e.primary].Related?.length ?? 0} />
				<Names />
				<Names least />
			</Table>

			<h2>History</h2>
			<Table columns={["Statistic", "Value", "Note"]}>
				<tr>
					<td>updates</td>
					<td class="r">{updates.length}</td>
					<td />
				</tr>
				<tr>
					<td>updates with changes</td>
					<td class="r">{updates.filter((update) => update.ChangesCount > 0).length}</td>
					<td />
				</tr>
				<tr>
					<td>changes</td>
					<td class="r">{changes.length}</td>
					<td />
				</tr>
				<tr>
					<td>latest update</td>
					<td />
					<td>
						<UpdateHeading of={updates.at(-1)!} />
					</td>
				</tr>
				<tr>
					<td>earliest update</td>
					<td />
					<td>
						<UpdateHeading of={updates[0]} />
					</td>
				</tr>
				<tr>
					<td>most changes per update</td>
					<td class="r">{most}</td>
					<td>
						{updates
							.filter((update) => update.ChangesCount === most)
							.map((update) => (
								<div>
									<UpdateHeading of={update} />
								</div>
							))}
					</td>
				</tr>
				<Record name="most changes per class" of={classes} by={changeCount} />
				{MemberTypes.map((type) => (
					<Record name={`most changes per ${type.toLowerCase()}`} of={typed(type)} by={changeCount} />
				))}
				<Record name="most changes per enum" of={enums} by={changeCount} />
				<Record name="most changes per enum item" of={items} by={changeCount} />
				<Record name="most changes per type" of={types} by={changeCount} />
			</Table>

			<h2>Tags</h2>
			<Breakdown name="Tag" of={[...classes, ...enums, ...secondary]} by={tagsOf} />

			<h2>Fields</h2>
			<Breakdown name="Class.MemoryCategory" of={classes} by={(e) => [dump.Classes[e.primary].MemoryCategory]} />
			<Breakdown
				name="Member.Security"
				of={members}
				by={(e) => [memberOf(e).Security, memberOf(e).ReadSecurity, memberOf(e).WriteSecurity]}
			/>
			<Breakdown name="Member.ThreadSafety" of={members} by={(e) => [memberOf(e).ThreadSafety]} />
			<Breakdown name="Type.Category" of={types} by={(e) => [index.Type[e.primary].Category]} />

			<h2>Website</h2>
			<Table columns={["Field", "Value"]}>
				<tr>
					<td>pages</td>
					<td class="r">
						<Count n={props.pages} />
					</td>
				</tr>
				<tr>
					<td>built</td>
					<td>{new Date().toISOString().slice(0, 19).replace("T", " ")} UTC</td>
				</tr>
			</Table>
		</article>
	);
}
