import type { Change, Update } from "../data";
import { changeField, changesOf, groupChanges, year, years } from "../data";
import { Feed, UpdateHeading } from "../components/common";
import { ReleaseNotes } from "../components/entity";
import { ChangeText } from "../components/history";

export const UpdatesNav = (props: { year?: string }) => (
	<nav id="toc">
		<ul>
			<li class="recent"><a href="/updates" aria-current={props.year ? undefined : "page"}>Recent</a></li>
			{years.map((y) => (
				<li>
					<a href={`/updates/${y}`} aria-current={y === props.year ? "page" : undefined}>{y}</a>
				</li>
			))}
		</ul>
	</nav>
);

function UpdateSection(props: { of: Update; open: boolean }) {
	const update = props.of;
	const row = (change: Change) => ({
		id: `${update.GUID}-${change.Index}`,
		"data-entity": change.Action.Element,
		"data-field": changeField(change),
	});
	return (
		<li>
			<details id={update.GUID} class="update" open={props.open}>
				<summary>
					<UpdateHeading of={update} />
					{update.ChangesCount > 0 && <ReleaseNotes version={update.Version} />}
				</summary>
				<ul class="change-list">
					{groupChanges(changesOf(update)).map(({ change, children }) => (
						<li {...row(change)}>
							<ChangeText of={change} />
							{children && children.length > 0 && (
								<ul>
									{children.map((child) => (
										<li {...row(child)}>
											<ChangeText of={child} context />
										</li>
									))}
								</ul>
							)}
						</li>
					))}
					{update.ChangesCount === 0 && <li class="no-changes">No changes</li>}
				</ul>
			</details>
		</li>
	);
}

export function UpdatesPage(props: { updates: Update[]; year?: string }) {
	// open up to the latest one that has something in it
	const latest = props.updates.findIndex((update) => update.ChangesCount > 0);
	return (
		<article id="content">
			<header>
				<h2>
					{!props.year && <Feed href="/updates.xml" />}
					{props.year ? `API updates in ${props.year}` : "Recent API updates"}
					<aside class="js">
						<label>
							<input id="expand-all" type="checkbox" /> Show all changes.
						</label>
					</aside>
				</h2>
			</header>
			<p>Click a date to expand or collapse changes.</p>
			<ul id="update-list">
				{props.updates.map((update, i) => (
					<UpdateSection of={update} open={i <= latest} />
				))}
			</ul>
		</article>
	);
}

export const updatesIn = (updates: Update[], y: string) => updates.filter((update) => year(update) === y);
