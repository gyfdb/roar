import type { EnumItemIndex, Related } from "../data";
import { docs, dump, enm, history, index, item, memberDump, relatedEntity, status, typ } from "../data";
import { Count, Docs, Tags } from "../components/common";
import { EntityIcon, EntityLink, HubLink } from "../components/entity";
import { HistorySection, LatestTag } from "../components/history";
import { StatusList } from "../components/status";
import { RelatedSection } from "./class";

const itemDump = (i: EnumItemIndex) => dump.Enums[i.Enum].Items[i.Name];
// these already show in how the name looks
const plainTags = ["Deprecated", "NotBrowsable", "Hidden"];
const otherTags = (i: EnumItemIndex) => itemDump(i).Tags.filter((tag) => !plainTags.includes(tag));

const parameterNames = (related: Related[]) =>
	related.map((r) =>
		r.Kind === "Parameter" ? memberDump(r.Class, r.Member)?.Parameters?.[r.Index]?.Name : undefined,
	);

// ─ Data ──────────────────────────────────────────────────────────────────────
export function gatherEnum(name: string) {
	const found = index.Enum[name];
	const items = index.EnumItem[name] ?? {};
	return {
		items: (found.ItemsByIndex ?? []).map((i) => items[i]).filter((i) => !i.Removed),
		removed: Object.values(items).filter((i) => i.Removed),
		changes: [
			...new Set([
				...(history.Object.Enum[name] ?? []),
				...Object.values(history.Object.EnumItem[name] ?? {}).flat(),
			]),
		],
		related: (found.Related ?? []).filter((r) => !r.Removed),
	};
}

export type EnumData = ReturnType<typeof gatherEnum>;

// ─ Items ─────────────────────────────────────────────────────────────────────
function ItemTable(props: { name: string; items: EnumItemIndex[] }) {
	const summary = (i: EnumItemIndex) => docs.EnumItem[i.Enum]?.[i.Name]?.Summary?.trim();
	const legacy = props.items.some((i) => itemDump(i).LegacyNames.length > 0);
	const tags = props.items.some((i) => otherTags(i).length > 0);
	const described = props.items.some(summary);
	return (
		<table class="index-card enumitems">
			<thead>
				<tr>
					<th class="col-history">History</th>
					<th class="col-icon" />
					<th class="col-name">Name</th>
					<th class="col-value">Value</th>
					{legacy && <th class="col-legacy-names">Legacy Names</th>}
					{tags && <th class="col-tags">Tags</th>}
					{described && <th class="col-desc">Description</th>}
				</tr>
			</thead>
			<tbody>
				{props.items.map((i) => (
					<tr id={`member-${i.Name}`} class={`set ${status(item(i))}`.trimEnd()}>
						<td class="col-history">
							<LatestTag of={history.Object.EnumItem[i.Enum]?.[i.Name]} />
						</td>
						<td class="col-icon">
							<EntityIcon of={item(i)} />
						</td>
						<td class="col-name">
							<EntityLink to={item(i)} simple />
						</td>
						<td class="col-value">{itemDump(i).Value}</td>
						{legacy && <td class="col-legacy-names">{itemDump(i).LegacyNames.join(", ")}</td>}
						{tags && <td class="col-tags">{otherTags(i).join(", ")}</td>}
						{described &&
							(summary(i) ? (
								<td class="col-desc" innerHTML={summary(i)} />
							) : (
								<td class="col-desc">
									<span class="no-desc" />
								</td>
							))}
					</tr>
				))}
				{props.items.length === 0 && (
					<tr class="empty">
						<td colspan="4">No members defined by {props.name}.</td>
					</tr>
				)}
			</tbody>
		</table>
	);
}

// ─ Pages ─────────────────────────────────────────────────────────────────────
const removedRows = "#removed-members-index > table > tbody > tr";

export const EnumNav = (props: { data: EnumData }) => (
	<section id="toc">
		<header>
			<h2>Contents</h2>
		</header>
		<ol class="toc">
			<li><a href="#summary">Summary</a></li>
			<li><a href="#members-index">Items</a></li>
			{props.data.removed.length > 0 && (
				<li class="set removed" data-hide-with={removedRows}>
					<a href="#removed-members-index">Removed items</a>
				</li>
			)}
			<li><a href="#description">Description</a></li>
			{props.data.changes.length > 0 && <li><a href="#history">History</a></li>}
			{props.data.related.length > 0 && (
				<li data-hide-with="#related-members > ul > li">
					<a href="#related-members">Related members</a>
				</li>
			)}
		</ol>
	</section>
);

export function EnumPage(props: { name: string; data: EnumData }) {
	const { name, data: d } = props;
	const e = enm(name);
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
				<Docs html={docs.Enum[name]?.Summary} />
				<StatusList of={e} />
				<Tags of={dump.Enums[name].Tags} />
			</section>

			<section id="members-index">
				<header>
					<h2>
						Items <Count n={d.items.length} of="#members-index > table > tbody > :not(.empty)" />
					</h2>
				</header>
				<ItemTable name={name} items={d.items} />
			</section>
			{d.removed.length > 0 && (
				<section id="removed-members-index" class="set removed" data-hide-with={removedRows}>
					<header>
						<h2>
							Removed items <Count n={d.removed.length} of={removedRows} />
						</h2>
					</header>
					<ItemTable name={name} items={d.removed} />
				</section>
			)}

			<section id="description">
				<header>
					<h2>Description</h2>
				</header>
				<Docs html={docs.Enum[name]?.Description} />
			</section>
			{d.changes.length > 0 && <HistorySection of={d.changes} members="item" />}
			<RelatedSection
				id="related-members"
				title="Related members"
				of={d.related.map(relatedEntity)}
				notes={parameterNames(d.related)}
			/>
		</article>
	);
}

/** Types have nothing but where they're used. */
export function TypePage(props: { name: string }) {
	const e = typ(props.name);
	const found = index.Type[props.name];
	const related = (found.Related ?? []).filter((r) => r.Removed === found.Removed);
	return (
		<article id="content">
			<header>
				<h1>
					<EntityIcon of={e} />
					{props.name}
					<aside>
						<HubLink to={e} />
					</aside>
				</h1>
			</header>
			<RelatedSection
				id="related-members"
				title="Related members"
				of={related.map(relatedEntity)}
				notes={parameterNames(related)}
				full
			/>
		</article>
	);
}
