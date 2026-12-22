import { defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "roar",
		compatibilityDate: "2026-12-01",
		domains: ["rapi.barkafterbark.com"],
		// it's all static, so there's no code to run
		assets: { notFoundHandling: "404-page" },
	},
});
