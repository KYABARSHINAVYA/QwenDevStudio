import fs from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';
import { streamManager } from '@/lib/services/stream';
import { createMessage, updateMessage } from '@/lib/services/message';
import { serializeMessage, createRealtimeMessage } from '@/lib/serializers/chat';
import { runGeneratedFilePipeline, type GeneratedFile } from '@/lib/utils/generationPipeline';
import { ensureClientDirective } from '@/lib/utils/clientComponentValidator';
import { normalizeGeneratedPath } from '@/lib/utils/pathValidator';
import { scaffoldBasicNextApp } from '@/lib/utils/scaffold';
import {
  markUserRequestAsRunning,
  markUserRequestAsCompleted,
  markUserRequestAsFailed,
} from '@/lib/services/user-requests';

interface OllamaFile {
  path: string;
  content: string;
}

interface OllamaPlan {
  summary?: string;
  files?: OllamaFile[];
}

async function ensureProjectPath(projectPath: string): Promise<string> {
  const absolute = path.isAbsolute(projectPath)
    ? path.resolve(projectPath)
    : path.resolve(process.cwd(), projectPath);
  const allowedBasePath = path.resolve(process.cwd(), process.env.PROJECTS_DIR || './data/projects');
  const relative = path.relative(allowedBasePath, absolute);

  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Project path must be within ${allowedBasePath}. Got: ${absolute}`);
  }

  await fs.mkdir(absolute, { recursive: true });
  return absolute;
}

async function listProjectFiles(projectPath: string): Promise<string[]> {
  const results: string[] = [];
  const excluded = new Set(['node_modules', '.next', '.git', 'dist', 'build']);

  async function walk(dir: string, prefix = '') {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (excluded.has(entry.name)) continue;
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, relative);
      } else {
        results.push(relative);
      }
      if (results.length >= 80) return;
    }
  }

  await walk(projectPath);
  return results;
}

function extractJson(text: string): OllamaPlan {
  const fenced = text.match(/```json\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1] ?? text;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return { summary: text.trim(), files: [] };
  }

  try {
    const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as OllamaPlan;
    return {
      summary: typeof parsed.summary === 'string' ? parsed.summary : undefined,
      files: Array.isArray(parsed.files) ? parsed.files : [],
    };
  } catch (error) {
    return { summary: text.trim(), files: [] };
  }
}

function inferAllowedPathPrefixes(instruction: string): string[] | undefined {
  const match = instruction.match(/\b(?:create|add|build|make)\s+(?:a\s+|an\s+|the\s+)?([a-z0-9-]+)\s+page\b/i);
  const route = match?.[1]?.toLowerCase();
  if (!route || ['home', 'main', 'landing', 'index'].includes(route)) {
    return undefined;
  }
  return [`app/${route}/`];
}

function parseGeneratedFiles(raw: string): GeneratedFile[] {
  const plan = extractJson(raw);
  return (plan.files ?? []).filter(
    (file): file is OllamaFile =>
      typeof file?.path === 'string' && typeof file?.content === 'string'
  );
}

async function callOllamaRaw(prompt: string, model: string, stream = false) {
  const url = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434';
  const res = await fetch(`${url}/api/generate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: stream ? 'text/event-stream' : 'application/json',
    },
    body: JSON.stringify({ model, prompt, stream }),
  });

  if (!res.ok) {
    const details = await res.text().catch(() => '');
    throw new Error(`Ollama request failed: ${res.status}${details ? ` ${details}` : ''}`);
  }

  return res;
}

export async function callOllama(prompt: string, model = 'llama3.2:latest'): Promise<string> {
  const res = await callOllamaRaw(prompt, model, false);
  const data = await res.json().catch(() => ({} as any));
  if (data && typeof data.response === 'string') return data.response;
  if (data && Array.isArray(data.results) && data.results[0] && typeof data.results[0].content === 'string') return data.results[0].content;
  return '';
}

async function streamOllamaToHandler(
  res: Response,
  onChunk: (chunk: string) => Promise<void>
) {
  const reader = res.body?.getReader();

  if (!reader) return;

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();

    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.trim()) continue;

      try {
        const parsed = JSON.parse(line);

        if (parsed.response) {
          await onChunk(parsed.response);
        }
      } catch {
        // ignore partial JSON
      }
    }
  }
}

async function executeOllamaProject(
  projectId: string,
  projectPath: string,
  instruction: string,
  model = 'llama3.2:latest',
  requestId?: string
): Promise<void> {
  const absoluteProjectPath = await ensureProjectPath(projectPath);
  await scaffoldBasicNextApp(absoluteProjectPath, projectId);
  const files = await listProjectFiles(absoluteProjectPath);
  const allowedPathPrefixes = inferAllowedPathPrefixes(instruction);

  const publishStatus = (status: string, message: string) => {
    streamManager.publish(projectId, {
      type: 'status',
      data: { status, message, ...(requestId ? { requestId } : {}) },
    });
  };

  try {
    if (requestId) await markUserRequestAsRunning(requestId);
    publishStatus('running', 'Ollama is generating project files...');

    const prompt = `
You are a coding agent inside a Next.js project workspace.
Return ONLY valid JSON with this shape:
{
  "summary": "short summary",
  "files": [
    { "path": "relative/file/path.tsx", "content": "complete file content" }
  ]
}

Rules:
- Write complete files, not patches.
- Keep paths relative to the project root.
- Do not include node_modules, .next, dist, build, or .git.
- Return only the JSON object. Do not include markdown, explanations, or code fences.
- No comments, placeholders, pseudo-code, or invalid imports.
- Use only existing dependencies.
- Code must compile with npm run build.
- Use Next.js 15 App Router only.
- Never create files inside pages/.
- Every route must be named page.tsx.
- Keep the root layout at app/layout.tsx.
- Never create _app.tsx, _document.tsx, or next.config.ts.
- Use next/navigation instead of next/router.
- If React hooks are used, the file must start with "use client";.
- Put route CSS Modules beside their page, for example app/login/page.tsx and app/login/login.module.css.
- Put global styles only in app/globals.css.
- Convert invalid paths like pages/login/index.tsx to app/login/page.tsx.
- Base files already exist: app/layout.tsx, app/page.tsx, app/globals.css, package.json, tsconfig.json, and next.config.js.
- For route-only requests, create files only inside the requested app route folder.
- Use TypeScript and Tailwind CSS.

Current project files:
${files.length > 0 ? files.join('\n') : '(empty project)'}

User request:
${instruction}
`.trim();

    // create assistant message placeholder so frontend has an ID and DB row to reference
    const assistant = await createMessage({
      projectId,
      role: 'assistant',
      messageType: 'chat',
      content: '',
      metadata: { cli_type: 'ollama' },
      cliSource: 'ollama',
      requestId,
    });

    // try streaming first
    try {
      const res = await callOllamaRaw(prompt, model, true);
      let accumulated = '';
      let lastFlush = Date.now();

      await streamOllamaToHandler(res, async (chunk) => {
        accumulated += chunk;

        // publish interim realtime message
        streamManager.publish(projectId, {
          type: 'message',
          data: createRealtimeMessage({
            id: assistant.id,
            projectId,
            role: 'assistant',
            messageType: 'chat',
            content: accumulated,
            requestId,
            isStreaming: true,
          }),
        });

        // periodically persist to DB
        const now = Date.now();
        if (now - lastFlush > 250) {
          lastFlush = now;
          try {
            await updateMessage(assistant.id, { content: accumulated });
          } catch (e) {
            console.warn('[Ollama] Failed to persist streaming content:', e);
          }
        }
      });

      // finalize accumulated
      let finalText = accumulated.trim();
      if (!finalText) {
        finalText = await callOllama(prompt, model).catch(() => '');
      }

      const plan = extractJson(finalText);
      let generatedFiles = (plan.files ?? []).filter((f): f is OllamaFile => typeof f?.path === 'string' && typeof f?.content === 'string');
      generatedFiles = generatedFiles.map((file) => ({
        ...file,
        path: normalizeGeneratedPath(file.path),
        content: ensureClientDirective(file.content),
      }));

      if (generatedFiles.length === 0) {
        throw new Error('Ollama did not return any files to write.');
      }

      const pipeline = await runGeneratedFilePipeline({
        projectId,
        projectPath: absoluteProjectPath,
        provider: 'Ollama',
        files: generatedFiles,
        requestId,
        maxRetries: 3,
        allowedPathPrefixes,
        logger: (line) => console.log(line),
        onFileWritten: async (file) => {
          const toolMessage = await createMessage({
            projectId,
            role: 'tool',
            messageType: 'tool_use',
            content: `Created/updated ${file.relativePath}`,
            metadata: { cli_type: 'ollama', action: 'Created', filePath: file.relativePath },
            cliSource: 'ollama',
            requestId,
          });
          streamManager.publish(projectId, { type: 'message', data: serializeMessage(toolMessage, { requestId }) });
        },
        repair: async ({ buildErrors, affectedFiles }) => {
          const repairPrompt = `
Build failed.

Fix ONLY the affected files.

Return ONLY valid JSON with this shape:
{
  "files": [
    { "path": "relative/file/path.tsx", "content": "complete file content" }
  ]
}

Do not regenerate successful files.
No markdown. No explanations. No comments. No placeholders. No pseudo-code.
Use Next.js App Router, TypeScript, next/navigation, and existing dependencies only.

Build errors:
${buildErrors}

Affected files:
${affectedFiles.map((file) => `--- ${file.relativePath} ---\n${file.content}`).join('\n\n')}
`.trim();
          const repairedRaw = await callOllama(repairPrompt, model);
          const repairedFiles = parseGeneratedFiles(repairedRaw);
          if (repairedFiles.length === 0) {
            throw new Error('Ollama repair did not return any corrected files.');
          }
          return repairedFiles;
        },
      });

      const finalContent = plan.summary || `Ollama generated ${generatedFiles.length} project file${generatedFiles.length === 1 ? '' : 's'}.`;
      if (!pipeline.success) {
        const errors = pipeline.build.logs.slice(-120).join('\n');
        throw new Error(errors || 'Build failed after repair attempts.');
      }

      // update assistant DB entry and publish final
      try {
        const updated = await updateMessage(assistant.id, { content: finalContent, metadata: { cli_type: 'ollama', files: pipeline.files.map(f => f.relativePath) } });
        streamManager.publish(projectId, { type: 'message', data: serializeMessage(updated, { requestId, isFinal: true }) });
      } catch (e) {
        streamManager.publish(projectId, { type: 'message', data: createRealtimeMessage({ id: assistant.id, projectId, role: 'assistant', messageType: 'chat', content: finalContent, metadata: { cli_type: 'ollama', files: pipeline.files.map(f => f.relativePath) }, requestId, isFinal: true }) });
      }

      publishStatus('completed', 'Ollama generation completed');
      if (requestId) await markUserRequestAsCompleted(requestId);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Ollama execution failed';
      publishStatus('error', message);
      if (requestId) await markUserRequestAsFailed(requestId, message);
      streamManager.publish(projectId, { type: 'message', data: createRealtimeMessage({ id: `ollama-error-${requestId ?? randomUUID()}`, projectId, role: 'assistant', messageType: 'error', content: message, metadata: { cli_type: 'ollama', error: true }, requestId, isFinal: true }) });
      throw error;
    }
  } catch (error) {
    // bubble up
    throw error;
  }
}

export async function initializeNextJsProject(projectId: string, projectPath: string, initialPrompt: string, model = 'llama3.2:latest', requestId?: string): Promise<void> {
  await executeOllamaProject(projectId, projectPath, initialPrompt, model, requestId);
}

export async function applyChanges(projectId: string, projectPath: string, instruction: string, model = 'llama3.2:latest', _sessionId?: string, requestId?: string): Promise<void> {
  await executeOllamaProject(projectId, projectPath, instruction, model, requestId);
}

export async function executeOllama(prompt: string, model = 'llama3.2:latest'): Promise<string> {
  return callOllama(prompt, model);
}
