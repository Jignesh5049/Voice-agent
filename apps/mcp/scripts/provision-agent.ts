#!/usr/bin/env tsx
/**
 * Provisions the ElevenLabs voice agent + its MCP server binding from code.
 *
 * Everything this script manages used to live only in the ElevenLabs web
 * dashboard: the system prompt, the MCP server binding, the tool approval
 * policy, and the tool timeouts. None of it was diffable and all of it got
 * silently clobbered whenever someone clicked around in the UI.
 *
 * Dry-run by default — prints the current remote state and the diff it would
 * apply. Pass `--apply` to actually mutate the workspace.
 *
 *   pnpm --filter @apps/mcp provision:agent
 *   pnpm --filter @apps/mcp provision:agent -- --apply
 *
 * Idempotent: the MCP server is matched on `config.name`, so re-running
 * updates in place rather than creating a duplicate.
 */
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { ElevenLabsClient, ElevenLabs } from "@elevenlabs/elevenlabs-js";

dotenv.config({ path: path.resolve(__dirname, "../.env") });

// ---------------------------------------------------------------------------
// Desired state
// ---------------------------------------------------------------------------

const DEFAULT_AGENT_ID = process.env.ELEVENLABS_AGENT_ID || "";
const DEFAULT_MCP_URL = "https://mcp.example.com/sse";
const MCP_SERVER_NAME = process.env.ELEVENLABS_MCP_SERVER_NAME || "RestaurantOS";

const MCP_SERVER_DESCRIPTION =
  "RestaurantOS ordering tools for the phone line: live store status, " +
  "session/cart management, menu search, customer lookup and creation, " +
  "checkout, and order status/cancellation.";

const PROMPT_PATH = path.resolve(__dirname, "../prompts/voice-cashier.md");

/**
 * Store facts the tools do not cover — address, delivery suburbs, socials.
 *
 * Deliberately contains no menu and no prices. A knowledge base is a SECOND
 * source of truth, and the one thing this agent must never have is a second
 * place to get a dish name from: it would go stale on the first sold-out item
 * and hand the model something plausible to answer with instead of calling a
 * tool. Anything that changes stays in the tools.
 */
const KB_PATH = path.resolve(__dirname, "../prompts/knowledge-base.md");
const KB_DOCUMENT_NAME = process.env.ELEVENLABS_KB_NAME || "Store facts";

/**
 * "prompt" injects the whole document into context on every turn. "auto" uses
 * RAG retrieval, which needs the document indexed first and can simply not
 * retrieve.
 *
 * Attached on "auto" this document did not reach the agent at all, and the
 * model filled the gap: asked where the shop is, it answered "1451 Anzac
 * Avenue, Kallangur, Queensland" — a fabricated address in the wrong state.
 * That is worse than having no knowledge base, because a refusal is honest and
 * an invented address sends someone 2,000km away.
 *
 * The document is ~2KB. There is no reason to pay a retrieval step, or its
 * failure mode, for that.
 */
const KB_USAGE_MODE = "prompt" as const;

/** The voice tools registered in `src/tools/index.ts`. */
const EXPECTED_TOOLS = [
  "get_store_status",
  "start_order",
  "search_menu",
  "add_to_cart",
  "update_cart",
  "remove_from_cart",
  "view_cart",
  "set_order_notes",
  "lookup_customer",
  "create_customer",
  "checkout",
  "get_order_status",
  "cancel_order",
  "transfer_to_human",
] as const;

/**
 * Per-tool overrides — deliberately TIGHTENING-ONLY.
 *
 * The SDK schema says a per-tool `response_timeout_secs` "overrides the server's
 * response timeout for this MCP tool", but the public MCP docs don't document
 * precedence, so that is documentation rather than proof. The design therefore
 * never depends on it:
 *
 *   server default = the LOOSEST value any tool needs (checkout's 15s)
 *   overrides      = only ever shorter, for tools that must fail fast
 *
 * If overrides silently don't apply, every tool falls back to 15s — slower
 * failure surfacing, but no lost orders. The inverse (server 10s + a 15s
 * override on checkout) would silently tighten the one tool that writes to the
 * backend, turning slow-but-successful orders into lost ones. That is the same
 * class of bug as everything else fixed this week, pointed the other way.
 *
 * `checkout` intentionally has no entry: it inherits the server default, so it
 * does not depend on override precedence at all. It is five sequential backend
 * round trips (GET /settings, GET /menu twice, GET /customers/phone/:phone,
 * POST /orders) plus Redis, and a JWT refresh on top if the token expired.
 *
 * `get_store_status` and `start_order` run before the agent has said anything
 * real, so pre-tool speech there is the "let me check" stutter bug; they also
 * need to fail fast because the caller is sitting in silence.
 *
 * Note: the API floor for `response_timeout_secs` is 5 (see McpServerConfigInput).
 */
const TOOL_OVERRIDES: Record<string, ElevenLabs.McpToolConfigOverrideInput> = {
  get_store_status: {
    toolName: "get_store_status",
    responseTimeoutSecs: 5,
    preToolSpeech: ElevenLabs.PreToolSpeechMode.Off,
  },
  start_order: {
    toolName: "start_order",
    responseTimeoutSecs: 5,
    preToolSpeech: ElevenLabs.PreToolSpeechMode.Off,
  },
};

// ---------------------------------------------------------------------------
// CLI plumbing
// ---------------------------------------------------------------------------

const argv = process.argv.slice(2);
const APPLY = argv.includes("--apply");
const PULL_PROMPT = argv.includes("--pull-prompt");
const ROTATE_SECRET = argv.includes("--rotate-secret");
const USE_REQUEST_HEADER = argv.includes("--use-request-header");

/** Name of the ElevenLabs workspace secret holding the MCP shared secret. */
const SECRET_NAME = process.env.ELEVENLABS_MCP_SECRET_NAME || "RESTAURANT_MCP_SHARED_SECRET";

/**
 * The LLM is left alone unless ELEVENLABS_LLM is set, so this script never
 * silently swaps the model out from under a working agent.
 *
 * Validated here, before any network call, rather than passed through: a typo
 * would otherwise surface as a failure on a live phone line, and you would need
 * a valid API key just to discover you had misspelled a model name.
 */
/**
 * First message, spoken before any tool runs.
 *
 * The original — "Thanks for calling Yiros! Give me just one second." —
 * promises a wait and then delivers silence, because S0/S1 run with
 * pre_tool_speech off. Callers filled the gap themselves ("Okay.") and the
 * agent treated that as its cue, which is how the first live call opened with
 * "Great, our system is all set up for you."
 *
 * Asking the question up front means the gate tools run during the caller's
 * natural reply instead of during dead air.
 */
const DESIRED_FIRST_MESSAGE =
  process.env.ELEVENLABS_FIRST_MESSAGE || "Thanks for calling! What can I get for you?";

const DESIRED_LLM = process.env.ELEVENLABS_LLM;
if (DESIRED_LLM && !Object.values(ElevenLabs.Llm).includes(DESIRED_LLM as ElevenLabs.Llm)) {
  console.error(
    `\nFATAL: ELEVENLABS_LLM="${DESIRED_LLM}" is not a model this SDK knows.\n` +
      `Run with --list-llms to see the supported values.\n`,
  );
  process.exit(1);
}

if (argv.includes("--list-llms")) {
  console.log("\nModels this SDK accepts for ELEVENLABS_LLM:\n");
  for (const v of Object.values(ElevenLabs.Llm)) console.log(`  ${v}`);
  console.log("");
  process.exit(0);
}

if (argv.includes("--help") || argv.includes("-h")) {
  console.log(`
provision-agent — provision the restaurant ElevenLabs agent from version-controlled config

  --apply               Actually write changes. Without it this is a read-only dry run.
  --pull-prompt         Overwrite prompts/voice-cashier.md with the live remote prompt
                        and exit. Use this to re-sync after someone edits in the UI.
  --rotate-secret       Overwrite the existing workspace secret with MCP_API_KEY.
                        Off by default: the API cannot read a secret back, so an
                        accidental rotation would silently break the live binding.
  --use-request-header  Bind the shared secret as a plaintext Authorization header
                        instead of a workspace secret. Discouraged.
  --list-llms           Print every model the SDK accepts, then exit.
  --help, -h            This message.

Environment:
  XI_API_KEY                  (required) ElevenLabs API key.
  ELEVENLABS_AGENT_ID         Agent to provision. Default ${DEFAULT_AGENT_ID}
  MCP_SERVER_URL              Public MCP SSE URL. Default ${DEFAULT_MCP_URL}
  ELEVENLABS_MCP_SERVER_NAME  Match key for idempotency. Default "${MCP_SERVER_NAME}"
  MCP_API_KEY                 Shared secret. Stored as a workspace secret and bound
                              by id; must match MCP_API_KEY on the mcp container.
  ELEVENLABS_MCP_SECRET_ID    Existing workspace secret id to bind instead.
  ELEVENLABS_MCP_SECRET_NAME  Name for the managed secret. Default "${SECRET_NAME}"
  MCP_RESPONSE_TIMEOUT_SECS   Server-level tool timeout, and the value checkout
                              inherits. Default 15
  ELEVENLABS_LLM              Model driving the agent. Unset leaves it untouched,
                              so this script never silently swaps the model.
                              See --list-llms.
`);
  process.exit(0);
}

let FAILED = false;

const c = {
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
};

function heading(text: string) {
  console.log(`\n${c.bold(c.cyan(text))}\n${c.dim("─".repeat(text.length))}`);
}

function field(label: string, value: unknown) {
  console.log(`  ${label.padEnd(28)} ${value === undefined || value === null ? c.dim("(unset)") : String(value)}`);
}

function warn(msg: string) {
  console.log(`  ${c.yellow("!")} ${msg}`);
}

function fail(msg: string) {
  console.log(`  ${c.red("x")} ${msg}`);
  FAILED = true;
}

function ok(msg: string) {
  console.log(`  ${c.green("+")} ${msg}`);
}

type Change = { label: string; from: unknown; to: unknown };

function diff(changes: Change[], label: string, from: unknown, to: unknown) {
  if (to === undefined) return;
  if (JSON.stringify(from) === JSON.stringify(to)) return;
  changes.push({ label, from, to });
}

function printChanges(changes: Change[]) {
  if (changes.length === 0) {
    ok("already matches desired state, nothing to do");
    return;
  }
  for (const ch of changes) {
    const from = ch.from === undefined || ch.from === null ? "(unset)" : JSON.stringify(ch.from);
    console.log(`  ${c.yellow("~")} ${ch.label}: ${c.red(from)} ${c.dim("→")} ${c.green(JSON.stringify(ch.to))}`);
  }
}

/**
 * Finds the workspace secret holding the MCP shared secret, creating it if it
 * doesn't exist. Returns its id, or undefined in a dry run where it would need
 * to be created.
 *
 * The stored value cannot be read back through the API, so an existing secret
 * is reused as-is rather than silently rotated — an accidental rotation would
 * break the live binding. Pass --rotate-secret to push the current MCP_API_KEY.
 */
async function resolveWorkspaceSecret(
  client: ElevenLabsClient,
  value: string,
): Promise<string | undefined> {
  const existing = (await client.conversationalAi.secrets.list()).secrets.find(
    (s) => s.name === SECRET_NAME,
  );

  if (existing) {
    if (ROTATE_SECRET) {
      console.log(`  ${c.yellow("~")} rotate workspace secret "${SECRET_NAME}" (${existing.secretId})`);
      if (APPLY) {
        await client.conversationalAi.secrets.update(existing.secretId, { name: SECRET_NAME, value });
        ok("secret value rotated");
      }
    } else {
      ok(`reusing workspace secret "${SECRET_NAME}" (${existing.secretId})`);
      console.log(
        c.dim("      value not re-synced — the API cannot read it back. Use --rotate-secret to overwrite."),
      );
    }
    return existing.secretId;
  }

  console.log(`  ${c.green("+")} create workspace secret "${SECRET_NAME}" from MCP_API_KEY`);
  if (!APPLY) {
    console.log(c.dim("      (dry run — not created, so the binding below shows no secret_token)"));
    return undefined;
  }
  const created = await client.conversationalAi.secrets.create({ name: SECRET_NAME, value });
  ok(`created secret ${created.secretId}`);
  return created.secretId;
}

/** URL fields are `string | ConvAiSecretLocator`; render either for display. */
function renderUrl(url: unknown): string {
  if (typeof url === "string") return url;
  if (url && typeof url === "object" && "secretId" in url) {
    return `<workspace secret ${(url as ElevenLabs.ConvAiSecretLocator).secretId}>`;
  }
  return String(url);
}

// ---------------------------------------------------------------------------

async function main() {
  const apiKey = process.env.XI_API_KEY;
  if (!apiKey) {
    console.error(
      c.red("FATAL: XI_API_KEY is not set.") +
        "\nExport your ElevenLabs API key, or put it in apps/mcp/.env (which is gitignored)." +
        "\nNever commit the key.",
    );
    process.exit(1);
  }

  const agentId = process.env.ELEVENLABS_AGENT_ID || DEFAULT_AGENT_ID;
  const mcpUrl = process.env.MCP_SERVER_URL || DEFAULT_MCP_URL;
  // 15s, not 10s: this is the ceiling `checkout` inherits, and it must not
  // depend on per-tool override precedence. See TOOL_OVERRIDES.
  const timeoutSecs = parseInt(process.env.MCP_RESPONSE_TIMEOUT_SECS || "15", 10);

  const client = new ElevenLabsClient({ apiKey });

  console.log(
    APPLY
      ? c.bold(c.yellow("\nAPPLY MODE — this will write to the ElevenLabs workspace."))
      : c.bold(c.dim("\nDRY RUN — no changes will be written. Re-run with --apply to commit.")),
  );

  // -------------------------------------------------------------------------
  // Step 1 — inspect before proposing anything
  // -------------------------------------------------------------------------
  heading("Step 1 · Current remote state");

  const serverList = await client.conversationalAi.mcpServers.list();
  const servers = serverList.mcpServers ?? [];

  // Matching on name is the default, but names in this workspace have drifted
  // (trailing spaces, apostrophes). ELEVENLABS_MCP_SERVER_ID pins an existing
  // server by id so a re-run adopts it instead of creating a near-duplicate.
  const pinnedId = process.env.ELEVENLABS_MCP_SERVER_ID;
  const existing = pinnedId
    ? servers.find((s) => s.id === pinnedId)
    : servers.find((s) => s.config?.name === MCP_SERVER_NAME);

  if (pinnedId && !existing) {
    fail(`ELEVENLABS_MCP_SERVER_ID=${pinnedId} does not match any MCP server in this workspace.`);
    return;
  }

  console.log(`  ${servers.length} MCP server(s) in workspace:`);
  for (const s of servers) {
    const marker = s.id === existing?.id ? c.green("→") : " ";
    console.log(`   ${marker} ${c.bold(s.config?.name ?? "(unnamed)")} ${c.dim(s.id)}`);
    console.log(`       url                  ${renderUrl(s.config?.url)}`);
    console.log(`       transport            ${s.config?.transport ?? c.dim("(unset)")}`);
    console.log(`       approval_policy      ${s.config?.approvalPolicy ?? c.dim("(unset → API default)")}`);
    console.log(`       response_timeout_secs ${s.config?.responseTimeoutSecs ?? c.dim("(unset → API default 30)")}`);
    const overrides = s.config?.toolConfigOverrides ?? [];
    console.log(
      `       tool_config_overrides ${overrides.length === 0 ? c.dim("(none)") : overrides.map((o) => o.toolName).join(", ")}`,
    );
    const hasSecret = Boolean(s.config?.secretToken);
    const headerNames = Object.keys(s.config?.requestHeaders ?? {});
    console.log(
      `       auth                 ${
        hasSecret
          ? "secret_token set"
          : headerNames.length > 0
            ? `request_headers: ${headerNames.join(", ")}`
            : c.red("NONE — endpoint is unauthenticated")
      }`,
    );
  }

  if (!existing) {
    warn(
      `no MCP server named "${MCP_SERVER_NAME}" — a NEW one will be created. ` +
        `If one of the ${servers.length} above is the server you actually want to keep using, ` +
        "set ELEVENLABS_MCP_SERVER_ID to its id and re-run, or you will end up with a duplicate.",
    );
  }

  const agent = await client.conversationalAi.agents.get(agentId);
  const conversationConfig = agent.conversationConfig ?? {};
  const agentConfig = conversationConfig.agent ?? {};
  const promptConfig = agentConfig.prompt ?? {};
  const ttsConfig = conversationConfig.tts ?? {};

  console.log(`\n  Agent ${c.bold(agent.name ?? "(unnamed)")} ${c.dim(agentId)}`);
  field("llm", promptConfig.llm);
  field("temperature", promptConfig.temperature);
  field("language", agentConfig.language);
  field("first_message", agentConfig.firstMessage);
  field("voice_id", ttsConfig.voiceId);
  field("stability", ttsConfig.stability);
  field("similarity_boost", ttsConfig.similarityBoost);
  field("mcp_server_ids", JSON.stringify(promptConfig.mcpServerIds ?? []));
  field("tool_ids", JSON.stringify(promptConfig.toolIds ?? []));
  field("prompt length", `${(promptConfig.prompt ?? "").length} chars`);

  // -------------------------------------------------------------------------
  // --pull-prompt: resync the checked-in prompt from the live agent and stop.
  // -------------------------------------------------------------------------
  if (PULL_PROMPT) {
    heading("Pull prompt");
    const remote = promptConfig.prompt ?? "";
    if (!remote) {
      fail("remote agent has no prompt set; refusing to overwrite the local file with nothing.");
      return;
    }
    fs.mkdirSync(path.dirname(PROMPT_PATH), { recursive: true });
    fs.writeFileSync(PROMPT_PATH, remote, "utf8");
    ok(`wrote ${remote.length} chars to ${path.relative(process.cwd(), PROMPT_PATH)}`);
    console.log(c.dim("  Review the diff with `git diff` before committing."));
    return;
  }

  if (!fs.existsSync(PROMPT_PATH)) {
    fail(`prompt file missing: ${PROMPT_PATH}. Run with --pull-prompt to seed it from the live agent.`);
    return;
  }
  const promptText = fs.readFileSync(PROMPT_PATH, "utf8");

  // -------------------------------------------------------------------------
  // Step 2 — MCP server config
  // -------------------------------------------------------------------------
  heading("Step 2 · MCP server config");

  // `require_approval_all` means a human has to click approve on every tool
  // call. Nobody can click anything during a phone call, so the agent just
  // hangs. Enum value read from the SDK, not guessed.
  const desiredApproval = ElevenLabs.McpApprovalPolicy.AutoApproveAll;

  const mcpApiKey = process.env.MCP_API_KEY;
  const mcpSecretId = process.env.ELEVENLABS_MCP_SECRET_ID;

  let secretToken: ElevenLabs.ConvAiSecretLocator | undefined;
  let requestHeaders: Record<string, string> | undefined;

  if (mcpSecretId) {
    secretToken = { secretId: mcpSecretId };
    ok(`using workspace secret ${mcpSecretId} from ELEVENLABS_MCP_SECRET_ID`);
  } else if (mcpApiKey && !USE_REQUEST_HEADER) {
    // Preferred path: store the shared secret as a workspace secret and bind by
    // id, so the raw value is never written into the MCP server config where
    // anyone with dashboard access can read it back.
    const resolved = await resolveWorkspaceSecret(client, mcpApiKey);
    if (resolved) secretToken = { secretId: resolved };
  } else if (mcpApiKey) {
    // Fallback, opt-in via --use-request-header. apps/mcp accepts
    // `Authorization: Bearer <MCP_API_KEY>` (see src/server.ts setupMiddleware).
    requestHeaders = { Authorization: `Bearer ${mcpApiKey}` };
    warn("--use-request-header: the secret is stored in plaintext on the MCP server config.");
  } else {
    warn(
      "neither ELEVENLABS_MCP_SECRET_ID nor MCP_API_KEY is set — the binding will be " +
        "provisioned WITHOUT authentication. See the security note at the end.",
    );
  }

  let serverId = existing?.id;

  if (!existing) {
    const createConfig: ElevenLabs.McpServerConfigInput = {
      name: MCP_SERVER_NAME,
      url: mcpUrl,
      transport: ElevenLabs.McpServerTransport.Sse,
      description: MCP_SERVER_DESCRIPTION,
      approvalPolicy: desiredApproval,
      responseTimeoutSecs: timeoutSecs,
      toolConfigOverrides: Object.values(TOOL_OVERRIDES),
      ...(secretToken ? { secretToken } : {}),
      ...(requestHeaders ? { requestHeaders } : {}),
    };

    console.log(`  ${c.green("+")} create MCP server "${MCP_SERVER_NAME}"`);
    console.log(c.dim(`      ${JSON.stringify(createConfig, null, 2).split("\n").join("\n      ")}`));

    if (APPLY) {
      const created = await client.conversationalAi.mcpServers.create({ config: createConfig });
      serverId = created.id;
      ok(`created ${serverId}`);
    } else {
      console.log(c.dim("      (dry run — not created)"));
    }
  } else {
    const cfg = existing.config;
    const changes: Change[] = [];
    diff(changes, "approval_policy", cfg.approvalPolicy, desiredApproval);
    diff(changes, "response_timeout_secs", cfg.responseTimeoutSecs, timeoutSecs);
    if (secretToken) diff(changes, "secret_token", cfg.secretToken, secretToken);
    if (requestHeaders) {
      // Never print the secret itself.
      diff(
        changes,
        "request_headers.Authorization",
        cfg.requestHeaders?.Authorization ? "<set>" : undefined,
        "<set>",
      );
    }
    printChanges(changes);

    // The PATCH model (McpServerConfigUpdateRequestModel) has no url / name /
    // transport / description fields — those are create-time only. Report the
    // drift rather than silently deleting and recreating the server, which
    // would detach it from the agent.
    if (renderUrl(cfg.url) !== mcpUrl) {
      warn(
        `url drift: remote is "${renderUrl(cfg.url)}", desired "${mcpUrl}". ` +
          "The PATCH API cannot change url — fix it in the dashboard, or delete the " +
          "server and re-run to recreate it.",
      );
    }
    if (cfg.transport !== ElevenLabs.McpServerTransport.Sse) {
      warn(`transport drift: remote is "${cfg.transport}", desired "SSE". Not patchable; recreate to change.`);
    }

    if (APPLY && changes.length > 0) {
      await client.conversationalAi.mcpServers.update(existing.id, {
        approvalPolicy: desiredApproval,
        responseTimeoutSecs: timeoutSecs,
        ...(secretToken ? { secretToken } : {}),
        ...(requestHeaders ? { requestHeaders } : {}),
      });
      ok(`updated ${existing.id}`);
    }
  }

  // -------------------------------------------------------------------------
  // Step 3 — per-tool overrides
  // -------------------------------------------------------------------------
  heading("Step 3 · Per-tool overrides");

  if (!serverId) {
    console.log(c.dim("  (server does not exist yet — overrides are included in the create payload above)"));
  } else {
    const currentOverrides = new Map(
      (existing?.config?.toolConfigOverrides ?? []).map((o) => [o.toolName, o]),
    );

    for (const [toolName, desired] of Object.entries(TOOL_OVERRIDES)) {
      const current = currentOverrides.get(toolName);
      const changes: Change[] = [];
      diff(changes, `${toolName}.response_timeout_secs`, current?.responseTimeoutSecs, desired.responseTimeoutSecs);
      diff(changes, `${toolName}.pre_tool_speech`, current?.preToolSpeech, desired.preToolSpeech);

      if (changes.length === 0) {
        ok(`${toolName} already correct`);
        continue;
      }
      printChanges(changes);

      if (APPLY) {
        const body = {
          responseTimeoutSecs: desired.responseTimeoutSecs,
          ...(desired.preToolSpeech ? { preToolSpeech: desired.preToolSpeech } : {}),
        };
        if (current) {
          await client.conversationalAi.mcpServers.toolConfigs.update(serverId, toolName, body);
        } else {
          await client.conversationalAi.mcpServers.toolConfigs.create(serverId, { toolName, ...body });
        }
        ok(`${toolName} written`);
      }
    }

    // Everything not listed above intentionally inherits the server default.
    const untouched = EXPECTED_TOOLS.filter((t) => !(t in TOOL_OVERRIDES));
    console.log(c.dim(`  ${untouched.length} tool(s) inherit the server default (${timeoutSecs}s): ${untouched.join(", ")}`));
  }

  // -------------------------------------------------------------------------
  // Step 4 — attach to the agent (merge, never wholesale)
  // -------------------------------------------------------------------------
  heading("Step 4 · Agent binding");

  // ── Knowledge base ───────────────────────────────────────────────────────
  // Reconciled by document name. The API has no update-text endpoint, so a
  // changed file means create-new-then-detach-old rather than edit in place.
  let kbLocator: ElevenLabs.KnowledgeBaseLocator | undefined;
  const currentKb = promptConfig.knowledgeBase ?? [];

  if (fs.existsSync(KB_PATH)) {
    const kbText = fs.readFileSync(KB_PATH, "utf8");
    const existingKb = currentKb.find((k) => k.name === KB_DOCUMENT_NAME);

    if (existingKb) {
      // Compare against the stored document so an unchanged file is a no-op.
      let remoteText = "";
      try {
        const doc: any = await client.conversationalAi.knowledgeBase.documents.get(existingKb.id);
        remoteText = doc?.extractedInnerHtml ?? doc?.text ?? "";
      } catch {
        // Unreadable document — treat as changed rather than assuming it matches.
        remoteText = "";
      }

      if (remoteText.trim() === kbText.trim()) {
        // Reuse the document, but always re-assert the usage mode — an
        // existing attachment may be on "auto", which is how this document
        // silently failed to reach the agent the first time.
        if (existingKb.usageMode !== KB_USAGE_MODE) {
          console.log(
            `  ${c.yellow("~")} knowledge base usage_mode: ${c.red(String(existingKb.usageMode))} ` +
              `${c.dim("→")} ${c.green(KB_USAGE_MODE)}`,
          );
        } else {
          ok(`knowledge base "${KB_DOCUMENT_NAME}" already up to date`);
        }
        kbLocator = { ...existingKb, usageMode: KB_USAGE_MODE };
      } else {
        console.log(`  ${c.yellow("~")} knowledge base "${KB_DOCUMENT_NAME}" content changed`);
        if (APPLY) {
          const created = await client.conversationalAi.knowledgeBase.documents.createFromText({
            text: kbText,
            name: KB_DOCUMENT_NAME,
          });
          kbLocator = { type: "text", name: KB_DOCUMENT_NAME, id: created.id, usageMode: KB_USAGE_MODE };
          ok(`replaced with document ${created.id}`);
        } else {
          kbLocator = existingKb;
        }
      }
    } else {
      console.log(`  ${c.green("+")} create knowledge base "${KB_DOCUMENT_NAME}" from prompts/knowledge-base.md`);
      if (APPLY) {
        const created = await client.conversationalAi.knowledgeBase.documents.createFromText({
          text: kbText,
          name: KB_DOCUMENT_NAME,
        });
        kbLocator = { type: "text", name: KB_DOCUMENT_NAME, id: created.id, usageMode: KB_USAGE_MODE };
        ok(`created document ${created.id}`);
      }
    }
  }

  const currentIds = promptConfig.mcpServerIds ?? [];

  // Bind to exactly one server, not append. This agent has one job, and leaving
  // a stale binding attached means the LLM sees two copies of all 13 tools with
  // no way to tell which is live — and a stale one silently keeps working until
  // whatever it points at goes away.
  const desiredIds = serverId ? [serverId] : currentIds;
  const detached = currentIds.filter((id) => !desiredIds.includes(id));
  for (const id of detached) {
    const name = servers.find((s) => s.id === id)?.config?.name ?? "(unknown)";
    warn(`detaching "${name}" (${id}) from the agent. The server itself is not deleted.`);
  }

  const agentChanges: Change[] = [];
  if (!serverId) {
    // Dry run with a server that doesn't exist yet: report the pending binding
    // rather than silently claiming there is nothing to do.
    console.log(
      `  ${c.yellow("~")} mcp_server_ids: ${c.red(JSON.stringify(currentIds))} ${c.dim("→")} ` +
        `${c.green('["<id of the server that would be created above>"]')}`,
    );
  }
  if (promptText.trimEnd() !== (promptConfig.prompt ?? "").trimEnd()) {
    agentChanges.push({
      label: "prompt",
      from: `${(promptConfig.prompt ?? "").length} chars (remote)`,
      to: `${promptText.length} chars (from prompts/voice-cashier.md)`,
    });
  }
  diff(agentChanges, "mcp_server_ids", currentIds, desiredIds);
  if (DESIRED_LLM) diff(agentChanges, "llm", promptConfig.llm, DESIRED_LLM);
  diff(agentChanges, "first_message", agentConfig.firstMessage, DESIRED_FIRST_MESSAGE);
  if (kbLocator)
    diff(
      agentChanges,
      "knowledge_base",
      currentKb.map((k) => `${k.name} (${k.usageMode ?? "unset"})`),
      [`${kbLocator.name} (${kbLocator.usageMode})`],
    );
  printChanges(agentChanges);

  // The llm is only "preserved" when ELEVENLABS_LLM is unset. Listing it
  // unconditionally contradicted the diff printed directly above it, which is
  // exactly the kind of output that makes a tool untrustworthy.
  const preserved = [
    `voice_id=${ttsConfig.voiceId}`,
    `stability=${ttsConfig.stability}`,
    `similarity_boost=${ttsConfig.similarityBoost}`,
    `temperature=${promptConfig.temperature}`,
    ...(DESIRED_LLM ? [] : [`llm=${promptConfig.llm}`]),
  ];
  console.log(c.dim(`  preserved untouched: ${preserved.join(", ")}`));

  if (APPLY && !serverId) {
    fail("cannot bind the agent — no MCP server id resolved.");
  } else if (APPLY && agentChanges.length > 0) {
    // Spread every level so nothing outside prompt/mcpServerIds is dropped.
    await client.conversationalAi.agents.update(agentId, {
      conversationConfig: {
        ...conversationConfig,
        agent: {
          ...agentConfig,
          firstMessage: DESIRED_FIRST_MESSAGE,
          prompt: {
            ...promptConfig,
            prompt: promptText,
            mcpServerIds: desiredIds,
            ...(kbLocator ? { knowledgeBase: [kbLocator] } : {}),
            ...(DESIRED_LLM ? { llm: DESIRED_LLM as ElevenLabs.Llm } : {}),
          },
        },
      },
    });
    ok(`agent ${agentId} updated`);
  }

  // -------------------------------------------------------------------------
  // Step 5 — verify
  // -------------------------------------------------------------------------
  heading("Step 5 · Verification");

  if (!serverId) {
    warn("skipping tool discovery — MCP server not created (dry run). Re-run with --apply.");
  } else {
    let discovered: string[] = [];
    try {
      const toolsResp = await client.conversationalAi.mcpServers.tools.list(serverId);
      if (!toolsResp.success) {
        fail(`tool discovery failed: ${toolsResp.errorMessage ?? "unknown error"}`);
      }
      discovered = (toolsResp.tools ?? []).map((t) => t.name);
    } catch (err) {
      fail(`could not reach ${mcpUrl} to list tools: ${(err as Error).message}`);
    }

    const missing = EXPECTED_TOOLS.filter((t) => !discovered.includes(t));
    const unexpected = discovered.filter((t) => !EXPECTED_TOOLS.includes(t as (typeof EXPECTED_TOOLS)[number]));

    if (missing.length > 0) {
      fail(`${missing.length}/${EXPECTED_TOOLS.length} expected tools NOT discovered: ${missing.join(", ")}`);
    } else if (discovered.length > 0) {
      ok(`all ${EXPECTED_TOOLS.length} expected tools discovered`);
    }
    if (unexpected.length > 0) {
      warn(`tools present on the server but not in EXPECTED_TOOLS: ${unexpected.join(", ")}`);
    }
  }

  // Re-read so the printed values are what actually resolved, not what we sent.
  if (serverId) {
    const resolved = await client.conversationalAi.mcpServers.get(serverId);
    console.log("\n  Resolved MCP server config:");
    field("approval_policy", resolved.config?.approvalPolicy);
    field("response_timeout_secs", resolved.config?.responseTimeoutSecs);
    field("transport", resolved.config?.transport);
    field("url", renderUrl(resolved.config?.url));
    for (const o of resolved.config?.toolConfigOverrides ?? []) {
      field(`  ${o.toolName}`, `${o.responseTimeoutSecs ?? "default"}s, pre_tool_speech=${o.preToolSpeech ?? "inherit"}`);
    }

    if (resolved.config?.approvalPolicy !== ElevenLabs.McpApprovalPolicy.AutoApproveAll) {
      fail(
        `approval_policy is "${resolved.config?.approvalPolicy}" — a phone caller cannot ` +
          "click approve, so every tool call will hang. Expected auto_approve_all.",
      );
    }
    if (!resolved.config?.secretToken && Object.keys(resolved.config?.requestHeaders ?? {}).length === 0) {
      warn(
        `${renderUrl(resolved.config?.url)} has NO authentication. Every order tool ` +
          "(place, look up, cancel) is exposed to anyone who finds the URL. " +
          "Set MCP_API_KEY on both this script and the mcp container and re-run.",
      );
    }
  }
}

main()
  .then(() => {
    console.log(
      FAILED
        ? c.red("\nFAILED — see the x lines above.\n")
        : APPLY
          ? c.green("\nDone.\n")
          : c.dim("\nDry run complete. Re-run with --apply to commit these changes.\n"),
    );
    process.exit(FAILED ? 1 : 0);
  })
  .catch((err) => {
    console.error(c.red(`\nFATAL: ${err?.message ?? err}`));
    if (err?.body) console.error(c.dim(JSON.stringify(err.body, null, 2)));
    process.exit(1);
  });
