// reads search.db, see generator/src/search.rs for how it's put together

export type RowType = "Class" | "Property" | "Function" | "Event" | "Callback" | "Enum" | "EnumItem" | "Type";
export type Value = string | number | boolean;

export const PRIMARY: RowType[] = ["Class", "Enum", "Type"];
export const MEMBERS: RowType[] = ["Property", "Function", "Event", "Callback"];
export const SECONDARY: RowType[] = [...MEMBERS, "EnumItem"];
export const ALL: RowType[] = [...PRIMARY, ...SECONDARY];

const ROW_SIZE = 23;

// ─ Fields ────────────────────────────────────────────────────────────────────
type Read = (db: Database, row: number) => Value | undefined;

// anything with all bits set isn't there
const u8 = (offset: number): Read => (db, row) => {
	const value = db.view.getUint8(row + offset);
	return value === 0xff ? undefined : value;
};
const u16 = (offset: number): Read => (db, row) => {
	const value = db.view.getUint16(row + offset, true);
	return value === 0xffff ? undefined : value;
};
const u32 = (offset: number): Read => (db, row) => {
	const value = db.view.getUint32(row + offset, true);
	return value === 0xffffffff ? undefined : value;
};
const bool = (offset: number): Read => (db, row) => {
	const value = db.view.getUint8(row + offset);
	return value === 0xff ? undefined : value !== 0;
};
// extra rows of an entity don't repeat its flags
const flag = (bit: number): Read => (db, row) => {
	const flags = db.view.getUint32(row + 4, true);
	return flags === 0xffffffff ? undefined : (flags & (1 << bit)) !== 0;
};
const string = (offset: number): Read => (db, row) => {
	const value = db.view.getUint16(row + offset, true);
	return value === 0xffff ? undefined : db.strings[value];
};
// two of these share a byte
const nibble = (offset: number, shift: 0 | 4, table: "securities" | "safeties" | "categories"): Read => (db, row) => {
	const value = (db.view.getUint8(row + offset) >> shift) & 0xf;
	return value === 0xf ? undefined : db[table][value];
};

export interface Field {
	types: RowType[];
	kind: "string" | "number" | "bool" | "any";
	read: Read;
}

const callable: RowType[] = ["Function", "Event", "Callback"];
const returning: RowType[] = ["Function", "Callback"];

// in the order the search page has them
export const fields = {
	primary:        { types: ALL,          kind: "string", read: string(0) },
	secondary:      { types: SECONDARY,    kind: "string", read: string(2) },
	removed:        { types: ALL,          kind: "bool",   read: flag(0) },

	superclasses:   { types: ["Class"],    kind: "number", read: u8(8) },
	subclasses:     { types: ["Class"],    kind: "number", read: u16(9) },
	members:        { types: ["Class"],    kind: "number", read: u16(11) },
	ancestor:       { types: ["Class"],    kind: "number", read: u8(13) },
	superclass:     { types: ["Class"],    kind: "string", read: string(15) },
	subclass:       { types: ["Class"],    kind: "string", read: string(17) },
	memcat:         { types: ["Class"],    kind: "string", read: string(19) },

	threadsafety:   { types: MEMBERS,      kind: "string", read: nibble(13, 0, "safeties") },
	security:       { types: MEMBERS,      kind: "string", read: nibble(13, 4, "securities") },

	cansave:        { types: ["Property"], kind: "bool",   read: bool(11) },
	canload:        { types: ["Property"], kind: "bool",   read: bool(12) },
	readsecurity:   { types: ["Property"], kind: "string", read: nibble(13, 4, "securities") },
	writesecurity:  { types: ["Property"], kind: "string", read: nibble(14, 0, "securities") },
	valuetypecat:   { types: ["Property"], kind: "string", read: nibble(14, 4, "categories") },
	valuetypename:  { types: ["Property"], kind: "string", read: string(15) },
	category:       { types: ["Property"], kind: "string", read: string(19) },
	default:        { types: ["Property"], kind: "any",    read: string(21) },

	returns:        { types: returning,    kind: "number", read: u8(8) },
	parameters:     { types: callable,     kind: "number", read: u16(9) },
	paramtypeopt:   { types: callable,     kind: "bool",   read: bool(11) },
	returntypeopt:  { types: returning,    kind: "bool",   read: bool(12) },
	paramtypecat:   { types: callable,     kind: "string", read: nibble(14, 0, "categories") },
	returntypecat:  { types: returning,    kind: "string", read: nibble(14, 4, "categories") },
	returntypename: { types: returning,    kind: "string", read: string(15) },
	paramtypename:  { types: callable,     kind: "string", read: string(17) },
	paramname:      { types: callable,     kind: "string", read: string(19) },
	paramdefault:   { types: returning,    kind: "any",    read: string(21) },

	enumitems:      { types: ["Enum"],     kind: "number", read: u16(9) },
	legacynames:    { types: ["EnumItem"], kind: "number", read: u8(8) },
	itemvalue:      { types: ["EnumItem"], kind: "number", read: u32(9) },
	legacyname:     { types: ["EnumItem"], kind: "string", read: string(15) },

	typecat:        { types: ["Type"],     kind: "string", read: nibble(14, 0, "categories") },
} satisfies Record<string, Field>;

export type FieldName = keyof typeof fields;
export const fieldNames = Object.keys(fields) as FieldName[];
export const fieldsOf = (type: RowType) => fieldNames.filter((name) => (fields[name].types as RowType[]).includes(type));

// ─ Database ──────────────────────────────────────────────────────────────────
export class Row {
	constructor(
		readonly db: Database,
		readonly type: RowType,
		readonly offset: number,
	) {}

	/** Undefined if this kind of row doesn't have the field. */
	get(name: FieldName): Value | undefined {
		const field: Field = fields[name];
		return field.types.includes(this.type) ? field.read(this.db, this.offset) : undefined;
	}

	get primary() {
		return this.get("primary") as string;
	}

	get secondary() {
		return this.get("secondary") as string | undefined;
	}

	get removed() {
		return this.get("removed") as boolean | undefined;
	}

	tag(name: string) {
		const bit = this.db.tags.indexOf(name) + 1; // the first is for removed
		return bit === 0 ? undefined : (flag(bit)(this.db, this.offset) as boolean | undefined);
	}
}

export class Database {
	readonly view: DataView;
	readonly strings: string[] = [];
	readonly types: RowType[];
	readonly tags: string[];
	readonly securities: string[];
	readonly safeties: string[];
	readonly categories: string[];
	/** Rows of each type */
	readonly tables: Map<RowType, Row[]>;

	constructor(buffer: ArrayBuffer) {
		const view = new DataView(buffer);
		this.view = view;

		const stringCount = view.getUint16(0, true);
		const blobSize = view.getUint16(2, true) + (view.getUint8(4) << 16);
		const counts = [5, 6, 7, 8, 9].map((offset) => view.getUint8(offset));
		const lengths = Array.from({ length: counts[0] }, (_, i) => view.getUint16(10 + i * 2, true));
		let offset = 10 + counts[0] * 2;

		// ─ Strings
		const decoder = new TextDecoder();
		let start = offset + stringCount;
		for (let i = 0; i < stringCount; i++) {
			const size = view.getUint8(offset + i);
			this.strings.push(decoder.decode(new Uint8Array(buffer, start, size)));
			start += size;
		}
		offset += stringCount + blobSize;

		// ─ Tables of names
		const [types, tags, securities, safeties, categories] = counts.map((count) => {
			const names = Array.from({ length: count }, (_, i) => this.strings[view.getUint8(offset + i)]);
			offset += count;
			return names;
		});
		this.types = types as RowType[];
		this.tags = tags;
		this.securities = securities;
		this.safeties = safeties;
		this.categories = categories;

		// ─ Rows
		this.tables = new Map(
			this.types.map((type, i) => {
				const rows = Array.from({ length: lengths[i] }, (_, n) => new Row(this, type, offset + n * ROW_SIZE));
				offset += lengths[i] * ROW_SIZE;
				return [type, rows];
			}),
		);
		if (offset !== buffer.byteLength) throw new Error("The search database is corrupted.");
	}
}
