import { existsSync, readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/** The hosted replay always starts with three files: what there is, and the two
 *  of the scenario in the address. The page asks for them itself, instead of the
 *  app finding them out one by one. */
function preloadRecording(): Plugin {
  return {
    name: "township-preload-recording",
    apply: "build",
    transformIndexHtml() {
      const manifest = "public/demo/manifest.json";
      if (!process.env.VITE_DEMO_MODE || !existsSync(manifest)) return;
      const { default: first, scenarios } = JSON.parse(readFileSync(manifest, "utf8")) as { default: string; scenarios: string[] };
      const ask = `{
    const asked = new URLSearchParams(location.search).get("scenario");
    const id = ${JSON.stringify(scenarios)}.includes(asked) ? asked : ${JSON.stringify(first)};
    for (const file of ["manifest", id + "-scenario", id + "-towns"]) {
      const link = document.createElement("link");
      document.head.append(Object.assign(link, { rel: "preload", as: "fetch", crossOrigin: "anonymous", href: "./demo/" + file + ".json" }));
    }
  }`;
      return [{ tag: "script", injectTo: "head" as const, children: ask }];
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), preloadRecording()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // The engine changes a few times a year and the app every week:
            // apart, a returning visitor downloads it once.
            { name: "engine", test: /node_modules[\\/]phaser/ },
            { name: "react", test: /node_modules[\\/](?:react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
    // The engine, on its own, and only with a town.
    chunkSizeWarningLimit: 1300,
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8001",
      "/ws": {
        target: "ws://localhost:8001",
        ws: true,
      },
    },
  },
});
