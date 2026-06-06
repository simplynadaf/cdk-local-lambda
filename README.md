<div align="center">

# ⚡ cdk-local-lambda

### Run your CDK Lambda functions locally. No Docker. No SAM. Sub-second hot reload.

[![npm version](https://img.shields.io/badge/npm-v0.1.0-blue.svg)](https://www.npmjs.com/package/cdk-local-lambda)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

<br />

```
┌─────────────────────────────────────────────────────┐
│                                                     │
│   cdk synth → extract → serve                       │
│                                                     │
│   Change code. Save. Hit endpoint. Done.            │
│   No deploy. No Docker. No waiting.                 │
│                                                     │
└─────────────────────────────────────────────────────┘
```

<br />

[Quick Start](#-quick-start) •
[How It Works](#-how-it-works) •
[CLI Reference](#-cli-reference) •
[Hot Reload](#-hot-reload) •
[Examples](#-examples)

</div>

---

## 🤔 The Problem

Every CDK developer knows this loop:

```
Change 1 line → cdk deploy → wait 5-10 min → test → realize it's wrong → repeat
```

Existing solutions aren't great for CDK:

| Tool | Issue |
|------|-------|
| **SAM CLI** | Requires separate `template.yaml`, Docker cold starts, no hot reload |
| **LocalStack** | Heavy, expensive ($39/mo), awkward hot reload setup |

## 💡 The Insight

After `cdk synth`, everything you need is already in `cdk.out/` — routes, handlers, env vars, authorizers. **Why maintain a second config when the source of truth already exists?**

---

## 🚀 Quick Start

```bash
npm install --save-dev cdk-local-lambda
```

```bash
# Synthesize your CDK stack
npx cdk synth

# Run locally with hot reload
npx cdk-local dev --cdk-out cdk.out --stack MyStack --port 3001
```

**Output:**

```
Found 5 route(s)
  GET    /users        → src/handlers/listUsers.ts
  GET    /users/{id}   → src/handlers/getUser.ts
  POST   /users        → src/handlers/createUser.ts
  PUT    /users/{id}   → src/handlers/updateUser.ts
  DELETE /users/{id}   → src/handlers/deleteUser.ts

🚀 CDK Local Lambda running on http://localhost:3001
```

Edit any handler. Save. Curl. **Fresh code in <2ms.**

---

## ⚙️ How It Works

```
                    ┌──────────────────┐
                    │   cdk synth      │
                    │                  │
                    │  Your CDK code   │
                    │  is the ONLY     │
                    │  source of truth │
                    └────────┬─────────┘
                             │
                             ▼
                    ┌──────────────────┐
                    │    cdk.out/      │
                    │                  │
                    │  CloudFormation  │
                    │  template.json   │
                    └────────┬─────────┘
                             │
                    ┌────────┴─────────┐
                    │                  │
                    ▼                  ▼
           ┌──────────────┐  ┌──────────────────┐
           │   Extract    │  │  Route Manifest   │
           │              │  │                   │
           │ • API routes │  │ • method + path   │
           │ • Handlers   │──▶ • handler entry   │
           │ • Env vars   │  │ • environment     │
           │ • Authorizers│  │ • authorizer      │
           └──────────────┘  └────────┬──────────┘
                                      │
                                      ▼
                            ┌──────────────────┐
                            │   Express Server │
                            │                  │
                            │ • esbuild bundle │
                            │ • handler cache  │
                            │ • file watcher   │
                            │ • hot reload     │
                            └──────────────────┘
```

**Two phases:**

1. **Extract** — Parses the CloudFormation template from `cdk.out/`, resolves API Gateway routes → Lambda functions, traces handlers back to TypeScript source
2. **Serve** — Boots an Express server, bundles handlers on-demand with esbuild, watches for changes, invalidates only what changed

---

## 📖 CLI Reference

### `cdk-local dev`

One command to extract and serve:

```bash
npx cdk-local dev --cdk-out cdk.out --stack MyStack --port 3001 --stage dev
```

| Option | Description | Default |
|--------|-------------|---------|
| `--cdk-out` | Path to cdk.out directory | *required* |
| `--stack` | CloudFormation stack name | *required* |
| `--port` | Server port | `3001` |
| `--stage` | API Gateway stage name | `dev` |

### `cdk-local extract`

Parse template into a reusable manifest:

```bash
npx cdk-local extract --cdk-out cdk.out --stack MyStack --out .cdk-local/manifest.json
```

### `cdk-local serve`

Serve from an existing manifest:

```bash
npx cdk-local serve --manifest .cdk-local/manifest.json --port 3001 --watch
```

---

## ♻️ Hot Reload

Most tools restart everything on change. **This doesn't.**

```
  File saved
      │
      ▼
  Is it a handler entry file?
      │
      ├── YES → invalidate only that handler's cache
      │
      └── NO (shared util) → invalidate all handler caches
      
  Next request → re-bundle with esbuild (~5ms) → serve fresh code
  
  Other routes → still cached → respond in <1ms
```

**Performance measured on t3.micro:**

| Request Type | Response Time |
|---|---|
| First request (cold bundle) | ~25ms |
| Cached request | <2ms |
| After hot reload | ~5ms |

---

## 📁 Examples

The `examples/` directory contains a working setup:

```bash
cd examples
npm run dev
```

Then test:

```bash
# List users
curl http://localhost:3001/users

# Get specific user
curl http://localhost:3001/users/1

# Create user
curl -X POST http://localhost:3001/users \
  -H "Content-Type: application/json" \
  -d '{"name": "Alice", "email": "alice@example.com"}'
```

---

## 🔧 Package.json Setup

```json
{
  "scripts": {
    "synth": "cdk synth",
    "local": "npx cdk-local dev --cdk-out cdk.out --stack MyStack --port 3001",
    "dev": "npm run synth && npm run local"
  }
}
```

Then just:

```bash
npm run dev
```

---

## ✅ What Works

- API Gateway REST → Lambda (AWS_PROXY integration)
- Path parameters (`/users/{id}`)
- Query string parameters
- Request headers (single + multi-value)
- JSON/text/raw request bodies
- Custom authorizers (TOKEN type)
- Environment variables from template
- Per-handler hot reload
- esbuild TypeScript bundling

## ⚠️ Limitations

- **API Gateway only** — SQS, SNS, EventBridge, Step Functions not supported
- **No AWS mocking** — handlers call real AWS services (DynamoDB, S3, etc.)
- **Not a production replica** — Express approximates API Gateway behavior
- **REST API only** — HTTP API (v2) and WebSocket not yet supported
- **Token authorizers only** — REQUEST authorizers not supported yet

---

## 🏗️ Project Structure

```
cdk-local-lambda/
├── src/
│   ├── cli.ts          # Commander CLI entry point
│   ├── extract.ts      # CloudFormation template parser
│   ├── serve.ts        # Express server + esbuild + watcher
│   └── event.ts        # Express req → APIGatewayProxyEvent mapper
├── examples/
│   ├── cdk.out/        # Mock CDK synth output
│   └── src/handlers/   # Sample Lambda handlers
├── package.json
├── tsconfig.json
└── README.md
```

---

## 🧠 Philosophy

> The best developer tools don't add new things to manage. They remove things you were managing unnecessarily.

- **SAM** adds a template to maintain
- **LocalStack** adds an environment to manage
- **This** removes the synchronization problem entirely by reading what CDK already produces

Your CDK code is the only source of truth. If it works locally, it works on deploy.

---

## 🤝 Contributing

Contributions welcome! Areas that need love:

- [ ] HTTP API (v2) support
- [ ] REQUEST authorizer support
- [ ] Smarter dependency graph for hot reload
- [ ] `Fn::ImportValue` cross-stack resolution
- [ ] Lambda layers support
- [ ] CORS handling

---

## 📄 License

MIT © [Sarvar Nadaf](https://github.com/simplynadaf)

---

<div align="center">

**If this saves you time, give it a ⭐**

[Report Bug](https://github.com/simplynadaf/cdk-local-lambda/issues) •
[Request Feature](https://github.com/simplynadaf/cdk-local-lambda/issues)

</div>
