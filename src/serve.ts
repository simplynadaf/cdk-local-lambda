import express from "express";
import * as esbuild from "esbuild";
import { watch } from "chokidar";
import { join, dirname, resolve } from "path";
import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import type { RouteManifest } from "./extract.js";
import { buildEvent } from "./event.js";

export async function serve(manifest: RouteManifest, options: { port: number; stage: string; watch: boolean }) {
  const app = express();
  app.use(express.json());
  app.use(express.text());
  app.use(express.raw());

  const cache = new Map<string, any>();
  const outDir = mkdtempSync(join(tmpdir(), "cdk-local-"));

  async function loadHandler(entry: string): Promise<any> {
    if (cache.has(entry)) return cache.get(entry);

    const outfile = join(outDir, `${Buffer.from(entry).toString("hex")}.mjs`);

    await esbuild.build({
      entryPoints: [entry],
      bundle: true,
      platform: "node",
      target: "node20",
      format: "esm",
      outfile,
      sourcemap: true,
      external: ["@aws-sdk/*", "aws-sdk"],
    });

    const mod = await import(`${outfile}?t=${Date.now()}`);
    cache.set(entry, mod);
    return mod;
  }

  for (const route of manifest.routes) {
    const expressPath = route.path.replace(/{(\w+)}/g, ":$1");
    const method = route.method.toLowerCase() as keyof express.Application;

    console.log(`  ${route.method} ${route.path} → ${route.entry}`);

    (app as any)[method](expressPath, async (req: express.Request, res: express.Response) => {
      const start = Date.now();

      try {
        const envBackup: Record<string, string | undefined> = {};
        for (const [key, val] of Object.entries(route.environment)) {
          envBackup[key] = process.env[key];
          process.env[key] = val;
        }

        let authContext: Record<string, any> | undefined;
        if (route.authorizer) {
          const authMod = await loadHandler(route.authorizer);
          const authFn = authMod.handler || authMod.default;
          const token = req.get("Authorization") || "";
          const authEvent = {
            type: "TOKEN",
            authorizationToken: token,
            methodArn: `arn:aws:execute-api:local:000000000000:api/${options.stage}/${req.method}${req.path}`,
          };
          try {
            const authResult = await authFn(authEvent, {});
            const effect = authResult?.policyDocument?.Statement?.[0]?.Effect;
            if (effect === "Allow") {
              authContext = authResult.context || {};
            } else {
              res.status(403).json({ message: "Forbidden" });
              return;
            }
          } catch {
            res.status(403).json({ message: "Forbidden" });
            return;
          }
        }

        const mod = await loadHandler(route.entry);
        const handlerFn = mod[route.handler] || mod.default;

        if (!handlerFn) {
          res.status(500).json({ error: `Handler "${route.handler}" not found in ${route.entry}` });
          return;
        }

        const event = buildEvent(req, route.path, options.stage);
        if (authContext) {
          event.requestContext.authorizer = authContext;
        }

        const context = { functionName: route.entry, awsRequestId: crypto.randomUUID() };
        const result = await handlerFn(event, context);

        for (const [key, original] of Object.entries(envBackup)) {
          if (original === undefined) delete process.env[key];
          else process.env[key] = original;
        }

        const statusCode = result.statusCode || 200;
        for (const [key, value] of Object.entries(result.headers || {})) {
          res.setHeader(key, value as string);
        }

        const duration = Date.now() - start;
        console.log(`  ${route.method} ${req.path} → ${statusCode} (${duration}ms)`);

        if (result.isBase64Encoded) {
          res.status(statusCode).send(Buffer.from(result.body, "base64"));
        } else {
          res.status(statusCode).send(result.body);
        }
      } catch (err: any) {
        const duration = Date.now() - start;
        console.error(`  ${route.method} ${req.path} → 500 (${duration}ms)`);
        console.error(`  Error:`, err.message);
        res.status(500).json({ error: err.message });
      }
    });
  }

  if (options.watch) {
    const entries = manifest.routes.map((r) => r.entry);
    const authEntries = manifest.routes.map((r) => r.authorizer).filter(Boolean) as string[];
    const allEntries = [...entries, ...authEntries];
    const watchDirs = [...new Set(allEntries.map((e) => dirname(resolve(e))))];

    const watcher = watch(watchDirs, {
      ignoreInitial: true,
      ignored: ["**/node_modules/**", "**/dist/**"],
    });

    watcher.on("change", (filePath) => {
      const changedEntry = allEntries.find((e) => resolve(e) === resolve(filePath));
      if (changedEntry) {
        cache.delete(changedEntry);
        console.log(`\n  ♻ Changed: ${filePath} — invalidated 1 handler`);
      } else {
        cache.clear();
        console.log(`\n  ♻ Changed: ${filePath} — invalidated all handlers`);
      }
    });
  }

  app.listen(options.port, () => {
    console.log(`\n🚀 CDK Local Lambda running on http://localhost:${options.port}\n`);
  });
}
