import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
	plugins: [react()],
	server: {
		watch: { ignored: ["**/.temp/**", "**/.isoline/**", "**/research/**", "**/data/runs.jsonl"] },
	},
	build: {
		rolldownOptions: {
			output: {
				codeSplitting: {
					groups: [
						{ name: "geometry", test: /three\.core\.js/ },
						{ name: "webgl", test: /node_modules[\\/]three[\\/]/ },
					],
				},
			},
		},
	},
});
