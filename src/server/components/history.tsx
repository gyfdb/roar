import type { Change, Parameter, TypeRef } from "../data";
import { changeEntity, changeField, changeType, history, memberDump, updateLink } from "../data";
import { Count, updateTitle } from "./common";
import { EntityLink } from "./entity";
import { Default, Parameters, Returns, Type } from "./values";

const words = { Add: "added", Remove: "removed", Change: "changed" };

/** Small link to the update a change was in. */
export function HistoryTag(props: { of: Change }) {
	const update = history.Update[props.of.Update];
	const word = words[changeType(props.of)];
	return (
		<a
			class={`history-tag ${word}`}
			href={`${updateLink(update)}-${props.of.Index}`}
			title={`${word[0].toUpperCase()}${word.slice(1)} on ${updateTitle(update)}`}
		>
			{update.Version.Version}
		</a>
	);
}

/** Tag of the last change in a list of them. */
export const LatestTag = (props: { of?: number[] }) => (
	<>{props.of?.length ? <HistoryTag of={history.Change[props.of.at(-1)!]} /> : null}</>
);

// ─ Changes ───────────────────────────────────────────────────────────────────
function Value(props: { change: Change; field: string; value: unknown }) {
	const { field, value } = props;
	const { Primary, Secondary } = props.change.Action;
	switch (field) {
		case "Parameters":
			return <Parameters of={(value as Parameter[]) ?? []} />;
		case "ReturnType":
			return <Returns of={value as TypeRef[]} />;
		case "ValueType":
			return <Type of={value as TypeRef} simple />;
		case "Tags":
		case "LegacyNames":
			return `[${((value as string[]) ?? []).join(", ")}]`;
		case "PreferredDescriptor":
			return (value as { Name: string }).Name || <span class="api-none" />;
		case "Default":
			// TODO: should be the type it had back then, not the latest
			return <Default type={memberDump(Primary, Secondary!)?.ValueType} value={value as string} simple />;
	}
	return value === "" || value == null ? <span class="api-none" /> : String(value);
}

/** Describes a change, like "Change Tags of Part from [] to [Deprecated]". */
export function ChangeText(props: { of: Change; context?: boolean }) {
	const { of: change } = props;
	const field = changeField(change);
	return (
		<>
			{changeType(change)} {field && `${field} of `}
			<EntityLink to={changeEntity(change)} context={props.context} />
			{field && (
				<>
					{" "}
					<span class="diff-values">
						<span class="row-from">
							<span class="col-label">from</span>{" "}
							<span class="col-value">
								<Value change={change} field={field} value={change.Prev?.[field]} />
							</span>
						</span>{" "}
						<span class="row-to">
							<span class="col-label">to</span>{" "}
							<span class="col-value">
								<Value change={change} field={field} value={change.Action.Fields?.[field]} />
							</span>
						</span>
					</span>
				</>
			)}
		</>
	);
}

/** Changes of one entity, newest first. */
export function ChangeList(props: { of: number[] }) {
	return (
		<ul class="change-list truncated-list">
			{props.of
				.toSorted((a, b) => b - a)
				.map((id) => {
					const change = history.Change[id];
					return (
						<li class="filter-element" data-entity={change.Action.Element} data-field={changeField(change)}>
							<HistoryTag of={change} /> <ChangeText of={change} context />
						</li>
					);
				})}
		</ul>
	);
}

/** History of a class or enum along with its members. */
export function HistorySection(props: { of: number[]; members: string }) {
	return (
		<section id="history" class="filter-container history-member-filter">
			<header>
				<h2>
					History <Count n={props.of.length} of="#history > ul > li" />
					<aside class="filter-controls">
						<label>
							<input class="filter-input" type="checkbox" /> <span>Hide {props.members} changes</span>
						</label>
					</aside>
				</h2>
			</header>
			<ChangeList of={props.of} />
		</section>
	);
}
