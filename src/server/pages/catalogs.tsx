// the lists of everything, on the main page and each on their own

import type { ClassIndex, EnumIndex, TypeIndex } from "../data";
import { changeEntity, changeType, cls, enm, index, recentUpdates, status, summarizeChanges, typ, updateLink } from "../data";
import { Count, Time, Version } from "../components/common";
import { EntityLink, ReleaseNotes } from "../components/entity";

function split<T extends { Removed: boolean }>(entries: Record<string, T>): [present: T[], removed: T[]] {
	const all = Object.values(entries);
	return [all.filter((e) => !e.Removed), all.filter((e) => e.Removed)];
}

// ─ Classes ───────────────────────────────────────────────────────────────────
const SortControls = () => (
	<aside class="class-sort js">
		<label for="class-sort-Tree">Tree</label>
		<label for="class-sort-Name">Name</label>
	</aside>
);

function ClassTree(props: { names: string[]; removed: boolean }) {
	const shown = (c: ClassIndex) => (props.removed ? c.Removed || c.HasRemoved : !c.Removed);
	return (
		<>
			{props.names
				.map((name) => index.Class[name])
				.filter(shown)
				.map((c) => (
					<li>
						{/* present ones are only here to show where the removed ones were */}
						<EntityLink to={cls(c.Name)} set noLink={props.removed && !c.Removed} />
						{c.Subclasses?.length ? (
							<ul>
								<ClassTree names={c.Subclasses} removed={props.removed} />
							</ul>
						) : null}
					</li>
				))}
		</>
	);
}

export function ClassCatalog() {
	const [present, removed] = split(index.Class);
	const removedRoots = index.RootClasses.filter((name) => index.Class[name].Removed);
	return (
		<article id="classes" class="catalog">
			<input id="class-sort-Tree" type="radio" name="class-sort" value="Tree" checked />
			<input id="class-sort-Name" type="radio" name="class-sort" value="Name" />
			<section id="present-classes" class="class-container">
				<header>
					<h2>
						Classes <Count n={present.length} of="#present-classes li > .entity-link" />
						<SortControls />
					</h2>
				</header>
				<ul class="class-tree entity-list">
					<ClassTree names={index.RootClasses} removed={false} />
				</ul>
			</section>
			<section id="removed-classes" class="class-container set removed">
				<header>
					<h2>
						Removed classes <Count n={removed.length} of="#removed-classes li > .entity-link.removed" />
						<SortControls />
					</h2>
				</header>
				<ul class="class-tree entity-list">
					<ClassTree names={removedRoots} removed />
				</ul>
			</section>
		</article>
	);
}

// ─ Enums ─────────────────────────────────────────────────────────────────────
const EnumItems = (props: { of: EnumIndex[] }) => (
	<ul class="enum-list entity-list">
		{props.of.map((e) => (
			<li class={`set ${status(enm(e.Name))}`.trimEnd()}>
				<EntityLink to={enm(e.Name)} />
			</li>
		))}
	</ul>
);

export function EnumCatalog() {
	const [present, removed] = split(index.Enum);
	return (
		<article id="enums" class="catalog">
			<section id="present-enums">
				<header>
					<h2>
						Enums <Count n={present.length} of="#present-enums > ul > li" />
					</h2>
				</header>
				<EnumItems of={present} />
			</section>
			<section id="removed-enums" class="set removed">
				<header>
					<h2>
						Removed enums <Count n={removed.length} of="#removed-enums > ul > li" />
					</h2>
				</header>
				<EnumItems of={removed} />
			</section>
		</article>
	);
}

// ─ Types ─────────────────────────────────────────────────────────────────────
function TypeItems(props: { of: TypeIndex[]; categories: string[] }) {
	return (
		<ul class="type-category-list entity-list">
			{props.categories.map((category) => (
				<li>
					{category}
					<ul class="type-list">
						{props.of
							.filter((type) => type.Category === category)
							.map((type) => (
								<li>
									<EntityLink to={typ(type.Name)} />
								</li>
							))}
					</ul>
				</li>
			))}
		</ul>
	);
}

export function TypeCatalog() {
	const [present, removed] = split(index.Type).map((types) => ({
		types,
		categories: [...new Set(types.map((type) => type.Category))].sort(),
	}));
	return (
		<article id="types" class="catalog">
			<section id="present-types">
				<header>
					<h2>
						Types <span class="element-count">{`${present.types.length}/${present.categories.length}`}</span>
					</h2>
				</header>
				<TypeItems of={present.types} categories={present.categories} />
			</section>
			<section id="removed-types" class="set removed">
				<header>
					<h2>
						Removed types <span class="element-count">{`${removed.types.length}/${removed.categories.length}`}</span>
					</h2>
				</header>
				<TypeItems of={removed.types} categories={removed.categories} />
			</section>
		</article>
	);
}

// ─ Updates ───────────────────────────────────────────────────────────────────
function RecentUpdates() {
	const updates = recentUpdates({ days: 14 }).filter((update) => update.ChangesCount > 0);
	return (
		<article id="updates">
			<header>
				<h2>Recent updates</h2>
			</header>
			<ul id="update-list" class="entity-list">
				{updates.map((update) => (
					<li class="update">
						<a class="permalink" title="Permanent link" href={updateLink(update)}>
							<Time date={update.Date} /> (<Version of={update.Version} />)
						</a>
						<ReleaseNotes version={update.Version} />
						<ul class="change-list">
							{summarizeChanges(update).map((change) => (
								<li class={changeType(change).toLowerCase()}>
									<EntityLink to={changeEntity(change)} />
								</li>
							))}
							<li>
								<a href={updateLink(update)}>more...</a>
							</li>
						</ul>
					</li>
				))}
			</ul>
		</article>
	);
}

export const Home = () => (
	<section class="catalogs">
		<ClassCatalog />
		<EnumCatalog />
		<TypeCatalog />
		<RecentUpdates />
	</section>
);
