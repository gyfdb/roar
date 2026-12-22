import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { prerender } from "./plugins/prerender.ts";

export default defineConfig({
	appType: "mpa",
	plugins: [prerender(), solid()],
	build: {
		rollupOptions: {
			input: { main: "src/client/main.ts", style: "src/styles/main.scss" },
		},
	},
});
