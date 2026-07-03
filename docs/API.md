# Claudable Cloud API

Base URL: `NEXT_PUBLIC_API_BASE`.

All project APIs are Next.js App Router handlers and run on the Node.js runtime.

## Health

`GET /api/health`

Returns service status, Supabase configuration status, and cloud workspace status.

## Projects

`GET /api/projects`

Lists project metadata.

`POST /api/projects`

Creates project metadata and local workspace directory.

Required JSON:

```json
{
  "project_id": "project-123",
  "name": "My App",
  "initialPrompt": "Build a CRM"
}
```

## Workspace Lifecycle

`GET /api/projects/:project_id/workspace`

Returns active workspace session metadata.

`POST /api/projects/:project_id/workspace`

Starts or reuses an isolated Docker workspace.

`DELETE /api/projects/:project_id/workspace`

Stops the active workspace container.

## Container Execution

`POST /api/projects/:project_id/workspace/exec`

Runs a command or Claude Code prompt inside the workspace container.

```json
{
  "command": ["npm", "run", "build"],
  "timeoutMs": 120000
}
```

```json
{
  "prompt": "Fix the failing build",
  "timeoutMs": 300000
}
```

TODO: In production, protect this endpoint with Supabase Auth and per-project authorization.

## File Metadata And Storage

`POST /api/projects/:project_id/files/metadata`

Indexes a generated file and optionally uploads it to Supabase Storage.

```json
{
  "path": "app/page.tsx",
  "upload": true
}
```

## Realtime Streaming

SSE and WebSocket streaming are handled through the existing chat routes and `StreamManager`.
Events are broadcast per project ID and should be scoped by Supabase Auth before public production use.

## Download

`GET /api/projects/:project_id/download`

Downloads a zip archive of the generated project excluding build artifacts, `.git`, and dependencies.
