import { Show } from "solid-js";
import type { EntityType } from "../links";
import { pageLink } from "../links";
import type { Row } from "../search/database";
import type { Loaded } from "./database";

const statusTags = {
	Deprecated: "deprecated",
	Hidden: "hidden",
	NotBrowsable: "unbrowsable",
	NotScriptable: "unscriptable",
};

/** Same as in src/server/data.ts, but from the database. */
export const rowStatuses = (row: Row) => [
	...Object.entries(statusTags)
		.filter(([tag]) => row.tag(tag))
		.map(([, name]) => name),
	...(row.removed ? ["removed"] : []),
];

export const rowSecurities = (row: Row) =>
	[...new Set([row.get("security"), row.get("writesecurity")])].filter(
		(security): security is string => !!security && security !== "None",
	);

function Icon(props: { row: Row; icons: Loaded["icons"] }) {
	const { row } = props;
	const icon = () => {
		if (row.type === "Type") return String(row.get("typecat") ?? "Primitive");
		const name = row.type === "Callback" ? "Function" : row.type;
		return rowSecurities(row).length > 0 ? `Protected${name}` : name;
	};
	const [light, dark] = props.icons[row.primary] ?? [row.primary, row.primary];
	return (
		<span class="picture" title={row.type} data-type={row.type}>
			<Show when={row.type === "Class"} fallback={<span class={`icon ${icon()}`} />}>
				<span
					class="icon"
					style={{ "--light": `url(/icons/light/${light}.png)`, "--dark": `url(/icons/dark/${dark}.png)` }}
				/>
			</Show>
		</span>
	);
}

export const RowLink = (props: { row: Row; icons: Loaded["icons"] }) => (
	<a
		class={`entity-link deco ${rowStatuses(props.row).join(" ")}`}
		href={pageLink(props.row.type, props.row.primary, props.row.secondary)}
	>
		<Icon row={props.row} icons={props.icons} />
		{props.row.secondary ? `${props.row.primary}.${props.row.secondary}` : props.row.primary}
	</a>
);

/** Just the name. */
export const NameLink = (props: { type: EntityType; primary: string; secondary?: string }) => (
	<a class="entity-link" href={pageLink(props.type, props.primary, props.secondary)}>
		{props.secondary ?? props.primary}
	</a>
);
