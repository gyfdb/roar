import type { Entity, MemberIndex } from "../data";
import { cls, docs, dump, enm, history, index, member, memberDump, relatedEntity, status, typ } from "../data";
import { Count, Docs, Pair, Tags } from "../components/common";
import { EntityIcon, EntityLink, EntityList, HubLink } from "../components/entity";
import { ChangeList, HistorySection, LatestTag } from "../components/history";
import { StatusList } from "../components/status";
import { Signature, SignatureTable } from "../components/values";
import { MAX_SIBLINGS } from "../../site";

const unique = (names: string[]) => [...new Set(names)].sort();
const present = (names: string[] | null | undefined) => (names ?? []).filter((name) => !index.Class[name].Removed);
const membersOf = (name: string) => Object.values(index.Member[name] ?? {});

// ─ Data ──────────────────────────────────────────────────────────────────────
function gather(name: string) {
	const found = index.Class[name];
	const members = membersOf(name);
	const parent = found.Superclasses?.[0];
	const siblings = parent ? present(index.Class[parent].Subclasses) : [];

	const related = (found.Related ?? []).filter((r) => !r.Removed);
	const own = related.filter((r) => r.Class === name).map((r) => r.Type);
	const others = related.filter((r) => r.Class !== name);
	const named = (test: (category: string) => boolean) =>
		unique(own.filter((type) => test(type.Category)).map((type) => type.Name));

	return {
		superclasses: present(found.Superclasses),
		subclasses: present(found.Subclasses),
		siblings: siblings.length > 1 && siblings.length <= MAX_SIBLINGS ? siblings : [],
		members: members.filter((m) => !m.Removed),
		removed: members.filter((m) => m.Removed),
		changes: [
			...new Set([
				...(history.Object.Class[name] ?? []),
				...Object.values(history.Object.Member[name] ?? {}).flat(),
			]),
		],
		relatedClasses: named((c) => c === "Class").filter((other) => other !== name),
		relatedEnums: named((c) => c === "Enum"),
		relatedTypes: named((c) => c !== "Class" && c !== "Enum"),
		relatedMembers: others.map(relatedEntity),
		relatedNotes: others.map((r) =>
			r.Kind === "Parameter" ? memberDump(r.Class, r.Member)?.Parameters?.[r.Index]?.Name : undefined,
		),
	};
}

export type ClassData = ReturnType<typeof gather>;

// ─ Index ─────────────────────────────────────────────────────────────────────
function MemberRows(props: { of: MemberIndex[] }) {
	// grouped by kind
	const sorted = index.MemberTypes.flatMap((type) => props.of.filter((m) => m.MemberType === type));
	return (
		<>
			{sorted.map((m) => {
				const e = member(m);
				const state = status(e);
				return (
					<tr class={`set ${state}`.trimEnd()}>
						<td class="col-history">
							<LatestTag of={history.Object.Member[m.Class]?.[m.Name]} />
						</td>
						<td class="col-icon">
							<EntityIcon of={e} />
						</td>
						<td class="col-member">
							<span class={`member-text deco ${state}`.trimEnd()}>
								<span class="name">
									<EntityLink to={e} simple noStatus />
								</span>
								<Signature of={memberDump(m.Class, m.Name)!} />
							</span>
						</td>
					</tr>
				);
			})}
		</>
	);
}

function MemberTable(props: { name: string; members: MemberIndex[]; inherit?: string[] }) {
	return (
		<table class="index-card members">
			<thead>
				<tr>
					<th class="col-history">History</th>
					<th class="col-icon" />
					<th class="col-member">Member</th>
				</tr>
			</thead>
			<tbody>
				<MemberRows of={props.members} />
				{props.members.length === 0 && (
					<tr class="empty">
						<td colspan="3">No members defined by {props.name}.</td>
					</tr>
				)}
			</tbody>
			{props.inherit?.map((name) => {
				const members = membersOf(name).filter((m) => !m.Removed);
				if (!members.length) return null;
				const body = `inherited-${cls(name).primary.replace(/[<>]/g, "")}`;
				return (
					<>
						<thead class="inherited-members" data-hide-with={`#${body} > tr`}>
							<tr>
								<th colspan="3">
									<label>
										<input type="checkbox" /> <Count n={members.length} of={`#${body} > tr`} /> members
									</label>{" "}
									inherited from <EntityLink to={cls(name)} />
								</th>
							</tr>
						</thead>
						<tbody id={body}>
							<MemberRows of={members} />
						</tbody>
					</>
				);
			})}
		</table>
	);
}

// ─ Members ───────────────────────────────────────────────────────────────────
function Metadata(props: { of: MemberIndex }) {
	const m = memberDump(props.of.Class, props.of.Name)!;
	const secured = (security?: string) => (security && security !== "None" ? security : undefined);
	const read = secured(m.ReadSecurity);
	const write = secured(m.WriteSecurity);
	const security = secured(m.Security) ?? (read === write ? read : undefined);
	return (
		<table class="metadata-pairs">
			<tbody>
				{security && <Pair name="Security">{security}</Pair>}
				{read && read !== write && <Pair name="Read security">{read}</Pair>}
				{write && read !== write && <Pair name="Write security">{write}</Pair>}
				{m.ThreadSafety && <Pair name="Thread safety">{m.ThreadSafety}</Pair>}
				{m.MemberType === "Property" && (
					<>
						<Pair name="Category">{m.Category}</Pair>
						<Pair name="Loaded/Saved">
							{m.CanLoad === m.CanSave ? String(m.CanLoad) : `${m.CanLoad}/${m.CanSave}`}
						</Pair>
					</>
				)}
			</tbody>
		</table>
	);
}

function MemberSections(props: { of: MemberIndex[] }) {
	return (
		<div class="members-sections">
			{props.of.map((m) => {
				const e = member(m);
				const found = memberDump(m.Class, m.Name)!;
				const changes = history.Object.Member[m.Class]?.[m.Name] ?? [];
				return (
					<section id={`member-${m.Name}`} class={`set ${status(e)}`.trimEnd()}>
						<header>
							<h3>
								<EntityIcon of={e} />
								{m.Name}
								<aside>
									<HubLink to={e} />
								</aside>
							</h3>
						</header>
						<SignatureTable of={found} />
						<Docs html={docs.Member[m.Class]?.[m.Name]?.Description} />
						<StatusList of={e} />
						<Metadata of={m} />
						{changes.length > 0 && (
							<details>
								<summary>
									<h4>
										History <Count n={changes.length} />
									</h4>
								</summary>
								<ChangeList of={changes} />
							</details>
						)}
						<Tags of={found.Tags} />
					</section>
				);
			})}
		</div>
	);
}

// ─ Nav ───────────────────────────────────────────────────────────────────────
function Hierarchy(props: { id: string; title: string; of: string[]; current?: string }) {
	if (!props.of.length) return null;
	const rows = `#${props.id} > ul > li`;
	return (
		<section id={props.id} data-hide-with={rows}>
			<header>
				<h2>
					{props.title} <Count n={props.of.length} of={rows} />
				</h2>
			</header>
			<EntityList of={props.of.map(cls)} current={props.current} />
		</section>
	);
}

/** Entry in the contents that hides along with what it links to. */
const Entry = (props: { to: string; rows?: string; children: string }) => (
	<li data-hide-with={props.rows}>
		<a href={`#${props.to}`}>{props.children}</a>
	</li>
);

const MemberEntries = (props: { of: MemberIndex[] }) => (
	<ol>
		{props.of.map((m) => (
			<li class={`set ${status(member(m))}`.trimEnd()}>
				<EntityLink to={member(m)} context />
			</li>
		))}
	</ol>
);

export function ClassNav(props: { name: string; data: ClassData }) {
	const d = props.data;
	const tree = d.superclasses.length + d.subclasses.length + d.siblings.length > 0;
	const references = [
		["related-classes", "Related classes", d.relatedClasses],
		["related-members", "Related members", d.relatedMembers],
		["related-enums", "Related enums", d.relatedEnums],
		["related-types", "Related types", d.relatedTypes],
	] as const;
	return (
		<>
			{tree && (
				<section id="hierarchy" data-hide-with="#hierarchy > section">
					<Hierarchy id="superclasses" title="Inherits" of={d.superclasses} />
					<Hierarchy id="subclasses" title="Inherited by" of={d.subclasses} />
					<Hierarchy id="sibclasses" title="Siblings" of={d.siblings} current={props.name} />
				</section>
			)}
			<section id="toc">
				<header>
					<h2>Contents</h2>
				</header>
				<ol class="toc">
					<Entry to="summary">Summary</Entry>
					{tree && (
						<li id="toc-hierarchy" data-hide-with="#toc-hierarchy > ol > li">
							Class tree
							<ol>
								{d.superclasses.length > 0 && <Entry to="superclasses" rows="#superclasses > ul > li">Inherits</Entry>}
								{d.subclasses.length > 0 && <Entry to="subclasses" rows="#subclasses > ul > li">Inherited by</Entry>}
								{d.siblings.length > 0 && <Entry to="sibclasses" rows="#sibclasses > ul > li">Siblings</Entry>}
							</ol>
						</li>
					)}
					<Entry to="members-index">Member index</Entry>
					{d.removed.length > 0 && (
						<li class="set removed" data-hide-with="#removed-members-index tbody > tr">
							<a href="#removed-members-index">Removed member index</a>
						</li>
					)}
					<Entry to="description">Description</Entry>
					{d.changes.length > 0 && <Entry to="history">History</Entry>}
					{d.members.length > 0 && (
						<li id="toc-members" data-hide-with="#toc-members > ol > li">
							<a href="#members">Members</a>
							<MemberEntries of={d.members} />
						</li>
					)}
					{d.removed.length > 0 && (
						<li id="toc-removed-members" class="set removed" data-hide-with="#toc-removed-members > ol > li">
							<a href="#removed-members">Removed members</a>
							<MemberEntries of={d.removed} />
						</li>
					)}
					{references.some(([, , of]) => of.length > 0) && (
						<li id="toc-references" data-hide-with="#toc-references > ol > li">
							References
							<ol>
								{references
									.filter(([, , of]) => of.length > 0)
									.map(([id, title]) => (
										<Entry to={id} rows={`#${id} > ul > li`}>
											{title}
										</Entry>
									))}
							</ol>
						</li>
					)}
				</ol>
			</section>
		</>
	);
}

// ─ Page ──────────────────────────────────────────────────────────────────────
export function RelatedSection(props: {
	id: string;
	title: string;
	of: Entity[];
	notes?: (string | undefined)[];
	full?: boolean;
}) {
	if (!props.of.length) return null;
	const rows = `#${props.id} > ul > li`;
	return (
		<section id={props.id} data-hide-with={rows}>
			<header>
				<h2>
					{props.title} <Count n={props.of.length} of={rows} />
				</h2>
			</header>
			<EntityList of={props.of} note={(i) => props.notes?.[i]} full={props.full} />
		</section>
	);
}

export function ClassPage(props: { name: string; data: ClassData }) {
	const { name, data: d } = props;
	const e = cls(name);
	const found = dump.Classes[name];
	const inherit = d.superclasses;
	const rows = "#members-index > table > tbody:first-of-type > :not(.empty)";
	const removedRows = "#removed-members-index > table > tbody > tr";
	return (
		<article id="content">
			<header>
				<h1>
					<EntityIcon of={e} />
					{name}
					<aside>
						<HubLink to={e} />
					</aside>
				</h1>
			</header>
			<section id="summary">
				<Docs html={docs.Class[name]?.Summary} />
				<StatusList of={e} />
				<table class="metadata-pairs">
					<tbody>
						<Pair name="Memory category">{found.MemoryCategory}</Pair>
					</tbody>
				</table>
				<Tags of={found.Tags} />
			</section>

			<section id="members-index">
				<header>
					<h2>
						Member index <Count n={d.members.length} of={rows} />
					</h2>
				</header>
				<MemberTable name={name} members={d.members} inherit={inherit} />
			</section>
			{d.removed.length > 0 && (
				<section id="removed-members-index" class="set removed" data-hide-with={removedRows}>
					<header>
						<h2>
							Removed member index <Count n={d.removed.length} of={removedRows} />
						</h2>
					</header>
					<MemberTable name={name} members={d.removed} />
				</section>
			)}

			<section id="description">
				<header>
					<h2>Description</h2>
				</header>
				<Docs html={docs.Class[name]?.Description} />
			</section>
			{d.changes.length > 0 && <HistorySection of={d.changes} members="member" />}

			{d.members.length > 0 && (
				<section id="members" data-hide-with="#members > .members-sections > section">
					<header>
						<h2>
							Members <Count n={d.members.length} of="#members > .members-sections > section" />
						</h2>
					</header>
					<MemberSections of={d.members} />
				</section>
			)}
			{d.removed.length > 0 && (
				<section
					id="removed-members"
					class="set removed"
					data-hide-with="#removed-members > .members-sections > section"
				>
					<header>
						<h2>
							Removed members <Count n={d.removed.length} of="#removed-members > .members-sections > section" />
						</h2>
					</header>
					<MemberSections of={d.removed} />
				</section>
			)}

			<RelatedSection id="related-classes" title="Related classes" of={d.relatedClasses.map(cls)} />
			<RelatedSection id="related-members" title="Related members" of={d.relatedMembers} notes={d.relatedNotes} />
			<RelatedSection id="related-enums" title="Related enums" of={d.relatedEnums.map(enm)} />
			<RelatedSection id="related-types" title="Related types" of={d.relatedTypes.map(typ)} />
		</article>
	);
}

export { gather as gatherClass };
