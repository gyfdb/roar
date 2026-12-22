import type { Entity } from "../data";
import { entityDump } from "../data";
import { EntityLink } from "./entity";

type Level = "low" | "medium" | "high";

// in the order they're shown
const notes: [tag: string, level: Level, what: string, text: string][] = [
	["NotScriptable", "high", "is not scriptable", "It cannot be accessed by script code."],
	["NoYield", "medium", "cannot yield", "Attempting to yield within it will result in an error."],
	["CanYield", "medium", "can yield", "It may or may not block the calling thread until completion."],
	["Yields", "medium", "yields", "It will block the calling thread until completion."],
	["NotReplicated", "medium", "is not replicated", "Its interface does not cross the network boundary."],
	["NotCreatable", "low", "is not creatable", "Instances of this class cannot be created with Instance.new."],
	["Service", "low", "is a service", "It is a singleton that may be acquired with GetService."],
	["Settings", "low", "is a settings container", "It contains settings that affect the behavior of the peer."],
	["ReadOnly", "low", "is read-only", "Its value can be read, but it cannot be modified."],
	["WriteOnly", "low", "is write-only", "Its value can be modified, but it cannot be read."],
	["NotBrowsable", "low", "is not browsable", "It is not visible in Studio's object browser."],
	["Hidden", "low", "is hidden", "It is not meant to be used, and may have unresolved issues."],
	["PlayerReplicated", "low", "is player-replicated", "Its data is replicated between the server and only a single client."],
	["CustomLuaState", "low", "has a custom internal state", "It may behave in a non-standard way."],
];

/** Boxes that explain the tags of an entity. */
export function StatusList(props: { of: Entity }) {
	const e = props.of;
	const dump = entityDump(e);
	if (!dump?.Tags.length) return null;

	const kind = e.type === "EnumItem" ? "item" : e.type.toLowerCase();
	const preferred = dump.PreferredDescriptor.Name;
	const instead: Entity | false =
		!!preferred &&
		preferred !== (e.secondary ?? e.primary) &&
		(e.secondary ? { ...e, secondary: preferred } : { ...e, primary: preferred });

	return (
		<div class="status-list">
			{dump.Tags.includes("Deprecated") && (
				<div class="status-box high">
					<span class="header">This {kind} is deprecated.</span> It exists only for backward compatibility, and should
					not be used for new work.
					{instead && (
						<>
							{" "}
							<EntityLink to={instead} simple={!!e.secondary} /> should be used instead.
						</>
					)}
				</div>
			)}
			{notes
				.filter(([tag]) => dump.Tags.includes(tag))
				.map(([, level, what, text]) => (
					<div class={`status-box ${level}`}>
						<span class="header">
							This {kind} {what}.
						</span>{" "}
						{text}
					</div>
				))}
		</div>
	);
}
