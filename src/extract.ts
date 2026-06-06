import { readFileSync, existsSync } from "fs";
import { join, resolve } from "path";

export interface RouteManifest {
  routes: Route[];
}

export interface Route {
  method: string;
  path: string;
  entry: string;
  handler: string;
  environment: Record<string, string>;
  authorizer: string | null;
}

interface CfTemplate {
  Resources: Record<string, CfResource>;
}

interface CfResource {
  Type: string;
  Properties: Record<string, any>;
}

export function extract(cdkOutDir: string, stackName: string): RouteManifest {
  const templatePath = join(cdkOutDir, `${stackName}.template.json`);
  const template: CfTemplate = JSON.parse(readFileSync(templatePath, "utf-8"));
  const resources = template.Resources;

  const lambdaFunctions = new Map<string, CfResource>();
  const apiMethods = new Map<string, CfResource>();
  const apiResources = new Map<string, CfResource>();
  const authorizers = new Map<string, CfResource>();

  for (const [id, resource] of Object.entries(resources)) {
    switch (resource.Type) {
      case "AWS::Lambda::Function":
        lambdaFunctions.set(id, resource);
        break;
      case "AWS::ApiGateway::Method":
        apiMethods.set(id, resource);
        break;
      case "AWS::ApiGateway::Resource":
        apiResources.set(id, resource);
        break;
      case "AWS::ApiGateway::Authorizer":
        authorizers.set(id, resource);
        break;
    }
  }

  const paths = buildPathMap(apiResources);
  const routes: Route[] = [];

  for (const [, method] of apiMethods) {
    const props = method.Properties;
    if (props.HttpMethod === "OPTIONS") continue;

    const httpMethod = props.HttpMethod;
    const resourceId = resolveRef(props.ResourceId);
    const path = paths.get(resourceId!) || "/";

    const lambdaId = extractLambdaId(props.Integration);
    if (!lambdaId) continue;

    const lambdaResource = lambdaFunctions.get(lambdaId);
    if (!lambdaResource) continue;

    const entry = resolveEntryPoint(lambdaResource, lambdaId, cdkOutDir);
    const handler = lambdaResource.Properties.Handler?.split(".").pop() || "handler";
    const environment = resolveEnvironment(lambdaResource.Properties.Environment?.Variables);

    const authorizerId = resolveRef(props.AuthorizerId);
    const authorizerEntry = resolveAuthorizerEntry(authorizerId, authorizers, lambdaFunctions, cdkOutDir);

    routes.push({ method: httpMethod, path, entry, handler, environment, authorizer: authorizerEntry });
  }

  if (routes.length === 0) {
    console.warn("⚠ No API Gateway routes found in the template.");
  }

  return { routes };
}

function buildPathMap(apiResources: Map<string, CfResource>): Map<string, string> {
  const paths = new Map<string, string>();

  function getPath(logicalId: string): string {
    if (paths.has(logicalId)) return paths.get(logicalId)!;
    const resource = apiResources.get(logicalId);
    if (!resource) return "/";

    const pathPart = resource.Properties.PathPart || "";
    const parentId = resolveRef(resource.Properties.ParentId);

    if (!parentId || !apiResources.has(parentId)) {
      const path = `/${pathPart}`;
      paths.set(logicalId, path);
      return path;
    }

    const parentPath = getPath(parentId);
    const fullPath = `${parentPath}/${pathPart}`.replace("//", "/");
    paths.set(logicalId, fullPath);
    return fullPath;
  }

  for (const id of apiResources.keys()) {
    getPath(id);
  }
  return paths;
}

function resolveRef(value: any): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (value.Ref) return value.Ref;
  if (value["Fn::GetAtt"]) return value["Fn::GetAtt"][0];
  return null;
}

function extractLambdaId(integration: any): string | null {
  if (!integration?.Uri) return null;
  const uri = JSON.stringify(integration.Uri);
  const match = uri.match(/"Fn::GetAtt":\s*\["([^"]+)",\s*"Arn"\]/);
  return match ? match[1] : null;
}

function resolveEntryPoint(lambda: CfResource, logicalId: string, cdkOutDir: string): string {
  const code = lambda.Properties.Code;

  if (code?.S3Key) {
    const assetHash = code.S3Key.replace(".zip", "");
    const assetDir = join(cdkOutDir, `asset.${assetHash}`);

    const metaPath = join(assetDir, ".esbuild.meta.json");
    if (existsSync(metaPath)) {
      const meta = JSON.parse(readFileSync(metaPath, "utf-8"));
      const inputs = Object.keys(meta.inputs || meta.outputs?.["index.js"]?.inputs || {});
      const entry = inputs.find((f: string) => f.endsWith(".ts") || f.endsWith(".js"));
      if (entry) return resolve(entry);
    }

    if (existsSync(join(assetDir, "index.js"))) {
      return join(assetDir, "index.js");
    }
  }

  if (lambda.Properties._localEntry) {
    return resolve(lambda.Properties._localEntry);
  }

  return `src/handlers/${logicalId}.ts`;
}

function resolveEnvironment(vars: Record<string, any> | undefined): Record<string, string> {
  if (!vars) return {};
  const resolved: Record<string, string> = {};
  for (const [key, value] of Object.entries(vars)) {
    if (typeof value === "string") {
      resolved[key] = value;
    } else if (value?.Ref) {
      resolved[key] = `[REF:${value.Ref}]`;
    } else {
      resolved[key] = JSON.stringify(value);
    }
  }
  return resolved;
}

function resolveAuthorizerEntry(
  authorizerId: string | null,
  authorizers: Map<string, CfResource>,
  lambdaFunctions: Map<string, CfResource>,
  cdkOutDir: string
): string | null {
  if (!authorizerId) return null;
  const authorizer = authorizers.get(authorizerId);
  if (!authorizer) return null;
  const uri = authorizer.Properties.AuthorizerUri;
  const lambdaId = extractLambdaId({ Uri: uri });
  if (!lambdaId) return null;
  const lambda = lambdaFunctions.get(lambdaId);
  if (!lambda) return null;
  return resolveEntryPoint(lambda, lambdaId, cdkOutDir);
}
