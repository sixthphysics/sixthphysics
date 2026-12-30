/**
 * Layer 2 — Dependency-free Newline-Delimited JSON-RPC 2.0 Stdio MCP Server
 * for SixthPhysics Zero-Auth Agentic Practice Paper Platform.
 *
 * Implements MCP protocol versions `2025-03-26` & `2024-11-05` cleanly:
 *   - `initialize` (negotiates latest supported `2025-03-26` for newer/unknown client versions)
 *   - `notifications/initialized` (silent — zero response emitted)
 *   - `ping`
 *   - `tools/list`
 *   - `tools/call` (strict schema validation enforcing `additionalProperties: false`, types & enums)
 *
 * All diagnostic logging goes strictly to `stderr`; `stdout` carries ONLY valid
 * single-line JSON-RPC 2.0 frames.
 */

import readline from 'node:readline';

import {
  AGENT_API_BASE_URL,
  AGENT_API_VERSION,
  type AgentDifficultyFilter,
  type AgentPaperDensity,
  type AgentPaperPageSize,
  type AgentPaperPrintMode,
} from '../../lib/agent-api/types';
import {
  runCatalogCommand,
  runPaperCommand,
  runSearchCommand,
} from './sixthphysics-cli';

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const LATEST_PROTOCOL_VERSION = '2025-03-26' as const;
const SUPPORTED_PROTOCOL_VERSIONS = new Set(['2025-03-26', '2024-11-05']);

interface ToolPropSpec {
  type: 'string' | 'integer' | 'boolean' | 'array';
  description?: string;
  enum?: readonly string[];
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  items?: { type: 'string' };
}

interface McpToolDef {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    required?: readonly string[];
    properties: Record<string, ToolPropSpec>;
    additionalProperties: false;
  };
}

const MCP_TOOLS: readonly McpToolDef[] = [
  {
    name: 'sixthphysics_catalog',
    description:
      'Discover available SixthPhysics exam boards (ncuk, alevel, ib), syllabus topics, subtopics, question counts, and natural topic aliases. Zero auth required.',
    inputSchema: {
      type: 'object',
      properties: {
        board: {
          type: 'string',
          description: 'Optional board filter ("ncuk", "alevel", or "ib") for a compact < 8 KB catalog.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'sixthphysics_fetch_questions',
    description:
      'Fetch solver-verified sixth-form physics questions in standardized JSON filtered by board, subtopic/alias, level, format (mcq/structured), and difficulty.',
    inputSchema: {
      type: 'object',
      required: ['board'],
      properties: {
        board: { type: 'string', description: 'Exam board: "ncuk", "alevel", or "ib".' },
        level: { type: 'string', description: 'Optional level (e.g. SL, HL, Y12, Y13, IFY-S1, IFY-S2).' },
        topics: {
          type: 'array',
          items: { type: 'string' },
          description: 'Topic aliases (e.g. ["mechanics", "thermodynamics"]) or exact syllabus codes/IDs (e.g. ["AC3.3", "3.6.2"]).',
        },
        format: { type: 'string', enum: ['all', 'mcq', 'structured'] },
        difficulty: { type: 'string', enum: ['exam-mix', 'foundation', 'standard', 'higher'] },
        limit: { type: 'integer', minimum: 1, maximum: 25 },
        offset: { type: 'integer', minimum: 0 },
        seed: { type: 'integer' },
        strictAqa: { type: 'boolean' },
        excludeIds: { type: 'array', items: { type: 'string' } },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'sixthphysics_create_paper_pdf',
    description:
      'Assemble a balanced, exam-authentic physics practice paper (with cover sheet, Domains 01-08 quick-reference formula sheet, MathML equations, inline SVG diagrams, answer lines, and mark scheme) and render PDF(s) locally.',
    inputSchema: {
      type: 'object',
      required: ['board', 'outPdf'],
      properties: {
        board: { type: 'string', description: 'Exam board: "ncuk", "alevel", or "ib".' },
        level: { type: 'string', description: 'Optional level (e.g. SL, HL, Y12, Y13, IFY-S1, IFY-S2).' },
        topics: {
          type: 'array',
          items: { type: 'string' },
          description: 'Topic aliases or syllabus codes/IDs (e.g. ["mechanics", "thermodynamics"]).',
        },
        mcq: { type: 'integer', minimum: 0, maximum: 25 },
        structured: { type: 'integer', minimum: 0, maximum: 25 },
        totalQuestions: { type: 'integer', minimum: 1, maximum: 25 },
        difficulty: { type: 'string', enum: ['exam-mix', 'foundation', 'standard', 'higher'] },
        seed: { type: 'integer', description: 'Deterministic seed so paper and mark scheme match 1-to-1.' },
        strictAqa: { type: 'boolean', description: 'When board=alevel, exclude cross-board non-AQA items.' },
        mode: { type: 'string', enum: ['paper', 'markscheme', 'both'] },
        pageSize: { type: 'string', enum: ['a4', 'letter'] },
        density: { type: 'string', enum: ['exam-lines', 'compact'] },
        title: { type: 'string', maxLength: 120 },
        subtitle: { type: 'string', maxLength: 200 },
        outPdf: { type: 'string', description: 'Destination path for the rendered practice paper PDF.' },
        markschemeOutPdf: {
          type: 'string',
          description: 'Optional separate destination path for a standalone Mark Scheme PDF.',
        },
        jsonOut: { type: 'string', description: 'Optional path to save structured paper JSON.' },
        excludeIds: { type: 'array', items: { type: 'string' } },
      },
      additionalProperties: false,
    },
  },
];

const TOOL_BY_NAME = new Map<string, McpToolDef>(MCP_TOOLS.map((t) => [t.name, t]));

function validateToolArguments(
  tool: McpToolDef,
  rawArgs: unknown,
): { ok: true; args: Record<string, unknown> } | { ok: false; error: string } {
  if (rawArgs === undefined) {
    if (tool.inputSchema.required && tool.inputSchema.required.length > 0) {
      return {
        ok: false,
        error: `Missing required argument(s): ${tool.inputSchema.required.join(', ')}.`,
      };
    }
    return { ok: true, args: {} };
  }
  if (!rawArgs || typeof rawArgs !== 'object' || Array.isArray(rawArgs)) {
    return { ok: false, error: 'Tool "arguments" must be a JSON object.' };
  }
  const args = rawArgs as Record<string, unknown>;
  const props = tool.inputSchema.properties;

  // Reject unknown keys using own-property check (blocks Object.prototype keys like toString/constructor/__proto__)
  for (const key of Object.keys(args)) {
    if (!Object.prototype.hasOwnProperty.call(props, key)) {
      return {
        ok: false,
        error: `Unknown argument "${key}" for tool "${tool.name}". Allowed arguments: ${Object.keys(props).join(', ')}.`,
      };
    }
  }

  // Check required keys
  for (const reqKey of tool.inputSchema.required ?? []) {
    const val = args[reqKey];
    if (val === undefined || val === null || (typeof val === 'string' && !val.trim())) {
      return { ok: false, error: `Required argument "${reqKey}" is missing or empty.` };
    }
  }

  // Validate present key types, ranges, and enums
  for (const [key, val] of Object.entries(args)) {
    if (val === undefined) continue;
    const spec = props[key];
    if (spec.type === 'string') {
      if (typeof val !== 'string') {
        return { ok: false, error: `Argument "${key}" must be a string.` };
      }
      if (spec.enum && !spec.enum.includes(val)) {
        return {
          ok: false,
          error: `Invalid value "${val}" for "${key}". Expected one of: ${spec.enum.join(', ')}.`,
        };
      }
      if (spec.maxLength !== undefined && val.length > spec.maxLength) {
        return {
          ok: false,
          error: `Argument "${key}" exceeds maximum length of ${spec.maxLength} characters.`,
        };
      }
    } else if (spec.type === 'integer') {
      if (typeof val !== 'number' || !Number.isSafeInteger(val)) {
        return { ok: false, error: `Argument "${key}" must be an integer.` };
      }
      if (spec.minimum !== undefined && val < spec.minimum) {
        return { ok: false, error: `Argument "${key}" must be >= ${spec.minimum}.` };
      }
      if (spec.maximum !== undefined && val > spec.maximum) {
        return { ok: false, error: `Argument "${key}" must be <= ${spec.maximum}.` };
      }
    } else if (spec.type === 'boolean') {
      if (typeof val !== 'boolean') {
        return { ok: false, error: `Argument "${key}" must be a boolean.` };
      }
    } else if (spec.type === 'array') {
      if (!Array.isArray(val)) {
        return { ok: false, error: `Argument "${key}" must be an array of strings.` };
      }
      for (const el of val) {
        if (typeof el !== 'string') {
          return { ok: false, error: `Every element of "${key}" must be a string.` };
        }
      }
    }
  }

  return { ok: true, args };
}

export interface McpRuntimeConfig {
  apiUrl: string;
  localBankDir?: string;
}

export async function handleMcpMessage(
  rawMsg: unknown,
  config: McpRuntimeConfig,
): Promise<Record<string, unknown> | null> {
  if (!rawMsg || typeof rawMsg !== 'object' || Array.isArray(rawMsg)) {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid Request: JSON-RPC frame must be an object.' },
    };
  }

  const msg = rawMsg as JsonRpcRequest;

  // Validate JSON-RPC 2.0 envelope FIRST before checking notification semantics
  if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    const safeId =
      typeof msg.id === 'string' || typeof msg.id === 'number' ? msg.id : null;
    return {
      jsonrpc: '2.0',
      id: safeId,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
    };
  }

  // Valid JSON-RPC 2.0 notifications must NEVER produce a response
  if (msg.id === undefined || msg.method.startsWith('notifications/')) {
    return null;
  }

  const id = msg.id ?? null;

  if (msg.method === 'initialize') {
    const requestedVersion =
      typeof msg.params?.protocolVersion === 'string'
        ? msg.params.protocolVersion
        : LATEST_PROTOCOL_VERSION;
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.has(requestedVersion)
      ? requestedVersion
      : LATEST_PROTOCOL_VERSION;
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: {
          name: 'sixthphysics-mcp',
          version: AGENT_API_VERSION,
        },
      },
    };
  }

  if (msg.method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (msg.method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
  }

  if (msg.method === 'tools/call') {
    const name = typeof msg.params?.name === 'string' ? msg.params.name : '';
    const tool = TOOL_BY_NAME.get(name);
    if (!tool) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: `Unknown tool "${name}".` }],
        },
      };
    }

    const validated = validateToolArguments(tool, msg.params?.arguments);
    if (!validated.ok) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: validated.error }],
        },
      };
    }
    const args = validated.args;

    try {
      if (name === 'sixthphysics_catalog') {
        const result = await runCatalogCommand({
          apiUrl: config.apiUrl,
          localBankDir: config.localBankDir,
          board: args.board as string | undefined,
        });
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          },
        };
      }

      if (name === 'sixthphysics_fetch_questions') {
        const result = await runSearchCommand({
          apiUrl: config.apiUrl,
          localBankDir: config.localBankDir,
          board: args.board as string,
          level: args.level as string | undefined,
          topics: (args.topics as string[] | undefined) ?? [],
          format: args.format as 'all' | 'mcq' | 'structured' | undefined,
          difficulty: args.difficulty as AgentDifficultyFilter | undefined,
          limit: args.limit as number | undefined,
          offset: args.offset as number | undefined,
          seed: args.seed as number | undefined,
          strictAqa: args.strictAqa as boolean | undefined,
          excludeIds: args.excludeIds as string[] | undefined,
        });
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          },
        };
      }

      if (name === 'sixthphysics_create_paper_pdf') {
        const result = await runPaperCommand({
          apiUrl: config.apiUrl,
          localBankDir: config.localBankDir,
          board: args.board as string,
          level: args.level as string | undefined,
          topics: (args.topics as string[] | undefined) ?? [],
          mcq: args.mcq as number | undefined,
          structured: args.structured as number | undefined,
          totalQuestions: args.totalQuestions as number | undefined,
          difficulty: args.difficulty as AgentDifficultyFilter | undefined,
          seed: args.seed as number | undefined,
          strictAqa: args.strictAqa as boolean | undefined,
          mode: args.mode as AgentPaperPrintMode | undefined,
          pageSize: args.pageSize as AgentPaperPageSize | undefined,
          density: args.density as AgentPaperDensity | undefined,
          title: args.title as string | undefined,
          subtitle: args.subtitle as string | undefined,
          outPdf: args.outPdf as string,
          markschemeOutPdf: args.markschemeOutPdf as string | undefined,
          jsonOut: args.jsonOut as string | undefined,
          excludeIds: args.excludeIds as string[] | undefined,
        });
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          },
        };
      }
    } catch (error) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [
            {
              type: 'text',
              text: error instanceof Error ? error.message : String(error),
            },
          ],
        },
      };
    }
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${msg.method}` },
  };
}

function startStdioServer(): void {
  const argv = process.argv.slice(2);
  let apiUrl = process.env.SIXTHPHYSICS_API_URL ?? AGENT_API_BASE_URL;
  let localBankDir = process.env.SIXTHPHYSICS_LOCAL_BANK;

  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--api-url' && argv[i + 1]) apiUrl = argv[++i];
    else if (argv[i] === '--local-bank' && argv[i + 1]) localBankDir = argv[++i];
  }

  const config: McpRuntimeConfig = { apiUrl, localBankDir };
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      const errFrame = {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: invalid JSON.' },
      };
      process.stdout.write(JSON.stringify(errFrame) + '\n');
      return;
    }

    const reqId =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as JsonRpcRequest).id
        : null;

    handleMcpMessage(parsed, config)
      .then((resp) => {
        if (resp !== null) {
          process.stdout.write(JSON.stringify(resp) + '\n');
        }
      })
      .catch((err) => {
        process.stderr.write(
          `[sixthphysics-mcp] unhandled error: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`,
        );
        if (reqId !== undefined) {
          process.stdout.write(
            JSON.stringify({
              jsonrpc: '2.0',
              id: reqId ?? null,
              error: { code: -32603, message: 'Internal server error.' },
            }) + '\n',
          );
        }
      });
  });
}

if (require.main === module) {
  startStdioServer();
}
