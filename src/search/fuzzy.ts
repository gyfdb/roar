// Based on fts_fuzzy_match 0.1.0 by Forrest Smith, which is dual-licensed to
// the public domain and under the following license: you are granted a
// perpetual, irrevocable license to copy, modify, publish, and distribute this
// file as you see fit.

const PERFECT = 100;           // whole string matches, ignoring case
const ADJACENT = 5;            // previous letter matched too
const SEPARATOR = 10;          // comes after a separator
const CAMEL = 10;              // uppercase after a lowercase
const LEADING = -3;            // each letter before the first match
const MAX_LEADING = -9;
const UNMATCHED = -1;          // each letter that doesn't matter

/**
 * Scores how well a string matches, higher is better. Undefined unless every
 * letter of the pattern is found in order. Only scores of the same pattern can
 * be compared.
 */
export function fuzzyMatch(pattern: string, text: string): number | undefined {
	let score = 0;
	let next = 0; // position in the pattern
	let prevMatched = false;
	let prevLower = false;
	let prevSeparator = true;

	// best place for the last matched letter, if there's several
	let best: string | undefined;
	let bestScore = 0;

	for (let i = 0; i < text.length; i++) {
		const char = text[i];
		const lower = char.toLowerCase();
		const upper = char.toUpperCase();
		const wanted = pattern[next]?.toLowerCase();

		const matches = wanted === lower;
		const rematches = best === lower;

		if (best !== undefined && (matches || best === wanted)) {
			score += bestScore;
			best = undefined;
			bestScore = 0;
		}

		if (matches || rematches) {
			if (next === 0) score += Math.max(i * LEADING, MAX_LEADING);

			let found = 0;
			if (prevMatched) found += ADJACENT;
			if (prevSeparator) found += SEPARATOR;
			if (prevLower && char === upper && lower !== upper) found += CAMEL;

			if (matches) next++;
			if (found >= bestScore) {
				if (best !== undefined) score += UNMATCHED;
				best = lower;
				bestScore = found;
			}
		} else {
			score += UNMATCHED;
		}

		prevMatched = matches || rematches;
		prevLower = char === lower && lower !== upper;
		prevSeparator = char === "_" || char === " ";
	}

	if (next !== pattern.length) return undefined;
	if (best !== undefined) score += bestScore;
	if (pattern.toLowerCase() === text.toLowerCase()) score += PERFECT;
	return score;
}
