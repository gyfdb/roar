import type { JSX } from "solid-js";
import { hubLink } from "../../links";
import type { Entity, Version } from "../data";
import { classIcons, entityDump, index, link, status } from "../data";

// ─ Icons ─────────────────────────────────────────────────────────────────────
function describe(e: Entity): { title: string; icon: string; protected?: boolean } {
	if (e.type === "Type") {
		const category = index.Type[e.primary]?.Category ?? "Primitive";
		return { title: `${category} type`, icon: category };
	}
	const icon = e.type === "Callback" ? "Function" : e.type;
	const found = entityDump(e);
	const read = found?.ReadSecurity ?? "None";
	const write = found?.WriteSecurity ?? "None";
	const security = [
		found?.Security !== "None" && found?.Security,
		read === write && read !== "None" && `Read/Write: ${read}`,
		read !== write && read !== "None" && `Read: ${read}`,
		read !== write && write !== "None" && `Write: ${write}`,
	].filter(Boolean);
	if (!security.length) return { title: e.type, icon };
	return { title: `Protected ${e.type} (${security.join(", ")})`, icon: `Protected${icon}` };
}

export function EntityIcon(props: { of: Entity }) {
	const e = props.of;
	if (e.type === "Class") {
		const [light, dark] = classIcons[e.primary] ?? ["Placeholder", "Placeholder"];
		return (
			<span class="picture" title="Class" data-type="Class">
				<span
					class="icon"
					style={`--light:url(/icons/light/${light}.png);--dark:url(/icons/dark/${dark}.png)`}
				/>
			</span>
		);
	}
	const { title, icon } = describe(e);
	return (
		<span class="picture" title={title} data-type={e.type}>
			<span class={`icon ${icon}`} />
		</span>
	);
}

// ─ Links ─────────────────────────────────────────────────────────────────────
interface LinkProps {
	to: Entity;
	/** Only show the name, without an icon */
	simple?: boolean;
	/** Leave out the primary name, for when it's already obvious */
	context?: boolean;
	/** Adds a ? to the name */
	optional?: boolean;
	noLink?: boolean;
	noStatus?: boolean;
	/** The entity can be hidden by settings, instead of only decorated */
	set?: boolean;
}

export function EntityLink(props: LinkProps) {
	const e = props.to;
	const kind = props.noStatus ? "" : ` ${props.set ? "set deco" : "deco"} ${status(e)}`;
	const name = () => {
		if (!e.secondary) return e.primary;
		return props.simple || props.context ? e.secondary : `${e.primary}.${e.secondary}`;
	};
	const body = (
		<>
			{!props.simple && <EntityIcon of={e} />}
			{name()}
			{props.optional && "?"}
		</>
	);
	return props.noLink ? (
		<span class={`entity-link${kind}`.trimEnd()}>{body}</span>
	) : (
		<a class={`entity-link${kind}`.trimEnd()} href={link(e)}>
			{body}
		</a>
	);
}

function External(props: { href: string; children: JSX.Element }) {
	return (
		<a class="entity-link hub-link" href={props.href} target="_blank" rel="external">
			<span class="picture">
				<span class="icon Hub" />
			</span>
			{props.children}
		</a>
	);
}

export const HubLink = (props: { to: Entity }) => (
	<External href={hubLink(props.to.type, props.to.primary, props.to.secondary)}>CreatorHub</External>
);

export const ReleaseNotes = (props: { version: Version }) => (
	<External href={`https://create.roblox.com/docs/release-notes/release-notes-${props.version.Version}`}>
		Release notes
	</External>
);

// ─ Lists ─────────────────────────────────────────────────────────────────────
export function EntityList(props: {
	of: Entity[];
	/** Text after an entity */
	note?: (index: number) => string | undefined;
	/** This one isn't a link */
	current?: string;
	full?: boolean;
}) {
	return (
		<ul class={`entity-list${props.full ? "" : " truncated-list"}`}>
			{props.of.map((e, i) => {
				const note = props.note?.(i);
				return (
					<li class={`set ${status(e)}`.trimEnd()}>
						<EntityLink to={e} noLink={!!props.current && e.primary === props.current} />
						{note && ` (${note})`}
					</li>
				);
			})}
		</ul>
	);
}
