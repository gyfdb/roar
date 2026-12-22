import { Database } from "../search/database";

export interface Loaded {
	db: Database;
	/** Light and dark icons of classes that don't have their own */
	icons: Record<string, [string, string]>;
}

let loading: Promise<Loaded> | undefined;

async function fetchFile(path: string) {
	const response = await fetch(path);
	if (!response.ok) throw new Error(`Couldn't load ${path}, got ${response.status}.`);
	return response;
}

async function load(): Promise<Loaded> {
	const [db, icons] = await Promise.all([
		fetchFile("/search.db").then((response) => response.arrayBuffer()),
		fetchFile("/icons.json").then((response) => response.json()),
	]);
	return { db: new Database(db), icons };
}

/** Only loads once, unless it fails. */
export function loadDatabase() {
	loading ??= load().catch((error) => {
		loading = undefined;
		throw error;
	});
	return loading;
}
