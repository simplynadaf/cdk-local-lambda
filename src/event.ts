import type { Request } from "express";

export interface LambdaEvent {
  httpMethod: string;
  path: string;
  resource: string;
  pathParameters: Record<string, string> | null;
  queryStringParameters: Record<string, string> | null;
  multiValueQueryStringParameters: Record<string, string[]> | null;
  headers: Record<string, string>;
  multiValueHeaders: Record<string, string[]>;
  body: string | null;
  isBase64Encoded: boolean;
  requestContext: {
    httpMethod: string;
    path: string;
    resourcePath: string;
    stage: string;
    requestId: string;
    identity: { sourceIp: string; userAgent: string };
    authorizer?: Record<string, any>;
  };
}

export function buildEvent(req: Request, routePath: string, stage: string): LambdaEvent {
  const pathParams = Object.keys(req.params).length > 0 ? req.params : null;

  let queryStringParameters: Record<string, string> | null = null;
  let multiValueQueryStringParameters: Record<string, string[]> | null = null;

  if (Object.keys(req.query).length > 0) {
    queryStringParameters = {};
    multiValueQueryStringParameters = {};
    for (const [key, val] of Object.entries(req.query)) {
      if (Array.isArray(val)) {
        queryStringParameters[key] = val[val.length - 1] as string;
        multiValueQueryStringParameters[key] = val as string[];
      } else {
        queryStringParameters[key] = val as string;
        multiValueQueryStringParameters[key] = [val as string];
      }
    }
  }

  const headers: Record<string, string> = {};
  const multiValueHeaders: Record<string, string[]> = {};
  for (const [key, val] of Object.entries(req.headers)) {
    if (typeof val === "string") {
      headers[key] = val;
      multiValueHeaders[key] = [val];
    } else if (Array.isArray(val)) {
      headers[key] = val[val.length - 1];
      multiValueHeaders[key] = val;
    }
  }

  let body: string | null = null;
  if (req.body !== undefined && req.body !== null) {
    body = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
  }

  return {
    httpMethod: req.method,
    path: req.path,
    resource: routePath,
    pathParameters: pathParams,
    queryStringParameters,
    multiValueQueryStringParameters,
    headers,
    multiValueHeaders,
    body,
    isBase64Encoded: false,
    requestContext: {
      httpMethod: req.method,
      path: req.path,
      resourcePath: routePath,
      stage,
      requestId: crypto.randomUUID(),
      identity: {
        sourceIp: req.ip || "127.0.0.1",
        userAgent: req.get("user-agent") || "",
      },
    },
  };
}
