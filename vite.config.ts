import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import linkMetaHandler from "./api/link-meta.ts";
import exhibitHandler from "./api/exhibit.ts";

function araDevApiPlugin(): Plugin {
  return {
    name: "ara-dev-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = req.url?.split("?")[0];
        if (pathname === "/api/link-meta") {
          await linkMetaHandler(req, res);
          return;
        }
        if (pathname === "/api/exhibit") {
          await exhibitHandler(req, res);
          return;
        }
        next();
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Expose server-only keys from .env.local to Vite dev middleware (/api/*) without leaking to browser bundle
  const env = loadEnv(mode, process.cwd(), "");
  for (const key of ["THESYS_API_KEY", "OPENUI_MODEL", "OPENAI_API_KEY", "OPENUI_DIRECT_PROVIDER"]) {
    if (env[key] && !process.env[key]) {
      process.env[key] = env[key];
    }
  }

  return {
    server: {
      host: "::",
      port: 8080,
    },
    plugins: [react(), araDevApiPlugin(), mode === "development" && componentTagger()].filter(Boolean),
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  };
});
