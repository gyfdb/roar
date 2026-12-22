// shows everything in the search database, on /debug/search

import { createSignal, For, Show } from "solid-js";
import { render } from "solid-js/web";
import type { FieldName, Row, RowType } from "../search/database";
import { fieldsOf } from "../search/database";
import type { Loaded } from "./database";
import { loadDatabase } from "./database";
import { NameLink } from "./entity";

const typeOf = (category: unknown) => (category === "Class" || category === "Enum" ? category : "Type");

function Cell(props: { row: Row; field: FieldName }) {
	const { row, field } = props;
	const value = row.get(field);
	if (value === undefined) return <td class="x" />;
	const text = String(value);
	switch (field) {
		case "primary":
			return <td><NameLink type={row.type} primary={text} /></td>;
		case "secondary":
			return <td><NameLink type={row.type} primary={row.primary} secondary={text} /></td>;
		case "superclass":
		case "subclass":
			return <td><NameLink type="Class" primary={text} /></td>;
		case "valuetypename":
		case "returntypename":
		case "paramtypename":
			return <td><NameLink type={typeOf(row.get(field.replace("name", "cat") as FieldName))} primary={text} /></td>;
	}
	return <td>{text}</td>;
}

function Table(props: { type: RowType; rows: Row[]; tags: string[] }) {
	const columns = fieldsOf(props.type);
	return (
		<table class="search-database">
			<thead>
				<tr>
					<th>row</th>
					<For each={[...columns, ...props.tags]}>{(name) => <th>{name}</th>}</For>
				</tr>
			</thead>
			<tbody>
				<For each={props.rows}>
					{(row, i) => (
						<tr>
							<td>{i()}</td>
							<For each={columns}>{(field) => <Cell row={row} field={field} />}</For>
							<For each={props.tags}>{(tag) => <td>{row.tag(tag) ? "true" : ""}</td>}</For>
						</tr>
					)}
				</For>
			</tbody>
		</table>
	);
}

const List = (props: { name: string; of: string[] }) => (
	<li>
		{props.name} ({props.of.length})
		<ul>
			<For each={props.of}>{(name) => <li>{name}</li>}</For>
		</ul>
	</li>
);

function SearchData() {
	const [loaded, setLoaded] = createSignal<Loaded>();
	const [error, setError] = createSignal("");
	const [open, setOpen] = createSignal<RowType>();
	const load = () => loadDatabase().then(setLoaded, (reason) => setError(String(reason)));
	return (
		<Show when={loaded()?.db} fallback={error() || <button onClick={load}>Load the database</button>}>
			{(db) => (
				<>
					<ul>
						<List name="Tag" of={db().tags} />
						<List name="Security" of={db().securities} />
						<List name="ThreadSafety" of={db().safeties} />
						<List name="TypeCategory" of={db().categories} />
					</ul>
					{/* one at a time, these are huge */}
					<For each={[...db().tables]}>
						{([type, rows]) => (
							<button onClick={() => setOpen(type)}>
								{type} ({rows.length} rows)
							</button>
						)}
					</For>
					<Show when={open()} keyed>
						{(type) => <Table type={type} rows={db().tables.get(type)!} tags={db().tags} />}
					</Show>
				</>
			)}
		</Show>
	);
}

export function initDebug() {
	const container = document.getElementById("search-data");
	if (container) render(() => <SearchData />, container);
}
