import type { FieldName, Row, RowType, Value } from "./database";
import { ALL, Database, fieldsOf } from "./database";
import { fuzzyMatch } from "./fuzzy";
import type { Expr, Query, Test } from "./query";

export type Result = { score: number } & ({ row: Row } | { value: Value });

// ─ Matching ──────────────────────────────────────────────────────────────────
// Scores above 0 are a match, below are not. 0 is for rows that don't have what's
// being looked for, which stays that way when inverted.

function compare(value: number, test: Test): boolean {
	switch (test.op) {
		case "=":
			return value === test.value;
		case "<":
			return value < test.value;
		case "<=":
			return value <= test.value;
		case ">":
			return value > test.value;
		case ">=":
			return value >= test.value;
		case "range":
			return test.min <= value && value <= test.max;
	}
	return false;
}

function scoreValue(value: Value, test: Test): number {
	switch (test.op) {
		case "any":
			return 1;
		case "is":
			return value === test.value ? 1 : -1;
		case "sub":
			return String(value).includes(test.value) ? 1 : -1;
		case "regexp":
			return test.value.test(String(value)) ? 1 : -1;
		case "fuzzy":
			// 0 already means something else
			return Math.max(-1, fuzzyMatch(test.value, String(value)) || -1);
	}
	const number = Number(value);
	return compare(number, test) ? Math.max(1, number) : -1;
}

function score(row: Row, expr: Expr): number {
	switch (expr.type) {
		case "field": {
			if (expr.kinds && !expr.kinds.includes(row.type)) return 0;
			const value = row.get(expr.field);
			return value === undefined ? 0 : scoreValue(value, expr.test);
		}
		case "tag": {
			const tag = row.db.tags.find((name) => name.toLowerCase() === expr.tag);
			const tagged = tag ? row.tag(tag) : undefined;
			if (tagged === undefined) return 0;
			return tagged ? 1 : -1;
		}
		case "kind":
			return expr.kinds.includes(row.type) ? 1 : -1;
		case "and": {
			let best = 0;
			for (const operand of expr.operands) {
				const result = score(row, operand);
				if (result <= 0) return result;
				best = Math.max(best, result);
			}
			return best;
		}
		case "or": {
			let missed = 0;
			for (const operand of expr.operands) {
				const result = score(row, operand);
				if (result > 0) return result;
				if (result < 0) missed = -1;
			}
			return missed;
		}
		case "not":
			return Math.max(-1, -score(row, expr.operand));
	}
}

// ─ Searching ─────────────────────────────────────────────────────────────────
function* matches(db: Database, expr: Expr | undefined, types: RowType[]): Generator<[Row, number]> {
	for (const type of types) {
		for (const row of db.tables.get(type) ?? []) {
			const result = expr ? score(row, expr) : 1;
			if (result > 0) yield [row, result];
		}
	}
}

/** Values of a field along with the total score of what has them. */
function listValues(db: Database, query: Query): Result[] {
	const totals = new Map<Value, number>();
	const add = (value: Value, amount: number) => totals.set(value, (totals.get(value) ?? 0) + amount);
	for (const name of query.list) {
		if (name === "tag") {
			for (const tag of db.tags) add(tag, 1);
			continue;
		}
		for (const [row, result] of matches(db, query.expr, ALL)) {
			if (name === "is") {
				add(row.type, 1);
			} else if (name === "*") {
				for (const field of ["is", "tag", ...fieldsOf(row.type)]) add(field, result);
			} else {
				const value = row.get(name as FieldName);
				if (value !== undefined) add(value, result);
			}
		}
	}
	return [...totals].map(([value, score]) => ({ value, score }));
}

/** Rows that match. An entity can have several rows, only the first one counts. */
function listRows(db: Database, expr: Expr): Result[] {
	const found = new Map<string, Result>();
	for (const [row, score] of matches(db, expr, ALL)) {
		const id = [row.type, row.primary, row.secondary].join("\0");
		if (!found.has(id)) found.set(id, { row, score });
	}
	return [...found.values()];
}

/** Everything a query finds, best ones first. */
export function search(db: Database, query: Query): Result[] {
	const results = query.list.length > 0 ? listValues(db, query) : query.expr ? listRows(db, query.expr) : [];
	results.sort((a, b) => b.score - a.score);
	return [...query.extra.map((value) => ({ value, score: 1000 })), ...results];
}
