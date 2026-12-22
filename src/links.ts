// links to entities, shared by the prerenderer and the search

export type EntityType =
	| "Class"
	| "Property"
	| "Function"
	| "Event"
	| "Callback"
	| "Enum"
	| "EnumItem"
	| "Type";

type Section = "class" | "enum" | "type";

const HUB = { class: "classes", enum: "enums", type: "datatypes" };

function section(type: EntityType): Section {
	if (type === "Enum" || type === "EnumItem") return "enum";
	return type === "Type" ? "type" : "class";
}

/** Drops what can't be in a file name, for <<<ROOT>>>. */
export const sanitize = (name: string) => name.replace(/[<>]/g, "");

/** @param slug file name of the entity's page, if it's not just the name */
export function pageLink(type: EntityType, primary: string, secondary?: string, slug = sanitize(primary)) {
	return `/${section(type)}/${slug}${secondary ? `#member-${secondary}` : ""}`;
}

export function hubLink(type: EntityType, primary: string, secondary?: string) {
	const page = `https://create.roblox.com/docs/reference/engine/${HUB[section(type)]}/${sanitize(primary)}`;
	return secondary ? `${page}#${secondary}` : page;
}

export function docLink(type: EntityType, primary: string) {
	return `https://github.com/Roblox/creator-docs/blob/main/content/en-us/reference/engine/${HUB[section(type)]}/${sanitize(primary)}.yaml`;
}
