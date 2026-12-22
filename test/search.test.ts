import { describe, expect, test } from "bun:test";
import type { Expr, Test } from "../src/search/query";
import { parse } from "../src/search/query";
import { fuzzyMatch } from "../src/search/fuzzy";
import { Database } from "../src/search/database";
import type { RowType } from "../src/search/database";
import { search } from "../src/search/search";

// ─ Parser ────────────────────────────────────────────────────────────────────
const name = (value: string): Expr => ({
	type: "or",
	operands: [
		{ type: "field", field: "primary", test: { op: "fuzzy", value }, kinds: ["Class", "Enum", "Type"] },
		{ type: "field", field: "secondary", test: { op: "fuzzy", value } },
	],
});
const and = (...operands: Expr[]): Expr => ({ type: "and", operands });
const or = (...operands: Expr[]): Expr => ({ type: "or", operands });
const not = (operand: Expr): Expr => ({ type: "not", operand });
const field = (text: string) => {
	const { expr } = parse(text);
	return expr?.type === "field" ? expr.test : undefined;
};

describe("parser", () => {
	test.each<[string, Expr]>([
		["foo", name("foo")],
		[" foo #{ hey }# ", name("foo")],
		["foo bar", and(name("foo"), name("bar"))],
		["foo&&bar", and(name("foo"), name("bar"))],
		["foo,bar !fizz,buzz", or(name("foo"), and(name("bar"), not(name("fizz"))), name("buzz"))],
		["(foo || bar) (!fizz, buzz)", and(or(name("foo"), name("bar")), or(not(name("fizz")), name("buzz")))],
		["IS:Class", { type: "kind", kinds: ["Class"] }],
		["tag:Service", { type: "tag", tag: "service" }],
	])("%s", (text, expr) => expect(parse(text).expr).toEqual(expr));

	test.each<[string, Test]>([
		["members:4", { op: "=", value: 4 }],
		["members:<=4", { op: "<=", value: 4 }],
		["members:-1..2.5", { op: "range", min: -1, max: 2.5 }],
		["members:>inf", { op: ">", value: Infinity }],
		["removed:yes", { op: "is", value: true }],
		["removed:*", { op: "any" }],
		["primary:'a\\'\\x41\\u0042\\U00000043'", { op: "sub", value: "a'ABC" }],
		['primary:"foo"', { op: "is", value: "foo" }],
		["primary:/a\\/b/i", { op: "regexp", value: /a\/b/i }],
		["default:5", { op: "=", value: 5 }],
		["default:foo", { op: "fuzzy", value: "foo" }],
	])("%s", (text, expected) => expect(field(text)).toEqual(expected));

	test("things that aren't part of the expression", () => {
		expect(parse("/limit:5 *: superclass: is:")).toEqual({ list: ["*", "superclass", "is"], extra: [], limit: 5 });
		expect(parse("foo tag:")).toMatchObject({ list: ["tag"], expr: name("foo") });
	});

	test.each(["", "foo-bar", "a.b.c", "is:nope", "nope:foo", "(foo", "foo,", '"foo', "/(/", "members:x"])(
		"doesn't like %j",
		(text) => expect(() => parse(text)).toThrow(),
	);
});

// ─ Fuzzy ─────────────────────────────────────────────────────────────────────
test("fuzzy match", () => {
	expect(fuzzyMatch("bp", "Part")).toBeUndefined();
	expect(fuzzyMatch("part", "Part")).toBeGreaterThan(fuzzyMatch("part", "BasePart")!);
	expect(fuzzyMatch("bp", "BasePart")).toBeGreaterThan(fuzzyMatch("bp", "Subpar")!);
});

// ─ Search ────────────────────────────────────────────────────────────────────
/** A database with just classes and types, other fields aren't set. */
function build(classes: { name: string; superclasses?: number; tagged?: boolean; removed?: boolean }[], types: string[]) {
	const strings = ["Class", "Type", "Service", ...classes.map((c) => c.name), ...types];
	const text = new TextEncoder();
	const blob = strings.flatMap((s) => [...text.encode(s)]);
	const tables: [RowType, number][] = [["Class", classes.length], ["Type", types.length]];
	const rows = [...classes, ...types.map((n) => ({ name: n, superclasses: undefined, tagged: false, removed: false }))].map((c) => {
		const row = new Uint8Array(23).fill(0xff);
		const view = new DataView(row.buffer);
		view.setUint16(0, strings.indexOf(c.name), true);
		view.setUint32(4, (c.removed ? 1 : 0) | (c.tagged ? 2 : 0), true);
		if (c.superclasses !== undefined) view.setUint8(8, c.superclasses);
		return row;
	});
	const u16 = (n: number) => [n & 0xff, n >> 8];
	return new Database(
		new Uint8Array([
			...u16(strings.length), ...u16(blob.length), 0, 2, 1, 0, 0, 0,
			...tables.flatMap(([, count]) => u16(count)),
			...strings.map((s) => s.length), ...blob,
			0, 1, 2,
			...rows.flatMap((row) => [...row]),
		]).buffer,
	);
}

describe("search", () => {
	const db = build(
		[
			{ name: "Part", superclasses: 4 },
			{ name: "BasePart", superclasses: 2 },
			{ name: "Players", superclasses: 2, tagged: true },
			{ name: "Hint", superclasses: 0, removed: true },
		],
		["Vector3"],
	);
	const find = (text: string) =>
		search(db, parse(text)).map((result) => ("row" in result ? result.row.primary : result.value));

	test.each<[string, (string | number | boolean)[]]>([
		["part", ["Part", "BasePart"]],
		["'Part'", ["Part", "BasePart"]],
		['"Part"', ["Part"]],
		["superclasses:2", ["BasePart", "Players"]],
		["superclasses:0..2", ["BasePart", "Players", "Hint"]],
		["!superclasses:2", ["Part", "Hint"]],
		["tag:service", ["Players"]],
		["removed:yes", ["Hint"]],
		["!is:class", ["Vector3"]],
		["is:class !tag:service removed:no", ["Part", "BasePart"]],
		["superclasses: part", [4, 2]],
	])("%s", (text, expected) => expect(find(text)).toEqual(expected));
});
