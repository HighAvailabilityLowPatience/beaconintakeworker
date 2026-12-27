import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "beaconintakeworker",
		compatibilityDate: "2026-12-17",
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {
			FORM_ORIGIN: bindings.text("https://replace-with-form-domain.example"),
            SUPABASE_URL: bindings.text("https://dkuygofqdebnbzrniepd.supabase.co"),
		},
	},
});
