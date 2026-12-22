// writes every page as html, src/server decides what those are

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Plugin } from "vite";
import { runnerImport } from "vite";
import solid from "vite-plugin-solid";

type Server = typeof import("../src/server/index");

const types: Record<string, string> = {
	xml: "application/xml",
	json: "application/json",
};

/** Loads src/server the way node would want it, apart from the client's build. */
async function load(): Promise<Server> {
	const { module } = await runnerImport<Server>("/src/server/index.tsx", {
		configFile: false,
		logLevel: "error",
		plugins: [solid({ ssr: true, solid: { hydratable: false } })],
	});
	return module;
}

/** Path of the file for a page. No folders with an index, so links stay plain. */
const fileOf = (path: string) => (path === "/" ? "index.html" : `${path.slice(1)}.html`);

export function prerender(): Plugin {
	return {
		name: "prerender",

		// ─ Development ─────────────────────────────────────────────────────────
		configureServer(server) {
			// takes a while, so get going before anyone asks for a page
			let loading: Promise<Server> | undefined = load();
			loading.catch(() => {}); // shows up when opening a page
			server.watcher.on("change", (file) => {
				if (!/[\\/](src|data)[\\/]/.test(file) || /[\\/]src[\\/](client|styles)[\\/]/.test(file)) return;
				loading = undefined;
				server.ws.send({ type: "full-reload" });
			});
			const assets =
				'<script type="module" src="/@vite/client"></script>' +
				'<link rel="stylesheet" href="/src/styles/main.scss">' +
				'<script type="module" src="/src/client/main.ts"></script>';

			server.middlewares.use(async (request, response, next) => {
				const path = decodeURIComponent((request.url ?? "/").split("?")[0]);
				// leave anything of vite's alone
				if (/^\/(@|src\/|node_modules\/)/.test(path)) return next();
				try {
					loading ??= load();
					const { files, render } = await loading;
					if (path in files) {
						response.setHeader("Content-Type", types[path.split(".").at(-1)!] ?? "text/plain");
						response.end(files[path]());
						return;
					}
					let html = render(path, assets);
					if (!html && request.headers.accept?.includes("text/html")) {
						response.statusCode = 404;
						html = render("/404", assets);
					}
					if (!html) return next();
					response.setHeader("Content-Type", "text/html; charset=utf-8");
					response.end(html);
				} catch (error) {
					loading = undefined;
					next(error);
				}
			});
		},

		// ─ Build ───────────────────────────────────────────────────────────────
		applyToEnvironment: (environment) => environment.name === "client",
		async writeBundle(options, bundle) {
			const tags = Object.values(bundle).flatMap((file) => {
				if (file.type === "chunk") {
					return file.isEntry && file.name === "main" ? `<script type="module" src="/${file.fileName}"></script>` : [];
				}
				return file.fileName.endsWith(".css") ? `<link rel="stylesheet" href="/${file.fileName}">` : [];
			});
			if (tags.length !== 2) this.error(`Expected one script and one stylesheet, got: ${tags.join(" ")}`);

			const { files, paths, render } = await load();
			const write = async (path: string, content: string) => {
				const file = join(options.dir!, path);
				await mkdir(dirname(file), { recursive: true });
				await writeFile(file, content);
			};
			for (const path of paths) await write(fileOf(path), render(path, tags.join(""))!);
			for (const [path, make] of Object.entries(files)) await write(path, make());
			this.info(`wrote ${paths.length} pages`);
		},
	};
}
