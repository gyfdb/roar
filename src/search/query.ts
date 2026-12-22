// parses what people search for, src/content/search.md describes the syntax

import type { Field, FieldName, RowType } from "./database";
import { fields, MEMBERS, PRIMARY, SECONDARY } from "./database";

export type Test =
	| { op: "any" }
	| { op: "fuzzy" | "sub"; value: string }
	| { op: "regexp"; value: RegExp }
	| { op: "is"; value: string | boolean }
	| { op: "=" | "<" | "<=" | ">" | ">="; value: number }
	| { op: "range"; min: number; max: number };

export type Expr =
	| { type: "and" | "or"; operands: Expr[] }
	| { type: "not"; operand: Expr }
	| { type: "kind"; kinds: RowType[] }
	| { type: "tag"; tag: string }
	/** Only for the given kinds of rows, or everything that has the field */
	| { type: "field"; field: FieldName; test: Test; kinds?: RowType[] };

export interface Query {
	/** What to look for. Missing if there's only selectors that don't select. */
	expr?: Expr;
	/** Fields to list instead of the entities, * is for the fields themselves */
	list: (FieldName | "is" | "tag" | "*")[];
	limit?: number;
	/** Very important results */
	extra: string[];
}

export class QueryError extends Error {}

const kinds: Record<string, RowType[]> = {
	class: ["Class"],
	property: ["Property"],
	function: ["Function"],
	event: ["Event"],
	callback: ["Callback"],
	enum: ["Enum"],
	enumitem: ["EnumItem"],
	type: ["Type"],
	primary: PRIMARY,
	secondary: SECONDARY,
	member: MEMBERS,
};

// ─ Parser ────────────────────────────────────────────────────────────────────
// Each method either moves past what it's looking for, or returns undefined and
// stays put. Null is for selectors that don't end up in the expression.
type Selected = Expr | null | undefined;

class Parser {
	private at = 0;
	readonly query: Query = { list: [], extra: [] };

	constructor(private readonly text: string) {}

	// ─ Helpers
	private match(pattern: RegExp): RegExpExecArray | undefined {
		// has to be sticky
		pattern.lastIndex = this.at;
		const found = pattern.exec(this.text);
		if (!found) return undefined;
		this.at = pattern.lastIndex;
		return found;
	}

	private token(text: string): boolean {
		if (!this.text.startsWith(text, this.at)) return false;
		this.at += text.length;
		return true;
	}

	/** Goes back to where it was if there's nothing. */
	private attempt<T>(parse: () => T | undefined): T | undefined {
		const start = this.at;
		const found = parse();
		if (found === undefined) this.at = start;
		return found;
	}

	private space(): true {
		this.match(/(?:\s|#\{[^]*?\}#)*/y);
		return true;
	}

	// ─ Expressions
	parse(): Query {
		this.space();
		const expr = this.or();
		this.space();
		if (expr === undefined || this.at < this.text.length) {
			throw new QueryError(`Unexpected character at ${this.at + 1}.`);
		}
		if (expr) this.query.expr = expr;
		return this.query;
	}

	private operands(type: "and" | "or", operand: () => Selected, operator: () => boolean): Selected {
		const first = operand();
		if (first === undefined) return undefined;
		const all = [first];
		for (;;) {
			const next = this.attempt(() => (operator() ? operand() : undefined));
			if (next === undefined) break;
			all.push(next);
		}
		const operands = all.filter((expr) => expr !== null);
		if (operands.length === 0) return null;
		return operands.length === 1 ? operands[0] : { type, operands };
	}

	private or(): Selected {
		return this.operands("or", () => this.and(), () => {
			this.space();
			return (this.token("||") || this.token(",")) && this.space();
		});
	}

	private and(): Selected {
		return this.operands("and", () => this.unary(), () => {
			const explicit = this.attempt(() => (this.space() && this.token("&&")) || undefined);
			return (explicit || !!this.match(/\s+/y)) && this.space();
		});
	}

	private unary(): Selected {
		const selector = this.selector();
		if (selector !== undefined) return selector;
		const inverted = this.attempt(() => {
			this.space();
			if (!this.token("!")) return undefined;
			this.space();
			return this.unary();
		});
		if (inverted !== undefined) return inverted && { type: "not", operand: inverted };
		return this.attempt(() => {
			if (!this.token("(")) return undefined;
			this.space();
			const expr = this.or();
			this.space();
			return this.token(")") ? expr : undefined;
		});
	}

	// ─ Selectors
	private selector(): Selected {
		for (const parse of [this.result, this.prefixed, this.compound, this.name]) {
			const found = parse.call(this);
			if (found !== undefined) return found;
		}
		return undefined;
	}

	// TODO: sort and go don't do anything yet
	private result(): Selected {
		if (this.match(/\/sort:\w+[<>]?/iy) || this.match(/\/go:\w+/iy)) return null;
		return this.attempt(() => {
			if (!this.match(/\/limit:/iy)) return undefined;
			const limit = this.number();
			if (limit === undefined) return undefined;
			this.query.limit = limit;
			return null;
		});
	}

	private prefixed(): Selected {
		if (this.token("*:")) {
			this.query.list.push("*");
			return null;
		}
		return this.attempt(() => {
			const name = this.match(/(\w+):/y)?.[1].toLowerCase();
			if (name === "is" || name === "tag") {
				const value = this.match(/\w+/y)?.[0].toLowerCase();
				if (value === undefined) return this.list(name);
				if (name === "tag") return { type: "tag", tag: value };
				if (!(value in kinds)) throw new QueryError(`There's no kind called ${value}.`);
				return { type: "kind", kinds: kinds[value] };
			}
			if (name === "memecat") {
				const test = this.string();
				const says = test && "value" in test ? ` ⦟⟮ ${test.value} ⟯` : "";
				this.query.extra.push(`˖⁺‧₊˚˖⁺‧₊˚˖⁺‧₊˚˖⁺‧₊˚ᓚ₍ ˆ•⩊•ˆ₎${says}`);
				return null;
			}
			if (!name || !Object.hasOwn(fields, name)) return undefined;

			const field = name as FieldName;
			const test = this.test(fields[field].kind);
			if (!test) return this.list(field);
			if (field !== "security") return { type: "field", field, test };
			// properties have two of them
			return {
				type: "or",
				operands: [
					{ type: "field", field, test },
					{ type: "field", field: "writesecurity", test },
				],
			};
		});
	}

	private list(name: Query["list"][number]): null {
		this.query.list.push(name);
		return null;
	}

	private compound(): Selected {
		const primary = (test: Test, kinds: RowType[]): Expr => ({ type: "field", field: "primary", test, kinds });
		const secondary = (test: Test): Expr => ({ type: "field", field: "secondary", test });
		return this.attempt(() => {
			const before = this.string();
			if (!this.token(".")) return undefined;
			const after = this.string();
			if (before && after) return { type: "and", operands: [primary(before, SECONDARY), secondary(after)] };
			if (before) return primary(before, PRIMARY);
			return after && secondary(after);
		});
	}

	private name(): Selected {
		const test = this.string();
		return test && matchName(test);
	}

	// ─ Values
	private test(kind: Field["kind"]): Test | undefined {
		if (kind === "string") return this.string();
		if (kind === "bool") return this.bool();
		if (kind === "number") return this.numeric();
		return this.numeric() ?? this.string();
	}

	private any(): Test | undefined {
		return this.token("*") ? { op: "any" } : undefined;
	}

	private string(): Test | undefined {
		const any = this.any();
		if (any) return any;
		const word = this.match(/\w+/y);
		if (word) return { op: "fuzzy", value: word[0] };
		const regexp = this.match(/\/((?:\\[^]|[^/\\])*)\/([imsuv]*)/y);
		if (regexp) {
			try {
				return { op: "regexp", value: new RegExp(regexp[1], regexp[2]) };
			} catch {
				throw new QueryError("That's not a regular expression.");
			}
		}
		return (
			this.quoted(/'((?:\\[^]|[^'\\])*)'/y, (value) => ({ op: "sub", value })) ??
			this.quoted(/"((?:\\[^]|[^"\\])*)"/y, (value) => ({ op: "is", value })) ??
			this.quoted(/~((?:\\[^]|[^~\\])*)~/y, (value) => ({ op: "fuzzy", value }))
		);
	}

	private quoted(pattern: RegExp, make: (value: string) => Test): Test | undefined {
		const found = this.match(pattern);
		return found && make(unescape(found[1]));
	}

	private bool(): Test | undefined {
		if (this.match(/(?:0|no|false)\b/iy)) return { op: "is", value: false };
		if (this.match(/(?:1|yes|true)\b/iy)) return { op: "is", value: true };
		return this.any();
	}

	private numeric(): Test | undefined {
		const any = this.any();
		if (any) return any;
		return this.attempt<Test>(() => {
			const op = this.match(/[<>]=?/y)?.[0] as "<" | "<=" | ">" | ">=" | undefined;
			const value = this.number();
			if (value === undefined) return undefined;
			if (op) return { op, value };
			const max = this.attempt(() => (this.token("..") ? this.number() : undefined));
			return max === undefined ? { op: "=", value } : { op: "range", min: value, max };
		});
	}

	private number(): number | undefined {
		const found = this.match(/([+-]?)(\d+(?:\.\d+)?|\.\d+|inf)|nan/iy);
		if (!found) return undefined;
		const [, sign, digits] = found;
		if (!digits) return NaN;
		const value = digits.toLowerCase() === "inf" ? Infinity : Number(digits);
		return sign === "-" ? -value : value;
	}
}

// ─ Strings ───────────────────────────────────────────────────────────────────
const escapes: Record<string, string> = { t: "\t", n: "\n", r: "\r", "\n": "" };

function unescape(text: string): string {
	return text.replace(
		/\\(?:x([\dA-Fa-f]{2})|u([\dA-Fa-f]{4})|U([\dA-Fa-f]{8})|([^]))/g,
		(_, x?: string, u?: string, U?: string, char?: string) => {
			if (char !== undefined) return escapes[char] ?? char;
			const code = Number.parseInt((x ?? u ?? U)!, 16);
			return code > 0x10ffff ? "\uFFFD" : String.fromCodePoint(code);
		},
	);
}

// ─ Queries ───────────────────────────────────────────────────────────────────
const matchName = (test: Test): Expr => ({
	type: "or",
	operands: [
		{ type: "field", field: "primary", test, kinds: PRIMARY },
		{ type: "field", field: "secondary", test },
	],
});

/** Throws a QueryError if it doesn't make sense. */
export const parse = (text: string) => new Parser(text).parse();

/** For anything that isn't a proper query, looks for names like it. */
export const plain = (text: string): Query => ({ list: [], extra: [], expr: matchName({ op: "fuzzy", value: text }) });
