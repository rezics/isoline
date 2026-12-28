import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "isoline",
		entrypoint: "./worker/index.js",
		compatibilityDate: "2026-12-28",
		domains: ["isoline.telic.cc"],
		workersDev: false,
		previewUrls: false,
		assets: { runWorkerFirst: ["/data/*"], notFoundHandling: "none" },
		env: {
			ASSETS: bindings.assets(),
			RELEASES: bindings.r2({ name: "isoline-releases" }),
		},
		observability: {
			enabled: true,
			redactQueryString: true,
			headSamplingRate: 0.1,
			traces: { enabled: true, headSamplingRate: 0.01 },
		},
	},
});
