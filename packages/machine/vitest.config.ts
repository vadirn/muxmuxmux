import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		// Tests read core's source, so they never run against a missing or stale build
		alias: {
			"@muxmuxmux/core": fileURLToPath(
				new URL("../core/src/index.ts", import.meta.url),
			),
		},
	},
	test: {
		environment: "jsdom",
	},
});
