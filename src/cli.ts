import { Command } from "commander";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { dirname } from "path";
import { extract } from "./extract.js";
import { serve } from "./serve.js";

const program = new Command();
program.name("cdk-local").description("Local Lambda runner for CDK projects").version("0.1.0");

program
  .command("extract")
  .description("Parse cdk.out into a route manifest")
  .requiredOption("--cdk-out <path>", "Path to cdk.out directory")
  .requiredOption("--stack <name>", "Stack name")
  .option("--out <path>", "Output manifest path", ".cdk-local/manifest.json")
  .action((opts) => {
    console.log(`Extracting routes from ${opts.cdkOut}/${opts.stack}.template.json...`);
    const manifest = extract(opts.cdkOut, opts.stack);
    mkdirSync(dirname(opts.out), { recursive: true });
    writeFileSync(opts.out, JSON.stringify(manifest, null, 2));
    console.log(`Wrote ${manifest.routes.length} route(s) to ${opts.out}`);
  });

program
  .command("serve")
  .description("Start local server from manifest")
  .requiredOption("--manifest <path>", "Path to manifest.json")
  .option("--port <number>", "Port", "3001")
  .option("--stage <name>", "Stage name", "dev")
  .option("--watch", "Enable hot reload", true)
  .action(async (opts) => {
    const manifest = JSON.parse(readFileSync(opts.manifest, "utf-8"));
    console.log(`Starting server with ${manifest.routes.length} route(s)...`);
    await serve(manifest, { port: parseInt(opts.port), stage: opts.stage, watch: opts.watch });
  });

program
  .command("dev")
  .description("Extract and serve in one command")
  .requiredOption("--cdk-out <path>", "Path to cdk.out directory")
  .requiredOption("--stack <name>", "Stack name")
  .option("--port <number>", "Port", "3001")
  .option("--stage <name>", "Stage name", "dev")
  .action(async (opts) => {
    const manifest = extract(opts.cdkOut, opts.stack);
    console.log(`Found ${manifest.routes.length} route(s)`);
    await serve(manifest, { port: parseInt(opts.port), stage: opts.stage, watch: true });
  });

program.parse();
