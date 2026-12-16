import { defineConfig, type Plugin } from "vite";

/**
 * Dev-only mirror of the site Worker API. The production Worker (worker.js)
 * owns the same routes, so the app behaves the same in dev and when deployed.
 */
function devWorkerApi(): Plugin {
  return {
    name: "akverse-dev-worker-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split("?")[0] ?? "";
        if (!path.startsWith("/api/")) return next();
        try {
          const worker = (await server.ssrLoadModule("/worker.js")).default;
          const request = new Request(new URL(req.url ?? "/", "http://localhost:3000"), {
            method: req.method,
            headers: req.headers as Record<string, string>,
          });
          const response = await worker.fetch(request, {
            ASSETS: { fetch: () => new Response("Not found", { status: 404 }) },
          });
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(await response.text());
        } catch (error) {
          res.statusCode = 502;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ status: "unavailable", message: String(error) }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [devWorkerApi()],
  build: {
    target: "es2020",
  },
});
