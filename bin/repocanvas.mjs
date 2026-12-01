#!/usr/bin/env node
var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// server/openEntry.mjs
import { spawn as spawn6 } from "node:child_process";
import fs14 from "node:fs";
import os9 from "node:os";
import path15 from "node:path";
import { fileURLToPath as fileURLToPath4 } from "node:url";

// server/localInstallManager.mjs
import { spawnSync } from "node:child_process";
import crypto3 from "node:crypto";
import fs3 from "node:fs";
import os3 from "node:os";
import path3 from "node:path";

// server/mcpBridgeStore.mjs
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
var MCP_CLIENT_TTL_MS = 45e3;
var MAX_DISPATCH_HISTORY = 50;
var IDE_DISPLAY_LABELS = {
  antigravity: "Antigravity",
  cursor: "Cursor",
  "claude-code": "Claude Code",
  "claude-desktop": "Claude Desktop",
  vscode: "VS Code",
  windsurf: "Windsurf",
  codex: "Codex",
  "gemini-cli": "Gemini CLI",
  goose: "Goose",
  zed: "Zed",
  jetbrains: "JetBrains",
  unknown: "IDE MCP"
};
var CORE_MCP_IDES = [
  "antigravity",
  "cursor",
  "vscode",
  "claude-code",
  "windsurf",
  "codex",
  "gemini-cli"
];
var EXTENDED_MCP_IDES = [
  ...CORE_MCP_IDES,
  "claude-desktop",
  "zed",
  "goose",
  "jetbrains"
];
function isPathInsideOrEqual(parentPath, candidatePath, platform = process.platform) {
  const normParent = platform === "win32" ? path.win32.resolve(parentPath).toLowerCase() : path.posix.resolve(parentPath);
  const normCandidate = platform === "win32" ? path.win32.resolve(candidatePath).toLowerCase() : path.posix.resolve(candidatePath);
  const sep = platform === "win32" ? "\\" : "/";
  return normCandidate === normParent || normCandidate.startsWith(`${normParent}${sep}`);
}
__name(isPathInsideOrEqual, "isPathInsideOrEqual");
function normalizeScopeKey(rawScopeKey, platform = process.platform) {
  if (typeof rawScopeKey !== "string" || !rawScopeKey.trim()) {
    throw new Error("A valid workspace path or target origin is required for MCP dispatch storage.");
  }
  const trimmed = rawScopeKey.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      return {
        isUrl: true,
        resolved: "",
        normalized: new URL(trimmed).origin.toLowerCase()
      };
    } catch {
      return { isUrl: true, resolved: "", normalized: trimmed.toLowerCase() };
    }
  }
  const pathMod = platform === "win32" ? path.win32 : path.posix;
  const resolved = pathMod.resolve(trimmed);
  return {
    isUrl: false,
    resolved,
    normalized: platform === "win32" || platform === "darwin" ? resolved.toLowerCase() : resolved
  };
}
__name(normalizeScopeKey, "normalizeScopeKey");
function resolveRepoCanvasStateDir(options = {}) {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? os.homedir();
  const pathMod = platform === "win32" ? path.win32 : path.posix;
  if (platform === "win32") {
    const localAppData = typeof env.LOCALAPPDATA === "string" && env.LOCALAPPDATA.trim() || pathMod.join(homeDir, "AppData", "Local");
    return pathMod.resolve(pathMod.join(localAppData, "RepoCanvas"));
  }
  if (platform === "darwin") {
    return pathMod.resolve(pathMod.join(homeDir, "Library", "Application Support", "RepoCanvas"));
  }
  const xdgState = typeof env.XDG_STATE_HOME === "string" && env.XDG_STATE_HOME.trim() || pathMod.join(homeDir, ".local", "state");
  return pathMod.resolve(pathMod.join(xdgState, "repocanvas"));
}
__name(resolveRepoCanvasStateDir, "resolveRepoCanvasStateDir");
function resolveMcpClientsPath(options = {}) {
  const platform = options.platform ?? process.platform;
  const pathMod = platform === "win32" ? path.win32 : path.posix;
  return pathMod.resolve(pathMod.join(resolveRepoCanvasStateDir(options), "mcp-clients.json"));
}
__name(resolveMcpClientsPath, "resolveMcpClientsPath");
function resolveMcpDispatchPath(scopeKey, options = {}) {
  const platform = options.platform ?? process.platform;
  const pathMod = platform === "win32" ? path.win32 : path.posix;
  const stateDir = resolveRepoCanvasStateDir(options);
  const { isUrl, resolved, normalized } = normalizeScopeKey(scopeKey, platform);
  const scopeHash = crypto.createHash("sha256").update(normalized).digest("hex");
  const filePath = pathMod.resolve(
    pathMod.join(stateDir, "sessions", scopeHash, "mcp-dispatch.json")
  );
  if (!isUrl && resolved && isPathInsideOrEqual(resolved, filePath, platform)) {
    throw new Error("Security violation: MCP dispatch store must reside outside repoRoot.");
  }
  return filePath;
}
__name(resolveMcpDispatchPath, "resolveMcpDispatchPath");
function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf8");
    if (!raw.trim()) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}
__name(readJsonSafe, "readJsonSafe");
function writeTextAtomic(filePath, payload) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 448 });
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(tmpPath, payload, "utf8");
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
    }
    const code = err && typeof err === "object" ? err.code : "";
    if (code === "EPERM" || code === "EBUSY" || code === "EACCES") {
      fs.writeFileSync(filePath, payload, "utf8");
      return;
    }
    throw err;
  }
}
__name(writeTextAtomic, "writeTextAtomic");
function writeJsonAtomic(filePath, data) {
  writeTextAtomic(filePath, `${JSON.stringify(data, null, 2)}
`);
}
__name(writeJsonAtomic, "writeJsonAtomic");
function isPidAlive(pid, killImpl = process.kill) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    killImpl(pid, 0);
    return true;
  } catch (err) {
    const code = err && typeof err === "object" ? err.code : "";
    if (code === "EPERM") return true;
    return false;
  }
}
__name(isPidAlive, "isPidAlive");
function normalizeMcpClientKind(name) {
  const lower = String(name || "").trim().toLowerCase();
  if (!lower) return "unknown";
  if (lower.includes("antigravity") || lower === "agy") return "antigravity";
  if (lower.includes("codex") || lower.includes("openai")) return "codex";
  if (lower.includes("cursor")) return "cursor";
  if (lower.includes("claude-desktop") || lower.includes("claude desktop") || lower.includes("claude-ai")) {
    return "claude-desktop";
  }
  if (lower.includes("claude")) return "claude-code";
  if (lower.includes("windsurf") || lower.includes("codeium") || lower.includes("cascade") || lower.includes("devin")) {
    return "windsurf";
  }
  if (lower.includes("gemini-cli") || lower.includes("gemini")) return "gemini-cli";
  if (lower.includes("goose")) return "goose";
  if (lower.includes("zed")) return "zed";
  if (lower.includes("jetbrains") || lower.includes("intellij") || lower.includes("webstorm") || lower.includes("pycharm") || lower.includes("junie")) {
    return "jetbrains";
  }
  if (lower.includes("vscode") || lower.includes("visual studio code") || lower.includes("copilot")) {
    return "vscode";
  }
  return "unknown";
}
__name(normalizeMcpClientKind, "normalizeMcpClientKind");
function formatMcpClientLabel(clientKind, rawName) {
  if (clientKind && clientKind !== "unknown" && IDE_DISPLAY_LABELS[clientKind]) {
    return IDE_DISPLAY_LABELS[clientKind];
  }
  const trimmed = typeof rawName === "string" ? rawName.trim() : "";
  return trimmed || IDE_DISPLAY_LABELS.unknown;
}
__name(formatMcpClientLabel, "formatMcpClientLabel");
function readRawClientsStore(clientsPath) {
  const raw = readJsonSafe(clientsPath, null);
  const list = Array.isArray(raw?.clients) ? raw.clients : [];
  return {
    version: 1,
    updatedAt: typeof raw?.updatedAt === "string" ? raw.updatedAt : null,
    clients: list.filter((item) => item && typeof item.clientId === "string")
  };
}
__name(readRawClientsStore, "readRawClientsStore");
function readLiveMcpClients(options = {}) {
  const clientsPath = resolveMcpClientsPath(options);
  const store = readRawClientsStore(clientsPath);
  const nowMs = typeof options.nowMs === "number" ? options.nowMs : Date.now();
  const ttlMs = typeof options.ttlMs === "number" ? options.ttlMs : MCP_CLIENT_TTL_MS;
  const killImpl = options.killImpl ?? process.kill;
  const live = [];
  let pruned = false;
  for (const entry of store.clients) {
    const seenMs = Date.parse(entry.lastSeenAt || entry.startedAt || "");
    const isFresh = Number.isFinite(seenMs) && nowMs - seenMs <= ttlMs;
    const pidOk = isPidAlive(entry.pid, killImpl);
    if (isFresh && pidOk) {
      live.push(entry);
    } else {
      pruned = true;
    }
  }
  if (pruned) {
    writeJsonAtomic(clientsPath, {
      version: 1,
      updatedAt: new Date(nowMs).toISOString(),
      clients: live
    });
  }
  return live;
}
__name(readLiveMcpClients, "readLiveMcpClients");
function registerMcpClient(entry, options = {}) {
  if (!entry || typeof entry.clientId !== "string" || !entry.clientId.trim()) {
    throw new Error("MCP client registration requires a valid clientId.");
  }
  const nowMs = typeof options.nowMs === "number" ? options.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const clientsPath = resolveMcpClientsPath(options);
  const current = readLiveMcpClients({ ...options, nowMs });
  const clientName = typeof entry.clientName === "string" ? entry.clientName.trim() : "";
  const clientKind = entry.clientKind || normalizeMcpClientKind(clientName);
  const awaitingAnnotationIds = Array.isArray(entry.awaitingAnnotationIds) ? Array.from(
    new Set(
      entry.awaitingAnnotationIds.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim())
    )
  ) : [];
  const normalized = {
    clientId: entry.clientId.trim(),
    pid: Number.isInteger(entry.pid) ? entry.pid : process.pid,
    clientName: clientName || formatMcpClientLabel(clientKind),
    clientKind,
    clientVersion: typeof entry.clientVersion === "string" ? entry.clientVersion : void 0,
    workspacePath: typeof entry.workspacePath === "string" && entry.workspacePath.trim() ? path.resolve(entry.workspacePath.trim()) : void 0,
    capabilities: {
      supportsClaudeChannel: Boolean(entry.capabilities?.supportsClaudeChannel),
      supportsResourcesSubscribe: Boolean(entry.capabilities?.supportsResourcesSubscribe),
      supportsSampling: Boolean(entry.capabilities?.supportsSampling)
    },
    awaitingNotes: Boolean(entry.awaitingNotes),
    ...Boolean(entry.awaitingNotes) && awaitingAnnotationIds.length > 0 ? { awaitingAnnotationIds } : {},
    startedAt: entry.startedAt || nowIso,
    lastSeenAt: nowIso
  };
  const next = current.filter((c) => c.clientId !== normalized.clientId);
  next.push(normalized);
  writeJsonAtomic(clientsPath, {
    version: 1,
    updatedAt: nowIso,
    clients: next
  });
  return normalized;
}
__name(registerMcpClient, "registerMcpClient");
function heartbeatMcpClient(clientId, patch = {}, options = {}) {
  if (typeof clientId !== "string" || !clientId.trim()) return null;
  const trimmedId = clientId.trim();
  const nowMs = typeof options.nowMs === "number" ? options.nowMs : Date.now();
  const ttlMs = typeof options.ttlMs === "number" ? options.ttlMs : MCP_CLIENT_TTL_MS;
  const killImpl = options.killImpl ?? process.kill;
  const nowIso = new Date(nowMs).toISOString();
  const clientsPath = resolveMcpClientsPath(options);
  const store = readRawClientsStore(clientsPath);
  const existing = store.clients.find((c) => c.clientId === trimmedId);
  if (!existing) return null;
  const liveOthers = [];
  for (const entry of store.clients) {
    if (entry.clientId === trimmedId) continue;
    const seenMs = Date.parse(entry.lastSeenAt || entry.startedAt || "");
    const isFresh = Number.isFinite(seenMs) && nowMs - seenMs <= ttlMs;
    if (isFresh && isPidAlive(entry.pid, killImpl)) {
      liveOthers.push(entry);
    }
  }
  const nextAwaitingNotes = typeof patch.awaitingNotes === "boolean" ? patch.awaitingNotes : Boolean(existing.awaitingNotes);
  const nextAwaitingIds = Array.isArray(patch.awaitingAnnotationIds) ? Array.from(
    new Set(
      patch.awaitingAnnotationIds.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim())
    )
  ) : Array.isArray(existing.awaitingAnnotationIds) ? existing.awaitingAnnotationIds : [];
  const updated = {
    ...existing,
    awaitingNotes: nextAwaitingNotes,
    ...typeof patch.workspacePath === "string" && patch.workspacePath.trim() ? { workspacePath: path.resolve(patch.workspacePath.trim()) } : {},
    lastSeenAt: nowIso
  };
  if (nextAwaitingNotes && nextAwaitingIds.length > 0) {
    updated.awaitingAnnotationIds = nextAwaitingIds;
  } else {
    delete updated.awaitingAnnotationIds;
  }
  writeJsonAtomic(clientsPath, {
    version: 1,
    updatedAt: nowIso,
    clients: [...liveOthers, updated]
  });
  return updated;
}
__name(heartbeatMcpClient, "heartbeatMcpClient");
function unregisterMcpClient(clientId, options = {}) {
  if (typeof clientId !== "string" || !clientId.trim()) return false;
  const clientsPath = resolveMcpClientsPath(options);
  const store = readRawClientsStore(clientsPath);
  const next = store.clients.filter((c) => c.clientId !== clientId);
  if (next.length === store.clients.length) return false;
  writeJsonAtomic(clientsPath, {
    version: 1,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    clients: next
  });
  return true;
}
__name(unregisterMcpClient, "unregisterMcpClient");
function formatCodexTomlSection(resolvedScript, serverArgs, nodeCommand = "node") {
  const argsList = Array.isArray(serverArgs) && serverArgs.length > 0 ? serverArgs : [resolvedScript];
  const effectiveNodeCmd = typeof nodeCommand === "string" && nodeCommand.trim() ? nodeCommand.trim() : "node";
  return [
    "[mcp_servers.repocanvas]",
    `command = ${JSON.stringify(effectiveNodeCmd)}`,
    `args = [${argsList.map((a) => JSON.stringify(a)).join(", ")}]`
  ].join("\n");
}
__name(formatCodexTomlSection, "formatCodexTomlSection");
function mergeCodexTomlConfig(existingRaw, resolvedScript, serverArgs, nodeCommand = "node") {
  const eol = existingRaw.includes("\r\n") ? "\r\n" : "\n";
  const section = formatCodexTomlSection(resolvedScript, serverArgs, nodeCommand).replace(
    /\n/g,
    eol
  );
  const headerRe = /^[ \t]*\[mcp_servers\.repocanvas\][ \t]*(?:#.*)?$/m;
  const match = headerRe.exec(existingRaw);
  if (match) {
    const startIdx = match.index;
    const afterHeaderStart = startIdx + match[0].length;
    const rest = existingRaw.slice(afterHeaderStart);
    const nextTableMatch = /(?:^|\r?\n)[ \t]*\[[^\]]+\]/.exec(rest);
    const endIdx = nextTableMatch ? afterHeaderStart + nextTableMatch.index + (nextTableMatch[0].startsWith("\n") ? 1 : nextTableMatch[0].startsWith("\r\n") ? 2 : 0) : existingRaw.length;
    const before = existingRaw.slice(0, startIdx).replace(/[\r\n]+$/, "");
    const after = existingRaw.slice(endIdx).replace(/^[\r\n]+/, "");
    const parts = [];
    if (before) parts.push(before);
    parts.push(section);
    if (after) parts.push(after);
    return `${parts.join(`${eol}${eol}`)}${eol}`;
  }
  const trimmed = existingRaw.trimEnd();
  return trimmed ? `${trimmed}${eol}${eol}${section}${eol}` : `${section}${eol}`;
}
__name(mergeCodexTomlConfig, "mergeCodexTomlConfig");
function removeCodexTomlMcpEntry(existingRaw) {
  if (typeof existingRaw !== "string" || !existingRaw.trim()) {
    return { nextText: existingRaw, removed: false };
  }
  const eol = existingRaw.includes("\r\n") ? "\r\n" : "\n";
  const headerRe = /^[ \t]*\[mcp_servers\.repocanvas\][ \t]*(?:#.*)?$/m;
  const match = headerRe.exec(existingRaw);
  if (!match) {
    return { nextText: existingRaw, removed: false };
  }
  const startIdx = match.index;
  const afterHeaderStart = startIdx + match[0].length;
  const rest = existingRaw.slice(afterHeaderStart);
  const nextTableMatch = /(?:^|\r?\n)[ \t]*\[[^\]]+\]/.exec(rest);
  const endIdx = nextTableMatch ? afterHeaderStart + nextTableMatch.index + (nextTableMatch[0].startsWith("\n") ? 1 : nextTableMatch[0].startsWith("\r\n") ? 2 : 0) : existingRaw.length;
  const before = existingRaw.slice(0, startIdx).replace(/[\r\n]+$/, "");
  const after = existingRaw.slice(endIdx).replace(/^[\r\n]+/, "");
  const parts = [];
  if (before) parts.push(before);
  if (after) parts.push(after);
  return {
    nextText: parts.length > 0 ? `${parts.join(`${eol}${eol}`)}${eol}` : "",
    removed: true
  };
}
__name(removeCodexTomlMcpEntry, "removeCodexTomlMcpEntry");
function resolvePlatformConfigDirs(options = {}) {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? os.homedir();
  const pathMod = platform === "win32" ? path.win32 : path.posix;
  const appDataDir = platform === "win32" ? typeof env.APPDATA === "string" && env.APPDATA.trim() || pathMod.join(homeDir, "AppData", "Roaming") : platform === "darwin" ? pathMod.join(homeDir, "Library", "Application Support") : typeof env.XDG_CONFIG_HOME === "string" && env.XDG_CONFIG_HOME.trim() || pathMod.join(homeDir, ".config");
  return { platform, env, homeDir, pathMod, appDataDir };
}
__name(resolvePlatformConfigDirs, "resolvePlatformConfigDirs");
function resolveVsCodeGlobalMcpPath(options = {}) {
  const { pathMod, appDataDir } = resolvePlatformConfigDirs(options);
  return pathMod.join(appDataDir, "Code", "User", "mcp.json");
}
__name(resolveVsCodeGlobalMcpPath, "resolveVsCodeGlobalMcpPath");
function resolveClaudeDesktopConfigPath(options = {}) {
  const { pathMod, appDataDir } = resolvePlatformConfigDirs(options);
  return pathMod.join(appDataDir, "Claude", "claude_desktop_config.json");
}
__name(resolveClaudeDesktopConfigPath, "resolveClaudeDesktopConfigPath");
function resolveZedSettingsPath(options = {}) {
  const { platform, homeDir, pathMod, appDataDir } = resolvePlatformConfigDirs(options);
  if (platform === "win32") {
    return pathMod.join(appDataDir, "Zed", "settings.json");
  }
  return pathMod.join(homeDir, ".config", "zed", "settings.json");
}
__name(resolveZedSettingsPath, "resolveZedSettingsPath");
function resolveGooseConfigPath(options = {}) {
  const { homeDir, pathMod } = resolvePlatformConfigDirs(options);
  return pathMod.join(homeDir, ".config", "goose", "config.yaml");
}
__name(resolveGooseConfigPath, "resolveGooseConfigPath");
function detectInstalledIdesMap(resolvedRoot, options = {}) {
  const { env, homeDir, pathMod } = resolvePlatformConfigDirs(options);
  const vsCodeGlobal = resolveVsCodeGlobalMcpPath(options);
  const claudeDesktopPath = resolveClaudeDesktopConfigPath(options);
  const zedPath = resolveZedSettingsPath(options);
  const goosePath = resolveGooseConfigPath(options);
  const safeExists = /* @__PURE__ */ __name((p) => {
    try {
      return Boolean(p) && fs.existsSync(p);
    } catch {
      return false;
    }
  }, "safeExists");
  return {
    antigravity: Boolean(typeof env.ANTIGRAVITY_LS_ADDRESS === "string" && env.ANTIGRAVITY_LS_ADDRESS.trim()) || safeExists(pathMod.join(homeDir, ".gemini", "config")) || safeExists(pathMod.join(homeDir, ".gemini", "antigravity")),
    cursor: safeExists(pathMod.join(homeDir, ".cursor")),
    vscode: safeExists(pathMod.join(homeDir, ".vscode")) || safeExists(pathMod.dirname(vsCodeGlobal)) || Boolean(resolvedRoot) && safeExists(pathMod.join(resolvedRoot, ".vscode")),
    "claude-code": safeExists(pathMod.join(homeDir, ".claude.json")) || safeExists(pathMod.join(homeDir, ".claude")),
    "claude-desktop": safeExists(claudeDesktopPath) || safeExists(pathMod.dirname(claudeDesktopPath)),
    windsurf: safeExists(pathMod.join(homeDir, ".codeium", "windsurf")),
    codex: safeExists(pathMod.join(homeDir, ".codex")),
    "gemini-cli": safeExists(pathMod.join(homeDir, ".gemini", "settings.json")),
    goose: safeExists(goosePath) || safeExists(pathMod.dirname(goosePath)),
    zed: safeExists(zedPath) || safeExists(pathMod.dirname(zedPath)),
    jetbrains: Boolean(resolvedRoot) && safeExists(pathMod.join(resolvedRoot, ".idea"))
  };
}
__name(detectInstalledIdesMap, "detectInstalledIdesMap");
function getConfigCandidates(repoRoot, options = {}) {
  const { platform, env, homeDir, pathMod, appDataDir } = resolvePlatformConfigDirs(options);
  const resolvedRoot = typeof repoRoot === "string" && repoRoot.trim() && !/^https?:\/\//i.test(repoRoot.trim()) ? pathMod.resolve(repoRoot.trim()) : "";
  const devinBaseDir = platform === "win32" ? pathMod.join(appDataDir, "devin") : pathMod.join(homeDir, ".config", "devin");
  const list = [
    {
      ide: "antigravity",
      label: IDE_DISPLAY_LABELS.antigravity,
      scope: "global",
      format: "json",
      rootKey: "mcpServers",
      configPath: pathMod.join(homeDir, ".gemini", "config", "mcp_config.json")
    },
    ...resolvedRoot ? [
      {
        ide: "antigravity",
        label: IDE_DISPLAY_LABELS.antigravity,
        scope: "project",
        format: "json",
        rootKey: "mcpServers",
        configPath: pathMod.join(resolvedRoot, ".agents", "mcp_config.json")
      }
    ] : [],
    {
      ide: "cursor",
      label: IDE_DISPLAY_LABELS.cursor,
      scope: "global",
      format: "json",
      rootKey: "mcpServers",
      configPath: pathMod.join(homeDir, ".cursor", "mcp.json")
    },
    {
      ide: "vscode",
      label: IDE_DISPLAY_LABELS.vscode,
      scope: "global",
      format: "json",
      rootKey: "servers",
      configPath: resolveVsCodeGlobalMcpPath(options)
    },
    ...resolvedRoot ? [
      {
        ide: "cursor",
        label: IDE_DISPLAY_LABELS.cursor,
        scope: "project",
        format: "json",
        rootKey: "mcpServers",
        configPath: pathMod.join(resolvedRoot, ".cursor", "mcp.json")
      },
      {
        ide: "vscode",
        label: IDE_DISPLAY_LABELS.vscode,
        scope: "project",
        format: "json",
        rootKey: "servers",
        configPath: pathMod.join(resolvedRoot, ".vscode", "mcp.json")
      }
    ] : [],
    {
      ide: "claude-desktop",
      label: IDE_DISPLAY_LABELS["claude-desktop"],
      scope: "global",
      format: "json",
      rootKey: "mcpServers",
      configPath: resolveClaudeDesktopConfigPath(options)
    },
    {
      ide: "zed",
      label: IDE_DISPLAY_LABELS.zed,
      scope: "global",
      format: "json",
      rootKey: "context_servers",
      configPath: resolveZedSettingsPath(options)
    },
    {
      ide: "goose",
      label: IDE_DISPLAY_LABELS.goose,
      scope: "global",
      format: "yaml",
      configPath: resolveGooseConfigPath(options)
    },
    {
      ide: "claude-code",
      label: IDE_DISPLAY_LABELS["claude-code"],
      scope: "global",
      format: "json",
      rootKey: "mcpServers",
      configPath: pathMod.join(homeDir, ".claude.json")
    },
    ...resolvedRoot ? [
      {
        ide: "claude-code",
        label: IDE_DISPLAY_LABELS["claude-code"],
        scope: "project",
        format: "json",
        rootKey: "mcpServers",
        configPath: pathMod.join(resolvedRoot, ".mcp.json")
      }
    ] : [],
    {
      ide: "windsurf",
      label: IDE_DISPLAY_LABELS.windsurf,
      scope: "global",
      format: "json",
      rootKey: "mcpServers",
      configPath: pathMod.join(homeDir, ".codeium", "windsurf", "mcp_config.json")
    },
    {
      ide: "windsurf",
      label: IDE_DISPLAY_LABELS.windsurf,
      scope: "global",
      format: "json",
      rootKey: "mcpServers",
      configPath: pathMod.join(devinBaseDir, "mcp_config.json")
    },
    {
      ide: "codex",
      label: IDE_DISPLAY_LABELS.codex,
      scope: "global",
      format: "toml",
      configPath: pathMod.join(homeDir, ".codex", "config.toml")
    },
    ...resolvedRoot ? [
      {
        ide: "codex",
        label: IDE_DISPLAY_LABELS.codex,
        scope: "project",
        format: "toml",
        configPath: pathMod.join(resolvedRoot, ".codex", "config.toml")
      }
    ] : [],
    {
      ide: "gemini-cli",
      label: IDE_DISPLAY_LABELS["gemini-cli"],
      scope: "global",
      format: "json",
      rootKey: "mcpServers",
      configPath: pathMod.join(homeDir, ".gemini", "settings.json")
    },
    ...resolvedRoot ? [
      {
        ide: "gemini-cli",
        label: IDE_DISPLAY_LABELS["gemini-cli"],
        scope: "project",
        format: "json",
        rootKey: "mcpServers",
        configPath: pathMod.join(resolvedRoot, ".gemini", "settings.json")
      }
    ] : []
  ];
  return list;
}
__name(getConfigCandidates, "getConfigCandidates");
function extractLocalScriptFromArgs(args) {
  if (!Array.isArray(args)) return null;
  for (const rawArg of args) {
    if (typeof rawArg !== "string") continue;
    const trimmed = rawArg.trim();
    if (!trimmed || trimmed.startsWith("-")) continue;
    if (/\.(?:mjs|cjs|js)$/i.test(trimmed) || /^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.startsWith("/")) {
      return trimmed;
    }
  }
  return null;
}
__name(extractLocalScriptFromArgs, "extractLocalScriptFromArgs");
function inspectCodexTomlMcpEntry(rawText) {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return { matched: false, targetMissing: false };
  }
  const blocks = rawText.split(/^[ \t]*(?=\[[^\]]+\])/m);
  const matchingBlock = blocks.find(
    (block) => /^[ \t]*\[mcp_servers\.repocanvas\][ \t]*(?:#.*)?$/m.test(block) || /^[ \t]*\[mcp_servers\.[^\]]+\]/m.test(block) && block.includes("mcpServer.mjs")
  );
  if (!matchingBlock) {
    return { matched: false, targetMissing: false };
  }
  const argsMatch = /^[ \t]*args[ \t]*=[ \t]*(\[[^\r\n]*\])/m.exec(matchingBlock);
  let scriptPath = null;
  if (argsMatch) {
    try {
      const parsedArgs = JSON.parse(argsMatch[1]);
      scriptPath = extractLocalScriptFromArgs(parsedArgs);
    } catch {
      scriptPath = null;
    }
  }
  let targetMissing = false;
  if (scriptPath) {
    try {
      targetMissing = !fs.existsSync(scriptPath);
    } catch {
      targetMissing = false;
    }
  }
  return { matched: true, targetMissing };
}
__name(inspectCodexTomlMcpEntry, "inspectCodexTomlMcpEntry");
function inspectRepoCanvasMcpEntry(parsedJson, rootKey) {
  if (!parsedJson || typeof parsedJson !== "object" || Array.isArray(parsedJson)) {
    return { matched: false, targetMissing: false };
  }
  const container = parsedJson[rootKey];
  if (!container || typeof container !== "object" || Array.isArray(container)) {
    return { matched: false, targetMissing: false };
  }
  let matchedEntry = null;
  if (Object.prototype.hasOwnProperty.call(container, "repocanvas")) {
    matchedEntry = container.repocanvas;
  } else {
    for (const [key, entry] of Object.entries(container)) {
      if (key.toLowerCase() === "repocanvas") {
        matchedEntry = entry;
        break;
      }
      if (entry && typeof entry === "object" && Array.isArray(entry.args)) {
        if (entry.args.some((a) => typeof a === "string" && a.includes("mcpServer.mjs"))) {
          matchedEntry = entry;
          break;
        }
      }
    }
  }
  if (!matchedEntry) {
    return { matched: false, targetMissing: false };
  }
  const scriptPath = matchedEntry && typeof matchedEntry === "object" ? extractLocalScriptFromArgs(matchedEntry.args) : null;
  let targetMissing = false;
  if (scriptPath) {
    try {
      targetMissing = !fs.existsSync(scriptPath);
    } catch {
      targetMissing = false;
    }
  }
  return { matched: true, targetMissing };
}
__name(inspectRepoCanvasMcpEntry, "inspectRepoCanvasMcpEntry");
function inspectGooseYamlMcpEntry(rawText) {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return { matched: false, targetMissing: false };
  }
  const hasEntry = /^\s*repocanvas\s*:/m.test(rawText) || rawText.includes("open.mjs") || rawText.includes("mcpServer.mjs");
  if (!hasEntry) {
    return { matched: false, targetMissing: false };
  }
  return { matched: true, targetMissing: false };
}
__name(inspectGooseYamlMcpEntry, "inspectGooseYamlMcpEntry");
function detectConfiguredMcpIdes(repoRoot, options = {}) {
  const platform = options.platform ?? process.platform;
  const pathMod = platform === "win32" ? path.win32 : path.posix;
  const resolvedRoot = typeof repoRoot === "string" && repoRoot.trim() && !/^https?:\/\//i.test(repoRoot.trim()) ? pathMod.resolve(repoRoot.trim()) : "";
  const detectedMap = detectInstalledIdesMap(resolvedRoot, options);
  const candidates = getConfigCandidates(repoRoot, options);
  const byIde = /* @__PURE__ */ new Map();
  const ideList = options.includeExtended ? EXTENDED_MCP_IDES : CORE_MCP_IDES;
  for (const ide of ideList) {
    byIde.set(ide, {
      id: ide,
      label: IDE_DISPLAY_LABELS[ide],
      detected: Boolean(detectedMap[ide]),
      configured: false,
      configuredTargetMissing: false,
      scopes: [],
      configPaths: []
    });
  }
  for (const item of candidates) {
    let matched = false;
    let targetMissing = false;
    if (item.format === "toml") {
      try {
        if (fs.existsSync(item.configPath)) {
          const result = inspectCodexTomlMcpEntry(fs.readFileSync(item.configPath, "utf8"));
          matched = result.matched;
          targetMissing = result.targetMissing;
        }
      } catch {
        matched = false;
      }
    } else if (item.format === "yaml") {
      try {
        if (fs.existsSync(item.configPath)) {
          const result = inspectGooseYamlMcpEntry(fs.readFileSync(item.configPath, "utf8"));
          matched = result.matched;
          targetMissing = result.targetMissing;
        }
      } catch {
        matched = false;
      }
    } else {
      const parsed = readJsonSafe(item.configPath, null);
      if (parsed) {
        const result = inspectRepoCanvasMcpEntry(parsed, item.rootKey);
        matched = result.matched;
        targetMissing = result.targetMissing;
      }
    }
    if (matched) {
      const rec = byIde.get(item.ide);
      if (rec) {
        const hadValidBefore = rec.configured && !rec.configuredTargetMissing;
        rec.configured = true;
        rec.detected = true;
        rec.configuredTargetMissing = hadValidBefore ? false : Boolean(targetMissing);
        if (!rec.scopes.includes(item.scope)) rec.scopes.push(item.scope);
        rec.configPaths.push(item.configPath);
      }
    }
  }
  return Array.from(byIde.values());
}
__name(detectConfiguredMcpIdes, "detectConfiguredMcpIdes");
var IDE_RESTART_HINTS = {
  antigravity: "Start a new chat in Antigravity (or open \u2026 > MCP Servers > Refresh) to connect live.",
  cursor: "Reload or restart Cursor, then verify RepoCanvas is enabled in Cursor Settings > Tools & MCP.",
  vscode: 'Open Copilot Chat in Agent mode (or run "MCP: List Servers") to connect live.',
  "claude-code": "Start a new Claude Code session (and approve RepoCanvas if prompted) to connect live.",
  "claude-desktop": "Restart Claude Desktop and call /mcp.repocanvas.open_launcher or ask in chat.",
  windsurf: "Open Cascade > MCPs > Refresh in Windsurf (or restart Windsurf) to connect live.",
  codex: "Restart Codex (exit and relaunch) so it reloads config.toml and connects live.",
  "gemini-cli": 'Run "/mcp reload" inside Gemini CLI (or restart Gemini CLI) to connect live.',
  goose: "Restart Goose (or add the stdio extension pointing to node open.mjs --mcp) to connect live.",
  zed: "Restart Zed or open Assistant Settings to activate the repocanvas context server.",
  jetbrains: "Reload MCP servers in JetBrains AI Assistant / Junie to connect live."
};
var INSTALLABLE_MCP_IDES = [
  "antigravity",
  "cursor",
  "vscode",
  "claude-code",
  "claude-desktop",
  "windsurf",
  "codex",
  "gemini-cli",
  "zed"
];
function resolveMcpInstallTarget({ ide, scope = "global", repoRoot, serverScriptPath, serverArgs, nodeCommand }, options = {}) {
  const { homeDir, pathMod } = resolvePlatformConfigDirs(options);
  const normalizedIde = String(ide || "").trim().toLowerCase();
  if (!INSTALLABLE_MCP_IDES.includes(normalizedIde)) {
    throw new Error(`Unsupported IDE target: ${String(ide)}`);
  }
  const normalizedScope = scope === "project" ? "project" : "global";
  if ((normalizedIde === "windsurf" || normalizedIde === "claude-desktop" || normalizedIde === "zed") && normalizedScope === "project") {
    throw new Error(`${IDE_DISPLAY_LABELS[normalizedIde]} MCP config uses global scope.`);
  }
  const resolvedRoot = typeof repoRoot === "string" && repoRoot.trim() && !/^https?:\/\//i.test(repoRoot.trim()) ? pathMod.resolve(repoRoot.trim()) : "";
  if (normalizedScope === "project" && !resolvedRoot) {
    throw new Error("Open a local project folder first before installing project-scoped MCP config.");
  }
  const resolvedScript = serverScriptPath ? pathMod.resolve(serverScriptPath) : pathMod.resolve("server/mcpServer.mjs");
  const resolvedArgs = Array.isArray(serverArgs) && serverArgs.length > 0 ? serverArgs : [resolvedScript];
  let configPath;
  let rootKey = "mcpServers";
  let format = "json";
  if (normalizedIde === "antigravity") {
    configPath = normalizedScope === "project" ? pathMod.join(resolvedRoot, ".agents", "mcp_config.json") : pathMod.join(homeDir, ".gemini", "config", "mcp_config.json");
  } else if (normalizedIde === "cursor") {
    configPath = normalizedScope === "project" ? pathMod.join(resolvedRoot, ".cursor", "mcp.json") : pathMod.join(homeDir, ".cursor", "mcp.json");
  } else if (normalizedIde === "vscode") {
    rootKey = "servers";
    configPath = normalizedScope === "project" ? pathMod.join(resolvedRoot, ".vscode", "mcp.json") : resolveVsCodeGlobalMcpPath(options);
  } else if (normalizedIde === "claude-code") {
    configPath = normalizedScope === "project" ? pathMod.join(resolvedRoot, ".mcp.json") : pathMod.join(homeDir, ".claude.json");
  } else if (normalizedIde === "claude-desktop") {
    configPath = resolveClaudeDesktopConfigPath(options);
  } else if (normalizedIde === "codex") {
    format = "toml";
    configPath = normalizedScope === "project" ? pathMod.join(resolvedRoot, ".codex", "config.toml") : pathMod.join(homeDir, ".codex", "config.toml");
  } else if (normalizedIde === "gemini-cli") {
    configPath = normalizedScope === "project" ? pathMod.join(resolvedRoot, ".gemini", "settings.json") : pathMod.join(homeDir, ".gemini", "settings.json");
  } else if (normalizedIde === "zed") {
    rootKey = "context_servers";
    configPath = resolveZedSettingsPath(options);
  } else {
    configPath = pathMod.join(homeDir, ".codeium", "windsurf", "mcp_config.json");
  }
  const effectiveNodeCmd = typeof nodeCommand === "string" && nodeCommand.trim() ? nodeCommand.trim() : "node";
  const serverEntry = rootKey === "servers" ? { type: "stdio", command: effectiveNodeCmd, args: resolvedArgs } : rootKey === "context_servers" ? { source: "custom", command: effectiveNodeCmd, args: resolvedArgs } : { command: effectiveNodeCmd, args: resolvedArgs };
  return {
    ide: normalizedIde,
    label: IDE_DISPLAY_LABELS[normalizedIde],
    scope: normalizedScope,
    format,
    configPath,
    rootKey,
    resolvedScript,
    resolvedArgs,
    nodeCommand: effectiveNodeCmd,
    serverEntry,
    restartHint: IDE_RESTART_HINTS[normalizedIde]
  };
}
__name(resolveMcpInstallTarget, "resolveMcpInstallTarget");
function installMcpConfig(params, options = {}) {
  const target = resolveMcpInstallTarget(params, options);
  if (target.format === "toml") {
    const existingRaw = fs.existsSync(target.configPath) ? fs.readFileSync(target.configPath, "utf8") : "";
    writeTextAtomic(
      target.configPath,
      mergeCodexTomlConfig(
        existingRaw,
        target.resolvedScript,
        target.resolvedArgs,
        target.nodeCommand
      )
    );
    return {
      ok: true,
      ide: target.ide,
      label: target.label,
      scope: target.scope,
      configPath: target.configPath,
      restartHint: target.restartHint
    };
  }
  let existing = {};
  if (fs.existsSync(target.configPath)) {
    const raw = fs.readFileSync(target.configPath, "utf8");
    if (raw.trim()) {
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new Error(
          `Existing MCP config at ${target.configPath} contains invalid JSON. Fix the syntax or copy the snippet manually.`
        );
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(
          `Existing MCP config at ${target.configPath} must be a JSON object.`
        );
      }
      existing = parsed;
    }
  }
  const prevContainer = existing[target.rootKey];
  if (prevContainer !== void 0 && (prevContainer === null || typeof prevContainer !== "object" || Array.isArray(prevContainer))) {
    throw new Error(
      `Existing "${target.rootKey}" field in ${target.configPath} must be a JSON object.`
    );
  }
  const next = {
    ...existing,
    [target.rootKey]: {
      ...prevContainer ?? {},
      repocanvas: target.serverEntry
    }
  };
  writeJsonAtomic(target.configPath, next);
  return {
    ok: true,
    ide: target.ide,
    label: target.label,
    scope: target.scope,
    configPath: target.configPath,
    restartHint: target.restartHint
  };
}
__name(installMcpConfig, "installMcpConfig");
function removeMcpConfig({ ide, scope = "all", repoRoot }, options = {}) {
  const normalizedIde = String(ide || "").trim().toLowerCase();
  if (!INSTALLABLE_MCP_IDES.includes(normalizedIde)) {
    throw new Error(`Unsupported IDE target: ${String(ide)}`);
  }
  const platform = options.platform ?? process.platform;
  const pathMod = platform === "win32" ? path.win32 : path.posix;
  const resolvedRoot = typeof repoRoot === "string" && repoRoot.trim() && !/^https?:\/\//i.test(repoRoot.trim()) ? pathMod.resolve(repoRoot.trim()) : "";
  const globalOnlyIdes = /* @__PURE__ */ new Set(["windsurf", "claude-desktop", "zed"]);
  const scopesToCheck = scope === "global" ? ["global"] : scope === "project" ? ["project"] : ["global", ...!globalOnlyIdes.has(normalizedIde) && resolvedRoot ? ["project"] : []];
  const targets = [];
  for (const sc of scopesToCheck) {
    try {
      targets.push(resolveMcpInstallTarget({ ide: normalizedIde, scope: sc, repoRoot: resolvedRoot }, options));
    } catch (err) {
      if (scope !== "all") throw err;
    }
  }
  const removedPaths = [];
  for (const target of targets) {
    if (!fs.existsSync(target.configPath)) continue;
    if (target.format === "toml") {
      const existingRaw = fs.readFileSync(target.configPath, "utf8");
      const { nextText, removed } = removeCodexTomlMcpEntry(existingRaw);
      if (removed) {
        writeTextAtomic(target.configPath, nextText);
        removedPaths.push(target.configPath);
      }
      continue;
    }
    const raw = fs.readFileSync(target.configPath, "utf8");
    if (!raw.trim()) continue;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(
        `Existing MCP config at ${target.configPath} contains invalid JSON. Remove "repocanvas" manually.`
      );
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`Existing MCP config at ${target.configPath} must be a JSON object.`);
    }
    const container = parsed[target.rootKey];
    if (!container || typeof container !== "object" || Array.isArray(container)) continue;
    let changed = false;
    const nextContainer = { ...container };
    for (const [key, entry] of Object.entries(container)) {
      const isRepoCanvasKey = key.toLowerCase() === "repocanvas";
      const pointsToMcpScript = entry && typeof entry === "object" && Array.isArray(entry.args) && entry.args.some((a) => typeof a === "string" && a.includes("mcpServer.mjs"));
      if (isRepoCanvasKey || pointsToMcpScript) {
        delete nextContainer[key];
        changed = true;
      }
    }
    if (changed) {
      writeJsonAtomic(target.configPath, {
        ...parsed,
        [target.rootKey]: nextContainer
      });
      removedPaths.push(target.configPath);
    }
  }
  return {
    ok: true,
    ide: normalizedIde,
    label: IDE_DISPLAY_LABELS[normalizedIde],
    removedPaths,
    restartHint: IDE_RESTART_HINTS[normalizedIde]
  };
}
__name(removeMcpConfig, "removeMcpConfig");
function readDispatches(scopeKey, options = {}) {
  const filePath = resolveMcpDispatchPath(scopeKey, options);
  const parsed = readJsonSafe(filePath, null);
  const list = Array.isArray(parsed?.dispatches) ? parsed.dispatches : [];
  return {
    version: 1,
    scopeKey,
    updatedAt: typeof parsed?.updatedAt === "string" ? parsed.updatedAt : null,
    storePath: filePath,
    dispatches: list.filter((item) => item && typeof item.id === "string")
  };
}
__name(readDispatches, "readDispatches");
function createDispatch(scopeKey, payload = {}, options = {}) {
  const current = readDispatches(scopeKey, options);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const id = `dsp_${crypto.randomBytes(4).toString("hex")}`;
  const annotationIds = Array.isArray(payload.annotationIds) ? payload.annotationIds.filter((x) => typeof x === "string" && x.trim()) : [];
  const normalizedMode = payload.mode === "batch" ? "batch" : payload.mode === "reply" ? "reply" : payload.mode === "rollback" ? "rollback" : "single";
  const cleanSummary = typeof payload.noteSummary === "string" && payload.noteSummary.trim() ? payload.noteSummary.trim() : void 0;
  const cleanSummaries = Array.isArray(payload.noteSummaries) ? payload.noteSummaries.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim()).slice(0, 20) : [];
  const record = {
    id,
    scopeKey,
    mode: normalizedMode,
    annotationIds,
    ...typeof payload.routePath === "string" && payload.routePath.trim() ? { routePath: payload.routePath.trim() } : {},
    ...cleanSummary ? { noteSummary: cleanSummary } : {},
    ...cleanSummaries.length > 0 ? { noteSummaries: cleanSummaries } : {},
    promptText: typeof payload.promptText === "string" ? payload.promptText : "",
    status: "queued",
    ...typeof payload.deliveryMethod === "string" ? { deliveryMethod: payload.deliveryMethod } : {},
    ...typeof payload.targetClient === "string" ? { targetClient: payload.targetClient } : {},
    ...typeof payload.conversationId === "string" && payload.conversationId.trim() ? { conversationId: payload.conversationId.trim() } : {},
    createdAt: nowIso,
    updatedAt: nowIso
  };
  const nextList = [...current.dispatches, record].slice(-MAX_DISPATCH_HISTORY);
  writeJsonAtomic(current.storePath, {
    version: 1,
    scopeKey,
    updatedAt: nowIso,
    dispatches: nextList
  });
  return {
    dispatch: record,
    dispatches: nextList,
    storePath: current.storePath
  };
}
__name(createDispatch, "createDispatch");
function getDispatch(scopeKey, dispatchId, options = {}) {
  if (typeof dispatchId !== "string" || !dispatchId.trim()) return null;
  const store = readDispatches(scopeKey, options);
  return store.dispatches.find((d) => d.id === dispatchId.trim()) ?? null;
}
__name(getDispatch, "getDispatch");
function findDispatchByIdAcrossSessions(dispatchId, options = {}) {
  if (typeof dispatchId !== "string" || !dispatchId.trim()) return null;
  const cleanId = dispatchId.trim();
  const sessionsDir = path.join(resolveRepoCanvasStateDir(options), "sessions");
  let entries;
  try {
    if (!fs.existsSync(sessionsDir)) return null;
    entries = fs.readdirSync(sessionsDir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const filePath = path.join(sessionsDir, entry.name, "mcp-dispatch.json");
    const parsed = readJsonSafe(filePath, null);
    const list = Array.isArray(parsed?.dispatches) ? parsed.dispatches : [];
    const matched = list.find((d) => d && d.id === cleanId);
    if (matched) {
      const resolvedScopeKey = typeof matched.scopeKey === "string" && matched.scopeKey.trim() || typeof parsed?.scopeKey === "string" && parsed.scopeKey.trim() || "";
      if (resolvedScopeKey) {
        return { scopeKey: resolvedScopeKey, dispatch: matched };
      }
    }
  }
  return null;
}
__name(findDispatchByIdAcrossSessions, "findDispatchByIdAcrossSessions");
function updateDispatch(scopeKey, dispatchId, patch = {}, options = {}) {
  if (typeof dispatchId !== "string" || !dispatchId.trim()) return null;
  const current = readDispatches(scopeKey, options);
  const idx = current.dispatches.findIndex((d) => d.id === dispatchId.trim());
  if (idx === -1) return null;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const existing = current.dispatches[idx];
  const nextStatus = patch.status === "queued" || patch.status === "picked_up" || patch.status === "resolved" || patch.status === "expired" ? patch.status : existing.status;
  const updated = {
    ...existing,
    status: nextStatus,
    ...typeof patch.deliveryMethod === "string" ? { deliveryMethod: patch.deliveryMethod } : {},
    ...typeof patch.targetClient === "string" ? { targetClient: patch.targetClient } : {},
    ...typeof patch.conversationId === "string" && patch.conversationId.trim() ? { conversationId: patch.conversationId.trim() } : {},
    ...typeof patch.note === "string" && patch.note.trim() ? { note: patch.note.trim() } : {},
    ...nextStatus === "picked_up" && !existing.pickedUpAt ? { pickedUpAt: nowIso } : {},
    ...nextStatus === "resolved" ? { resolvedAt: nowIso } : {},
    updatedAt: nowIso
  };
  const nextList = [...current.dispatches];
  nextList[idx] = updated;
  writeJsonAtomic(current.storePath, {
    version: 1,
    scopeKey,
    updatedAt: nowIso,
    dispatches: nextList
  });
  return {
    dispatch: updated,
    dispatches: nextList,
    storePath: current.storePath
  };
}
__name(updateDispatch, "updateDispatch");
function markDispatchesResolvedForAnnotation(scopeKey, annotationId, remainingOpenIds = null, options = {}) {
  if (typeof annotationId !== "string" || !annotationId.trim()) return [];
  const current = readDispatches(scopeKey, options);
  const remainingSet = Array.isArray(remainingOpenIds) ? new Set(remainingOpenIds.filter((x) => typeof x === "string")) : null;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const resolvedIds = [];
  let changed = false;
  const nextList = current.dispatches.map((d) => {
    if (!d || d.status !== "queued" && d.status !== "picked_up") return d;
    const ids = Array.isArray(d.annotationIds) ? d.annotationIds : [];
    if (!ids.includes(annotationId)) return d;
    const shouldResolve = remainingSet ? ids.every((id) => id === annotationId || !remainingSet.has(id)) : ids.length <= 1;
    if (!shouldResolve) return d;
    changed = true;
    resolvedIds.push(d.id);
    return {
      ...d,
      status: "resolved",
      resolvedAt: nowIso,
      updatedAt: nowIso
    };
  });
  if (changed) {
    writeJsonAtomic(current.storePath, {
      version: 1,
      scopeKey,
      updatedAt: nowIso,
      dispatches: nextList
    });
  }
  return resolvedIds;
}
__name(markDispatchesResolvedForAnnotation, "markDispatchesResolvedForAnnotation");
function scoreClientPriority(client, resolvedRootLower) {
  let score = 0;
  if (resolvedRootLower && client.workspacePath) {
    if (path.resolve(client.workspacePath).toLowerCase() === resolvedRootLower) {
      score += 100;
    }
  }
  if (client.awaitingNotes) score += 40;
  if (client.capabilities?.supportsClaudeChannel) score += 20;
  const seen = Date.parse(client.lastSeenAt || "");
  if (Number.isFinite(seen)) score += Math.floor(seen / 1e9);
  return score;
}
__name(scoreClientPriority, "scoreClientPriority");
function getMcpStatusSnapshot({
  repoRoot,
  scopeKey,
  serverScriptPath,
  options = {}
} = {}) {
  const effectiveRoot = typeof repoRoot === "string" && repoRoot.trim() && !/^https?:\/\//i.test(repoRoot.trim()) ? path.resolve(repoRoot.trim()) : void 0;
  const effectiveScope = typeof scopeKey === "string" && scopeKey.trim() ? scopeKey.trim() : effectiveRoot;
  const liveClients = readLiveMcpClients(options);
  const configuredIdes = detectConfiguredMcpIdes(effectiveRoot, options);
  const rootLower = effectiveRoot ? effectiveRoot.toLowerCase() : "";
  const sortedClients = [...liveClients].sort(
    (a, b) => scoreClientPriority(b, rootLower) - scoreClientPriority(a, rootLower)
  );
  const activeClient = sortedClients[0] ?? null;
  const hasLivePushClient = liveClients.some(
    (c) => Boolean(c.awaitingNotes) || Boolean(c.capabilities?.supportsClaudeChannel)
  );
  const hasAnyConfigured = configuredIdes.some((c) => c.configured);
  let connectionState = "not-configured";
  if (hasLivePushClient) {
    connectionState = "live-push";
  } else if (liveClients.length > 0) {
    connectionState = "connected";
  } else if (hasAnyConfigured) {
    connectionState = "configured-offline";
  }
  const dispatches = effectiveScope ? readDispatches(effectiveScope, options).dispatches : [];
  return {
    connectionState,
    isConnected: connectionState === "connected" || connectionState === "live-push",
    isLivePushReady: connectionState === "live-push",
    serverScriptPath: serverScriptPath ? path.resolve(serverScriptPath) : void 0,
    activeClient,
    liveClients,
    configuredIdes,
    dispatches,
    checkedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
__name(getMcpStatusSnapshot, "getMcpStatusSnapshot");

// server/stateFileUtils.mjs
import crypto2 from "node:crypto";
import fs2 from "node:fs";
import os2 from "node:os";
import path2 from "node:path";
function isPathInsideOrEqual2(parentPath, candidatePath, platform = process.platform) {
  const normParent = platform === "win32" ? path2.win32.resolve(parentPath).toLowerCase() : path2.posix.resolve(parentPath);
  const normCandidate = platform === "win32" ? path2.win32.resolve(candidatePath).toLowerCase() : path2.posix.resolve(candidatePath);
  const sep = platform === "win32" ? "\\" : "/";
  return normCandidate === normParent || normCandidate.startsWith(`${normParent}${sep}`);
}
__name(isPathInsideOrEqual2, "isPathInsideOrEqual");
function normalizeLoopbackOrigin(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return "";
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (host === "127.0.0.1" || host === "::1") {
      const portPart = parsed.port ? `:${parsed.port}` : "";
      return `${parsed.protocol.toLowerCase()}//localhost${portPart}`;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return trimmed.toLowerCase();
  }
}
__name(normalizeLoopbackOrigin, "normalizeLoopbackOrigin");
function normalizeScopeKey2(rawScopeKey, platform = process.platform, options = {}) {
  const errMsg = options.errorMessage || "A valid workspace path or target origin is required for storage.";
  if (typeof rawScopeKey !== "string" || !rawScopeKey.trim() || rawScopeKey.includes("\0")) {
    throw new Error(errMsg);
  }
  const trimmed = rawScopeKey.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    const normalized = normalizeLoopbackOrigin(trimmed);
    if (!normalized) {
      throw new Error(errMsg);
    }
    return {
      isUrl: true,
      resolved: "",
      normalized
    };
  }
  const pathMod = platform === "win32" ? path2.win32 : path2.posix;
  const resolved = pathMod.resolve(trimmed);
  return {
    isUrl: false,
    resolved,
    normalized: platform === "win32" || platform === "darwin" ? resolved.toLowerCase() : resolved
  };
}
__name(normalizeScopeKey2, "normalizeScopeKey");
function resolveStateRootDir(options = {}) {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? os2.homedir();
  const pathMod = platform === "win32" ? path2.win32 : path2.posix;
  if (platform === "win32") {
    const localAppData = typeof env.LOCALAPPDATA === "string" && env.LOCALAPPDATA.trim() || pathMod.join(homeDir, "AppData", "Local");
    return pathMod.resolve(pathMod.join(localAppData, "RepoCanvas"));
  }
  if (platform === "darwin") {
    return pathMod.resolve(pathMod.join(homeDir, "Library", "Application Support", "RepoCanvas"));
  }
  const xdgState = typeof env.XDG_STATE_HOME === "string" && env.XDG_STATE_HOME.trim() || pathMod.join(homeDir, ".local", "state");
  return pathMod.resolve(pathMod.join(xdgState, "repocanvas"));
}
__name(resolveStateRootDir, "resolveStateRootDir");
function resolveScopedSessionFile(scopeKey, fileName, options = {}) {
  if (typeof fileName !== "string" || !/^[a-z0-9._-]+$/i.test(fileName)) {
    throw new Error("Invalid state file name.");
  }
  const platform = options.platform ?? process.platform;
  const pathMod = platform === "win32" ? path2.win32 : path2.posix;
  const subDir = typeof options.subDir === "string" && /^[a-z0-9_-]+$/i.test(options.subDir) ? options.subDir : "sessions";
  const { isUrl, resolved, normalized } = normalizeScopeKey2(scopeKey, platform, options);
  const scopeHash = crypto2.createHash("sha256").update(normalized).digest("hex");
  const stateRoot = resolveStateRootDir(options);
  const filePath = pathMod.resolve(pathMod.join(stateRoot, subDir, scopeHash, fileName));
  if (!isUrl && resolved && isPathInsideOrEqual2(resolved, filePath, platform)) {
    throw new Error("Security violation: state store must reside outside repoRoot.");
  }
  if (typeof options.repoRoot === "string" && options.repoRoot.trim()) {
    const resolvedRepo = pathMod.resolve(options.repoRoot.trim());
    if (isPathInsideOrEqual2(resolvedRepo, filePath, platform)) {
      throw new Error("Security violation: state store must reside outside repoRoot.");
    }
  }
  return filePath;
}
__name(resolveScopedSessionFile, "resolveScopedSessionFile");
function writeFileAtomicRaw(filePath, payload, mode = 384) {
  const dir = path2.dirname(filePath);
  fs2.mkdirSync(dir, { recursive: true, mode: 448 });
  if (process.platform !== "win32") {
    try {
      fs2.chmodSync(dir, 448);
    } catch {
    }
  }
  const tmpPath = `${filePath}.${process.pid}.${crypto2.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs2.writeFileSync(tmpPath, payload, { encoding: "utf8", mode });
    fs2.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs2.existsSync(tmpPath)) fs2.unlinkSync(tmpPath);
    } catch {
    }
    const code = err && typeof err === "object" ? err.code : "";
    if (code === "EPERM" || code === "EBUSY" || code === "EACCES") {
      fs2.writeFileSync(filePath, payload, { encoding: "utf8", mode });
    } else {
      throw err;
    }
  }
  if (process.platform !== "win32") {
    try {
      fs2.chmodSync(filePath, mode);
    } catch {
    }
  }
}
__name(writeFileAtomicRaw, "writeFileAtomicRaw");
function writeJsonAtomicWithBackup(filePath, data, { mode = 384 } = {}) {
  const dir = path2.dirname(filePath);
  fs2.mkdirSync(dir, { recursive: true, mode: 448 });
  if (fs2.existsSync(filePath)) {
    try {
      const existingRaw = fs2.readFileSync(filePath, "utf8");
      if (existingRaw.trim()) {
        JSON.parse(existingRaw);
        writeFileAtomicRaw(`${filePath}.bak`, existingRaw, mode);
      }
    } catch {
    }
  }
  const payload = `${JSON.stringify(data, null, 2)}
`;
  writeFileAtomicRaw(filePath, payload, mode);
}
__name(writeJsonAtomicWithBackup, "writeJsonAtomicWithBackup");
function readJsonWithBackup(filePath, validateFn = (x) => Boolean(x && typeof x === "object")) {
  const tryRead = /* @__PURE__ */ __name((candidatePath) => {
    try {
      if (!fs2.existsSync(candidatePath)) return null;
      const raw = fs2.readFileSync(candidatePath, "utf8");
      if (!raw.trim()) return null;
      const parsed = JSON.parse(raw);
      return validateFn(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }, "tryRead");
  const primary = tryRead(filePath);
  if (primary !== null) {
    return { data: primary, recoveredFromBackup: false };
  }
  const backup = tryRead(`${filePath}.bak`);
  if (backup !== null) {
    return { data: backup, recoveredFromBackup: true };
  }
  return { data: null, recoveredFromBackup: false };
}
__name(readJsonWithBackup, "readJsonWithBackup");

// server/localInstallManager.mjs
var POSIX_RC_MARKER = "# RepoCanvas CLI";
var POSIX_RC_EXPORT = 'export PATH="$HOME/.local/bin:$PATH"';
function writeFileAtomicBytes(targetPath, contentBufferOrString, mode = 420) {
  const dir = path3.dirname(targetPath);
  fs3.mkdirSync(dir, { recursive: true, mode: 493 });
  const tmpPath = `${targetPath}.${process.pid}.${crypto3.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs3.writeFileSync(tmpPath, contentBufferOrString, { mode });
    fs3.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (fs3.existsSync(tmpPath)) fs3.unlinkSync(tmpPath);
    } catch {
    }
    const code = err && typeof err === "object" ? err.code : "";
    if (code === "EPERM" || code === "EBUSY" || code === "EACCES") {
      fs3.writeFileSync(targetPath, contentBufferOrString, { mode });
    } else {
      throw err;
    }
  }
  if (process.platform !== "win32") {
    try {
      fs3.chmodSync(targetPath, mode);
    } catch {
    }
  }
}
__name(writeFileAtomicBytes, "writeFileAtomicBytes");
function resolvePermanentRuntimePaths(options = {}) {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? os3.homedir();
  const pathMod = platform === "win32" ? path3.win32 : path3.posix;
  const stateRoot = resolveStateRootDir({ platform, env, homeDir });
  const binDir = pathMod.resolve(pathMod.join(stateRoot, "bin"));
  const openScriptPath = pathMod.resolve(pathMod.join(binDir, "open.mjs"));
  const bridgeStatePath = pathMod.resolve(pathMod.join(stateRoot, "bridge-state.json"));
  if (platform === "win32") {
    const cmdShimPath = pathMod.resolve(pathMod.join(binDir, "repocanvas.cmd"));
    const posixShimPath2 = pathMod.resolve(pathMod.join(binDir, "repocanvas"));
    return {
      platform,
      stateRoot,
      binDir,
      openScriptPath,
      bridgeStatePath,
      cliDir: binDir,
      cmdShimPath,
      posixShimPath: posixShimPath2,
      cliShimPath: cmdShimPath,
      pathEntryDir: binDir
    };
  }
  const cliDir = pathMod.resolve(pathMod.join(homeDir, ".local", "bin"));
  const posixShimPath = pathMod.resolve(pathMod.join(cliDir, "repocanvas"));
  return {
    platform,
    stateRoot,
    binDir,
    openScriptPath,
    bridgeStatePath,
    cliDir,
    cmdShimPath: null,
    posixShimPath,
    cliShimPath: posixShimPath,
    pathEntryDir: cliDir
  };
}
__name(resolvePermanentRuntimePaths, "resolvePermanentRuntimePaths");
function isTempLauncherPath(filePath, options = {}) {
  if (typeof filePath !== "string" || !filePath.trim()) return false;
  const platform = options.platform ?? process.platform;
  const pathMod = platform === "win32" ? path3.win32 : path3.posix;
  const resolved = pathMod.resolve(filePath.trim());
  const normalized = resolved.replace(/\\/g, "/").toLowerCase();
  const { binDir } = resolvePermanentRuntimePaths(options);
  const normBinDir = binDir.replace(/\\/g, "/").toLowerCase().replace(/\/+$/, "");
  if (normBinDir && (normalized === normBinDir || normalized.startsWith(`${normBinDir}/`))) {
    return false;
  }
  if (normalized.endsWith("/rc-open.mjs")) return true;
  const tmpDir = options.tmpDir ?? os3.tmpdir();
  const resolvedTmp = pathMod.resolve(tmpDir);
  const normTmp = resolvedTmp.replace(/\\/g, "/").toLowerCase().replace(/\/+$/, "");
  if (normTmp && (normalized === normTmp || normalized.startsWith(`${normTmp}/`))) {
    return true;
  }
  return false;
}
__name(isTempLauncherPath, "isTempLauncherPath");
function syncSiblingLauncherAsset(resolvedSource, paths) {
  const pathMod = paths.platform === "win32" ? path3.win32 : path3.posix;
  const sourceDir = pathMod.dirname(resolvedSource);
  const candidates = [
    pathMod.resolve(sourceDir, "../assets/launcher.html"),
    pathMod.resolve(sourceDir, "launcher.html")
  ];
  const sourceAssetPath = candidates.find((candidate) => {
    try {
      return fs3.existsSync(candidate) && fs3.statSync(candidate).isFile();
    } catch {
      return false;
    }
  });
  if (!sourceAssetPath) return;
  const targetAssetPath = pathMod.resolve(paths.stateRoot, "assets", "launcher.html");
  const nextBytes = fs3.readFileSync(sourceAssetPath);
  if (fs3.existsSync(targetAssetPath)) {
    try {
      if (Buffer.compare(fs3.readFileSync(targetAssetPath), nextBytes) === 0) {
        return;
      }
    } catch {
    }
  }
  writeFileAtomicBytes(targetAssetPath, nextBytes, 420);
}
__name(syncSiblingLauncherAsset, "syncSiblingLauncherAsset");
function ensurePermanentOpenScript(sourceFilePath, options = {}) {
  const paths = resolvePermanentRuntimePaths(options);
  const targetPath = paths.openScriptPath;
  const pathMod = paths.platform === "win32" ? path3.win32 : path3.posix;
  if (typeof sourceFilePath !== "string" || !sourceFilePath.trim()) {
    return { openScriptPath: targetPath, copied: false };
  }
  const resolvedSource = pathMod.resolve(sourceFilePath.trim());
  const samePath = paths.platform === "win32" || paths.platform === "darwin" ? resolvedSource.toLowerCase() === targetPath.toLowerCase() : resolvedSource === targetPath;
  if (samePath) {
    return { openScriptPath: targetPath, copied: false };
  }
  if (!fs3.existsSync(resolvedSource) || !fs3.statSync(resolvedSource).isFile()) {
    return { openScriptPath: targetPath, copied: false };
  }
  syncSiblingLauncherAsset(resolvedSource, paths);
  const nextBytes = fs3.readFileSync(resolvedSource);
  if (fs3.existsSync(targetPath)) {
    try {
      const prevBytes = fs3.readFileSync(targetPath);
      if (Buffer.compare(prevBytes, nextBytes) === 0) {
        return { openScriptPath: targetPath, copied: false };
      }
    } catch {
    }
  }
  writeFileAtomicBytes(targetPath, nextBytes, 493);
  return { openScriptPath: targetPath, copied: true };
}
__name(ensurePermanentOpenScript, "ensurePermanentOpenScript");
function isDirOnPath(targetDir, env = process.env, platform = process.platform) {
  const rawPath = env.PATH ?? env.Path ?? "";
  if (!rawPath) return false;
  const delimiter = platform === "win32" ? ";" : ":";
  const pathMod = platform === "win32" ? path3.win32 : path3.posix;
  const normTarget = pathMod.resolve(targetDir).replace(/[\\/]+$/, "");
  const cmpTarget = platform === "win32" ? normTarget.toLowerCase() : normTarget;
  return rawPath.split(delimiter).map((entry) => entry.trim().replace(/^"+|"+$/g, "")).filter(Boolean).some((entry) => {
    try {
      const resolved = pathMod.resolve(entry).replace(/[\\/]+$/, "");
      return (platform === "win32" ? resolved.toLowerCase() : resolved) === cmpTarget;
    } catch {
      return false;
    }
  });
}
__name(isDirOnPath, "isDirOnPath");
function updateWindowsUserPath(targetDir, { action = "add" } = {}) {
  const psScript = action === "remove" ? `
$target = $env:RC_PATH_ENTRY
$current = [Environment]::GetEnvironmentVariable('Path', 'User')
if ([string]::IsNullOrEmpty($current)) { Write-Output 'UNCHANGED'; exit 0 }
$parts = $current -split ';' | Where-Object { $_ -and ($_.Trim().Trim('"').TrimEnd('\\') -ine $target.TrimEnd('\\')) }
$next = ($parts -join ';')
if ($next -ne $current) {
  [Environment]::SetEnvironmentVariable('Path', $next, 'User')
  Write-Output 'UPDATED'
} else {
  Write-Output 'UNCHANGED'
}
`.trim() : `
$target = $env:RC_PATH_ENTRY
$current = [Environment]::GetEnvironmentVariable('Path', 'User')
$parts = @()
if (-not [string]::IsNullOrEmpty($current)) {
  $parts = $current -split ';' | Where-Object { $_ -and $_.Trim().Length -gt 0 }
}
$exists = $false
foreach ($p in $parts) {
  if ($p.Trim().Trim('"').TrimEnd('\\') -ie $target.TrimEnd('\\')) { $exists = $true; break }
}
if (-not $exists) {
  $next = if ($parts.Count -gt 0) { ($parts + $target) -join ';' } else { $target }
  [Environment]::SetEnvironmentVariable('Path', $next, 'User')
  Write-Output 'UPDATED'
} else {
  Write-Output 'UNCHANGED'
}
`.trim();
  try {
    const res = spawnSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", psScript],
      {
        env: { ...process.env, RC_PATH_ENTRY: targetDir },
        encoding: "utf8",
        windowsHide: true,
        timeout: 4e3
      }
    );
    if (res.status === 0) {
      return String(res.stdout || "").includes("UPDATED");
    }
  } catch {
  }
  return false;
}
__name(updateWindowsUserPath, "updateWindowsUserPath");
function getPosixRcCandidatePaths(homeDir, platform, env) {
  const shell = String(env.SHELL || "").toLowerCase();
  const candidates = [];
  if (platform === "darwin" || shell.includes("zsh")) {
    candidates.push(path3.posix.join(homeDir, ".zshrc"));
  }
  if (platform === "linux" || shell.includes("bash")) {
    candidates.push(path3.posix.join(homeDir, ".bashrc"));
  }
  if (candidates.length === 0) {
    candidates.push(path3.posix.join(homeDir, ".zshrc"));
  }
  return Array.from(new Set(candidates));
}
__name(getPosixRcCandidatePaths, "getPosixRcCandidatePaths");
function appendPosixPathToRcFiles(homeDir, platform, env) {
  let updatedAny = false;
  let primaryRc = null;
  for (const rcPath of getPosixRcCandidatePaths(homeDir, platform, env)) {
    if (!primaryRc) primaryRc = rcPath;
    try {
      const existing = fs3.existsSync(rcPath) ? fs3.readFileSync(rcPath, "utf8") : "";
      if (existing.includes(POSIX_RC_MARKER) || existing.includes(".local/bin")) {
        continue;
      }
      const prefix = existing && !existing.endsWith("\n") ? "\n" : "";
      const next = `${existing}${prefix}
${POSIX_RC_MARKER}
${POSIX_RC_EXPORT}
`;
      writeFileAtomicBytes(rcPath, next, 420);
      updatedAny = true;
    } catch {
    }
  }
  return { updatedAny, primaryRc };
}
__name(appendPosixPathToRcFiles, "appendPosixPathToRcFiles");
function removePosixPathFromRcFiles(homeDir, platform, env) {
  const modified = [];
  for (const rcPath of [
    path3.posix.join(homeDir, ".zshrc"),
    path3.posix.join(homeDir, ".bashrc"),
    ...getPosixRcCandidatePaths(homeDir, platform, env)
  ]) {
    const uniquePath = path3.posix.resolve(rcPath);
    if (modified.includes(uniquePath) || !fs3.existsSync(uniquePath)) continue;
    try {
      const raw = fs3.readFileSync(uniquePath, "utf8");
      if (!raw.includes(POSIX_RC_MARKER)) continue;
      const lines = raw.split(/\r?\n/);
      const filtered = [];
      for (let i = 0; i < lines.length; i += 1) {
        if (lines[i].trim() === POSIX_RC_MARKER) {
          if (i + 1 < lines.length && lines[i + 1].trim() === POSIX_RC_EXPORT) {
            i += 1;
          }
          continue;
        }
        filtered.push(lines[i]);
      }
      const cleaned = filtered.join("\n").replace(/\n{3,}/g, "\n\n");
      writeFileAtomicBytes(uniquePath, cleaned.endsWith("\n") ? cleaned : `${cleaned}
`, 420);
      modified.push(uniquePath);
    } catch {
    }
  }
  return modified;
}
__name(removePosixPathFromRcFiles, "removePosixPathFromRcFiles");
function getCliInstallStatus(options = {}) {
  const paths = resolvePermanentRuntimePaths(options);
  const env = options.env ?? process.env;
  const openScriptInstalled = fs3.existsSync(paths.openScriptPath);
  const cliShimInstalled = fs3.existsSync(paths.cliShimPath);
  const onPath = isDirOnPath(paths.pathEntryDir, env, paths.platform);
  let shellHint = "";
  if (cliShimInstalled) {
    if (onPath) {
      shellHint = 'Ready now \u2014 run "repocanvas" in any project folder.';
    } else if (paths.platform === "win32") {
      shellHint = 'Open a new terminal window to run "repocanvas" from any folder.';
    } else {
      const rcName = paths.platform === "darwin" ? "~/.zshrc" : "~/.bashrc";
      shellHint = `Run "source ${rcName}" or open a new terminal to use "repocanvas".`;
    }
  }
  return {
    openScriptInstalled,
    openScriptPath: paths.openScriptPath,
    cliShimInstalled,
    cliShimPath: paths.cliShimPath,
    pathEntryDir: paths.pathEntryDir,
    onPath,
    shellHint
  };
}
__name(getCliInstallStatus, "getCliInstallStatus");
function installCliShim({ sourceFilePath, updatePath = true } = {}, options = {}) {
  const paths = resolvePermanentRuntimePaths(options);
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? os3.homedir();
  if (sourceFilePath) {
    ensurePermanentOpenScript(sourceFilePath, options);
  }
  if (paths.platform === "win32") {
    const cmdContent = '@echo off\r\nnode "%~dp0open.mjs" %*\r\n';
    const posixContent2 = '#!/usr/bin/env sh\nexec node "$(dirname "$0")/open.mjs" "$@"\n';
    writeFileAtomicBytes(paths.cmdShimPath, cmdContent, 493);
    writeFileAtomicBytes(paths.posixShimPath, posixContent2, 493);
    const alreadyOnPath2 = isDirOnPath(paths.pathEntryDir, env, paths.platform);
    const pathUpdated2 = updatePath && !alreadyOnPath2 && !options.skipSystemPathMutation ? updateWindowsUserPath(paths.pathEntryDir, { action: "add" }) : false;
    const shellHint2 = alreadyOnPath2 ? 'Ready now \u2014 run "repocanvas" in any project folder.' : 'Open a new terminal to run "repocanvas" from any folder.';
    return {
      ok: true,
      openScriptPath: paths.openScriptPath,
      cliShimPath: paths.cmdShimPath,
      pathEntryDir: paths.pathEntryDir,
      pathUpdated: pathUpdated2,
      shellHint: shellHint2
    };
  }
  const quotedScript = paths.openScriptPath.replace(/"/g, '\\"');
  const posixContent = `#!/usr/bin/env sh
exec node "${quotedScript}" "$@"
`;
  writeFileAtomicBytes(paths.posixShimPath, posixContent, 493);
  const alreadyOnPath = isDirOnPath(paths.pathEntryDir, env, paths.platform);
  let pathUpdated = false;
  let primaryRc = null;
  if (updatePath && !alreadyOnPath && !options.skipSystemPathMutation) {
    const rcRes = appendPosixPathToRcFiles(homeDir, paths.platform, env);
    pathUpdated = rcRes.updatedAny;
    primaryRc = rcRes.primaryRc;
  }
  const rcLabel = primaryRc ? `~/${path3.posix.basename(primaryRc)}` : paths.platform === "darwin" ? "~/.zshrc" : "~/.bashrc";
  const shellHint = alreadyOnPath ? 'Ready now \u2014 run "repocanvas" in any project folder.' : `Run "source ${rcLabel}" or open a new terminal to run "repocanvas".`;
  return {
    ok: true,
    openScriptPath: paths.openScriptPath,
    cliShimPath: paths.posixShimPath,
    pathEntryDir: paths.pathEntryDir,
    pathUpdated,
    shellHint
  };
}
__name(installCliShim, "installCliShim");
function uninstallCliShim({ removeBinary = false } = {}, options = {}) {
  const paths = resolvePermanentRuntimePaths(options);
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? os3.homedir();
  const removedPaths = [];
  for (const candidate of [paths.cmdShimPath, paths.posixShimPath]) {
    if (!candidate) continue;
    try {
      if (fs3.existsSync(candidate)) {
        fs3.unlinkSync(candidate);
        removedPaths.push(candidate);
      }
    } catch {
    }
  }
  if (!options.skipSystemPathMutation) {
    if (paths.platform === "win32") {
      updateWindowsUserPath(paths.pathEntryDir, { action: "remove" });
    } else {
      removePosixPathFromRcFiles(homeDir, paths.platform, env);
    }
  }
  if (removeBinary) {
    try {
      if (fs3.existsSync(paths.openScriptPath)) {
        fs3.unlinkSync(paths.openScriptPath);
        removedPaths.push(paths.openScriptPath);
      }
    } catch {
    }
  }
  return {
    ok: true,
    removedPaths
  };
}
__name(uninstallCliShim, "uninstallCliShim");
function configEntryUsesTempLauncher(configPath, options = {}) {
  try {
    if (!fs3.existsSync(configPath)) return false;
    const raw = fs3.readFileSync(configPath, "utf8");
    if (configPath.endsWith(".toml")) {
      const block = raw.split(/^[ \t]*(?=\[[^\]]+\])/m).find((b) => /^[ \t]*\[mcp_servers\.repocanvas\][ \t]*(?:#.*)?$/m.test(b));
      if (!block) return false;
      const argsMatch = /^[ \t]*args[ \t]*=[ \t]*(\[[^\r\n]*\])/m.exec(block);
      if (!argsMatch) return false;
      const parsed2 = JSON.parse(argsMatch[1]);
      return Array.isArray(parsed2) && parsed2.some((a) => isTempLauncherPath(a, options));
    }
    const parsed = JSON.parse(raw);
    const container = parsed?.mcpServers ?? parsed?.servers;
    const entry = container?.repocanvas;
    if (!entry || !Array.isArray(entry.args)) return false;
    return entry.args.some((a) => isTempLauncherPath(a, options));
  } catch {
    return false;
  }
}
__name(configEntryUsesTempLauncher, "configEntryUsesTempLauncher");
function repairStaleTempMcpConfigs({ permanentOpenScriptPath, repoRoot } = {}, options = {}) {
  const targetScript = permanentOpenScriptPath || resolvePermanentRuntimePaths(options).openScriptPath;
  if (!targetScript || !fs3.existsSync(targetScript)) {
    return { repaired: [] };
  }
  const detected = detectConfiguredMcpIdes(repoRoot, options);
  const repaired = [];
  for (const ide of detected) {
    if (!ide.configured) continue;
    const hasTempTarget = ide.configPaths.some((p) => configEntryUsesTempLauncher(p, options));
    if (!ide.configuredTargetMissing && !hasTempTarget) continue;
    for (const scope of ide.scopes) {
      if (scope === "project" && !repoRoot) continue;
      if (ide.id === "vscode" && scope === "global") continue;
      if (ide.id === "windsurf" && scope === "project") continue;
      try {
        const res = installMcpConfig(
          {
            ide: ide.id,
            scope,
            repoRoot,
            serverScriptPath: targetScript,
            serverArgs: [targetScript, "--mcp"]
          },
          options
        );
        repaired.push({ ide: ide.id, scope, configPath: res.configPath });
      } catch {
      }
    }
  }
  return { repaired };
}
__name(repairStaleTempMcpConfigs, "repairStaleTempMcpConfigs");

// server/mcpServer.mjs
import { spawn as spawn5 } from "node:child_process";
import crypto9 from "node:crypto";
import fs12 from "node:fs";
import os7 from "node:os";
import path13 from "node:path";
import { fileURLToPath as fileURLToPath3, pathToFileURL } from "node:url";

// server/annotationStore.mjs
import crypto4 from "node:crypto";
import fs4 from "node:fs";
import path4 from "node:path";
function resolveAnnotationStorePath(scopeKey, options = {}) {
  return resolveScopedSessionFile(scopeKey, "annotations.json", {
    ...options,
    errorMessage: "A valid workspace path or target origin is required for annotation storage."
  });
}
__name(resolveAnnotationStorePath, "resolveAnnotationStorePath");
function resolveGitHead(repoRoot) {
  if (typeof repoRoot !== "string" || !repoRoot.trim() || /^https?:\/\//i.test(repoRoot.trim())) {
    return void 0;
  }
  try {
    const gitDir = path4.join(path4.resolve(repoRoot), ".git");
    const headPath = path4.join(gitDir, "HEAD");
    if (!fs4.existsSync(headPath)) return void 0;
    const raw = fs4.readFileSync(headPath, "utf8").trim();
    if (!raw) return void 0;
    if (raw.startsWith("ref:")) {
      const refRel = raw.slice(4).trim();
      const refPath = path4.join(gitDir, refRel);
      if (fs4.existsSync(refPath)) {
        return fs4.readFileSync(refPath, "utf8").trim().slice(0, 12) || void 0;
      }
      const packedPath = path4.join(gitDir, "packed-refs");
      if (fs4.existsSync(packedPath)) {
        const lines = fs4.readFileSync(packedPath, "utf8").split(/\r?\n/);
        for (const line of lines) {
          if (!line || line.startsWith("#") || line.startsWith("^")) continue;
          const [sha, name] = line.split(/\s+/);
          if (name === refRel && sha) return sha.slice(0, 12);
        }
      }
      return void 0;
    }
    return raw.slice(0, 12);
  } catch {
    return void 0;
  }
}
__name(resolveGitHead, "resolveGitHead");
function writeStoreFile(filePath, data) {
  writeJsonAtomicWithBackup(filePath, data, { mode: 384 });
}
__name(writeStoreFile, "writeStoreFile");
function readAnnotations(scopeKey, options = {}) {
  const filePath = resolveAnnotationStorePath(scopeKey, options);
  const { data: parsed } = readJsonWithBackup(
    filePath,
    (candidate) => Boolean(candidate && typeof candidate === "object" && Array.isArray(candidate.annotations))
  );
  if (!parsed) {
    return {
      version: 1,
      scopeKey,
      updatedAt: null,
      storePath: filePath,
      annotations: []
    };
  }
  return {
    version: 1,
    scopeKey,
    updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
    storePath: filePath,
    annotations: parsed.annotations
  };
}
__name(readAnnotations, "readAnnotations");
function upsertAnnotation(scopeKey, annotation, options = {}) {
  if (!annotation || typeof annotation !== "object" || typeof annotation.id !== "string") {
    throw new Error("Annotation object with a valid string id is required.");
  }
  const current = readAnnotations(scopeKey, options);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const gitHead = annotation.gitHead ?? resolveGitHead(scopeKey);
  const normalized = {
    ...annotation,
    status: annotation.status === "resolved" ? "resolved" : "open",
    createdAt: annotation.createdAt || now,
    updatedAt: now,
    ...gitHead ? { gitHead } : {}
  };
  const nextList = [...current.annotations];
  const idx = nextList.findIndex((item) => item && item.id === normalized.id);
  if (idx >= 0) {
    nextList[idx] = normalized;
  } else {
    nextList.push(normalized);
  }
  const storePayload = {
    version: 1,
    scopeKey,
    updatedAt: now,
    annotations: nextList
  };
  writeStoreFile(current.storePath, storePayload);
  return {
    annotation: normalized,
    annotations: nextList,
    storePath: current.storePath
  };
}
__name(upsertAnnotation, "upsertAnnotation");
function updateAnnotation(scopeKey, id, patch = {}, options = {}) {
  if (typeof id !== "string" || !id.trim()) {
    throw new Error("Annotation id is required.");
  }
  const current = readAnnotations(scopeKey, options);
  const idx = current.annotations.findIndex((item) => item && item.id === id);
  if (idx === -1) {
    return null;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const existing = current.annotations[idx];
  const updated = {
    ...existing,
    ...typeof patch.comment === "string" ? { comment: patch.comment } : {},
    ...patch.status === "open" || patch.status === "resolved" ? { status: patch.status } : {},
    ...typeof patch.needsReply === "boolean" ? { needsReply: patch.needsReply } : {},
    ...patch.status === "resolved" ? { needsReply: false } : {},
    ...typeof patch.resolvedBy === "string" ? { resolvedBy: patch.resolvedBy } : {},
    ...typeof patch.resolutionNote === "string" ? { resolutionNote: patch.resolutionNote } : {},
    ...patch.anchor && typeof patch.anchor === "object" ? { anchor: patch.anchor } : {},
    ...patch.resolvedCode && typeof patch.resolvedCode === "object" ? { resolvedCode: patch.resolvedCode } : {},
    ...Array.isArray(patch.additionalTargets) ? { additionalTargets: patch.additionalTargets } : {},
    updatedAt: now
  };
  if (Array.isArray(patch.additionalTargets) && patch.additionalTargets.length === 0) {
    delete updated.additionalTargets;
  }
  const nextList = [...current.annotations];
  nextList[idx] = updated;
  writeStoreFile(current.storePath, {
    version: 1,
    scopeKey,
    updatedAt: now,
    annotations: nextList
  });
  return {
    annotation: updated,
    annotations: nextList,
    storePath: current.storePath
  };
}
__name(updateAnnotation, "updateAnnotation");
function appendAnnotationReply(scopeKey, id, { author = "user", authorLabel, text, needsReply, dispatchId, conversationId } = {}, options = {}) {
  if (typeof id !== "string" || !id.trim()) {
    throw new Error("Annotation id is required.");
  }
  const cleanText = typeof text === "string" ? text.trim() : "";
  if (!cleanText) {
    throw new Error("Reply text is required.");
  }
  const current = readAnnotations(scopeKey, options);
  const idx = current.annotations.findIndex((item) => item && item.id === id);
  if (idx === -1) {
    return null;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const existing = current.annotations[idx];
  const normalizedAuthor = author === "llm" ? "llm" : "user";
  const cleanLabel = typeof authorLabel === "string" && authorLabel.trim() ? authorLabel.trim() : void 0;
  const cleanDispatchId = typeof dispatchId === "string" && dispatchId.trim() ? dispatchId.trim() : void 0;
  const cleanConvId = typeof conversationId === "string" && conversationId.trim() ? conversationId.trim() : void 0;
  const message = {
    id: `msg-${Date.now()}-${crypto4.randomBytes(3).toString("hex")}`,
    author: normalizedAuthor,
    ...cleanLabel ? { authorLabel: cleanLabel } : {},
    text: cleanText,
    createdAt: now,
    ...cleanDispatchId ? { dispatchId: cleanDispatchId } : {},
    ...cleanConvId ? { conversationId: cleanConvId } : {}
  };
  const prevThread = Array.isArray(existing.thread) ? existing.thread : [];
  const nextNeedsReply = normalizedAuthor === "llm" ? needsReply !== false : false;
  const nextStatus = normalizedAuthor === "user" && existing.status === "resolved" ? "open" : existing.status;
  const updated = {
    ...existing,
    status: nextStatus,
    needsReply: nextNeedsReply,
    thread: [...prevThread, message],
    updatedAt: now
  };
  const nextList = [...current.annotations];
  nextList[idx] = updated;
  writeStoreFile(current.storePath, {
    version: 1,
    scopeKey,
    updatedAt: now,
    annotations: nextList
  });
  return {
    annotation: updated,
    message,
    annotations: nextList,
    storePath: current.storePath
  };
}
__name(appendAnnotationReply, "appendAnnotationReply");
function resolveAnnotation(scopeKey, id, { resolvedBy = "llm", resolutionNote } = {}, options = {}) {
  return updateAnnotation(
    scopeKey,
    id,
    {
      status: "resolved",
      needsReply: false,
      resolvedBy,
      ...typeof resolutionNote === "string" && resolutionNote.trim() ? { resolutionNote: resolutionNote.trim() } : {}
    },
    options
  );
}
__name(resolveAnnotation, "resolveAnnotation");
function deleteAnnotation(scopeKey, id, options = {}) {
  if (typeof id !== "string" || !id.trim()) {
    throw new Error("Annotation id is required.");
  }
  const current = readAnnotations(scopeKey, options);
  const nextList = current.annotations.filter((item) => item && item.id !== id);
  if (nextList.length === current.annotations.length) {
    return { deleted: false, annotations: current.annotations, storePath: current.storePath };
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  writeStoreFile(current.storePath, {
    version: 1,
    scopeKey,
    updatedAt: now,
    annotations: nextList
  });
  return { deleted: true, annotations: nextList, storePath: current.storePath };
}
__name(deleteAnnotation, "deleteAnnotation");
function parseIsoTimeMs(raw) {
  if (typeof raw !== "string" || !raw.trim()) return 0;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}
__name(parseIsoTimeMs, "parseIsoTimeMs");
function syncAnnotations(scopeKey, { upsert = [], deleteIds = [] } = {}, options = {}) {
  const current = readAnnotations(scopeKey, options);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const gitHead = resolveGitHead(scopeKey);
  const byId = /* @__PURE__ */ new Map();
  for (const item of current.annotations) {
    if (item && typeof item === "object" && typeof item.id === "string" && item.id.trim()) {
      byId.set(item.id, item);
    }
  }
  const incomingUpserts = Array.isArray(upsert) ? upsert.slice(0, 500) : [];
  for (const raw of incomingUpserts) {
    if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id.trim()) {
      continue;
    }
    const existing = byId.get(raw.id);
    const incomingMs = parseIsoTimeMs(raw.updatedAt || raw.createdAt);
    const existingMs = existing ? parseIsoTimeMs(existing.updatedAt || existing.createdAt) : -1;
    if (!existing || incomingMs >= existingMs) {
      const normalized = {
        ...raw,
        status: raw.status === "resolved" ? "resolved" : "open",
        createdAt: raw.createdAt || existing?.createdAt || now,
        updatedAt: raw.updatedAt || now,
        ...raw.gitHead || existing?.gitHead || gitHead ? { gitHead: raw.gitHead || existing?.gitHead || gitHead } : {}
      };
      byId.set(raw.id, normalized);
    }
  }
  const incomingDeletes = Array.isArray(deleteIds) ? deleteIds.slice(0, 500) : [];
  for (const entry of incomingDeletes) {
    const id = typeof entry === "string" ? entry.trim() : entry && typeof entry === "object" && typeof entry.id === "string" ? entry.id.trim() : "";
    if (!id) continue;
    const deletedAtMs = entry && typeof entry === "object" ? parseIsoTimeMs(entry.deletedAt) : 0;
    const existing = byId.get(id);
    if (!existing) continue;
    const existingMs = parseIsoTimeMs(existing.updatedAt || existing.createdAt);
    if (!deletedAtMs || deletedAtMs >= existingMs) {
      byId.delete(id);
    }
  }
  const nextList = Array.from(byId.values());
  writeStoreFile(current.storePath, {
    version: 1,
    scopeKey,
    updatedAt: now,
    annotations: nextList
  });
  return {
    version: 1,
    scopeKey,
    updatedAt: now,
    storePath: current.storePath,
    annotations: nextList
  };
}
__name(syncAnnotations, "syncAnnotations");

// server/folderPicker.mjs
import { execFile } from "node:child_process";
import fs5 from "node:fs";
import os4 from "node:os";
import path5 from "node:path";
var DEFAULT_PICKER_TIMEOUT_MS = 12e4;
function runExecFile(command, args, options = {}) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      {
        timeout: options.timeoutMs ?? DEFAULT_PICKER_TIMEOUT_MS,
        windowsHide: false,
        maxBuffer: 1024 * 1024,
        env: options.env ?? process.env
      },
      (error, stdout, stderr) => {
        resolve({
          error: error ?? null,
          stdout: typeof stdout === "string" ? stdout : String(stdout ?? ""),
          stderr: typeof stderr === "string" ? stderr : String(stderr ?? "")
        });
      }
    );
  });
}
__name(runExecFile, "runExecFile");
function resolveInitialDir(rawDir) {
  if (typeof rawDir !== "string" || !rawDir.trim()) return null;
  try {
    const resolved = path5.resolve(rawDir.trim());
    if (fs5.existsSync(resolved) && fs5.statSync(resolved).isDirectory()) {
      return resolved;
    }
  } catch {
  }
  return null;
}
__name(resolveInitialDir, "resolveInitialDir");
async function pickLocalFolder(options = {}) {
  const platform = options.platform ?? process.platform;
  const timeoutMs = typeof options.timeoutMs === "number" && options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_PICKER_TIMEOUT_MS;
  const initialDir = resolveInitialDir(options.initialDir);
  if (platform === "win32") {
    const script = [
      "Add-Type -AssemblyName System.Windows.Forms",
      "$dialog = New-Object System.Windows.Forms.FolderBrowserDialog",
      "$dialog.Description = 'Select project folder for RepoCanvas'",
      "$dialog.UseDescriptionForTitle = $true",
      "$dialog.ShowNewFolderButton = $false",
      "if ($env:RC_PICKER_INITIAL_DIR -and (Test-Path -LiteralPath $env:RC_PICKER_INITIAL_DIR)) { $dialog.SelectedPath = $env:RC_PICKER_INITIAL_DIR }",
      "$res = $dialog.ShowDialog()",
      "if ($res -eq [System.Windows.Forms.DialogResult]::OK -and $dialog.SelectedPath) { Write-Output $dialog.SelectedPath }"
    ].join("; ");
    const env = {
      ...process.env,
      ...initialDir ? { RC_PICKER_INITIAL_DIR: initialDir } : {}
    };
    const { error, stdout } = await runExecFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-STA", "-Command", script],
      { timeoutMs, env }
    );
    const selected = stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
    if (selected) {
      return { cancelled: false, folderPath: path5.resolve(selected) };
    }
    if (error && error.code === "ENOENT") {
      return {
        cancelled: true,
        folderPath: null,
        unsupported: true,
        error: "PowerShell is unavailable for folder selection."
      };
    }
    if (error && error.killed) {
      return { cancelled: true, folderPath: null, error: "Folder picker timed out." };
    }
    return { cancelled: true, folderPath: null };
  }
  if (platform === "darwin") {
    const osaScript = initialDir ? `POSIX path of (choose folder with prompt "Select project folder for RepoCanvas" default location POSIX file ${JSON.stringify(initialDir)})` : 'POSIX path of (choose folder with prompt "Select project folder for RepoCanvas")';
    const { error, stdout, stderr } = await runExecFile("osascript", ["-e", osaScript], {
      timeoutMs
    });
    const selected = stdout.trim();
    if (!error && selected) {
      return { cancelled: false, folderPath: path5.resolve(selected) };
    }
    if (error && error.code === "ENOENT") {
      return {
        cancelled: true,
        folderPath: null,
        unsupported: true,
        error: "osascript is unavailable for folder selection."
      };
    }
    if (error && /user canceled|-128/i.test(`${error.message} ${stderr}`)) {
      return { cancelled: true, folderPath: null };
    }
    return { cancelled: true, folderPath: null };
  }
  if (platform === "linux") {
    const startDir = initialDir || os4.homedir();
    const zenityArgs = [
      "--file-selection",
      "--directory",
      "--title=Select project folder for RepoCanvas",
      `--filename=${startDir.endsWith("/") ? startDir : `${startDir}/`}`
    ];
    const zenityRes = await runExecFile("zenity", zenityArgs, { timeoutMs });
    const zenitySelected = zenityRes.stdout.trim();
    if (!zenityRes.error && zenitySelected) {
      return { cancelled: false, folderPath: path5.resolve(zenitySelected) };
    }
    if (zenityRes.error && zenityRes.error.code === "ENOENT") {
      const kdialogRes = await runExecFile(
        "kdialog",
        ["--getexistingdirectory", startDir, "--title", "Select project folder for RepoCanvas"],
        { timeoutMs }
      );
      const kdialogSelected = kdialogRes.stdout.trim();
      if (!kdialogRes.error && kdialogSelected) {
        return { cancelled: false, folderPath: path5.resolve(kdialogSelected) };
      }
      if (kdialogRes.error && kdialogRes.error.code === "ENOENT") {
        return {
          cancelled: true,
          folderPath: null,
          unsupported: true,
          error: "No GUI folder picker (zenity or kdialog) is installed."
        };
      }
    }
    return { cancelled: true, folderPath: null };
  }
  return {
    cancelled: true,
    folderPath: null,
    unsupported: true,
    error: `Folder picker is not supported on platform "${platform}".`
  };
}
__name(pickLocalFolder, "pickLocalFolder");

// rc-external-html:repocanvas-launcher-html
import fs6 from "node:fs";
import path6 from "node:path";
import { fileURLToPath } from "node:url";
function loadLauncherAppHtml() {
  try {
    const dir = path6.dirname(fileURLToPath(import.meta.url));
    const candidates = [
      path6.resolve(dir, "../assets/launcher.html"),
      path6.resolve(dir, "launcher.html")
    ];
    for (const candidate of candidates) {
      if (fs6.existsSync(candidate)) {
        return fs6.readFileSync(candidate, "utf8");
      }
    }
  } catch {
  }
  return "";
}
__name(loadLauncherAppHtml, "loadLauncherAppHtml");
var LAUNCHER_APP_HTML = loadLauncherAppHtml();

// server/screenCaptureEngine.mjs
import { spawn } from "node:child_process";
import crypto6 from "node:crypto";
import dns from "node:dns/promises";
import fs8 from "node:fs";
import net from "node:net";
import os5 from "node:os";
import path8 from "node:path";

// server/personaStore.mjs
import crypto5 from "node:crypto";
import fs7 from "node:fs";
import path7 from "node:path";
var PERSONA_IDS = ["guest", "customer", "admin"];
var DEFAULT_SESSION_COOKIE_TTL_MS = 24 * 60 * 60 * 1e3;
var MAX_PERSISTED_COOKIE_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
var MAX_SLOT_IDLE_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
var vaultKeyCache = /* @__PURE__ */ new Map();
var PERSONA_LABELS = {
  guest: "Guest",
  customer: "Customer",
  admin: "Admin"
};
var MAX_STORAGE_KEYS = 32;
var MAX_STORAGE_BYTES = 32 * 1024;
var HEADER_NAME_RE = /^[a-zA-Z0-9-]+$/;
var BLOCKED_CUSTOM_HEADERS = /* @__PURE__ */ new Set([
  "host",
  "connection",
  "keep-alive",
  "transfer-encoding",
  "content-length",
  "accept-encoding",
  "upgrade",
  "te",
  "trailer",
  "proxy-authorization",
  "proxy-authenticate",
  "cookie",
  "cookie2",
  "x-rc-replay-once"
]);
var EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
var JWT_LIKE_RE = /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/;
function resolvePersonaStorePath(targetOriginOrScope, options = {}) {
  return resolveScopedSessionFile(targetOriginOrScope, "personas.json", {
    ...options,
    subDir: "personas",
    errorMessage: "A valid target origin or workspace path is required for persona storage."
  });
}
__name(resolvePersonaStorePath, "resolvePersonaStorePath");
function resolveVaultKeyPath(storeFilePath, options = {}) {
  const platform = options.platform ?? process.platform;
  const pathMod = platform === "win32" ? path7.win32 : path7.posix;
  const personasRootDir = pathMod.dirname(pathMod.dirname(storeFilePath));
  const vaultKeyPath = pathMod.resolve(pathMod.join(personasRootDir, ".vault.key"));
  if (typeof options.repoRoot === "string" && options.repoRoot.trim()) {
    const resolvedRepo = pathMod.resolve(options.repoRoot.trim());
    if (isPathInsideOrEqual2(resolvedRepo, vaultKeyPath, platform)) {
      throw new Error("Security violation: persona vault key must reside outside repoRoot.");
    }
  }
  return vaultKeyPath;
}
__name(resolveVaultKeyPath, "resolveVaultKeyPath");
function getOrCreateVaultKey(storeFilePath, options = {}) {
  const keyPath = resolveVaultKeyPath(storeFilePath, options);
  const cached = vaultKeyCache.get(keyPath);
  if (cached && Buffer.isBuffer(cached) && cached.byteLength === 32) {
    return cached;
  }
  if (fs7.existsSync(keyPath)) {
    try {
      const decoded = Buffer.from(fs7.readFileSync(keyPath, "utf8").trim(), "base64");
      if (decoded.byteLength === 32) {
        vaultKeyCache.set(keyPath, decoded);
        return decoded;
      }
    } catch {
    }
  }
  const keyDir = path7.dirname(keyPath);
  fs7.mkdirSync(keyDir, { recursive: true, mode: 448 });
  if (process.platform !== "win32") {
    try {
      fs7.chmodSync(keyDir, 448);
    } catch {
    }
  }
  const keyBuf = crypto5.randomBytes(32);
  fs7.writeFileSync(keyPath, `${keyBuf.toString("base64")}
`, { encoding: "utf8", mode: 384 });
  if (process.platform !== "win32") {
    try {
      fs7.chmodSync(keyPath, 384);
    } catch {
    }
  }
  vaultKeyCache.set(keyPath, keyBuf);
  return keyBuf;
}
__name(getOrCreateVaultKey, "getOrCreateVaultKey");
function sealSlotSecrets(payloadObj, keyBuf, aadStr) {
  const iv = crypto5.randomBytes(12);
  const cipher = crypto5.createCipheriv("aes-256-gcm", keyBuf, iv);
  cipher.setAAD(Buffer.from(aadStr, "utf8"));
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(payloadObj), "utf8"),
    cipher.final()
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("base64")}`;
}
__name(sealSlotSecrets, "sealSlotSecrets");
function openSlotSecrets(sealedStr, keyBuf, aadStr) {
  if (typeof sealedStr !== "string" || !sealedStr.startsWith("v1:")) return null;
  const parts = sealedStr.split(":");
  if (parts.length !== 4) return null;
  try {
    const iv = Buffer.from(parts[1], "hex");
    const tag = Buffer.from(parts[2], "hex");
    const cipherBuf = Buffer.from(parts[3], "base64");
    if (iv.byteLength !== 12 || tag.byteLength !== 16) return null;
    const decipher = crypto5.createDecipheriv("aes-256-gcm", keyBuf, iv);
    decipher.setAAD(Buffer.from(aadStr, "utf8"));
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(cipherBuf), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(plain);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}
__name(openSlotSecrets, "openSlotSecrets");
function createEmptySlot() {
  return {
    cookies: {},
    storage: {},
    customHeaders: {}
  };
}
__name(createEmptySlot, "createEmptySlot");
function normalizeSlot(raw, { now = Date.now(), secretPayload = null } = {}) {
  if (!raw || typeof raw !== "object") return createEmptySlot();
  if (typeof raw.updatedAt === "string" && raw.updatedAt) {
    const updatedMs = Date.parse(raw.updatedAt);
    if (Number.isFinite(updatedMs) && now - updatedMs > MAX_SLOT_IDLE_TTL_MS) {
      return createEmptySlot();
    }
  }
  const secretSource = secretPayload ?? (typeof raw.sealed === "string" ? null : raw);
  if (!secretSource || typeof secretSource !== "object") {
    return createEmptySlot();
  }
  const cookies = secretSource.cookies && typeof secretSource.cookies === "object" && !Array.isArray(secretSource.cookies) ? { ...secretSource.cookies } : {};
  const storage = secretSource.storage && typeof secretSource.storage === "object" && !Array.isArray(secretSource.storage) ? { ...secretSource.storage } : {};
  const customHeaders = secretSource.customHeaders && typeof secretSource.customHeaders === "object" && !Array.isArray(secretSource.customHeaders) ? { ...secretSource.customHeaders } : {};
  return {
    cookies,
    storage,
    customHeaders,
    ...typeof raw.accountHint === "string" && raw.accountHint.trim() ? { accountHint: raw.accountHint.trim().slice(0, 64) } : {},
    ...typeof raw.updatedAt === "string" && raw.updatedAt ? { updatedAt: raw.updatedAt } : {}
  };
}
__name(normalizeSlot, "normalizeSlot");
function readPersonaStore(targetOriginOrScope, options = {}) {
  const filePath = resolvePersonaStorePath(targetOriginOrScope, options);
  const now = options.now ?? Date.now();
  const empty = {
    version: 2,
    scopeKey: targetOriginOrScope,
    storePath: filePath,
    slots: {
      customer: createEmptySlot(),
      admin: createEmptySlot()
    }
  };
  const { data: parsed } = readJsonWithBackup(
    filePath,
    (candidate) => Boolean(candidate && typeof candidate === "object" && candidate.slots && typeof candidate.slots === "object")
  );
  if (!parsed) {
    return empty;
  }
  try {
    const scopeHash = path7.basename(path7.dirname(filePath));
    const hasSealedSlot = typeof parsed?.slots?.customer?.sealed === "string" || typeof parsed?.slots?.admin?.sealed === "string";
    const keyBuf = hasSealedSlot ? getOrCreateVaultKey(filePath, options) : null;
    const decodeRole = /* @__PURE__ */ __name((role) => {
      const rawSlot = parsed?.slots?.[role];
      if (!rawSlot || typeof rawSlot !== "object") return createEmptySlot();
      const secretPayload = typeof rawSlot.sealed === "string" && keyBuf ? openSlotSecrets(rawSlot.sealed, keyBuf, `${scopeHash}:${role}`) : null;
      return normalizeSlot(rawSlot, { now, secretPayload });
    }, "decodeRole");
    return {
      version: 2,
      scopeKey: targetOriginOrScope,
      storePath: filePath,
      slots: {
        customer: decodeRole("customer"),
        admin: decodeRole("admin")
      }
    };
  } catch {
    return empty;
  }
}
__name(readPersonaStore, "readPersonaStore");
function writePersonaStore(filePath, data, options = {}) {
  const dir = path7.dirname(filePath);
  const keyBuf = getOrCreateVaultKey(filePath, options);
  const scopeHash = path7.basename(dir);
  const encryptedSlots = {};
  for (const role of ["customer", "admin"]) {
    const slot = data.slots?.[role] ?? createEmptySlot();
    const sealed = sealSlotSecrets(
      {
        cookies: slot.cookies ?? {},
        storage: slot.storage ?? {},
        customHeaders: slot.customHeaders ?? {}
      },
      keyBuf,
      `${scopeHash}:${role}`
    );
    encryptedSlots[role] = {
      sealed,
      ...slot.accountHint ? { accountHint: slot.accountHint } : {},
      ...slot.updatedAt ? { updatedAt: slot.updatedAt } : {}
    };
  }
  const now = options.now ?? Date.now();
  writeJsonAtomicWithBackup(
    filePath,
    {
      version: 2,
      scopeKey: data.scopeKey,
      updatedAt: new Date(now).toISOString(),
      slots: encryptedSlots
    },
    { mode: 384 }
  );
}
__name(writePersonaStore, "writePersonaStore");
function normalizePersonaId(raw, { allowGuest = true } = {}) {
  const val = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (val === "customer" || val === "admin") return val;
  if (allowGuest && val === "guest") return "guest";
  return allowGuest ? "guest" : null;
}
__name(normalizePersonaId, "normalizePersonaId");
function sanitizeAccountHint(rawHint) {
  if (typeof rawHint !== "string") return void 0;
  const trimmed = rawHint.replace(/[\r\n\t]+/g, " ").trim();
  if (!trimmed || trimmed.length > 64) return void 0;
  if (JWT_LIKE_RE.test(trimmed) || /^(?:bearer|basic|sk_|pk_|ghp_|sbp_)/i.test(trimmed)) {
    return void 0;
  }
  return trimmed;
}
__name(sanitizeAccountHint, "sanitizeAccountHint");
function tryDecodeJwtPayload(token) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0].startsWith("eyJ")) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - b64.length % 4) % 4);
    const decoded = Buffer.from(padded, "base64").toString("utf8");
    const parsed = JSON.parse(decoded);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}
__name(tryDecodeJwtPayload, "tryDecodeJwtPayload");
function findEmailClaimInObject(obj, depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 3) return void 0;
  for (const key of ["email", "preferred_username", "username", "handle"]) {
    const val = obj[key];
    if (typeof val === "string") {
      const clean = val.trim();
      if (key === "email" && EMAIL_RE.test(clean) && clean.length <= 64) {
        return clean;
      }
      if (key !== "email" && (EMAIL_RE.test(clean) || /^[a-zA-Z0-9._-]{2,32}$/.test(clean))) {
        return clean;
      }
    }
  }
  for (const nestedKey of ["user", "currentSession", "session", "account"]) {
    if (obj[nestedKey] && typeof obj[nestedKey] === "object") {
      const hit = findEmailClaimInObject(obj[nestedKey], depth + 1);
      if (hit) return hit;
    }
  }
  for (const tokenKey of ["access_token", "id_token", "token", "jwt"]) {
    if (typeof obj[tokenKey] === "string") {
      const jwtPayload = tryDecodeJwtPayload(obj[tokenKey]);
      if (jwtPayload) {
        const hit = findEmailClaimInObject(jwtPayload, depth + 1);
        if (hit) return hit;
      }
    }
  }
  return void 0;
}
__name(findEmailClaimInObject, "findEmailClaimInObject");
function extractAccountHintFromAuthState({ cookies = {}, storage = {} } = {}) {
  for (const rawVal of Object.values(storage)) {
    if (typeof rawVal !== "string" || !rawVal) continue;
    const trimmed = rawVal.trim();
    if (EMAIL_RE.test(trimmed) && trimmed.length <= 64) return trimmed;
    if (JWT_LIKE_RE.test(trimmed)) {
      const jwtPayload = tryDecodeJwtPayload(trimmed);
      const hit = findEmailClaimInObject(jwtPayload);
      if (hit) return hit;
    }
    if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed);
        const hit = findEmailClaimInObject(parsed);
        if (hit) return hit;
      } catch {
      }
    }
  }
  for (const entry of Object.values(cookies)) {
    const val = typeof entry?.value === "string" ? entry.value.trim() : "";
    if (!val) continue;
    if (JWT_LIKE_RE.test(val)) {
      const jwtPayload = tryDecodeJwtPayload(val);
      const hit = findEmailClaimInObject(jwtPayload);
      if (hit) return hit;
    }
  }
  return void 0;
}
__name(extractAccountHintFromAuthState, "extractAccountHintFromAuthState");
function parseSetCookieHeader(rawHeader, now = Date.now()) {
  if (typeof rawHeader !== "string" || !rawHeader.trim()) return null;
  const parts = rawHeader.split(";");
  const first = parts.shift() || "";
  const eqIdx = first.indexOf("=");
  if (eqIdx <= 0) return null;
  const name = first.slice(0, eqIdx).trim();
  const value = first.slice(eqIdx + 1).trim();
  if (!name) return null;
  let cookiePath = "/";
  let httpOnly = false;
  let expiresAt = null;
  let maxAgeMs = null;
  for (const attrRaw of parts) {
    const attr = attrRaw.trim();
    if (!attr) continue;
    const attrEq = attr.indexOf("=");
    const attrName = (attrEq >= 0 ? attr.slice(0, attrEq) : attr).trim().toLowerCase();
    const attrVal = attrEq >= 0 ? attr.slice(attrEq + 1).trim() : "";
    if (attrName === "path" && attrVal) {
      cookiePath = attrVal.startsWith("/") ? attrVal : `/${attrVal}`;
    } else if (attrName === "httponly") {
      httpOnly = true;
    } else if (attrName === "max-age") {
      const secs = Number(attrVal);
      if (Number.isFinite(secs)) {
        maxAgeMs = secs <= 0 ? 0 : now + secs * 1e3;
      }
    } else if (attrName === "expires" && attrVal) {
      const parsedTime = Date.parse(attrVal);
      if (Number.isFinite(parsedTime)) {
        expiresAt = parsedTime;
      }
    }
  }
  const resolvedExpires = maxAgeMs !== null ? maxAgeMs : expiresAt;
  const isDelete = resolvedExpires !== null && resolvedExpires <= now || value === "" && maxAgeMs === 0;
  const effectiveExpires = isDelete ? resolvedExpires : resolvedExpires === null ? now + DEFAULT_SESSION_COOKIE_TTL_MS : Math.min(resolvedExpires, now + MAX_PERSISTED_COOKIE_TTL_MS);
  return {
    key: `${name}::${cookiePath}`,
    name,
    value,
    path: cookiePath,
    httpOnly,
    expiresAt: effectiveExpires,
    isDelete
  };
}
__name(parseSetCookieHeader, "parseSetCookieHeader");
function pruneExpiredCookies(cookiesMap, now = Date.now()) {
  const cleaned = {};
  let changed = false;
  for (const [k, rec] of Object.entries(cookiesMap || {})) {
    if (!rec || typeof rec.name !== "string") {
      changed = true;
      continue;
    }
    if (typeof rec.expiresAt === "number" && rec.expiresAt <= now) {
      changed = true;
      continue;
    }
    cleaned[k] = rec;
  }
  return { cleaned, changed };
}
__name(pruneExpiredCookies, "pruneExpiredCookies");
function mergeSetCookiesIntoMap(existingMap, setCookieHeaders, now = Date.now()) {
  const list = Array.isArray(setCookieHeaders) ? setCookieHeaders : typeof setCookieHeaders === "string" ? [setCookieHeaders] : [];
  const { cleaned } = pruneExpiredCookies(existingMap, now);
  const next = { ...cleaned };
  let mutated = false;
  let sawNonEmptyValue = false;
  for (const raw of list) {
    const parsed = parseSetCookieHeader(String(raw), now);
    if (!parsed) continue;
    if (parsed.isDelete) {
      if (next[parsed.key]) {
        delete next[parsed.key];
        mutated = true;
      }
      continue;
    }
    next[parsed.key] = {
      name: parsed.name,
      value: parsed.value,
      path: parsed.path,
      httpOnly: parsed.httpOnly,
      ...parsed.expiresAt !== null ? { expiresAt: parsed.expiresAt } : {}
    };
    if (parsed.value !== "") {
      sawNonEmptyValue = true;
    }
    mutated = true;
  }
  return { cookies: next, mutated, sawNonEmptyValue };
}
__name(mergeSetCookiesIntoMap, "mergeSetCookiesIntoMap");
function matchesCookiePath(reqPathname, cookiePath) {
  const reqPath = typeof reqPathname === "string" && reqPathname.startsWith("/") ? reqPathname : "/";
  const cPath = typeof cookiePath === "string" && cookiePath.startsWith("/") ? cookiePath : "/";
  if (cPath === "/") return true;
  if (reqPath === cPath) return true;
  const prefix = cPath.endsWith("/") ? cPath : `${cPath}/`;
  return reqPath.startsWith(prefix);
}
__name(matchesCookiePath, "matchesCookiePath");
function buildCookieHeaderFromMap(cookiesMap, reqPathname = "/", now = Date.now()) {
  const { cleaned } = pruneExpiredCookies(cookiesMap, now);
  const matching = Object.values(cleaned).filter((rec) => matchesCookiePath(reqPathname, rec.path)).sort((a, b) => b.path.length - a.path.length || a.name.localeCompare(b.name));
  return matching.map((rec) => `${rec.name}=${rec.value}`).join("; ");
}
__name(buildCookieHeaderFromMap, "buildCookieHeaderFromMap");
function mergeSetCookiesIntoPersona(targetOrigin, personaId, setCookieHeaders, options = {}) {
  const role = normalizePersonaId(personaId, { allowGuest: false });
  if (!role) return { updated: false };
  const now = options.now ?? Date.now();
  const store = readPersonaStore(targetOrigin, { ...options, now });
  const slot = store.slots[role];
  const merged = mergeSetCookiesIntoMap(slot.cookies, setCookieHeaders, now);
  if (!merged.mutated) {
    return { updated: false, statuses: getPersonaStatuses(targetOrigin, { ...options, now }) };
  }
  slot.cookies = merged.cookies;
  if (!slot.accountHint) {
    const autoHint = extractAccountHintFromAuthState({ cookies: slot.cookies, storage: slot.storage });
    if (autoHint) slot.accountHint = autoHint;
  }
  slot.updatedAt = new Date(now).toISOString();
  writePersonaStore(store.storePath, store, { ...options, now });
  return {
    updated: true,
    statuses: getPersonaStatuses(targetOrigin, { ...options, now })
  };
}
__name(mergeSetCookiesIntoPersona, "mergeSetCookiesIntoPersona");
function buildCookieHeaderForPersona(targetOrigin, personaId, reqPathname = "/", options = {}) {
  const role = normalizePersonaId(personaId, { allowGuest: false });
  if (!role) return "";
  const store = readPersonaStore(targetOrigin, options);
  const slot = store.slots[role];
  return buildCookieHeaderFromMap(slot.cookies, reqPathname, options.now ?? Date.now());
}
__name(buildCookieHeaderForPersona, "buildCookieHeaderForPersona");
function getNonHttpOnlyCookiesForPersona(targetOrigin, personaId, options = {}) {
  const role = normalizePersonaId(personaId, { allowGuest: false });
  if (!role) return [];
  const store = readPersonaStore(targetOrigin, options);
  const { cleaned } = pruneExpiredCookies(store.slots[role].cookies, options.now ?? Date.now());
  const reqPath = typeof options.pathname === "string" && options.pathname.startsWith("/") ? options.pathname : "/";
  return Object.values(cleaned).filter((rec) => !rec.httpOnly && matchesCookiePath(reqPath, rec.path)).map((rec) => ({
    name: rec.name,
    value: rec.value,
    path: rec.path || "/"
  }));
}
__name(getNonHttpOnlyCookiesForPersona, "getNonHttpOnlyCookiesForPersona");
function sanitizeStorageSnapshot(rawStorage) {
  if (!rawStorage || typeof rawStorage !== "object" || Array.isArray(rawStorage)) {
    return {};
  }
  const out = {};
  let totalBytes = 0;
  let count = 0;
  for (const [k, v] of Object.entries(rawStorage)) {
    if (count >= MAX_STORAGE_KEYS) break;
    if (typeof k !== "string" || !k.trim() || typeof v !== "string") continue;
    const entryBytes = Buffer.byteLength(k, "utf8") + Buffer.byteLength(v, "utf8");
    if (totalBytes + entryBytes > MAX_STORAGE_BYTES) continue;
    out[k] = v;
    totalBytes += entryBytes;
    count += 1;
  }
  return out;
}
__name(sanitizeStorageSnapshot, "sanitizeStorageSnapshot");
function getClientStorageForPersona(targetOrigin, personaId, options = {}) {
  const role = normalizePersonaId(personaId, { allowGuest: false });
  if (!role) return {};
  const store = readPersonaStore(targetOrigin, options);
  return { ...store.slots[role].storage };
}
__name(getClientStorageForPersona, "getClientStorageForPersona");
function savePersonaStorageSnapshot(targetOrigin, personaId, storageMap, options = {}) {
  const role = normalizePersonaId(personaId, { allowGuest: false });
  if (!role) return { updated: false };
  const now = options.now ?? Date.now();
  const store = readPersonaStore(targetOrigin, { ...options, now });
  const slot = store.slots[role];
  slot.storage = sanitizeStorageSnapshot(storageMap);
  if (!slot.accountHint) {
    const autoHint = extractAccountHintFromAuthState({ cookies: slot.cookies, storage: slot.storage });
    if (autoHint) slot.accountHint = autoHint;
  }
  slot.updatedAt = new Date(now).toISOString();
  writePersonaStore(store.storePath, store, { ...options, now });
  return {
    updated: true,
    statuses: getPersonaStatuses(targetOrigin, { ...options, now })
  };
}
__name(savePersonaStorageSnapshot, "savePersonaStorageSnapshot");
function sanitizeCustomHeaders(rawHeaders) {
  if (!rawHeaders || typeof rawHeaders !== "object" || Array.isArray(rawHeaders)) {
    return {};
  }
  const out = {};
  for (const [rawName, rawVal] of Object.entries(rawHeaders)) {
    const name = String(rawName || "").trim();
    if (!name || !HEADER_NAME_RE.test(name)) continue;
    const lower = name.toLowerCase();
    if (BLOCKED_CUSTOM_HEADERS.has(lower)) continue;
    if (typeof rawVal !== "string") continue;
    const cleanVal = rawVal.replace(/[\r\n]+/g, " ").trim();
    if (!cleanVal) continue;
    out[name] = cleanVal;
  }
  return out;
}
__name(sanitizeCustomHeaders, "sanitizeCustomHeaders");
function getCustomHeadersForPersona(targetOrigin, personaId, options = {}) {
  const role = normalizePersonaId(personaId, { allowGuest: false });
  if (!role) return {};
  const store = readPersonaStore(targetOrigin, options);
  return { ...store.slots[role].customHeaders };
}
__name(getCustomHeadersForPersona, "getCustomHeadersForPersona");
function getPersonaCdpSeedState(targetOrigin, personaId, options = {}) {
  const role = normalizePersonaId(personaId, { allowGuest: false });
  if (!role) return { cookies: [], storage: {}, customHeaders: {} };
  const store = readPersonaStore(targetOrigin, options);
  const slot = store.slots[role];
  const { cleaned } = pruneExpiredCookies(slot.cookies, options.now ?? Date.now());
  return {
    cookies: Object.values(cleaned).map((rec) => ({
      name: rec.name,
      value: rec.value,
      path: rec.path || "/",
      httpOnly: Boolean(rec.httpOnly),
      ...typeof rec.expiresAt === "number" ? { expires: Math.floor(rec.expiresAt / 1e3) } : {}
    })),
    storage: { ...slot.storage },
    customHeaders: { ...slot.customHeaders }
  };
}
__name(getPersonaCdpSeedState, "getPersonaCdpSeedState");
function setPersonaCustomHeaders(targetOrigin, personaId, headersMap, accountHint = void 0, options = {}) {
  const role = normalizePersonaId(personaId, { allowGuest: false });
  if (!role) {
    throw new Error("Custom headers can only be attached to Customer or Admin personas.");
  }
  const now = options.now ?? Date.now();
  const store = readPersonaStore(targetOrigin, { ...options, now });
  const slot = store.slots[role];
  slot.customHeaders = sanitizeCustomHeaders(headersMap);
  if (accountHint !== void 0) {
    const cleanHint = sanitizeAccountHint(accountHint);
    if (cleanHint) slot.accountHint = cleanHint;
    else delete slot.accountHint;
  }
  slot.updatedAt = new Date(now).toISOString();
  writePersonaStore(store.storePath, store, { ...options, now });
  return {
    updated: true,
    statuses: getPersonaStatuses(targetOrigin, { ...options, now })
  };
}
__name(setPersonaCustomHeaders, "setPersonaCustomHeaders");
function importCdpCookiesAndStorage(targetOrigin, personaId, { cookies = [], localStorageEntries = {} } = {}, options = {}) {
  const role = normalizePersonaId(personaId, { allowGuest: false });
  if (!role) return { updated: false };
  const now = options.now ?? Date.now();
  const store = readPersonaStore(targetOrigin, { ...options, now });
  const slot = store.slots[role];
  const { cleaned } = pruneExpiredCookies(slot.cookies, now);
  const nextCookies = { ...cleaned };
  if (Array.isArray(cookies)) {
    for (const c of cookies) {
      if (!c || typeof c.name !== "string" || !c.name.trim()) continue;
      const cookiePath = typeof c.path === "string" && c.path.startsWith("/") ? c.path : "/";
      const rawExpiresAt = typeof c.expires === "number" && c.expires > 0 ? Math.round(c.expires * 1e3) : null;
      if (rawExpiresAt !== null && rawExpiresAt <= now) continue;
      const expiresAt = rawExpiresAt === null ? now + DEFAULT_SESSION_COOKIE_TTL_MS : Math.min(rawExpiresAt, now + MAX_PERSISTED_COOKIE_TTL_MS);
      const key = `${c.name.trim()}::${cookiePath}`;
      nextCookies[key] = {
        name: c.name.trim(),
        value: typeof c.value === "string" ? c.value : "",
        path: cookiePath,
        httpOnly: Boolean(c.httpOnly),
        expiresAt
      };
    }
  }
  slot.cookies = nextCookies;
  if (localStorageEntries && typeof localStorageEntries === "object") {
    const cleanStorage = sanitizeStorageSnapshot({
      ...slot.storage,
      ...localStorageEntries
    });
    slot.storage = cleanStorage;
  }
  const autoHint = extractAccountHintFromAuthState({ cookies: slot.cookies, storage: slot.storage });
  if (autoHint) {
    slot.accountHint = autoHint;
  }
  slot.updatedAt = new Date(now).toISOString();
  writePersonaStore(store.storePath, store, { ...options, now });
  return {
    updated: true,
    statuses: getPersonaStatuses(targetOrigin, { ...options, now })
  };
}
__name(importCdpCookiesAndStorage, "importCdpCookiesAndStorage");
function promoteGuestCaptureToPersona(targetOrigin, personaId, { cookiesMap = {}, storageMap = {} } = {}, options = {}) {
  const role = normalizePersonaId(personaId, { allowGuest: false });
  if (!role) {
    throw new Error("Target persona must be customer or admin.");
  }
  const now = options.now ?? Date.now();
  const store = readPersonaStore(targetOrigin, { ...options, now });
  const slot = store.slots[role];
  const { cleaned: existingCleaned } = pruneExpiredCookies(slot.cookies, now);
  const { cleaned: guestCleaned } = pruneExpiredCookies(cookiesMap, now);
  const mergedCookies = {};
  for (const [ck, rec] of Object.entries({ ...existingCleaned, ...guestCleaned })) {
    const clampedExpiry = typeof rec.expiresAt === "number" ? Math.min(rec.expiresAt, now + MAX_PERSISTED_COOKIE_TTL_MS) : now + DEFAULT_SESSION_COOKIE_TTL_MS;
    mergedCookies[ck] = {
      ...rec,
      expiresAt: clampedExpiry
    };
  }
  slot.cookies = mergedCookies;
  slot.storage = sanitizeStorageSnapshot({
    ...slot.storage,
    ...storageMap
  });
  const autoHint = extractAccountHintFromAuthState({ cookies: slot.cookies, storage: slot.storage });
  if (autoHint) {
    slot.accountHint = autoHint;
  }
  slot.updatedAt = new Date(now).toISOString();
  writePersonaStore(store.storePath, store, { ...options, now });
  return {
    updated: true,
    statuses: getPersonaStatuses(targetOrigin, { ...options, now })
  };
}
__name(promoteGuestCaptureToPersona, "promoteGuestCaptureToPersona");
function clearPersonaSession(targetOrigin, personaId, options = {}) {
  const role = normalizePersonaId(personaId, { allowGuest: false });
  if (!role) {
    return { cleared: false, statuses: getPersonaStatuses(targetOrigin, options) };
  }
  const now = options.now ?? Date.now();
  const store = readPersonaStore(targetOrigin, { ...options, now });
  store.slots[role] = createEmptySlot();
  writePersonaStore(store.storePath, store, { ...options, now });
  return {
    cleared: true,
    statuses: getPersonaStatuses(targetOrigin, { ...options, now })
  };
}
__name(clearPersonaSession, "clearPersonaSession");
function getPersonaStatuses(targetOrigin, options = {}) {
  if (typeof targetOrigin !== "string" || !targetOrigin.trim()) {
    return PERSONA_IDS.map((id) => ({
      id,
      label: PERSONA_LABELS[id],
      hasSession: false,
      cookieCount: 0,
      storageKeyCount: 0,
      hasCustomHeaders: false
    }));
  }
  const now = options.now ?? Date.now();
  const store = readPersonaStore(targetOrigin, options);
  const statuses = [
    {
      id: "guest",
      label: PERSONA_LABELS.guest,
      hasSession: false,
      cookieCount: 0,
      storageKeyCount: 0,
      hasCustomHeaders: false
    }
  ];
  for (const role of ["customer", "admin"]) {
    const slot = store.slots[role];
    const { cleaned } = pruneExpiredCookies(slot.cookies, now);
    const cookieCount = Object.keys(cleaned).length;
    const storageKeyCount = Object.keys(slot.storage || {}).length;
    const customHeaderNames = Object.keys(slot.customHeaders || {});
    const hasCustomHeaders = customHeaderNames.length > 0;
    const hasSession = cookieCount > 0 || storageKeyCount > 0 || hasCustomHeaders;
    statuses.push({
      id: role,
      label: PERSONA_LABELS[role],
      hasSession,
      cookieCount,
      storageKeyCount,
      hasCustomHeaders,
      ...customHeaderNames.length > 0 ? { customHeaderNames } : {},
      ...slot.accountHint ? { accountHint: slot.accountHint } : {},
      ...slot.updatedAt ? { updatedAt: slot.updatedAt } : {}
    });
  }
  return statuses;
}
__name(getPersonaStatuses, "getPersonaStatuses");

// server/screenCaptureEngine.mjs
var DEFAULT_CANDIDATE_PORTS = [3e3, 5173, 4321, 8e3, 8080];
var SENSITIVE_QUERY_PARAM_RE = /^(?:token|access_token|refresh_token|id_token|auth|code|key|api_key|apikey|secret|password|passwd|session|session_id|sid|sig|signature|jwt|bearer|nonce|state|oobcode|magic_link)$/i;
var AUTH_ROUTE_SEGMENT_RE = /(?:^|\/)(?:login|log-in|signin|sign-in|signup|sign-up|auth|authenticate|sso|oauth)(?:\/|$)/i;
var EXTERNAL_AUTH_HOST_RE = /(?:accounts\.google\.com|github\.com\/login|auth0\.com|clerk\.|okta\.com|cognito|supabase\.co\/auth|microsoftonline\.com)/i;
function isPathInsideOrEqual3(parentPath, candidatePath, platform = process.platform) {
  const normParent = platform === "win32" ? path8.win32.resolve(parentPath).toLowerCase() : path8.posix.resolve(parentPath);
  const normCandidate = platform === "win32" ? path8.win32.resolve(candidatePath).toLowerCase() : path8.posix.resolve(candidatePath);
  const sep = platform === "win32" ? "\\" : "/";
  return normCandidate === normParent || normCandidate.startsWith(`${normParent}${sep}`);
}
__name(isPathInsideOrEqual3, "isPathInsideOrEqual");
function resolveIsolatedRepoSubdir(repoRoot, bucketName, errorLabel, options = {}) {
  if (typeof repoRoot !== "string" || !repoRoot.trim()) {
    throw new Error(`A valid repository root path is required to resolve ${errorLabel}.`);
  }
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? os5.homedir();
  const pathMod = platform === "win32" ? path8.win32 : path8.posix;
  const resolvedRepoRoot = pathMod.resolve(repoRoot.trim());
  const hashInput = platform === "win32" || platform === "darwin" ? resolvedRepoRoot.toLowerCase() : resolvedRepoRoot;
  const repoHash = crypto6.createHash("sha256").update(hashInput).digest("hex");
  let baseDir;
  if (platform === "win32") {
    const localAppData = typeof env.LOCALAPPDATA === "string" && env.LOCALAPPDATA.trim() || pathMod.join(homeDir, "AppData", "Local");
    baseDir = pathMod.join(localAppData, "RepoCanvas", bucketName, repoHash);
  } else if (platform === "darwin") {
    baseDir = pathMod.join(
      homeDir,
      "Library",
      "Application Support",
      "RepoCanvas",
      bucketName,
      repoHash
    );
  } else {
    const xdgState = typeof env.XDG_STATE_HOME === "string" && env.XDG_STATE_HOME.trim() || pathMod.join(homeDir, ".local", "state");
    baseDir = pathMod.join(xdgState, "repocanvas", bucketName, repoHash);
  }
  const resolvedDir = pathMod.resolve(baseDir);
  if (isPathInsideOrEqual3(resolvedRepoRoot, resolvedDir, platform)) {
    throw new Error(`Security violation: ${errorLabel} must never reside inside repoRoot.`);
  }
  if (options.ensureCreated && platform === process.platform) {
    fs8.mkdirSync(resolvedDir, { recursive: true, mode: 448 });
    if (platform !== "win32") {
      try {
        fs8.chmodSync(resolvedDir, 448);
      } catch {
      }
    }
  }
  return resolvedDir;
}
__name(resolveIsolatedRepoSubdir, "resolveIsolatedRepoSubdir");
function resolveIsolatedAuthProfileDir(repoRoot, options = {}) {
  return resolveIsolatedRepoSubdir(
    repoRoot,
    "auth-profiles",
    "browser auth profile directory",
    options
  );
}
__name(resolveIsolatedAuthProfileDir, "resolveIsolatedAuthProfileDir");
function resolveIsolatedPersonaRendersDir(repoRoot, options = {}) {
  return resolveIsolatedRepoSubdir(
    repoRoot,
    "persona-renders",
    "authenticated persona renders directory",
    options
  );
}
__name(resolveIsolatedPersonaRendersDir, "resolveIsolatedPersonaRendersDir");
function findFirstFile(candidates) {
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      if (fs8.existsSync(candidate) && fs8.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
    }
  }
  return null;
}
__name(findFirstFile, "findFirstFile");
function findBinaryOnPath(names, env = process.env) {
  const rawPath = env.PATH ?? "";
  if (!rawPath) return null;
  const dirs = rawPath.split(path8.delimiter).map((d) => d.trim().replace(/^"+|"+$/g, "")).filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const full = path8.join(dir, name);
      try {
        if (fs8.existsSync(full) && fs8.statSync(full).isFile()) {
          return full;
        }
      } catch {
      }
    }
  }
  return null;
}
__name(findBinaryOnPath, "findBinaryOnPath");
function discoverSystemChromiumBinary(options = {}) {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? os5.homedir();
  const explicitBin = (env.REPOCANVAS_BROWSER_BIN || env.CHROME_BIN || "").trim();
  if (explicitBin) {
    const found = findFirstFile([explicitBin]);
    if (found) {
      return { id: "chrome", label: "System Browser", binPath: found };
    }
  }
  if (platform === "win32") {
    const pf = env.ProgramFiles || "C:\\Program Files";
    const pf86 = env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const localAppData = env.LOCALAPPDATA || path8.join(homeDir, "AppData", "Local");
    const chrome = findFirstFile([
      path8.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
      path8.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
      path8.join(localAppData, "Google", "Chrome", "Application", "chrome.exe")
    ]);
    if (chrome) return { id: "chrome", label: "Google Chrome", binPath: chrome };
    const edge = findFirstFile([
      path8.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
      path8.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
      path8.join(localAppData, "Microsoft", "Edge", "Application", "msedge.exe")
    ]);
    if (edge) return { id: "edge", label: "Microsoft Edge", binPath: edge };
    const brave = findFirstFile([
      path8.join(pf, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
      path8.join(pf86, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
      path8.join(localAppData, "BraveSoftware", "Brave-Browser", "Application", "brave.exe")
    ]);
    if (brave) return { id: "brave", label: "Brave", binPath: brave };
    return null;
  }
  if (platform === "darwin") {
    const candidates = [
      ["chrome", "Google Chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"],
      [
        "chrome",
        "Google Chrome",
        path8.join(homeDir, "Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
      ],
      ["edge", "Microsoft Edge", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"],
      [
        "edge",
        "Microsoft Edge",
        path8.join(homeDir, "Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge")
      ],
      ["brave", "Brave", "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"],
      [
        "brave",
        "Brave",
        path8.join(homeDir, "Applications/Brave Browser.app/Contents/MacOS/Brave Browser")
      ],
      ["chromium", "Chromium", "/Applications/Chromium.app/Contents/MacOS/Chromium"]
    ];
    for (const [id, label, candidate] of candidates) {
      if (findFirstFile([candidate])) {
        return { id, label, binPath: candidate };
      }
    }
    return null;
  }
  for (const [id, label, names] of [
    ["chrome", "Google Chrome", ["google-chrome", "google-chrome-stable"]],
    ["edge", "Microsoft Edge", ["microsoft-edge", "microsoft-edge-stable"]],
    ["brave", "Brave", ["brave-browser", "brave"]],
    ["chromium", "Chromium", ["chromium", "chromium-browser"]]
  ]) {
    const hit = findBinaryOnPath(names, env);
    if (hit) return { id, label, binPath: hit };
  }
  return null;
}
__name(discoverSystemChromiumBinary, "discoverSystemChromiumBinary");
function parseDevPortFromPackageJson(repoRoot) {
  const pkgCandidates = [
    path8.join(repoRoot, "package.json"),
    path8.join(repoRoot, "apps", "web", "package.json"),
    path8.join(repoRoot, "web", "package.json"),
    path8.join(repoRoot, "frontend", "package.json")
  ];
  for (const pkgPath of pkgCandidates) {
    try {
      if (!fs8.existsSync(pkgPath)) continue;
      const pkg = JSON.parse(fs8.readFileSync(pkgPath, "utf8"));
      const scripts = pkg?.scripts ?? {};
      for (const scriptVal of [scripts.dev, scripts.start, scripts.preview]) {
        if (typeof scriptVal !== "string") continue;
        const portFlag = scriptVal.match(/(?:--port|-p)(?:=|\s+)(\d{2,5})\b/) || scriptVal.match(/\bPORT=(\d{2,5})\b/) || scriptVal.match(/localhost:(\d{2,5})\b/);
        if (portFlag) {
          const parsed = Number(portFlag[1]);
          if (Number.isInteger(parsed) && parsed >= 80 && parsed <= 65535) {
            return parsed;
          }
        }
      }
    } catch {
    }
  }
  return null;
}
__name(parseDevPortFromPackageJson, "parseDevPortFromPackageJson");
function isRepoCanvasItself(repoRoot) {
  try {
    const pkg = JSON.parse(fs8.readFileSync(path8.join(repoRoot, "package.json"), "utf8"));
    return pkg?.name === "repocanvas";
  } catch {
    return false;
  }
}
__name(isRepoCanvasItself, "isRepoCanvasItself");
async function discoverActiveDevServerUrl(repoRoot, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const excludePorts = new Set(options.excludePorts ?? []);
  const allowSelfBridge = repoRoot ? isRepoCanvasItself(repoRoot) : false;
  const pkgPort = repoRoot ? parseDevPortFromPackageJson(repoRoot) : null;
  const candidatePorts = [];
  for (const p of [pkgPort, ...options.ports ?? DEFAULT_CANDIDATE_PORTS]) {
    if (typeof p === "number" && p > 0 && !excludePorts.has(p) && !candidatePorts.includes(p)) {
      candidatePorts.push(p);
    }
  }
  for (const port of candidatePorts) {
    for (const host of ["localhost", "127.0.0.1"]) {
      const baseUrl = `http://${host}:${port}`;
      try {
        if (!allowSelfBridge) {
          try {
            const bridgeProbe = await fetchImpl(`${baseUrl}/api/live/status`, {
              signal: AbortSignal.timeout(350)
            });
            if (bridgeProbe.ok) {
              const data = await bridgeProbe.json();
              if (data && data.available === true && typeof data.bridgeVersion === "string") {
                continue;
              }
            }
          } catch {
          }
        }
        const res = await fetchImpl(`${baseUrl}/`, {
          method: "GET",
          redirect: "manual",
          signal: AbortSignal.timeout(700),
          headers: { Accept: "text/html,*/*;q=0.8" }
        });
        await res.body?.cancel?.().catch(() => {
        });
        if (res.status >= 200 && res.status < 500) {
          return baseUrl;
        }
      } catch {
      }
    }
  }
  return null;
}
__name(discoverActiveDevServerUrl, "discoverActiveDevServerUrl");
function allocateFreeLoopbackPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close((err) => {
        if (err || !port) reject(err || new Error("Could not allocate free localhost port."));
        else resolve(port);
      });
    });
  });
}
__name(allocateFreeLoopbackPort, "allocateFreeLoopbackPort");
function findRunnableAppDirAndScript(repoRoot) {
  const candidateDirs = [
    repoRoot,
    path8.join(repoRoot, "apps", "web"),
    path8.join(repoRoot, "web"),
    path8.join(repoRoot, "frontend")
  ];
  const rootHasModules = fs8.existsSync(path8.join(repoRoot, "node_modules"));
  for (const appDir of candidateDirs) {
    try {
      const pkgPath = path8.join(appDir, "package.json");
      if (!fs8.existsSync(pkgPath)) continue;
      if (!rootHasModules && !fs8.existsSync(path8.join(appDir, "node_modules"))) continue;
      const pkg = JSON.parse(fs8.readFileSync(pkgPath, "utf8"));
      if (pkg?.name === "repocanvas") continue;
      const scripts = pkg?.scripts ?? {};
      for (const scriptName of ["dev", "preview"]) {
        const cmdText = scripts[scriptName];
        if (typeof cmdText === "string" && cmdText.trim()) {
          return { appDir, scriptName, cmdText: cmdText.trim() };
        }
      }
    } catch {
    }
  }
  return null;
}
__name(findRunnableAppDirAndScript, "findRunnableAppDirAndScript");
async function spawnTemporaryLocalDevServer(repoRoot, options = {}) {
  const resolvedRoot = path8.resolve(repoRoot);
  const target = findRunnableAppDirAndScript(resolvedRoot);
  if (!target) return null;
  const port = options.portOverride ?? await allocateFreeLoopbackPort();
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return null;
  const isNext = /\bnext\b/i.test(target.cmdText);
  const portArgs = isNext ? ["-p", String(port)] : ["--port", String(port)];
  const spawnImpl = options.spawnImpl ?? spawn;
  const fetchImpl = options.fetchImpl ?? fetch;
  const platform = options.platform ?? process.platform;
  const bootTimeoutMs = options.bootTimeoutMs ?? 9500;
  const childEnv = {
    ...options.env ?? process.env,
    PORT: String(port),
    HOST: "127.0.0.1",
    BROWSER: "none",
    CI: "1"
  };
  const child = platform === "win32" ? spawnImpl(
    "cmd.exe",
    ["/d", "/s", "/c", `npm.cmd run ${target.scriptName} -- ${portArgs.join(" ")}`],
    {
      cwd: target.appDir,
      env: childEnv,
      stdio: "ignore",
      windowsHide: true
    }
  ) : spawnImpl("npm", ["run", target.scriptName, "--", ...portArgs], {
    cwd: target.appDir,
    env: childEnv,
    detached: true,
    stdio: "ignore"
  });
  const stop = /* @__PURE__ */ __name(async () => {
    try {
      if (child?.pid) {
        if (platform === "win32") {
          const killer = spawnImpl("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
            stdio: "ignore",
            windowsHide: true
          });
          await new Promise((res) => {
            killer.once?.("exit", res);
            killer.once?.("error", res);
            setTimeout(res, 600).unref?.();
          });
        } else {
          try {
            process.kill(-child.pid, "SIGTERM");
          } catch {
            child.kill?.("SIGTERM");
          }
        }
      } else {
        child?.kill?.();
      }
    } catch {
    }
  }, "stop");
  const deadline = Date.now() + bootTimeoutMs;
  while (Date.now() < deadline) {
    for (const host of ["127.0.0.1", "localhost"]) {
      const candidateUrl = `http://${host}:${port}`;
      try {
        const res = await fetchImpl(`${candidateUrl}/`, {
          method: "GET",
          redirect: "manual",
          signal: AbortSignal.timeout(500),
          headers: { Accept: "text/html,*/*;q=0.8" }
        });
        await res.body?.cancel?.().catch(() => {
        });
        if (res.status >= 200 && res.status < 500) {
          return { baseUrl: candidateUrl, port, stop };
        }
      } catch {
      }
    }
    await sleep(220);
  }
  await stop();
  return null;
}
__name(spawnTemporaryLocalDevServer, "spawnTemporaryLocalDevServer");
function redactUrlQueryTokens(rawHref, baseOrigin) {
  if (typeof rawHref !== "string") return void 0;
  const trimmed = rawHref.trim();
  if (!trimmed || /^(?:javascript|data|vbscript|mailto|tel):/i.test(trimmed)) {
    return void 0;
  }
  try {
    const parsed = baseOrigin ? new URL(trimmed, baseOrigin) : new URL(trimmed, "http://localhost");
    parsed.username = "";
    parsed.password = "";
    if (parsed.hash && /(?:token|code|secret|key|session)=/i.test(parsed.hash)) {
      parsed.hash = "";
    }
    for (const [key, val] of Array.from(parsed.searchParams.entries())) {
      if (SENSITIVE_QUERY_PARAM_RE.test(key) || val.length >= 20 || /^(?:sk_|pk_|ghp_|eyJ)/i.test(val)) {
        parsed.searchParams.set(key, "[redacted]");
      }
    }
    if (baseOrigin) {
      const originUrl = new URL(baseOrigin);
      if (parsed.origin === originUrl.origin) {
        return `${parsed.pathname}${parsed.search}${parsed.hash}`;
      }
    }
    if (!/^[a-z]+:\/\//i.test(trimmed)) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
    return parsed.toString();
  } catch {
    return trimmed.split("?")[0];
  }
}
__name(redactUrlQueryTokens, "redactUrlQueryTokens");
function matchDynamicRoutePattern(routePattern, concretePath) {
  const cleanPattern = String(routePattern || "").split("?")[0].replace(/\/+$/, "") || "/";
  const cleanConcrete = String(concretePath || "").split("?")[0].replace(/\/+$/, "") || "/";
  if (cleanPattern === cleanConcrete) return false;
  if (!/\[[^\]]+\]|:[a-zA-Z0-9_]+/.test(cleanPattern)) return false;
  const patternSegs = cleanPattern.split("/").filter(Boolean);
  const concreteSegs = cleanConcrete.split("/").filter(Boolean);
  for (let i = 0; i < patternSegs.length; i += 1) {
    const seg = patternSegs[i];
    if (/^\[\[\.\.\.[^\]]+\]\]$/.test(seg)) {
      return true;
    }
    if (/^\[\.\.\.[^\]]+\]$/.test(seg)) {
      return concreteSegs.length >= i + 1;
    }
    if (i >= concreteSegs.length) return false;
    if (/^\[[^\]]+\]$/.test(seg) || /^:[a-zA-Z0-9_]+$/.test(seg)) {
      if (!concreteSegs[i]) return false;
      continue;
    }
    if (seg.toLowerCase() !== concreteSegs[i].toLowerCase()) {
      return false;
    }
  }
  return patternSegs.length === concreteSegs.length;
}
__name(matchDynamicRoutePattern, "matchDynamicRoutePattern");
function detectAuthRedirect(requestedRoute, finalUrl, baseOrigin) {
  const reqClean = String(requestedRoute || "/").split("?")[0] || "/";
  if (AUTH_ROUTE_SEGMENT_RE.test(reqClean)) {
    return void 0;
  }
  try {
    const parsedFinal = new URL(finalUrl, baseOrigin);
    const parsedBase = new URL(baseOrigin);
    if (parsedFinal.origin !== parsedBase.origin) {
      if (EXTERNAL_AUTH_HOST_RE.test(parsedFinal.href) || AUTH_ROUTE_SEGMENT_RE.test(parsedFinal.pathname)) {
        return `${parsedFinal.origin}${parsedFinal.pathname}`;
      }
      return void 0;
    }
    if (parsedFinal.pathname !== reqClean && AUTH_ROUTE_SEGMENT_RE.test(parsedFinal.pathname)) {
      return parsedFinal.pathname;
    }
  } catch {
  }
  return void 0;
}
__name(detectAuthRedirect, "detectAuthRedirect");
function routePathToRenderFileBase(routePath) {
  const clean = String(routePath || "/").trim() || "/";
  const slug = clean === "/" ? "home" : clean.replace(/^\/+|\/+$/g, "").replace(/\[([^\]]+)\]/g, "$1").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 42) || "screen";
  const shortHash = crypto6.createHash("sha256").update(clean).digest("hex").slice(0, 8);
  return `${slug}-${shortHash}`;
}
__name(routePathToRenderFileBase, "routePathToRenderFileBase");
function createCdpClient(wsUrl, wsFactory, connectTimeoutMs = 8e3) {
  return new Promise((resolve, reject) => {
    const ws = wsFactory ? wsFactory(wsUrl) : new WebSocket(wsUrl);
    let nextId = 1;
    const pending = /* @__PURE__ */ new Map();
    const eventListeners = /* @__PURE__ */ new Map();
    let settled = false;
    const cleanupPending = /* @__PURE__ */ __name((err) => {
      for (const [, entry] of pending) {
        clearTimeout(entry.timer);
        entry.reject(err);
      }
      pending.clear();
    }, "cleanupPending");
    const connectTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      const err = new Error("CDP WebSocket connection timed out");
      cleanupPending(err);
      try {
        ws.close();
      } catch {
      }
      reject(err);
    }, connectTimeoutMs);
    connectTimer.unref?.();
    const onMessage = /* @__PURE__ */ __name((rawEvent) => {
      try {
        const rawData = typeof rawEvent?.data === "string" ? rawEvent.data : Buffer.isBuffer(rawEvent) ? rawEvent.toString("utf8") : String(rawEvent?.data ?? rawEvent);
        const msg = JSON.parse(rawData);
        if (typeof msg.id === "number") {
          const waiter = pending.get(msg.id);
          if (waiter) {
            pending.delete(msg.id);
            clearTimeout(waiter.timer);
            if (msg.error) {
              waiter.reject(new Error(msg.error.message || "CDP command error"));
            } else {
              waiter.resolve(msg.result ?? {});
            }
          }
          return;
        }
        if (typeof msg.method === "string") {
          const handlers = eventListeners.get(msg.method);
          if (handlers) {
            for (const fn of Array.from(handlers)) {
              fn(msg.params ?? {}, msg.sessionId);
            }
          }
        }
      } catch {
      }
    }, "onMessage");
    const send = /* @__PURE__ */ __name((method, params = {}, sessionId = void 0, timeoutMs = 1e4) => new Promise((resCmd, rejCmd) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        rejCmd(new Error(`CDP timeout waiting for ${method}`));
      }, timeoutMs);
      timer.unref?.();
      pending.set(id, { resolve: resCmd, reject: rejCmd, timer });
      const payload = JSON.stringify({
        id,
        method,
        params,
        ...sessionId ? { sessionId } : {}
      });
      try {
        ws.send(payload);
      } catch (err) {
        clearTimeout(timer);
        pending.delete(id);
        rejCmd(err);
      }
    }), "send");
    const waitForEvent = /* @__PURE__ */ __name((method, sessionId = void 0, timeoutMs = 8e3) => new Promise((resEvt) => {
      let evtSettled = false;
      const finish = /* @__PURE__ */ __name((params) => {
        if (evtSettled) return;
        evtSettled = true;
        clearTimeout(timer);
        off(method, handler);
        resEvt(params);
      }, "finish");
      const handler = /* @__PURE__ */ __name((params, evtSessionId) => {
        if (sessionId && evtSessionId && evtSessionId !== sessionId) return;
        finish(params);
      }, "handler");
      const timer = setTimeout(() => finish(null), timeoutMs);
      timer.unref?.();
      on(method, handler);
    }), "waitForEvent");
    const on = /* @__PURE__ */ __name((method, handler) => {
      if (!eventListeners.has(method)) {
        eventListeners.set(method, /* @__PURE__ */ new Set());
      }
      eventListeners.get(method).add(handler);
    }, "on");
    const off = /* @__PURE__ */ __name((method, handler) => {
      eventListeners.get(method)?.delete(handler);
    }, "off");
    const close = /* @__PURE__ */ __name(() => {
      clearTimeout(connectTimer);
      cleanupPending(new Error("CDP connection closed"));
      try {
        ws.close();
      } catch {
      }
    }, "close");
    if (typeof ws.addEventListener === "function") {
      ws.addEventListener("open", () => {
        if (settled) return;
        settled = true;
        clearTimeout(connectTimer);
        resolve({ send, waitForEvent, on, off, close });
      });
      ws.addEventListener("message", onMessage);
      ws.addEventListener("error", () => {
        clearTimeout(connectTimer);
        const err = new Error("CDP WebSocket error");
        if (!settled) {
          settled = true;
          reject(err);
        }
        cleanupPending(err);
      });
      ws.addEventListener("close", () => {
        clearTimeout(connectTimer);
        const err = new Error("CDP WebSocket closed");
        if (!settled) {
          settled = true;
          reject(err);
        }
        cleanupPending(err);
      });
    } else if (typeof ws.on === "function") {
      ws.on("open", () => {
        if (settled) return;
        settled = true;
        clearTimeout(connectTimer);
        resolve({ send, waitForEvent, on, off, close });
      });
      ws.on("message", (data) => onMessage({ data }));
      ws.on("error", (err) => {
        clearTimeout(connectTimer);
        if (!settled) {
          settled = true;
          reject(err);
        }
        cleanupPending(err);
      });
      ws.on("close", () => {
        clearTimeout(connectTimer);
        const err = new Error("CDP WebSocket closed");
        if (!settled) {
          settled = true;
          reject(err);
        }
        cleanupPending(err);
      });
    }
  });
}
__name(createCdpClient, "createCdpClient");
var DOM_INSPECTION_EXPRESSION = `(() => {
  const vw = Math.max(1, window.innerWidth || 1280);
  const vh = Math.max(1, window.innerHeight || 800);
  const round2 = (n) => Math.round(Math.max(0, Math.min(100, n)) * 100) / 100;
  const links = [];
  const seenHref = new Set();
  for (const a of Array.from(document.querySelectorAll('a[href]'))) {
    const raw = a.getAttribute('href') || '';
    if (!raw || raw.startsWith('#') || raw.startsWith('javascript:')) continue;
    try {
      const u = new URL(raw, window.location.href);
      if (u.origin === window.location.origin && !seenHref.has(u.pathname)) {
        seenHref.add(u.pathname);
        links.push(u.pathname);
      }
    } catch {}
  }

  const candidates = Array.from(
    document.querySelectorAll('a[href], button, form, input, [role="button"], h1, h2')
  );
  const hotspots = [];
  for (const el of candidates) {
    if (hotspots.length >= 16) break;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      continue;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) continue;
    if (rect.bottom <= 0 || rect.right <= 0 || rect.top >= vh || rect.left >= vw) continue;

    const tag = el.tagName.toLowerCase();
    if (tag === 'input' && el.closest('form')) continue;

    const rawText = (
      el.getAttribute('aria-label') ||
      el.innerText ||
      el.textContent ||
      el.getAttribute('placeholder') ||
      el.getAttribute('value') ||
      el.getAttribute('name') ||
      tag
    )
      .replace(/\\s+/g, ' ')
      .trim()
      .slice(0, 80);
    if (!rawText) continue;

    const item = {
      index: hotspots.length + 1,
      tag,
      label: rawText,
      rectPct: {
        x: round2((rect.left / vw) * 100),
        y: round2((rect.top / vh) * 100),
        w: round2((rect.width / vw) * 100),
        h: round2((rect.height / vh) * 100),
      },
    };

    if (tag === 'a') {
      const href = el.getAttribute('href');
      if (href) item.href = href;
    }
    if (tag === 'form') {
      const names = Array.from(el.querySelectorAll('input[name], select[name], textarea[name]'))
        .map((inp) => inp.getAttribute('name') || '')
        .filter(Boolean)
        .slice(0, 8);
      if (names.length > 0) item.inputNames = names;
    } else if (tag === 'input') {
      const name = el.getAttribute('name') || el.getAttribute('type') || '';
      if (name) item.inputNames = [name];
    }

    hotspots.push(item);
  }

  return {
    finalHref: window.location.href,
    links,
    hotspots,
  };
})()`;
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
__name(sleep, "sleep");
function isProfileLocked(profileDir) {
  for (const lockName of ["SingletonLock", "lockfile"]) {
    try {
      if (fs8.existsSync(path8.join(profileDir, lockName))) {
        return true;
      }
    } catch {
    }
  }
  return false;
}
__name(isProfileLocked, "isProfileLocked");
async function waitForDevToolsWsUrl(child, profileDir, fetchImpl = fetch, timeoutMs = 1e4) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let stderrBuf = "";
    const finish = /* @__PURE__ */ __name((err, wsUrl) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(poller);
      if (err) reject(err);
      else resolve(wsUrl);
    }, "finish");
    const tryMatch = /* @__PURE__ */ __name((chunkText) => {
      stderrBuf += chunkText;
      const match = stderrBuf.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:(\d+)\/[^\r\n\s]+)/i);
      if (match) {
        const port = Number(match[2]);
        fetchImpl(`http://127.0.0.1:${port}/json/version`, {
          signal: AbortSignal.timeout(1500)
        }).then((r) => r.ok ? r.json() : null).then((info) => {
          finish(null, info?.webSocketDebuggerUrl || match[1]);
        }).catch(() => finish(null, match[1]));
      }
    }, "tryMatch");
    child.stderr?.on("data", (chunk) => tryMatch(String(chunk)));
    child.stdout?.on("data", (chunk) => tryMatch(String(chunk)));
    child.once("error", (err) => finish(err));
    child.once("exit", (code) => {
      finish(new Error(`Headless browser exited early (code ${code ?? "unknown"}).`));
    });
    const poller = setInterval(() => {
      const portFile = path8.join(profileDir, "DevToolsActivePort");
      try {
        if (fs8.existsSync(portFile)) {
          const lines = fs8.readFileSync(portFile, "utf8").trim().split(/\r?\n/);
          const port = Number(lines[0]);
          const wsPath = lines[1] || "/devtools/browser";
          if (port > 0) {
            finish(null, `ws://127.0.0.1:${port}${wsPath}`);
          }
        }
      } catch {
      }
    }, 120);
    poller.unref?.();
    const timer = setTimeout(() => {
      finish(new Error("Timed out waiting for headless browser DevTools WebSocket."));
    }, timeoutMs);
    timer.unref?.();
  });
}
__name(waitForDevToolsWsUrl, "waitForDevToolsWsUrl");
function normalizeRouteTargets(rawRoutes) {
  if (!Array.isArray(rawRoutes) || rawRoutes.length === 0) {
    return [{ routePath: "/" }];
  }
  const seen = /* @__PURE__ */ new Set();
  const list = [];
  for (const item of rawRoutes) {
    const routePath = typeof item === "string" ? item.trim() : typeof item?.routePath === "string" ? item.routePath.trim() : "";
    if (!routePath || !routePath.startsWith("/")) continue;
    if (seen.has(routePath)) continue;
    seen.add(routePath);
    list.push({
      routePath,
      ...typeof item === "object" && typeof item?.blockId === "string" && item.blockId ? { blockId: item.blockId } : {}
    });
  }
  return list.length > 0 ? list : [{ routePath: "/" }];
}
__name(normalizeRouteTargets, "normalizeRouteTargets");
async function launchAuthSignInSession(options = {}) {
  const { repoRoot } = options;
  if (typeof repoRoot !== "string" || !repoRoot.trim()) {
    throw new Error("Missing repoRoot for auth sign-in session.");
  }
  const resolvedRoot = path8.resolve(repoRoot);
  if (!fs8.existsSync(resolvedRoot) || !fs8.statSync(resolvedRoot).isDirectory()) {
    throw new Error(`Project directory does not exist: ${resolvedRoot}`);
  }
  const profileDir = resolveIsolatedAuthProfileDir(resolvedRoot, {
    platform: options.platform,
    env: options.env,
    homeDir: options.homeDir,
    ensureCreated: true
  });
  const browser = options.browserOverride ?? discoverSystemChromiumBinary({
    platform: options.platform,
    env: options.env,
    homeDir: options.homeDir
  });
  if (!browser) {
    throw new Error(
      "No installed Chrome, Edge, or Brave browser was found to launch an isolated sign-in session."
    );
  }
  const baseUrl = typeof options.url === "string" && options.url.trim() || await discoverActiveDevServerUrl(resolvedRoot, {
    fetchImpl: options.fetchImpl,
    excludePorts: options.excludePorts
  });
  if (!baseUrl) {
    throw new Error(
      "No running local dev server or live URL found. Start your dev server or pass a URL first."
    );
  }
  const parsedTarget = new URL(options.loginPath || "/", baseUrl);
  if (parsedTarget.protocol !== "http:" && parsedTarget.protocol !== "https:") {
    throw new Error("Only http:// and https:// sign-in URLs are allowed.");
  }
  const spawnImpl = options.spawnImpl ?? spawn;
  const args = [
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--new-window",
    parsedTarget.toString()
  ];
  const child = spawnImpl(browser.binPath, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: false
  });
  child.unref?.();
  return {
    opened: true,
    browserName: browser.label,
    profileDir,
    targetUrl: parsedTarget.toString()
  };
}
__name(launchAuthSignInSession, "launchAuthSignInSession");
var activePersonaSignInMonitors = /* @__PURE__ */ new Map();
function resolveIsolatedPersonaBrowserProfileDir(scopeKey, role, options = {}) {
  const trimmed = String(scopeKey || "").trim();
  let baseDir;
  if (/^https?:\/\//i.test(trimmed)) {
    const platform = options.platform ?? process.platform;
    const env = options.env ?? process.env;
    const homeDir = options.homeDir ?? os5.homedir();
    const pathMod = platform === "win32" ? path8.win32 : path8.posix;
    const originHash = crypto6.createHash("sha256").update(new URL(trimmed).origin.toLowerCase()).digest("hex");
    if (platform === "win32") {
      const localAppData = typeof env.LOCALAPPDATA === "string" && env.LOCALAPPDATA.trim() || pathMod.join(homeDir, "AppData", "Local");
      baseDir = pathMod.join(localAppData, "RepoCanvas", "auth-profiles", `url-${originHash}`);
    } else if (platform === "darwin") {
      baseDir = pathMod.join(
        homeDir,
        "Library",
        "Application Support",
        "RepoCanvas",
        "auth-profiles",
        `url-${originHash}`
      );
    } else {
      const xdgState = typeof env.XDG_STATE_HOME === "string" && env.XDG_STATE_HOME.trim() || pathMod.join(homeDir, ".local", "state");
      baseDir = pathMod.join(xdgState, "repocanvas", "auth-profiles", `url-${originHash}`);
    }
  } else {
    baseDir = resolveIsolatedAuthProfileDir(trimmed, {
      platform: options.platform,
      env: options.env,
      homeDir: options.homeDir,
      ensureCreated: true
    });
  }
  const personaDir = path8.join(baseDir, `persona-${role}`);
  fs8.mkdirSync(personaDir, { recursive: true, mode: 448 });
  return personaDir;
}
__name(resolveIsolatedPersonaBrowserProfileDir, "resolveIsolatedPersonaBrowserProfileDir");
var PERSONA_AUTH_STORAGE_RE = /^(?:sb-[a-z0-9_-]+-auth-token|clerk[-_.:]|@@auth0spajs@@|firebase:authUser:)|(?:^|[_.:-])(?:auth|session|jwt|bearer|supabase|clerk|auth0|token)(?:$|[_.:-])|(?:access|id|refresh|auth|session|csrf)Token$/i;
function readOriginStorageExpression() {
  return `(() => {
    const out = {};
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (!k || !${PERSONA_AUTH_STORAGE_RE.toString()}.test(k)) continue;
        const v = window.localStorage.getItem(k);
        if (typeof v === 'string') out[k] = v;
      }
    } catch {}
    return out;
  })()`;
}
__name(readOriginStorageExpression, "readOriginStorageExpression");
async function launchPersonaSignInAndSync(options = {}) {
  const role = normalizePersonaId(options.personaId, { allowGuest: false }) ?? "customer";
  const resolvedRoot = typeof options.repoRoot === "string" && options.repoRoot.trim() ? path8.resolve(options.repoRoot.trim()) : "";
  const rawTargetOrigin = typeof options.targetOrigin === "string" && options.targetOrigin.trim() || typeof options.url === "string" && options.url.trim() || (resolvedRoot ? await discoverActiveDevServerUrl(resolvedRoot, {
    fetchImpl: options.fetchImpl,
    excludePorts: options.excludePorts
  }) : "");
  if (!rawTargetOrigin) {
    throw new Error(
      "No running local dev server or live URL found. Start your app or pass a URL first."
    );
  }
  const parsedTarget = new URL(options.loginPath || "/login", rawTargetOrigin);
  if (parsedTarget.protocol !== "http:" && parsedTarget.protocol !== "https:") {
    throw new Error("Only http:// and https:// sign-in URLs are allowed.");
  }
  const targetOrigin = parsedTarget.origin;
  const effectivePersonaScope = typeof options.personaScopeKey === "string" && options.personaScopeKey.trim() || resolvedRoot || targetOrigin;
  const stateOptions = options.stateOptions && typeof options.stateOptions === "object" ? options.stateOptions : {};
  const browser = options.browserOverride ?? discoverSystemChromiumBinary({
    platform: options.platform,
    env: options.env,
    homeDir: options.homeDir
  });
  if (!browser) {
    throw new Error(
      "No installed Chrome, Edge, or Brave browser was found to launch an isolated sign-in session."
    );
  }
  const monitorKey = `${targetOrigin}::${role}`;
  const prevMonitor = activePersonaSignInMonitors.get(monitorKey);
  if (prevMonitor) {
    prevMonitor.stop();
  }
  const profileDir = resolveIsolatedPersonaBrowserProfileDir(
    resolvedRoot || targetOrigin,
    role,
    options
  );
  try {
    fs8.rmSync(path8.join(profileDir, "DevToolsActivePort"), { force: true });
  } catch {
  }
  const spawnImpl = options.spawnImpl ?? spawn;
  const args = [
    "--remote-debugging-port=0",
    "--remote-debugging-address=127.0.0.1",
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--new-window",
    parsedTarget.toString()
  ];
  const child = spawnImpl(browser.binPath, args, {
    detached: false,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: false
  });
  const fetchImpl = options.fetchImpl ?? fetch;
  let stopped = false;
  let cdp = null;
  let poller = null;
  let deadlineTimer = null;
  const stop = /* @__PURE__ */ __name((closeBrowserWindow = false) => {
    if (stopped) return;
    stopped = true;
    activePersonaSignInMonitors.delete(monitorKey);
    if (poller) clearInterval(poller);
    if (deadlineTimer) clearTimeout(deadlineTimer);
    if (closeBrowserWindow && cdp) {
      void cdp.send("Browser.close").catch(() => {
      });
    }
    setTimeout(() => {
      try {
        cdp?.close();
      } catch {
      }
      if (closeBrowserWindow) {
        try {
          child.kill();
        } catch {
        }
      }
    }, 200).unref?.();
  }, "stop");
  child.once("exit", () => stop(false));
  let initialCookieKeys = null;
  let initialStorageSnapshot = null;
  const inspectAndMaybeSync = /* @__PURE__ */ __name(async (forceImport = false) => {
    if (!cdp || stopped) return false;
    try {
      const targetsRes = await cdp.send("Target.getTargets");
      const pageTargets = Array.isArray(targetsRes?.targetInfos) ? targetsRes.targetInfos.filter(
        (t) => t.type === "page" && typeof t.url === "string" && t.url.startsWith(targetOrigin)
      ) : [];
      if (pageTargets.length === 0) return false;
      const primaryTarget = pageTargets[0];
      const { sessionId } = await cdp.send("Target.attachToTarget", {
        targetId: primaryTarget.targetId,
        flatten: true
      });
      await cdp.send("Network.enable", {}, sessionId).catch(() => {
      });
      await cdp.send("Runtime.enable", {}, sessionId).catch(() => {
      });
      const cookiesRes = await cdp.send("Network.getCookies", { urls: [targetOrigin] }, sessionId);
      const cookies = Array.isArray(cookiesRes?.cookies) ? cookiesRes.cookies : [];
      const evalRes = await cdp.send(
        "Runtime.evaluate",
        { expression: readOriginStorageExpression(), returnByValue: true },
        sessionId
      );
      const localStorageEntries = evalRes?.result?.value && typeof evalRes.result.value === "object" ? evalRes.result.value : {};
      const cookieSig = JSON.stringify(cookies.map((c) => `${c.name}=${c.value}`));
      const storageSig = JSON.stringify(localStorageEntries);
      if (initialCookieKeys === null) {
        initialCookieKeys = cookieSig;
        initialStorageSnapshot = storageSig;
        if (!forceImport) return false;
      }
      const currentUrl = new URL(primaryTarget.url);
      const leftAuthEntry = !AUTH_ROUTE_SEGMENT_RE.test(currentUrl.pathname);
      const hasNewAuthMaterial = cookieSig !== initialCookieKeys || storageSig !== initialStorageSnapshot;
      const hasAnyAuthMaterial = cookies.length > 0 || Object.keys(localStorageEntries).length > 0;
      if (forceImport || hasAnyAuthMaterial && (hasNewAuthMaterial || leftAuthEntry)) {
        const imported = importCdpCookiesAndStorage(
          effectivePersonaScope,
          role,
          {
            cookies,
            localStorageEntries
          },
          stateOptions
        );
        options.onSynced?.({
          targetOrigin,
          personaScopeKey: effectivePersonaScope,
          personaId: role,
          personas: imported.statuses ?? getPersonaStatuses(effectivePersonaScope, stateOptions)
        });
        stop(options.autoCloseWindow !== false);
        return true;
      }
    } catch {
    }
    return false;
  }, "inspectAndMaybeSync");
  activePersonaSignInMonitors.set(monitorKey, {
    stop: /* @__PURE__ */ __name(() => stop(false), "stop"),
    syncNow: /* @__PURE__ */ __name(() => inspectAndMaybeSync(true), "syncNow")
  });
  void (async () => {
    try {
      const wsUrl = options.wsUrlOverride ?? await waitForDevToolsWsUrl(child, profileDir, fetchImpl, options.launchTimeoutMs ?? 12e3);
      if (stopped) return;
      cdp = await createCdpClient(wsUrl, options.wsFactory);
      await inspectAndMaybeSync(false);
      poller = setInterval(() => {
        void inspectAndMaybeSync(false);
      }, 1200);
      poller.unref?.();
      deadlineTimer = setTimeout(() => {
        stop(false);
      }, options.syncTimeoutMs ?? 18e4);
      deadlineTimer.unref?.();
    } catch {
      stop(false);
    }
  })();
  return {
    opened: true,
    browserName: browser.label,
    personaId: role,
    profileDir,
    targetOrigin,
    targetUrl: parsedTarget.toString()
  };
}
__name(launchPersonaSignInAndSync, "launchPersonaSignInAndSync");
async function captureProjectScreens(options = {}) {
  const { repoRoot } = options;
  if (typeof repoRoot !== "string" || !repoRoot.trim()) {
    throw new Error("Missing repoRoot for screen capture.");
  }
  const resolvedRoot = path8.resolve(repoRoot);
  if (!fs8.existsSync(resolvedRoot) || !fs8.statSync(resolvedRoot).isDirectory()) {
    throw new Error(`Project directory does not exist: ${resolvedRoot}`);
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  const explicitBase = typeof options.baseUrl === "string" ? options.baseUrl.trim() : "";
  let tempDevServer = null;
  let discoveredBase = explicitBase || await discoverActiveDevServerUrl(resolvedRoot, {
    fetchImpl,
    excludePorts: options.excludePorts
  });
  if (!discoveredBase && options.autoStartDevServer === true) {
    tempDevServer = await spawnTemporaryLocalDevServer(resolvedRoot, {
      fetchImpl,
      spawnImpl: options.devSpawnImpl ?? options.spawnImpl ?? spawn,
      platform: options.platform,
      env: options.env,
      bootTimeoutMs: options.devBootTimeoutMs,
      portOverride: options.devPortOverride
    });
    if (tempDevServer) {
      discoveredBase = tempDevServer.baseUrl;
    }
  }
  if (!discoveredBase) {
    throw new Error(
      "Could not detect a running localhost dev server (checked ports 3000, 5173, 4321, 8000, 8080). Start your app or enter its live URL."
    );
  }
  try {
    const parsedBase = new URL(discoveredBase);
    if (parsedBase.protocol !== "http:" && parsedBase.protocol !== "https:") {
      throw new Error("Only http:// and https:// base URLs are supported for screen capture.");
    }
    const baseOrigin = parsedBase.origin;
    const normalizedBaseUrl = parsedBase.toString().replace(/\/+$/, "");
    const browser = options.browserOverride ?? discoverSystemChromiumBinary({
      platform: options.platform,
      env: options.env,
      homeDir: options.homeDir
    });
    if (!browser) {
      throw new Error("No installed Chrome, Edge, or Brave browser was found on this machine.");
    }
    const isolatedAuthDir = resolveIsolatedAuthProfileDir(resolvedRoot, {
      platform: options.platform,
      env: options.env,
      homeDir: options.homeDir,
      ensureCreated: true
    });
    let tempProfileDir = null;
    const activeProfileDir = options.useAuthProfile === false || isProfileLocked(isolatedAuthDir) ? tempProfileDir = fs8.mkdtempSync(path8.join(os5.tmpdir(), "repocanvas-cdp-")) : isolatedAuthDir;
    const captureRole = normalizePersonaId(options.personaId, { allowGuest: false });
    const rendersDir = captureRole ? resolveIsolatedPersonaRendersDir(resolvedRoot, {
      platform: options.platform,
      env: options.env,
      homeDir: options.homeDir,
      ensureCreated: true
    }) : path8.join(resolvedRoot, "repocanvas-renders");
    if (!captureRole) {
      fs8.mkdirSync(rendersDir, { recursive: true });
    }
    const manifestPath = path8.join(rendersDir, "manifest.json");
    let existingEntries = {};
    try {
      if (fs8.existsSync(manifestPath)) {
        const prev = JSON.parse(fs8.readFileSync(manifestPath, "utf8"));
        if (prev && typeof prev.entries === "object" && prev.entries) {
          existingEntries = { ...prev.entries };
        }
      }
    } catch {
      existingEntries = {};
    }
    const routeTargets = normalizeRouteTargets(options.routes);
    const staticTargets = routeTargets.filter(
      (t) => !/\[[^\]]+\]|:[a-zA-Z0-9_]+/.test(t.routePath)
    );
    const dynamicTargets = routeTargets.filter(
      (t) => /\[[^\]]+\]|:[a-zA-Z0-9_]+/.test(t.routePath)
    );
    if (staticTargets.length === 0) {
      staticTargets.unshift({ routePath: "/" });
    }
    const targetPlatform = options.platform ?? process.platform;
    const targetEnv = options.env ?? process.env;
    const isLinux = targetPlatform === "linux";
    const isContainerOrRoot = isLinux && (targetEnv.REPOCANVAS_CONTAINER === "1" || Boolean(targetEnv.RAILWAY_ENVIRONMENT) || typeof process.getuid === "function" && process.getuid() === 0 || fs8.existsSync("/.dockerenv"));
    const spawnImpl = options.spawnImpl ?? spawn;
    const browserArgs = [
      "--headless=new",
      "--remote-debugging-port=0",
      "--remote-debugging-address=127.0.0.1",
      `--user-data-dir=${activeProfileDir}`,
      ...isLinux ? ["--disable-dev-shm-usage", "--disable-gpu"] : [],
      ...isContainerOrRoot ? ["--no-sandbox", "--disable-setuid-sandbox"] : [],
      "--hide-scrollbars",
      "--window-size=1280,800",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--disable-sync",
      "--mute-audio",
      "about:blank"
    ];
    try {
      fs8.rmSync(path8.join(activeProfileDir, "DevToolsActivePort"), { force: true });
    } catch {
    }
    const child = spawnImpl(browser.binPath, browserArgs, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    let cdp = null;
    const discoveredInternalPaths = /* @__PURE__ */ new Set();
    const capturedEntries = { ...existingEntries };
    let capturedCount = 0;
    let authRedirectCount = 0;
    try {
      const wsUrl = options.wsUrlOverride ?? await waitForDevToolsWsUrl(child, activeProfileDir, fetchImpl, options.launchTimeoutMs ?? 12e3);
      cdp = await createCdpClient(wsUrl, options.wsFactory);
      const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await cdp.send("Target.attachToTarget", {
        targetId,
        flatten: true
      });
      await cdp.send("Page.enable", {}, sessionId);
      await cdp.send("Runtime.enable", {}, sessionId);
      await cdp.send("Network.enable", {}, sessionId).catch(() => {
      });
      if (captureRole) {
        const seed = getPersonaCdpSeedState(baseOrigin, captureRole);
        if (seed.customHeaders && Object.keys(seed.customHeaders).length > 0) {
          await cdp.send("Network.setExtraHTTPHeaders", { headers: seed.customHeaders }, sessionId).catch(() => {
          });
        }
        if (Array.isArray(seed.cookies) && seed.cookies.length > 0) {
          await cdp.send(
            "Network.setCookies",
            {
              cookies: seed.cookies.map((c) => ({
                name: c.name,
                value: c.value,
                url: baseOrigin,
                path: c.path || "/",
                httpOnly: Boolean(c.httpOnly),
                ...typeof c.expires === "number" ? { expires: c.expires } : {}
              }))
            },
            sessionId
          ).catch(() => {
          });
        }
        if (seed.storage && Object.keys(seed.storage).length > 0) {
          const storagePayload = JSON.stringify(seed.storage);
          await cdp.send(
            "Page.addScriptToEvaluateOnNewDocument",
            {
              source: `(() => { try { const entries = ${storagePayload}; for (const [k, v] of Object.entries(entries)) { window.localStorage.setItem(k, v); } } catch {} })()`
            },
            sessionId
          ).catch(() => {
          });
        }
      }
      const captureSingleTarget = /* @__PURE__ */ __name(async (target, concreteOverride = void 0) => {
        const navPath = concreteOverride || target.routePath;
        const targetUrl = new URL(navPath, `${normalizedBaseUrl}/`).toString();
        await cdp.send(
          "Emulation.setDeviceMetricsOverride",
          { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false },
          sessionId
        );
        const loadPromise = cdp.waitForEvent("Page.loadEventFired", sessionId, 7500);
        await cdp.send("Page.navigate", { url: targetUrl }, sessionId);
        await loadPromise.catch(() => null);
        if ((options.settleMs ?? 300) > 0) {
          await sleep(options.settleMs ?? 300);
        }
        const evalRes = await cdp.send(
          "Runtime.evaluate",
          {
            expression: DOM_INSPECTION_EXPRESSION,
            returnByValue: true
          },
          sessionId
        );
        const domData = evalRes?.result?.value ?? {};
        const finalHref = typeof domData.finalHref === "string" ? domData.finalHref : targetUrl;
        const pageLinks = Array.isArray(domData.links) ? domData.links : [];
        for (const linkPath of pageLinks) {
          if (typeof linkPath === "string" && linkPath.startsWith("/")) {
            discoveredInternalPaths.add(linkPath);
          }
        }
        const authRedirectedTo = detectAuthRedirect(navPath, finalHref, baseOrigin);
        if (authRedirectedTo) {
          authRedirectCount += 1;
        }
        const rawHotspots = Array.isArray(domData.hotspots) ? domData.hotspots : [];
        const hotspots = rawHotspots.map((h, idx) => {
          const cleanHref = h.href ? redactUrlQueryTokens(h.href, baseOrigin) : void 0;
          const targetRoute = cleanHref && cleanHref.startsWith("/") ? cleanHref.split("?")[0] : void 0;
          return {
            index: idx + 1,
            tag: String(h.tag || "div"),
            label: String(h.label || "").slice(0, 80),
            ...cleanHref ? { href: cleanHref } : {},
            ...Array.isArray(h.inputNames) && h.inputNames.length > 0 ? { inputNames: h.inputNames } : {},
            ...targetRoute ? { targetRoute } : {},
            ...h.rectPct ? { rectPct: h.rectPct } : {}
          };
        });
        const fileBase = captureRole ? `persona-${captureRole}-${routePathToRenderFileBase(target.routePath)}` : routePathToRenderFileBase(target.routePath);
        const desktopFile = `${fileBase}.webp`;
        const shotRes = await cdp.send(
          "Page.captureScreenshot",
          { format: "webp", quality: 82 },
          sessionId
        );
        if (typeof shotRes?.data === "string" && shotRes.data) {
          fs8.writeFileSync(
            path8.join(rendersDir, desktopFile),
            Buffer.from(shotRes.data, "base64"),
            captureRole ? { mode: 384 } : void 0
          );
        }
        let mobileFile;
        if (options.includeMobile) {
          await cdp.send(
            "Emulation.setDeviceMetricsOverride",
            { width: 390, height: 844, deviceScaleFactor: 2, mobile: true },
            sessionId
          );
          if ((options.settleMs ?? 150) > 0) {
            await sleep(Math.min(200, options.settleMs ?? 150));
          }
          const mobRes = await cdp.send(
            "Page.captureScreenshot",
            { format: "webp", quality: 80 },
            sessionId
          );
          if (typeof mobRes?.data === "string" && mobRes.data) {
            mobileFile = `${fileBase}-mobile.webp`;
            fs8.writeFileSync(
              path8.join(rendersDir, mobileFile),
              Buffer.from(mobRes.data, "base64"),
              captureRole ? { mode: 384 } : void 0
            );
          }
        }
        capturedEntries[target.routePath] = {
          routePath: target.routePath,
          ...target.blockId ? { blockId: target.blockId } : {},
          desktopFile,
          ...mobileFile ? { mobileFile } : {},
          capturedAt: (/* @__PURE__ */ new Date()).toISOString(),
          source: "bridge-cdp",
          ...authRedirectedTo ? { authRedirectedTo } : {},
          ...concreteOverride ? { resolvedConcretePath: concreteOverride } : {},
          viewport: { width: 1280, height: 800 },
          hotspots
        };
        capturedCount += 1;
      }, "captureSingleTarget");
      const maxScreens = Math.min(options.maxScreens ?? 40, 80);
      const batchDeadline = Date.now() + (options.batchTimeoutMs ?? 5e4);
      const runTargetSafely = /* @__PURE__ */ __name(async (target, concreteOverride = void 0) => {
        try {
          await captureSingleTarget(target, concreteOverride);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (/CDP (?:connection|WebSocket) closed/i.test(msg)) {
            throw err;
          }
        }
      }, "runTargetSafely");
      for (const target of staticTargets) {
        if (capturedCount >= maxScreens || Date.now() >= batchDeadline) break;
        await runTargetSafely(target);
      }
      if (!options.routes || options.routes.length === 0) {
        for (const linkPath of discoveredInternalPaths) {
          if (capturedCount >= Math.min(10, maxScreens) || Date.now() >= batchDeadline) break;
          if (capturedEntries[linkPath]) continue;
          await runTargetSafely({ routePath: linkPath });
        }
      }
      for (const dynTarget of dynamicTargets) {
        if (capturedCount >= maxScreens || Date.now() >= batchDeadline) break;
        let resolvedConcrete = null;
        for (const candidatePath of discoveredInternalPaths) {
          if (matchDynamicRoutePattern(dynTarget.routePath, candidatePath)) {
            resolvedConcrete = candidatePath;
            break;
          }
        }
        if (resolvedConcrete) {
          await runTargetSafely(dynTarget, resolvedConcrete);
        }
      }
    } finally {
      cdp?.close();
      try {
        child.kill();
      } catch {
      }
      if (tempProfileDir) {
        try {
          fs8.rmSync(tempProfileDir, { recursive: true, force: true });
        } catch {
        }
      }
    }
    const persistedBaseUrl = tempDevServer ? "" : normalizedBaseUrl;
    const manifest = {
      version: 1,
      ...persistedBaseUrl ? { baseUrl: persistedBaseUrl } : {},
      updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      entries: capturedEntries
    };
    fs8.writeFileSync(
      manifestPath,
      `${JSON.stringify(manifest, null, 2)}
`,
      captureRole ? { encoding: "utf8", mode: 384 } : "utf8"
    );
    return {
      ok: true,
      baseUrl: persistedBaseUrl,
      ephemeralDevServer: Boolean(tempDevServer),
      browserName: browser.label,
      capturedCount,
      authRedirectCount,
      manifestPath,
      manifest
    };
  } finally {
    if (tempDevServer) {
      await tempDevServer.stop();
    }
  }
}
__name(captureProjectScreens, "captureProjectScreens");
function readRepoRenderAsset(repoRoot, rawFileName, options = {}) {
  if (typeof repoRoot !== "string" || !repoRoot.trim()) {
    return null;
  }
  const fileName = String(rawFileName || "").trim();
  if (!/^[a-zA-Z0-9._-]+$/.test(fileName) || fileName.startsWith(".")) {
    return null;
  }
  const ext = path8.extname(fileName).toLowerCase();
  const allowedExts = /* @__PURE__ */ new Set([".webp", ".png", ".svg", ".json"]);
  if (!allowedExts.has(ext)) return null;
  if (ext === ".json" && fileName !== "manifest.json") return null;
  const isPersonaRenderAsset = /^persona-(?:customer|admin)-[a-zA-Z0-9._-]+\.(?:webp|png)$/i.test(
    fileName
  );
  let rendersDir;
  if (isPersonaRenderAsset) {
    try {
      rendersDir = resolveIsolatedPersonaRendersDir(repoRoot, options);
    } catch {
      return null;
    }
  } else {
    rendersDir = path8.resolve(repoRoot, "repocanvas-renders");
  }
  const targetPath = path8.resolve(rendersDir, fileName);
  if (targetPath !== path8.join(rendersDir, fileName) || !targetPath.startsWith(`${rendersDir}${path8.sep}`)) {
    return null;
  }
  try {
    if (!fs8.existsSync(targetPath) || !fs8.statSync(targetPath).isFile()) {
      return null;
    }
    const content = fs8.readFileSync(targetPath);
    const contentType = ext === ".webp" ? "image/webp" : ext === ".png" ? "image/png" : ext === ".svg" ? "image/svg+xml" : "application/json; charset=utf-8";
    return { content, contentType, filePath: targetPath };
  } catch {
    return null;
  }
}
__name(readRepoRenderAsset, "readRepoRenderAsset");
function isDisallowedPrivateIp(ip, allowLoopback = true) {
  const kind = net.isIP(ip);
  if (kind === 4) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 127) return !allowLoopback;
    if (a === 0 || a === 10 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (kind === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::1") return !allowLoopback;
    if (lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || /^fe[89ab]/.test(lower)) {
      return true;
    }
  }
  return false;
}
__name(isDisallowedPrivateIp, "isDisallowedPrivateIp");
async function checkUrlFrameability(rawUrl, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const allowLoopback = options.allowLoopback !== false;
  if (typeof rawUrl !== "string" || !rawUrl.trim() || rawUrl.length > 512) {
    throw new Error("Please provide a valid http(s) URL.");
  }
  const parsed = new URL(rawUrl.trim());
  if (options.requireHttps && parsed.protocol !== "https:") {
    throw new Error("Only https:// URLs can be checked.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs can be checked.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("URLs containing credentials are not allowed.");
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  if (isLoopback && !allowLoopback) {
    throw new Error("Loopback addresses cannot be probed in public mode.");
  }
  if (!isLoopback) {
    if (net.isIP(host) !== 0) {
      if (isDisallowedPrivateIp(host, allowLoopback)) {
        throw new Error("Private network IP addresses cannot be probed.");
      }
    } else if (!options.skipDnsLookup) {
      const addrs = await dns.lookup(host, { all: true, verbatim: true });
      if (!addrs.length || addrs.some((a) => isDisallowedPrivateIp(a.address, allowLoopback))) {
        throw new Error("Target domain resolves to a private network address.");
      }
    }
  }
  let res = await fetchImpl(parsed.toString(), {
    method: "HEAD",
    redirect: "manual",
    signal: AbortSignal.timeout(4500)
  });
  if (res.status === 405 || res.status === 501) {
    res = await fetchImpl(parsed.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(4500)
    });
    await res.body?.cancel?.().catch(() => {
    });
  }
  const xfo = (res.headers.get("x-frame-options") || "").trim();
  const csp = res.headers.get("content-security-policy") || "";
  const faMatch = csp.match(/(?:^|;)\s*frame-ancestors\s+([^;]+)/i);
  const frameAncestors = faMatch ? faMatch[1].trim() : "";
  if (xfo && /^(?:deny|sameorigin)\b/i.test(xfo)) {
    return {
      frameBlocked: true,
      reason: `Target sends X-Frame-Options: ${xfo}`,
      status: res.status
    };
  }
  if (frameAncestors) {
    const allowsWildcard = /(?:^|\s)(?:\*|https?:)(?:\s|$)/i.test(frameAncestors);
    if (!allowsWildcard) {
      return {
        frameBlocked: true,
        reason: `Target sends CSP frame-ancestors ${frameAncestors}`,
        status: res.status
      };
    }
  }
  const location = res.headers.get("location") || "";
  const redirectedTo = res.status >= 300 && res.status < 400 && location ? detectAuthRedirect(parsed.pathname, location, parsed.origin) || location : void 0;
  return {
    frameBlocked: false,
    status: res.status,
    ...redirectedTo ? { redirectedTo } : {}
  };
}
__name(checkUrlFrameability, "checkUrlFrameability");

// server/visualBrowserLauncher.mjs
import { spawn as spawn4 } from "node:child_process";
import crypto8 from "node:crypto";
import fs11 from "node:fs";
import http3 from "node:http";
import os6 from "node:os";
import path12 from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// server/cspPolicy.mjs
var HOSTED_STATIC_SCRIPT_HASHES = Object.freeze([]);
var SHARED_IMG_SRC_DIRECTIVE = "img-src 'self' data: blob: https://www.googletagmanager.com https://*.google-analytics.com";
var LOCAL_BRIDGE_CONNECT_SRC_DIRECTIVE = "connect-src 'self' https: http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:* https://api.github.com https://raw.githubusercontent.com https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com";
var LOCAL_BRIDGE_FRAME_SRC_DIRECTIVE = "frame-src 'self' blob: https: http://localhost:* http://127.0.0.1:*";
var LOCAL_BRIDGE_FRAME_ANCESTORS_DIRECTIVE = "frame-ancestors 'self' http://localhost:* http://127.0.0.1:* https://localhost:* https://127.0.0.1:* vscode-webview: vscode-file: https://*.vscode-cdn.net https://*.github.dev https://*.app.github.dev app: file:";
function resolveScriptSrcDirective({ nonce = null, useStaticHashes = false } = {}) {
  if (nonce) {
    return `script-src 'nonce-${nonce}' 'strict-dynamic' https: 'unsafe-inline' 'report-sample'`;
  }
  if (useStaticHashes) {
    const hashTokens = HOSTED_STATIC_SCRIPT_HASHES.length > 0 ? ` ${HOSTED_STATIC_SCRIPT_HASHES.join(" ")}` : "";
    return `script-src 'self'${hashTokens} https://www.googletagmanager.com 'report-sample'`;
  }
  return "script-src 'self' 'report-sample'";
}
__name(resolveScriptSrcDirective, "resolveScriptSrcDirective");
function buildLocalBridgeCspHeader({ nonce = null } = {}) {
  return [
    "default-src 'self'",
    resolveScriptSrcDirective({ nonce, useStaticHashes: false }),
    "style-src 'self' 'unsafe-inline'",
    SHARED_IMG_SRC_DIRECTIVE,
    "font-src 'self' data:",
    LOCAL_BRIDGE_CONNECT_SRC_DIRECTIVE,
    LOCAL_BRIDGE_FRAME_SRC_DIRECTIVE,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    LOCAL_BRIDGE_FRAME_ANCESTORS_DIRECTIVE,
    "form-action 'self'"
  ].join("; ");
}
__name(buildLocalBridgeCspHeader, "buildLocalBridgeCspHeader");

// server/mcpDelivery.mjs
import { spawn as spawn2 } from "node:child_process";
import fs9 from "node:fs";
import path9 from "node:path";
var SAFE_DISPATCH_ID_RE = /^dsp_[a-zA-Z0-9_-]{4,32}$/;
var SAFE_ROUTE_PATH_RE = /^[a-zA-Z0-9/_.-]{1,120}$/;
var ALLOWED_IDE_URI_PROTOCOLS = /* @__PURE__ */ new Set(["cursor:", "claude-cli:", "windsurf:", "codex:"]);
var LOOPBACK_HOSTNAMES = /* @__PURE__ */ new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
function isLoopbackAddress(rawAddr) {
  if (typeof rawAddr !== "string") return false;
  const trimmed = rawAddr.trim();
  if (!trimmed || /[\s/?#@]/.test(trimmed)) return false;
  try {
    const parsed = new URL(`http://${trimmed}`);
    if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
      return false;
    }
    const portNum = Number(parsed.port);
    if (!parsed.port || !Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      return false;
    }
    return LOOPBACK_HOSTNAMES.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}
__name(isLoopbackAddress, "isLoopbackAddress");
function sanitizePlainEnglishPreview(rawText, maxLen = 140) {
  if (typeof rawText !== "string") return "";
  const stripped = rawText.replace(/\$\([^)]*\)/g, " ").replace(/`[^`]*`/g, " ").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/[$`&|;<>\\^%!~"'{}]/g, " ").replace(/\s+/g, " ").trim();
  if (!stripped) return "";
  if (stripped.length <= maxLen) return stripped;
  const cut = stripped.slice(0, Math.max(20, maxLen - 3));
  const lastSpace = cut.lastIndexOf(" ");
  const base = lastSpace > cut.length * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${base.trimEnd()}...`;
}
__name(sanitizePlainEnglishPreview, "sanitizePlainEnglishPreview");
function buildSafeDispatchPrompt({
  dispatchId,
  count = 1,
  routePath,
  noteSummary,
  noteSummaries,
  mode = "single"
} = {}) {
  const cleanId = typeof dispatchId === "string" ? dispatchId.trim() : "";
  if (!SAFE_DISPATCH_ID_RE.test(cleanId)) {
    throw new Error(`Invalid dispatchId for IDE launch: "${String(dispatchId)}"`);
  }
  const safeCount = Number.isInteger(count) && count > 0 ? count : 1;
  const rawRoute = typeof routePath === "string" ? routePath.trim() : "";
  const safeRoute = SAFE_ROUTE_PATH_RE.test(rawRoute) ? rawRoute : "";
  const scopeClause = safeRoute ? ` on ${safeRoute}` : "";
  const noun = safeCount === 1 ? "note" : "notes";
  const cleanSummary = sanitizePlainEnglishPreview(noteSummary, 140);
  const cleanSummaries = Array.isArray(noteSummaries) ? noteSummaries.map((item) => sanitizePlainEnglishPreview(item, 110)).filter(Boolean) : [];
  if (mode === "rollback") {
    const headline = cleanSummary ? `Rollback${scopeClause}: ${cleanSummary}` : `Rollback requested${scopeClause}`;
    return [
      headline,
      "",
      `RepoCanvas rollback dispatch ${cleanId}. Call repocanvas_get_dispatch({ dispatchId: "${cleanId}" }) for the original note, resolution summary, and blast-radius guardrails. Surgically undo ONLY the changes made for this note without affecting connected dependencies, data flows, or unrelated edits, then call repocanvas_resolve_annotation with a concise resolutionNote summarizing what was rolled back.`
    ].join("\n");
  }
  if (mode === "reply" && cleanSummary) {
    return [
      `Reply${scopeClause}: ${cleanSummary}`,
      "",
      `RepoCanvas dispatch ${cleanId}. Call repocanvas_get_dispatch({ dispatchId: "${cleanId}" }) for the full note thread and DOM/source context, continue the fix, then call repocanvas_resolve_annotation with a concise resolutionNote (or repocanvas_reply_annotation if you need clarification; if the user answers in IDE chat instead of RepoCanvas, call repocanvas_reply_annotation with author: "user" and needsReply: false to close the RepoCanvas reply box).`
    ].join("\n");
  }
  if (safeCount > 1) {
    const previewList = cleanSummaries.length > 0 ? cleanSummaries : cleanSummary ? [cleanSummary] : [];
    const maxListed = 5;
    const listed = previewList.slice(0, maxListed).map((item, idx) => `${idx + 1}. ${item}`);
    const remaining = Math.max(0, safeCount - listed.length);
    if (remaining > 0 && listed.length > 0) {
      listed.push(`... (+${remaining} more ${remaining === 1 ? "note" : "notes"})`);
    }
    const header = `RepoCanvas dispatch ${cleanId} (${safeCount} ${noun}${scopeClause}):`;
    const bodyLines = listed.length > 0 ? [header, ...listed, ""] : [header, ""];
    bodyLines.push(
      `Call repocanvas_get_dispatch({ dispatchId: "${cleanId}" }) for full DOM and source context, apply all ${safeCount} fixes, then call repocanvas_resolve_annotation for each with a concise resolutionNote (or repocanvas_reply_annotation to ask a question on a note).`
    );
    return bodyLines.join("\n");
  }
  if (cleanSummary) {
    return [
      `Note${scopeClause}: ${cleanSummary}`,
      "",
      `RepoCanvas dispatch ${cleanId} (${safeCount} ${noun}${scopeClause}). Call repocanvas_get_dispatch({ dispatchId: "${cleanId}" }) for full DOM and source context, apply the fix, then call repocanvas_resolve_annotation with a concise resolutionNote (or repocanvas_reply_annotation to ask a question on the note).`
    ].join("\n");
  }
  return `Apply RepoCanvas visual fix dispatch ${cleanId} (${safeCount} ${noun}${scopeClause}). Call repocanvas_get_dispatch({ dispatchId: "${cleanId}" }) for full DOM and source context, apply the fix, then call repocanvas_resolve_annotation with a concise resolutionNote (or repocanvas_reply_annotation to ask a question on the note).`;
}
__name(buildSafeDispatchPrompt, "buildSafeDispatchPrompt");
function tryDetachedSpawn(spawnImpl, command, args, spawnOptions) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = /* @__PURE__ */ __name((result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    }, "finish");
    try {
      const child = spawnImpl(command, args, spawnOptions);
      if (!child || typeof child.once !== "function") {
        finish({ ok: true });
        return;
      }
      child.once("error", (err) => {
        finish({ ok: false, error: err instanceof Error ? err.message : String(err) });
      });
      child.once("spawn", () => {
        child.unref?.();
        finish({ ok: true });
      });
      timer = setTimeout(() => {
        child.unref?.();
        finish({ ok: true });
      }, 120);
      timer.unref?.();
    } catch (err) {
      finish({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });
}
__name(tryDetachedSpawn, "tryDetachedSpawn");
function findCommandOnPath(names, env = process.env) {
  const rawPath = env.PATH ?? "";
  if (!rawPath) return null;
  const dirs = rawPath.split(path9.delimiter).map((d) => d.trim().replace(/^"+|"+$/g, "")).filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path9.join(dir, name);
      try {
        if (fs9.existsSync(candidate) && fs9.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch {
      }
    }
  }
  return null;
}
__name(findCommandOnPath, "findCommandOnPath");
async function openCustomIdeUri(rawUri, options = {}) {
  let parsed;
  try {
    parsed = new URL(rawUri);
  } catch {
    throw new Error(`Invalid IDE URI: ${String(rawUri)}`);
  }
  if (!ALLOWED_IDE_URI_PROTOCOLS.has(parsed.protocol)) {
    throw new Error(`Refusing disallowed IDE URI protocol: ${parsed.protocol}`);
  }
  const targetUri = parsed.toString();
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const spawnImpl = options.spawnImpl ?? spawn2;
  const baseOpts = { detached: true, stdio: "ignore" };
  if (platform === "win32") {
    const psLiteral = `'${targetUri.replace(/'/g, "''")}'`;
    const psTry = await tryDetachedSpawn(
      spawnImpl,
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-WindowStyle",
        "Hidden",
        "-Command",
        `Start-Process -FilePath ${psLiteral}`
      ],
      { ...baseOpts, windowsHide: true }
    );
    if (psTry.ok) {
      return { opened: true, method: "win32-start-process", uri: targetUri };
    }
    return {
      opened: false,
      method: "win32-start-process",
      reason: psTry.error || "Could not launch Windows IDE URI.",
      uri: targetUri
    };
  }
  if (platform === "linux" && (env.WSL_DISTRO_NAME || env.WSL_INTEROP)) {
    const psLiteral = `'${targetUri.replace(/'/g, "''")}'`;
    const psTry = await tryDetachedSpawn(
      spawnImpl,
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `Start-Process -FilePath ${psLiteral}`
      ],
      baseOpts
    );
    if (psTry.ok) {
      return { opened: true, method: "wsl-host-uri", uri: targetUri };
    }
  }
  if (platform === "darwin") {
    const macTry = await tryDetachedSpawn(spawnImpl, "open", [targetUri], baseOpts);
    return {
      opened: macTry.ok,
      method: "macos-open",
      ...macTry.error ? { reason: macTry.error } : {},
      uri: targetUri
    };
  }
  if (!env.DISPLAY && !env.WAYLAND_DISPLAY) {
    return {
      opened: false,
      method: "headless-fallback",
      reason: "No GUI display detected for IDE deep-link launch.",
      uri: targetUri
    };
  }
  const xdgTry = await tryDetachedSpawn(spawnImpl, "xdg-open", [targetUri], baseOpts);
  return {
    opened: xdgTry.ok,
    method: "linux-xdg-open",
    ...xdgTry.error ? { reason: xdgTry.error } : {},
    uri: targetUri
  };
}
__name(openCustomIdeUri, "openCustomIdeUri");
function resolveVsCodeBinary(explicitBin, platform = process.platform, env = process.env) {
  if (typeof explicitBin === "string" && explicitBin.trim()) {
    return explicitBin.trim();
  }
  const names = platform === "win32" ? ["code.exe", "code.cmd"] : ["code", "code-insiders"];
  return findCommandOnPath(names, env);
}
__name(resolveVsCodeBinary, "resolveVsCodeBinary");
async function launchVsCodeChat({
  vscodeBinPath,
  triggerPrompt,
  repoRoot,
  platform = process.platform,
  env = process.env,
  spawnImpl = spawn2
}) {
  const bin = resolveVsCodeBinary(vscodeBinPath, platform, env);
  if (!bin) {
    return { opened: false, reason: "VS Code CLI binary not found." };
  }
  const args = ["chat", "-m", "agent", triggerPrompt];
  if (repoRoot) {
    args.push("-a", repoRoot);
  }
  const isCmdShim = platform === "win32" && /\.(cmd|bat)$/i.test(bin);
  if (isCmdShim) {
    const safeCmdArgs = ["chat", "-m", "agent", triggerPrompt.replace(/"/g, "'")];
    const quotedArgs = safeCmdArgs.map((a) => `"${a}"`).join(" ");
    const res2 = await tryDetachedSpawn(
      spawnImpl,
      env.ComSpec || "cmd.exe",
      ["/d", "/s", "/c", `"${bin}" ${quotedArgs}`],
      { detached: true, stdio: "ignore", windowsHide: true }
    );
    return { opened: res2.ok, ...res2.error ? { reason: res2.error } : {} };
  }
  const res = await tryDetachedSpawn(spawnImpl, bin, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: true
  });
  return { opened: res.ok, ...res.error ? { reason: res.error } : {} };
}
__name(launchVsCodeChat, "launchVsCodeChat");
async function launchAntigravityConversation({
  triggerPrompt,
  dispatchId,
  count = 1,
  routePath,
  noteSummary,
  mode = "single",
  env = process.env,
  fetchImpl = fetch
} = {}) {
  const lsAddress = typeof env.ANTIGRAVITY_LS_ADDRESS === "string" ? env.ANTIGRAVITY_LS_ADDRESS.trim() : "";
  const csrfToken = typeof env.ANTIGRAVITY_CSRF_TOKEN === "string" ? env.ANTIGRAVITY_CSRF_TOKEN.trim() : "";
  const projectId = typeof env.ANTIGRAVITY_PROJECT_ID === "string" ? env.ANTIGRAVITY_PROJECT_ID.trim() : "";
  if (!lsAddress || !csrfToken || !isLoopbackAddress(lsAddress)) {
    return { opened: false, reason: "Antigravity ConversationService env not available." };
  }
  const safeTitleSuffix = typeof routePath === "string" && SAFE_ROUTE_PATH_RE.test(routePath.trim()) ? routePath.trim() : dispatchId || "note";
  const titlePreview = sanitizePlainEnglishPreview(noteSummary, 56);
  const title = titlePreview ? mode === "rollback" ? `RepoCanvas rollback: ${titlePreview}` : mode === "reply" ? `RepoCanvas reply: ${titlePreview}` : count > 1 ? `RepoCanvas (${count} notes): ${titlePreview}` : `RepoCanvas: ${titlePreview}` : mode === "rollback" ? `RepoCanvas rollback (${safeTitleSuffix})` : count > 1 ? `RepoCanvas (${count} notes on ${safeTitleSuffix})` : `RepoCanvas fix (${safeTitleSuffix})`;
  const body = {
    ...projectId ? { projectId } : {},
    title,
    tags: ["repocanvas"],
    prompt: [{ text: triggerPrompt }]
  };
  try {
    const res = await fetchImpl(
      `http://${lsAddress}/product.v1.ConversationService/CreateConversation`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Connect-Protocol-Version": "1",
          "x-antigravity-csrf-token": csrfToken
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5e3)
      }
    );
    if (!res.ok) {
      return { opened: false, reason: `HTTP ${res.status}` };
    }
    const data = await res.json().catch(() => null);
    const conversationId = typeof data?.conversation?.id === "string" && data.conversation.id.trim() ? data.conversation.id.trim() : void 0;
    return { opened: true, ...conversationId ? { conversationId } : {} };
  } catch (err) {
    return { opened: false, reason: err instanceof Error ? err.message : String(err) };
  }
}
__name(launchAntigravityConversation, "launchAntigravityConversation");
async function deliverDispatchToIde({
  dispatch,
  statusSnapshot,
  repoRoot,
  preferredDeliveryMode: _preferredDeliveryMode,
  vscodeBinPath,
  spawnImpl = spawn2,
  openUriImpl = openCustomIdeUri,
  fetchImpl = fetch,
  platform = process.platform,
  env = process.env
} = {}) {
  if (!statusSnapshot?.isConnected) {
    return {
      ok: false,
      error: "MCP server is not actively connected in your IDE."
    };
  }
  if (!dispatch || !dispatch.id) {
    return {
      ok: false,
      error: "Dispatch record with valid id is required."
    };
  }
  const count = Array.isArray(dispatch.annotationIds) && dispatch.annotationIds.length > 0 ? dispatch.annotationIds.length : 1;
  const triggerPrompt = buildSafeDispatchPrompt({
    dispatchId: dispatch.id,
    count,
    routePath: dispatch.routePath,
    noteSummary: dispatch.noteSummary,
    noteSummaries: dispatch.noteSummaries,
    mode: dispatch.mode
  });
  const liveClients = Array.isArray(statusSnapshot.liveClients) ? statusSnapshot.liveClients : [];
  const dispatchAnnotationIds = Array.isArray(dispatch.annotationIds) ? dispatch.annotationIds.filter((id) => typeof id === "string" && id.trim()) : [];
  const listenerClient = liveClients.find((c) => {
    if (!c?.awaitingNotes) return false;
    const filterIds = Array.isArray(c.awaitingAnnotationIds) ? c.awaitingAnnotationIds : [];
    if (filterIds.length === 0) return false;
    return dispatchAnnotationIds.some((id) => filterIds.includes(id));
  }) ?? liveClients.find((c) => {
    if (!c?.awaitingNotes) return false;
    const filterIds = Array.isArray(c.awaitingAnnotationIds) ? c.awaitingAnnotationIds : [];
    return filterIds.length === 0;
  });
  if (listenerClient) {
    return {
      ok: true,
      deliveryMethod: "live-listener",
      targetClient: listenerClient.clientKind || "unknown",
      triggerPrompt,
      copyTrigger: false,
      message: dispatch.mode === "reply" ? "Pushed reply directly to your open AI chat" : "Pushed directly to your active AI listener"
    };
  }
  const channelClient = liveClients.find((c) => Boolean(c?.capabilities?.supportsClaudeChannel));
  if (channelClient) {
    return {
      ok: true,
      deliveryMethod: "claude-channel",
      targetClient: channelClient.clientKind || "claude-code",
      triggerPrompt,
      copyTrigger: false,
      message: "Pushed directly into Claude Code channel"
    };
  }
  const activeClient = statusSnapshot.activeClient ?? liveClients[0] ?? null;
  const clientKind = activeClient?.clientKind || "unknown";
  if (clientKind === "antigravity") {
    const launch = await launchAntigravityConversation({
      triggerPrompt,
      dispatchId: dispatch.id,
      count,
      routePath: dispatch.routePath,
      noteSummary: dispatch.noteSummary,
      mode: dispatch.mode,
      env,
      fetchImpl
    });
    if (launch.opened) {
      return {
        ok: true,
        deliveryMethod: "antigravity-conversation",
        targetClient: "antigravity",
        ...launch.conversationId ? { conversationId: launch.conversationId } : {},
        triggerPrompt,
        copyTrigger: false,
        message: "Created new Antigravity chat with note dispatch"
      };
    }
  }
  if (clientKind === "cursor") {
    const deepLinkUrl = `cursor://anysphere.cursor-deeplink/prompt?text=${encodeURIComponent(triggerPrompt)}`;
    const launch = await openUriImpl(deepLinkUrl, { platform, env, spawnImpl });
    if (launch.opened) {
      return {
        ok: true,
        deliveryMethod: "cursor-deeplink",
        targetClient: "cursor",
        deepLinkUrl,
        triggerPrompt,
        copyTrigger: false,
        message: "Opened Cursor chat with note dispatch"
      };
    }
  }
  if (clientKind === "vscode") {
    const launch = await launchVsCodeChat({
      vscodeBinPath,
      triggerPrompt,
      repoRoot,
      platform,
      env,
      spawnImpl
    });
    if (launch.opened) {
      return {
        ok: true,
        deliveryMethod: "vscode-chat-cli",
        targetClient: "vscode",
        triggerPrompt,
        copyTrigger: false,
        message: "Opened VS Code Copilot Chat with note dispatch"
      };
    }
  }
  if (clientKind === "claude-code") {
    const params = new URLSearchParams();
    if (repoRoot) params.set("cwd", repoRoot);
    params.set("q", triggerPrompt);
    const deepLinkUrl = `claude-cli://open?${params.toString()}`;
    const launch = await openUriImpl(deepLinkUrl, { platform, env, spawnImpl });
    if (launch.opened) {
      return {
        ok: true,
        deliveryMethod: "claude-cli-deeplink",
        targetClient: "claude-code",
        deepLinkUrl,
        triggerPrompt,
        copyTrigger: false,
        message: "Opened Claude Code with note dispatch"
      };
    }
  }
  if (clientKind === "windsurf") {
    const params = new URLSearchParams();
    if (repoRoot) params.set("folder", repoRoot);
    params.set("prompt", triggerPrompt);
    const deepLinkUrl = `windsurf://cascade/newChat?${params.toString()}`;
    const launch = await openUriImpl(deepLinkUrl, { platform, env, spawnImpl });
    if (launch.opened) {
      return {
        ok: true,
        deliveryMethod: "windsurf-deeplink",
        targetClient: "windsurf",
        deepLinkUrl,
        triggerPrompt,
        copyTrigger: false,
        message: "Opened Windsurf Cascade chat with note dispatch"
      };
    }
  }
  if (clientKind === "codex") {
    const params = new URLSearchParams();
    if (repoRoot) params.set("path", repoRoot);
    params.set("prompt", triggerPrompt);
    const deepLinkUrl = repoRoot ? `codex://open?${params.toString()}` : `codex://chat/new?${params.toString()}`;
    const launch = await openUriImpl(deepLinkUrl, { platform, env, spawnImpl });
    if (launch.opened) {
      return {
        ok: true,
        deliveryMethod: "codex-deeplink",
        targetClient: "codex",
        deepLinkUrl,
        triggerPrompt,
        copyTrigger: false,
        message: "Opened Codex chat with note dispatch"
      };
    }
  }
  return {
    ok: true,
    deliveryMethod: "mcp-inbox-queue",
    targetClient: clientKind,
    triggerPrompt,
    copyTrigger: true,
    message: "Queued in MCP Inbox \u2014 1-line trigger copied (enable Live Push Listener for 0-click push)"
  };
}
__name(deliverDispatchToIde, "deliverDispatchToIde");

// server/projectDevServerManager.mjs
import { execFile as execFile2, spawn as spawn3 } from "node:child_process";
import fs10 from "node:fs";
import http from "node:http";
import net2 from "node:net";
import path10 from "node:path";
var ANSI_ESCAPE_RE = /\x1B\[[0-9;]*[A-Za-z]/g;
var LOCAL_URL_PORT_RE = /https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):(\d+)/gi;
var MAX_LOG_LINES = 40;
var MAX_LOG_BYTES = 8192;
var STATIC_MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".cjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8"
};
var MAX_MANAGED_SERVERS = 4;
var managedServers = /* @__PURE__ */ new Map();
var inflightStartups = /* @__PURE__ */ new Map();
function getLatestManagedServer() {
  let latest = null;
  for (const entry of managedServers.values()) {
    if (!latest || (entry.lastAccessedAt ?? 0) >= (latest.lastAccessedAt ?? 0)) {
      latest = entry;
    }
  }
  return latest;
}
__name(getLatestManagedServer, "getLatestManagedServer");
function recordManagedServer(entry) {
  managedServers.set(entry.key, {
    ...entry,
    lastAccessedAt: Date.now()
  });
}
__name(recordManagedServer, "recordManagedServer");
function findManagedServerByPort(port, excludeKey = "") {
  for (const entry of managedServers.values()) {
    if (entry.port === port && entry.key !== excludeKey) {
      return entry;
    }
  }
  return null;
}
__name(findManagedServerByPort, "findManagedServerByPort");
async function evictOverflowManagedServers(keepKey) {
  while (managedServers.size >= MAX_MANAGED_SERVERS) {
    let oldest = null;
    for (const entry of managedServers.values()) {
      if (entry.key === keepKey) continue;
      if (!oldest || (entry.lastAccessedAt ?? 0) < (oldest.lastAccessedAt ?? 0)) {
        oldest = entry;
      }
    }
    if (!oldest) break;
    managedServers.delete(oldest.key);
    try {
      await oldest.stop();
    } catch {
    }
  }
}
__name(evictOverflowManagedServers, "evictOverflowManagedServers");
function execFileQuiet(bin, args, timeoutMs = 800) {
  return new Promise((resolve) => {
    try {
      execFile2(bin, args, { timeout: timeoutMs, windowsHide: true }, (err, stdout) => {
        if (err) {
          resolve("");
          return;
        }
        resolve(typeof stdout === "string" ? stdout : String(stdout ?? ""));
      });
    } catch {
      resolve("");
    }
  });
}
__name(execFileQuiet, "execFileQuiet");
function normalizeForSubstringMatch(p) {
  return path10.resolve(p).replace(/\\/g, "/").toLowerCase();
}
__name(normalizeForSubstringMatch, "normalizeForSubstringMatch");
async function detectOsPortOwnership(port, targetRoot, appDir, platform = process.platform) {
  const normRoot = normalizeForSubstringMatch(targetRoot);
  const normAppDir = appDir ? normalizeForSubstringMatch(appDir) : normRoot;
  if (platform === "win32") {
    const netstatOut = await execFileQuiet("netstat", ["-ano", "-p", "tcp"], 900);
    if (!netstatOut) return { status: "unknown" };
    const portSuffix = `:${port}`;
    let pid2 = null;
    for (const line of netstatOut.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed.toUpperCase().startsWith("TCP")) continue;
      const parts = trimmed.split(/\s+/);
      if (parts.length < 5) continue;
      const localAddr = parts[1];
      const state = parts[3].toUpperCase();
      if (state === "LISTENING" && localAddr.endsWith(portSuffix)) {
        const parsedPid = Number.parseInt(parts[4], 10);
        if (Number.isInteger(parsedPid) && parsedPid > 0) {
          pid2 = parsedPid;
          break;
        }
      }
    }
    if (!pid2) return { status: "unknown" };
    const cmdLine = (await execFileQuiet(
      "powershell",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid2}').CommandLine`
      ],
      1200
    )).trim();
    if (!cmdLine) return { status: "unknown" };
    const normCmd = cmdLine.replace(/\\/g, "/").toLowerCase();
    if (normCmd.includes(normRoot) || normCmd.includes(normAppDir)) {
      return { status: "same-project", pid: pid2 };
    }
    const drivePathMatches = normCmd.match(/[a-z]:\/[^\s"']+/g) || [];
    const hasOtherWorkspacePath = drivePathMatches.some(
      (candidate) => !candidate.includes("/program files") && !candidate.includes("/windows/") && !candidate.startsWith(normRoot) && !candidate.startsWith(normAppDir)
    );
    if (hasOtherWorkspacePath) {
      return { status: "other-project", pid: pid2 };
    }
    return { status: "unknown", pid: pid2 };
  }
  const lsofPidOut = await execFileQuiet(
    "lsof",
    ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-Fp"],
    800
  );
  const pidMatch = lsofPidOut.match(/^p(\d+)/m);
  if (!pidMatch) return { status: "unknown" };
  const pid = Number.parseInt(pidMatch[1], 10);
  if (!Number.isInteger(pid) || pid <= 0) return { status: "unknown" };
  let procCwd = "";
  if (platform === "linux") {
    try {
      procCwd = fs10.readlinkSync(`/proc/${pid}/cwd`);
    } catch {
      procCwd = "";
    }
  }
  if (!procCwd) {
    const cwdOut = await execFileQuiet("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], 800);
    const cwdMatch = cwdOut.match(/^n(.+)$/m);
    if (cwdMatch) procCwd = cwdMatch[1].trim();
  }
  if (!procCwd) return { status: "unknown", pid };
  if (isPathWithinRoot(targetRoot, procCwd) || isPathWithinRoot(procCwd, targetRoot) || appDir && (isPathWithinRoot(appDir, procCwd) || isPathWithinRoot(procCwd, appDir))) {
    return { status: "same-project", pid, ownerPath: procCwd };
  }
  return { status: "other-project", pid, ownerPath: procCwd };
}
__name(detectOsPortOwnership, "detectOsPortOwnership");
async function checkPortOwnership(port, targetRoot, options = {}) {
  const targetKey = normalizePathKey(targetRoot);
  const otherManaged = findManagedServerByPort(port, targetKey);
  if (otherManaged) {
    return { status: "other-project", ownerPath: otherManaged.repoRoot };
  }
  if (typeof options.checkPortOwnerImpl === "function") {
    try {
      const res = await options.checkPortOwnerImpl({
        port,
        repoRoot: targetRoot,
        appDir: options.appDir ?? targetRoot
      });
      if (res && (res.status === "same-project" || res.status === "other-project" || res.status === "unknown")) {
        return res;
      }
    } catch {
      return { status: "unknown" };
    }
  }
  return detectOsPortOwnership(port, targetRoot, options.appDir ?? targetRoot, options.platform ?? process.platform);
}
__name(checkPortOwnership, "checkPortOwnership");
function normalizePathKey(targetPath) {
  const resolved = path10.resolve(targetPath);
  return process.platform === "win32" || process.platform === "darwin" ? resolved.toLowerCase() : resolved;
}
__name(normalizePathKey, "normalizePathKey");
function sleep2(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
__name(sleep2, "sleep");
function isPathWithinRoot(rootDir, targetPath) {
  const rel = process.platform === "win32" ? path10.relative(rootDir.toLowerCase(), targetPath.toLowerCase()) : path10.relative(rootDir, targetPath);
  return !(rel === ".." || rel.startsWith(`..${path10.sep}`) || rel.startsWith("../") || path10.isAbsolute(rel));
}
__name(isPathWithinRoot, "isPathWithinRoot");
function allocateFreeLoopbackPort2() {
  return new Promise((resolve, reject) => {
    const srv = net2.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close((err) => {
        if (err || !port) reject(err || new Error("Could not allocate free localhost port."));
        else resolve(port);
      });
    });
  });
}
__name(allocateFreeLoopbackPort2, "allocateFreeLoopbackPort");
function isLoopbackPortFree(port) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    const srv = net2.createServer();
    srv.unref();
    srv.once("error", () => resolve(false));
    srv.listen(port, "127.0.0.1", () => {
      srv.close(() => resolve(true));
    });
  });
}
__name(isLoopbackPortFree, "isLoopbackPortFree");
function parseExplicitPortFromCommand(cmdText) {
  if (typeof cmdText !== "string" || !cmdText.trim()) return null;
  const patterns = [
    /--port(?:=|\s+)(\d{2,5})\b/i,
    /(?:^|\s)-p(?:=|\s+)(\d{2,5})\b/,
    /\bPORT\s*=\s*(\d{2,5})\b/
  ];
  for (const re of patterns) {
    const m = cmdText.match(re);
    if (m) {
      const port = Number.parseInt(m[1], 10);
      if (Number.isInteger(port) && port >= 1024 && port <= 65535) {
        return port;
      }
    }
  }
  return null;
}
__name(parseExplicitPortFromCommand, "parseExplicitPortFromCommand");
function detectPackageManager(appDir, repoRoot) {
  const dirs = appDir === repoRoot ? [appDir] : [appDir, repoRoot];
  for (const dir of dirs) {
    if (fs10.existsSync(path10.join(dir, "pnpm-lock.yaml"))) return "pnpm";
    if (fs10.existsSync(path10.join(dir, "yarn.lock"))) return "yarn";
    if (fs10.existsSync(path10.join(dir, "bun.lockb")) || fs10.existsSync(path10.join(dir, "bun.lock"))) {
      return "bun";
    }
  }
  return "npm";
}
__name(detectPackageManager, "detectPackageManager");
function hasInstalledDependencies(appDir, repoRoot, pkg) {
  const dirs = appDir === repoRoot ? [appDir] : [appDir, repoRoot];
  for (const dir of dirs) {
    if (fs10.existsSync(path10.join(dir, "node_modules")) || fs10.existsSync(path10.join(dir, ".pnp.cjs")) || fs10.existsSync(path10.join(dir, ".pnp.mjs"))) {
      return true;
    }
  }
  const depsCount = Object.keys(pkg?.dependencies ?? {}).length + Object.keys(pkg?.devDependencies ?? {}).length;
  return depsCount === 0;
}
__name(hasInstalledDependencies, "hasInstalledDependencies");
function detectProjectLaunchStrategy(repoRoot) {
  const resolvedRoot = path10.resolve(repoRoot);
  const candidateAppDirs = [
    resolvedRoot,
    path10.join(resolvedRoot, "apps", "web"),
    path10.join(resolvedRoot, "web"),
    path10.join(resolvedRoot, "frontend"),
    path10.join(resolvedRoot, "client"),
    path10.join(resolvedRoot, "site")
  ];
  for (const appDir of candidateAppDirs) {
    const pkgPath = path10.join(appDir, "package.json");
    if (!fs10.existsSync(pkgPath)) continue;
    try {
      const pkg = JSON.parse(fs10.readFileSync(pkgPath, "utf8"));
      const scripts = pkg?.scripts && typeof pkg.scripts === "object" ? pkg.scripts : {};
      for (const scriptName of ["dev", "preview", "start", "serve"]) {
        const rawCmd = scripts[scriptName];
        if (typeof rawCmd === "string" && rawCmd.trim()) {
          const cmdText = rawCmd.trim();
          const packageManager = detectPackageManager(appDir, resolvedRoot);
          const hasDependenciesInstalled = hasInstalledDependencies(appDir, resolvedRoot, pkg);
          const explicitPort = parseExplicitPortFromCommand(cmdText);
          return {
            kind: "dev-server",
            repoRoot: resolvedRoot,
            appDir,
            scriptName,
            cmdText,
            packageManager,
            hasDependenciesInstalled,
            explicitPort,
            isRepoCanvasSelf: pkg?.name === "repocanvas"
          };
        }
      }
    } catch {
    }
  }
  const staticCandidates = [
    resolvedRoot,
    path10.join(resolvedRoot, "public"),
    path10.join(resolvedRoot, "dist"),
    path10.join(resolvedRoot, "build"),
    path10.join(resolvedRoot, "out"),
    path10.join(resolvedRoot, "docs")
  ];
  for (const staticDir of staticCandidates) {
    const indexPath = path10.join(staticDir, "index.html");
    try {
      if (fs10.existsSync(indexPath) && fs10.statSync(indexPath).isFile()) {
        return {
          kind: "static-server",
          repoRoot: resolvedRoot,
          appDir: staticDir
        };
      }
    } catch {
    }
  }
  return {
    kind: "no-runnable-app",
    repoRoot: resolvedRoot,
    appDir: resolvedRoot
  };
}
__name(detectProjectLaunchStrategy, "detectProjectLaunchStrategy");
function buildPortArgs(cmdText, port) {
  if (/\bnext\b/i.test(cmdText)) {
    return ["-p", String(port)];
  }
  if (/\b(vite|astro|nuxt|svelte-kit|webpack|parcel|ng|storybook|docusaurus)\b/i.test(cmdText)) {
    return ["--port", String(port)];
  }
  return [];
}
__name(buildPortArgs, "buildPortArgs");
function createLogCollector(onPortDiscovered, excludePorts) {
  const lines = [];
  let totalBytes = 0;
  const pushChunk = /* @__PURE__ */ __name((chunk) => {
    const text = String(chunk ?? "").replace(ANSI_ESCAPE_RE, "");
    LOCAL_URL_PORT_RE.lastIndex = 0;
    let m;
    while ((m = LOCAL_URL_PORT_RE.exec(text)) !== null) {
      const p = Number.parseInt(m[1], 10);
      if (Number.isInteger(p) && p >= 1024 && p <= 65535 && !excludePorts.has(p)) {
        onPortDiscovered?.(p);
      }
    }
    for (const rawLine of text.split(/\r?\n/)) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      lines.push(trimmed);
      totalBytes += Buffer.byteLength(trimmed, "utf8");
      while (lines.length > MAX_LOG_LINES || totalBytes > MAX_LOG_BYTES && lines.length > 1) {
        const removed = lines.shift();
        if (removed) {
          totalBytes -= Buffer.byteLength(removed, "utf8");
        }
      }
    }
  }, "pushChunk");
  return {
    pushChunk,
    getLines: /* @__PURE__ */ __name(() => [...lines], "getLines")
  };
}
__name(createLogCollector, "createLogCollector");
async function isRepoCanvasBridgeUrl(baseUrl, fetchImpl) {
  try {
    const res = await fetchImpl(`${baseUrl}/api/live/status`, {
      signal: AbortSignal.timeout(350)
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data && data.available === true && typeof data.bridgeVersion === "string");
  } catch {
    return false;
  }
}
__name(isRepoCanvasBridgeUrl, "isRepoCanvasBridgeUrl");
function probeTcpReady(host, port, timeoutMs = 350) {
  return new Promise((resolve) => {
    const socket = net2.createConnection({ host, port });
    let settled = false;
    const finish = /* @__PURE__ */ __name((ok) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
      }
      resolve(ok);
    }, "finish");
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}
__name(probeTcpReady, "probeTcpReady");
async function probeHttpReady(url, fetchImpl, options = {}) {
  try {
    if (!options.allowSelfBridge && !options.skipSelfBridgeCheck) {
      if (await isRepoCanvasBridgeUrl(url, fetchImpl)) {
        return false;
      }
    }
    const res = await fetchImpl(`${url}/`, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(options.timeoutMs ?? 550),
      headers: { Accept: "text/html,*/*;q=0.8" }
    });
    await res.body?.cancel?.().catch(() => {
    });
    return res.status >= 200 && res.status < 500;
  } catch {
    return false;
  }
}
__name(probeHttpReady, "probeHttpReady");
async function killChildProcessTree(child, platform = process.platform, spawnImpl = spawn3) {
  if (!child) return;
  try {
    if (child.pid) {
      if (platform === "win32") {
        const killer = spawnImpl("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
          stdio: "ignore",
          windowsHide: true
        });
        await new Promise((resolve) => {
          killer.once?.("exit", resolve);
          killer.once?.("error", resolve);
          setTimeout(resolve, 800).unref?.();
        });
      } else {
        try {
          process.kill(-child.pid, "SIGTERM");
        } catch {
          child.kill?.("SIGTERM");
        }
      }
    } else {
      child.kill?.("SIGTERM");
    }
  } catch {
  }
}
__name(killChildProcessTree, "killChildProcessTree");
function buildSpawnCommand(packageManager, scriptName, portArgs, platform = process.platform) {
  let args;
  if (packageManager === "yarn") {
    args = [scriptName, ...portArgs];
  } else if (packageManager === "bun" || packageManager === "pnpm") {
    args = ["run", scriptName, ...portArgs];
  } else {
    args = ["run", scriptName, ...portArgs.length > 0 ? ["--", ...portArgs] : []];
  }
  const displayCommand = `${packageManager} ${args.join(" ")}`;
  if (platform === "win32") {
    const pmBin = packageManager === "bun" ? "bun" : `${packageManager}.cmd`;
    return {
      bin: "cmd.exe",
      spawnArgs: ["/d", "/s", "/c", `${pmBin} ${args.join(" ")}`],
      displayCommand
    };
  }
  return {
    bin: packageManager,
    spawnArgs: args,
    displayCommand
  };
}
__name(buildSpawnCommand, "buildSpawnCommand");
async function runInstallCommand(appDir, packageManager, options = {}) {
  const platform = options.platform ?? process.platform;
  const spawnImpl = options.spawnImpl ?? spawn3;
  const timeoutMs = options.installTimeoutMs ?? 12e4;
  const logs = createLogCollector(null, /* @__PURE__ */ new Set());
  const pmBin = platform === "win32" ? packageManager === "bun" ? "bun" : `${packageManager}.cmd` : packageManager;
  const child = platform === "win32" ? spawnImpl("cmd.exe", ["/d", "/s", "/c", `${pmBin} install`], {
    cwd: appDir,
    env: { ...options.env ?? process.env, CI: "1", FORCE_COLOR: "0" },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  }) : spawnImpl(packageManager, ["install"], {
    cwd: appDir,
    env: { ...options.env ?? process.env, CI: "1", FORCE_COLOR: "0" },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"]
  });
  child.stdout?.on("data", (chunk) => logs.pushChunk(chunk));
  child.stderr?.on("data", (chunk) => logs.pushChunk(chunk));
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      void killChildProcessTree(child, platform, spawnImpl).finally(() => {
        resolve({
          ok: false,
          reason: `Timed out running "${packageManager} install".`,
          logs: logs.getLines()
        });
      });
    }, timeoutMs);
    timer.unref?.();
    child.once("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: false,
        reason: err?.message || `Could not run "${packageManager} install".`,
        logs: logs.getLines()
      });
    });
    child.once("exit", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve({ ok: true, logs: logs.getLines() });
      } else {
        resolve({
          ok: false,
          reason: `"${packageManager} install" exited with code ${code ?? "unknown"}.`,
          logs: logs.getLines()
        });
      }
    });
  });
}
__name(runInstallCommand, "runInstallCommand");
async function startStaticServer(strategy, options = {}) {
  const staticRoot = path10.resolve(strategy.appDir);
  const indexHtmlPath = path10.join(staticRoot, "index.html");
  const server = http.createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.statusCode = 405;
      res.end("Method not allowed");
      return;
    }
    let reqPathname = "/";
    try {
      const parsed = new URL(req.url || "/", "http://127.0.0.1");
      reqPathname = decodeURIComponent(parsed.pathname);
    } catch {
      res.statusCode = 400;
      res.end("Bad request");
      return;
    }
    const rel = reqPathname.replace(/^\/+/, "");
    let candidate = rel ? path10.resolve(staticRoot, rel) : indexHtmlPath;
    if (!isPathWithinRoot(staticRoot, candidate)) {
      res.statusCode = 403;
      res.end("Forbidden");
      return;
    }
    try {
      if (fs10.existsSync(candidate) && fs10.statSync(candidate).isDirectory()) {
        candidate = path10.join(candidate, "index.html");
      }
    } catch {
    }
    let fileToServe = null;
    if (fs10.existsSync(candidate)) {
      try {
        if (fs10.statSync(candidate).isFile()) {
          fileToServe = candidate;
        }
      } catch {
      }
    }
    if (!fileToServe) {
      const hasExt = path10.extname(reqPathname) !== "";
      const acceptsHtml = String(req.headers.accept || "").includes("text/html");
      if ((!hasExt || acceptsHtml) && fs10.existsSync(indexHtmlPath)) {
        fileToServe = indexHtmlPath;
      }
    }
    if (!fileToServe) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end("Not found");
      return;
    }
    const ext = path10.extname(fileToServe).toLowerCase();
    const contentType = STATIC_MIME_TYPES[ext] || "application/octet-stream";
    res.statusCode = 200;
    res.setHeader("Content-Type", contentType);
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs10.readFile(fileToServe, (err, buf) => {
      if (err) {
        res.statusCode = 500;
        res.end("Internal server error");
        return;
      }
      res.end(buf);
    });
  });
  const listenPort = options.portOverride ?? 0;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(listenPort, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : 0;
  const url = `http://127.0.0.1:${actualPort}`;
  const key = normalizePathKey(strategy.repoRoot);
  const stop = /* @__PURE__ */ __name(async () => {
    const current = managedServers.get(key);
    if (current?.httpServer === server) {
      managedServers.delete(key);
    }
    await new Promise((resolve) => {
      try {
        server.close(() => resolve());
      } catch {
        resolve();
      }
    });
  }, "stop");
  recordManagedServer({
    key,
    repoRoot: strategy.repoRoot,
    appDir: staticRoot,
    url,
    port: actualPort,
    mode: "static-server",
    command: "Built-in static server",
    child: null,
    httpServer: server,
    stop
  });
  return {
    ok: true,
    status: "ready",
    url,
    port: actualPort,
    mode: "static-server",
    command: "Built-in static server",
    appDir: staticRoot,
    reused: false
  };
}
__name(startStaticServer, "startStaticServer");
async function startDevServerProcess(strategy, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const spawnImpl = options.spawnImpl ?? spawn3;
  const platform = options.platform ?? process.platform;
  const excludePorts = new Set(options.excludePorts ?? []);
  const bootTimeoutMs = options.bootTimeoutMs ?? 25e3;
  if (!strategy.hasDependenciesInstalled) {
    if (options.installIfMissing !== true) {
      return {
        ok: false,
        status: "missing-dependencies",
        reason: "Dependencies are not installed yet (node_modules is missing).",
        appDir: strategy.appDir,
        packageManager: strategy.packageManager,
        suggestedCommand: `${strategy.packageManager} install`
      };
    }
    const installRes = await runInstallCommand(strategy.appDir, strategy.packageManager, options);
    if (!installRes.ok) {
      return {
        ok: false,
        status: "error",
        reason: installRes.reason,
        logs: installRes.logs,
        command: `${strategy.packageManager} install`,
        appDir: strategy.appDir
      };
    }
  }
  const preferredPort = typeof options.preferredPort === "number" && Number.isInteger(options.preferredPort) && options.preferredPort >= 1024 && options.preferredPort <= 65535 && !excludePorts.has(options.preferredPort) && await isLoopbackPortFree(options.preferredPort) ? options.preferredPort : null;
  const port = options.portOverride ?? preferredPort ?? await allocateFreeLoopbackPort2();
  const portArgs = buildPortArgs(strategy.cmdText, port);
  const { bin, spawnArgs, displayCommand } = buildSpawnCommand(
    strategy.packageManager,
    strategy.scriptName,
    portArgs,
    platform
  );
  const candidatePorts = /* @__PURE__ */ new Set([port]);
  if (strategy.explicitPort && !excludePorts.has(strategy.explicitPort) && strategy.explicitPort > 0) {
    candidatePorts.add(strategy.explicitPort);
  }
  const logs = createLogCollector((discoveredPort) => {
    candidatePorts.add(discoveredPort);
  }, excludePorts);
  const childEnv = {
    ...options.env ?? process.env,
    PORT: String(port),
    HOST: "127.0.0.1",
    BROWSER: "none",
    FORCE_COLOR: "0"
  };
  const spawnOpts = platform === "win32" ? {
    cwd: strategy.appDir,
    env: childEnv,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  } : {
    cwd: strategy.appDir,
    env: childEnv,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"]
  };
  let child;
  try {
    child = spawnImpl(bin, spawnArgs, spawnOpts);
  } catch (err) {
    return {
      ok: false,
      status: "error",
      reason: err?.message || `Failed to spawn "${displayCommand}".`,
      logs: logs.getLines(),
      command: displayCommand,
      appDir: strategy.appDir
    };
  }
  let exitedState = null;
  child.stdout?.on("data", (chunk) => logs.pushChunk(chunk));
  child.stderr?.on("data", (chunk) => logs.pushChunk(chunk));
  child.once?.("exit", (code, signal) => {
    exitedState = { code, signal };
  });
  child.once?.("error", (err) => {
    exitedState = { error: err };
  });
  const key = normalizePathKey(strategy.repoRoot);
  const stop = /* @__PURE__ */ __name(async () => {
    const current = managedServers.get(key);
    if (current?.child === child) {
      managedServers.delete(key);
    }
    await killChildProcessTree(child, platform, spawnImpl);
  }, "stop");
  const deadline = Date.now() + bootTimeoutMs;
  while (Date.now() < deadline) {
    if (exitedState) {
      await sleep2(40);
      return {
        ok: false,
        status: "error",
        reason: exitedState.error?.message || "Dev server exited before starting.",
        logs: logs.getLines(),
        command: displayCommand,
        appDir: strategy.appDir
      };
    }
    for (const candidatePort of Array.from(candidatePorts)) {
      if (excludePorts.has(candidatePort)) continue;
      for (const host of ["127.0.0.1", "localhost"]) {
        const candidateUrl = `http://${host}:${candidatePort}`;
        const ready = typeof options.fetchImpl === "function" ? await probeHttpReady(candidateUrl, fetchImpl, {
          allowSelfBridge: strategy.isRepoCanvasSelf,
          skipSelfBridgeCheck: true,
          timeoutMs: 500
        }) : await probeTcpReady(host, candidatePort, 350);
        if (ready && !exitedState) {
          recordManagedServer({
            key,
            repoRoot: strategy.repoRoot,
            appDir: strategy.appDir,
            url: candidateUrl,
            port: candidatePort,
            mode: "dev-server",
            command: displayCommand,
            child,
            httpServer: null,
            stop
          });
          child.once?.("exit", () => {
            const current = managedServers.get(key);
            if (current?.child === child) {
              managedServers.delete(key);
            }
          });
          const occupiedExplicitPort = typeof options.occupiedExplicitPort === "number" && options.occupiedExplicitPort !== candidatePort ? options.occupiedExplicitPort : null;
          return {
            ok: true,
            status: "ready",
            url: candidateUrl,
            port: candidatePort,
            mode: "dev-server",
            command: displayCommand,
            appDir: strategy.appDir,
            reused: false,
            ...occupiedExplicitPort ? {
              portFallbackNotice: `Port ${occupiedExplicitPort} is already in use by another project, so RepoCanvas started this app on port ${candidatePort}.`
            } : {}
          };
        }
      }
    }
    await sleep2(250);
  }
  await stop();
  return {
    ok: false,
    status: "error",
    reason: `Timed out waiting for dev server (${displayCommand}).`,
    logs: logs.getLines(),
    command: displayCommand,
    appDir: strategy.appDir
  };
}
__name(startDevServerProcess, "startDevServerProcess");
async function performEnsureProjectDevServer(resolvedRoot, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const effectiveExcludePorts = new Set(options.excludePorts ?? []);
  const key = normalizePathKey(resolvedRoot);
  for (const entry of managedServers.values()) {
    if (entry.key !== key && typeof entry.port === "number") {
      effectiveExcludePorts.add(entry.port);
    }
  }
  const existingManaged = managedServers.get(key);
  if (existingManaged) {
    if (!options.forceRestart) {
      let healthy = false;
      if (existingManaged.child) {
        const childAlive = existingManaged.child.exitCode === null && !existingManaged.child.killed;
        if (childAlive) {
          if (typeof options.fetchImpl === "function") {
            healthy = await probeHttpReady(existingManaged.url, fetchImpl, {
              allowSelfBridge: true,
              timeoutMs: 2500
            });
          } else {
            let parsedHost = "127.0.0.1";
            try {
              parsedHost = new URL(existingManaged.url).hostname || "127.0.0.1";
            } catch {
              parsedHost = "127.0.0.1";
            }
            healthy = await probeTcpReady(parsedHost, existingManaged.port, 500);
            if (!healthy) {
              healthy = await probeHttpReady(existingManaged.url, fetchImpl, {
                allowSelfBridge: true,
                timeoutMs: 2500
              });
            }
          }
        }
      } else if (existingManaged.httpServer) {
        healthy = Boolean(existingManaged.httpServer.listening) || await probeTcpReady("127.0.0.1", existingManaged.port, 500);
      } else {
        healthy = await probeHttpReady(existingManaged.url, fetchImpl, {
          allowSelfBridge: true,
          timeoutMs: 2500
        });
      }
      if (healthy) {
        existingManaged.lastAccessedAt = Date.now();
        return {
          ok: true,
          status: "ready",
          url: existingManaged.url,
          port: existingManaged.port,
          mode: existingManaged.mode,
          command: existingManaged.command,
          appDir: existingManaged.appDir,
          reused: true
        };
      }
    }
    await stopManagedProjectServer(existingManaged.repoRoot);
  }
  await evictOverflowManagedServers(key);
  const strategy = detectProjectLaunchStrategy(resolvedRoot);
  let occupiedExplicitPort = null;
  if (strategy.kind === "dev-server" && strategy.explicitPort) {
    if (effectiveExcludePorts.has(strategy.explicitPort)) {
      occupiedExplicitPort = strategy.explicitPort;
    } else {
      for (const host of ["127.0.0.1", "localhost"]) {
        const existingUrl = `http://${host}:${strategy.explicitPort}`;
        const alive = await probeHttpReady(existingUrl, fetchImpl, {
          allowSelfBridge: strategy.isRepoCanvasSelf,
          timeoutMs: 500
        });
        if (alive) {
          const ownership = await checkPortOwnership(strategy.explicitPort, resolvedRoot, {
            ...options,
            appDir: strategy.appDir
          });
          if (ownership.status !== "same-project") {
            effectiveExcludePorts.add(strategy.explicitPort);
            occupiedExplicitPort = strategy.explicitPort;
            break;
          }
          return {
            ok: true,
            status: "ready",
            url: existingUrl,
            port: strategy.explicitPort,
            mode: "existing-server",
            command: "Connected to running dev server",
            appDir: strategy.appDir,
            reused: true
          };
        }
      }
    }
  }
  const launchOptions = {
    ...options,
    excludePorts: Array.from(effectiveExcludePorts),
    ...occupiedExplicitPort ? { occupiedExplicitPort } : {}
  };
  if (strategy.kind === "dev-server") {
    return startDevServerProcess(strategy, launchOptions);
  }
  if (strategy.kind === "static-server") {
    return startStaticServer(strategy, launchOptions);
  }
  return {
    ok: false,
    status: "no-runnable-app",
    reason: "No web dev script (dev, start, preview) or index.html was found in this folder.",
    appDir: resolvedRoot
  };
}
__name(performEnsureProjectDevServer, "performEnsureProjectDevServer");
async function ensureProjectDevServer(folderPath, options = {}) {
  if (typeof folderPath !== "string" || !folderPath.trim()) {
    return {
      ok: false,
      status: "error",
      reason: "Missing project folder path."
    };
  }
  const resolvedRoot = path10.resolve(folderPath.trim());
  try {
    if (!fs10.existsSync(resolvedRoot) || !fs10.statSync(resolvedRoot).isDirectory()) {
      return {
        ok: false,
        status: "error",
        reason: `Project folder does not exist: ${resolvedRoot}`
      };
    }
  } catch {
    return {
      ok: false,
      status: "error",
      reason: `Could not access project folder: ${resolvedRoot}`
    };
  }
  const key = normalizePathKey(resolvedRoot);
  if (inflightStartups.has(key) && !options.forceRestart) {
    return inflightStartups.get(key);
  }
  const startupPromise = performEnsureProjectDevServer(resolvedRoot, options).finally(() => {
    if (inflightStartups.get(key) === startupPromise) {
      inflightStartups.delete(key);
    }
  });
  inflightStartups.set(key, startupPromise);
  return startupPromise;
}
__name(ensureProjectDevServer, "ensureProjectDevServer");
async function stopManagedProjectServer(folderPath) {
  let target = null;
  if (typeof folderPath === "string" && folderPath.trim()) {
    const key = normalizePathKey(folderPath.trim());
    target = managedServers.get(key) ?? null;
  } else {
    target = getLatestManagedServer();
  }
  if (!target) return false;
  managedServers.delete(target.key);
  await target.stop();
  return true;
}
__name(stopManagedProjectServer, "stopManagedProjectServer");
async function stopAllManagedProjectServers() {
  const entries = Array.from(managedServers.values());
  managedServers.clear();
  await Promise.all(
    entries.map(async (entry) => {
      try {
        await entry.stop();
      } catch {
      }
    })
  );
}
__name(stopAllManagedProjectServers, "stopAllManagedProjectServers");
function listManagedProjectServers() {
  return Array.from(managedServers.values()).map((entry) => ({
    repoRoot: entry.repoRoot,
    appDir: entry.appDir,
    url: entry.url,
    port: entry.port,
    mode: entry.mode,
    command: entry.command
  }));
}
__name(listManagedProjectServers, "listManagedProjectServers");

// server/siteProxy.mjs
import crypto7 from "node:crypto";
import http2 from "node:http";
import https from "node:https";
import net3 from "node:net";
import tls from "node:tls";

// server/siteBridgeScript.mjs
function buildSiteBridgeScript() {
  return `(function () {
  if (typeof window === 'undefined' || window.__REPOCANVAS_BRIDGE_ACTIVE__) return;
  window.__REPOCANVAS_BRIDGE_ACTIVE__ = true;

  // Strip internal RepoCanvas hard-reload cache-buster param so client routers see a clean URL
  try {
    if (
      window.location &&
      typeof window.location.search === 'string' &&
      window.location.search.indexOf('__rc_reload=') !== -1 &&
      window.history &&
      typeof window.history.replaceState === 'function'
    ) {
      var cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('__rc_reload');
      window.history.replaceState(
        window.history.state,
        '',
        cleanUrl.pathname + cleanUrl.search + cleanUrl.hash
      );
    }
  } catch (e) {}

  var SOURCE = 'repocanvas-bridge';
  var SENSITIVE_KEY_RE = /token|pass|secret|auth|key|cookie|session|jwt|bearer|ssn|card|cvv|code|state|nonce/i;
  var AUTO_ID_RE = /^(:r[0-9a-z]+:|radix-|headlessui-|react-aria-)/i;
  var DECORATIVE_TAGS = {
    SVG: 1, PATH: 1, USE: 1, CIRCLE: 1, RECT: 1, LINE: 1, POLYGON: 1, POLYLINE: 1,
    G: 1, SPAN: 1, I: 1, B: 1, STRONG: 1, EM: 1, SMALL: 1, IMG: 1, PICTURE: 1
  };
  var INTERACTIVE_OR_LANDMARK_RE = /^(BUTTON|A|INPUT|SELECT|TEXTAREA|FORM|LABEL|H1|H2|H3|H4|H5|H6)$/;
  var CONTAINER_RE = /^(SECTION|MAIN|FORM|HEADER|NAV|FOOTER|ARTICLE|ASIDE)$/;
  var WRAPPER_NAME_RE = /^(ForwardRef|Memo|Slot|Context|Provider|Consumer|Anonymous|Suspense|Fragment)/i;

  var TOP_LEVEL_AUTH_HANDSHAKE_RE = /^\\/(?:login|log-in|signin|sign-in|oauth|sso|__clerk|auth\\/callback|auth\\/v1\\/(?:token|callback|authorize|otp|magiclink|verify))(?:\\/|$)/i;
  var API_AUTH_HANDSHAKE_RE = /^\\/api\\/auth(?:\\/(?:signin|sign-in|login|log-in|callback|session|csrf|providers|token|refresh|verify|magic-link|otp|passkey|webauthn|two-factor|error)(?:\\/|$)|\\/?$)/i;
  var EXTERNAL_OAUTH_HOST_RE = /(?:accounts\\.google\\.com|github\\.com\\/login|appleid\\.apple\\.com|login\\.microsoftonline\\.com|auth0\\.com|clerk\\.|okta\\.com|supabase\\.co\\/auth)/i;
  var AUTH_STORAGE_KEY_RE = /^(?:sb-[a-z0-9_-]+-auth-token|clerk[-_.:]|@@auth0spajs@@|firebase:authUser:)|(?:^|[_.:-])(?:auth|session|jwt|bearer|supabase|clerk|auth0|token)(?:$|[_.:-])|(?:access|id|refresh|auth|session|csrf)Token$/i;

  var annotateArmed = false;
  var annotateScrollLocked = false;
  var activeAnnotateDrag = false;
  var activeAltDrag = false;
  var rafHoverMovePending = false;
  var rafHoverScrollPending = false;
  var latestHoverMovePayload = null;
  var suppressContextUntil = 0;
  var lastTrigger = null;
  var policyMeta = typeof document !== 'undefined' && document.querySelector
    ? document.querySelector('meta[name="rc-backend-policy"]')
    : null;
  var backendPolicy = policyMeta && policyMeta.getAttribute('content') === 'navigate-only'
    ? 'navigate-only'
    : 'run-backend';
  var personaMeta = typeof document !== 'undefined' && document.querySelector
    ? document.querySelector('meta[name="rc-persona"]')
    : null;
  var activePersona = personaMeta ? (personaMeta.getAttribute('content') || 'guest') : 'guest';
  var appliedPersonaCookieKeys = [];
  var personaSyncTimer = null;
  var personaStateTimer = null;
  var rawOrigFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  var rawOrigSetItem = typeof Storage !== 'undefined' && Storage.prototype && Storage.prototype.setItem
    ? Storage.prototype.setItem
    : null;
  var rawOrigRemoveItem = typeof Storage !== 'undefined' && Storage.prototype && Storage.prototype.removeItem
    ? Storage.prototype.removeItem
    : null;
  var pendingPausedCalls = {};
  var pendingPausedOrder = [];
  var pausedSeq = 0;
  var bypassingPause = false;
  var watchedAnchors = [];
  var rafScrollPending = false;
  var linksTimer = null;
  var highlightEl = null;
  var activeHighlightSpec = null;

  function isAllowedLocalParentOrigin(origin) {
    if (!origin || typeof origin !== 'string') return false;
    var trimmed = origin.trim();
    if (!trimmed || trimmed.toLowerCase() === 'null') return false;
    if (/^(?:vscode-webview|vscode-file|app|file):/i.test(trimmed)) return true;
    return /^https?:\\/\\/(?:localhost|127\\.0\\.0\\.1|\\[::1\\])(?::\\d+)?$/i.test(trimmed);
  }

  var trustedParentOrigin = (function resolveInitialParentOrigin() {
    try {
      if (typeof document !== 'undefined' && document.querySelector) {
        var pMeta = document.querySelector('meta[name="rc-parent-origin"]');
        var metaVal = pMeta && pMeta.getAttribute('content');
        if (metaVal && isAllowedLocalParentOrigin(metaVal)) {
          return metaVal.trim();
        }
      }
      if (typeof document !== 'undefined' && document.referrer) {
        var refOrigin = new URL(document.referrer).origin;
        if (refOrigin && refOrigin !== window.location.origin && isAllowedLocalParentOrigin(refOrigin)) {
          return refOrigin;
        }
      }
    } catch (_e) {}
    return '';
  })();

  function post(type, payload) {
    try {
      if (window.parent && window.parent !== window) {
        var isSrcDoc = window.location.origin === 'null' || window.location.protocol === 'about:';
        var targetOrigin = trustedParentOrigin;
        if (!targetOrigin) {
          if (isSrcDoc || type === 'rc:bridge-ready') {
            targetOrigin = '*';
          } else {
            return;
          }
        }
        var msg = { source: SOURCE, type: type };
        if (payload && typeof payload === 'object') {
          var keys = Object.keys(payload);
          for (var i = 0; i < keys.length; i++) {
            msg[keys[i]] = payload[keys[i]];
          }
        }
        window.parent.postMessage(msg, targetOrigin);
      }
    } catch (_err) {
      // Ignore cross-origin posting failures when not embedded
    }
  }

  function cleanText(raw, maxLen) {
    if (!raw || typeof raw !== 'string') return undefined;
    var s = raw.replace(/\\s+/g, ' ').trim();
    if (!s) return undefined;
    return s.length > maxLen ? s.slice(0, maxLen - 1) + '\u2026' : s;
  }

  function isBridgeNode(el) {
    if (!el || el.nodeType !== 1) return false;
    return el.getAttribute('data-rc-bridge-ui') === '1' || Boolean(el.closest && el.closest('[data-rc-bridge-ui="1"]'));
  }

  function escapeCssIdent(str) {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
      return CSS.escape(str);
    }
    return String(str).replace(/([^a-zA-Z0-9_-])/g, '\\\\$1');
  }

  function isUniqueSelector(sel, targetEl) {
    if (!sel) return false;
    try {
      var matches = document.querySelectorAll(sel);
      return matches.length === 1 && matches[0] === targetEl;
    } catch (_e) {
      return false;
    }
  }

  function buildCssSelector(el) {
    if (!el || el.nodeType !== 1) return 'body';
    var testId = el.getAttribute('data-testid') || el.getAttribute('data-test-id');
    if (testId) {
      var testIdSel = '[data-testid="' + testId.replace(/"/g, '\\\\"') + '"]';
      if (isUniqueSelector(testIdSel, el)) return testIdSel;
    }
    if (el.id && !AUTO_ID_RE.test(el.id)) {
      var idSel = '#' + escapeCssIdent(el.id);
      if (isUniqueSelector(idSel, el)) return idSel;
    }
    var nameAttr = el.getAttribute('name');
    if (nameAttr && /^(INPUT|SELECT|TEXTAREA|BUTTON|FORM)$/.test(el.tagName)) {
      var nameSel = el.tagName.toLowerCase() + '[name="' + nameAttr.replace(/"/g, '\\\\"') + '"]';
      if (isUniqueSelector(nameSel, el)) return nameSel;
    }
    var parts = [];
    var cur = el;
    var depth = 0;
    while (cur && cur.nodeType === 1 && depth < 16) {
      var tag = cur.tagName.toLowerCase();
      if (tag === 'html') break;
      if (cur.id && !AUTO_ID_RE.test(cur.id)) {
        parts.unshift('#' + escapeCssIdent(cur.id));
        if (isUniqueSelector(parts.join(' > '), el)) break;
      } else {
        var curTestId = cur.getAttribute ? (cur.getAttribute('data-testid') || cur.getAttribute('data-test-id')) : null;
        if (curTestId && depth > 0) {
          parts.unshift('[data-testid="' + curTestId.replace(/"/g, '\\\\"') + '"]');
          if (isUniqueSelector(parts.join(' > '), el)) break;
        } else {
          var part = tag;
          if (cur.parentElement) {
            var siblings = cur.parentElement.children;
            var sameTagCount = 0;
            var idx = 0;
            for (var i = 0; i < siblings.length; i++) {
              if (siblings[i].tagName === cur.tagName) {
                sameTagCount++;
                if (siblings[i] === cur) idx = sameTagCount;
              }
            }
            if (sameTagCount > 1) {
              part += ':nth-of-type(' + idx + ')';
            }
          }
          parts.unshift(part);
          if (depth >= 1 && isUniqueSelector(parts.join(' > '), el)) break;
        }
      }
      if (tag === 'body') break;
      cur = cur.parentElement;
      depth++;
    }
    return parts.join(' > ') || el.tagName.toLowerCase();
  }

  function buildDomPath(el) {
    var parts = [];
    var cur = el;
    var depth = 0;
    while (cur && cur.nodeType === 1 && depth < 5) {
      var tag = cur.tagName.toLowerCase();
      if (tag === 'html' || tag === 'body') break;
      var label = tag;
      if (cur.id && !AUTO_ID_RE.test(cur.id)) {
        label += '#' + cur.id;
      } else if (cur.getAttribute('data-testid')) {
        label += '[data-testid="' + cur.getAttribute('data-testid') + '"]';
      }
      parts.unshift(label);
      cur = cur.parentElement;
      depth++;
    }
    return parts.join(' > ') || 'body';
  }

  function extractAccessibleName(el) {
    if (!el || el.nodeType !== 1) return undefined;
    var aria = el.getAttribute('aria-label');
    if (aria) return cleanText(aria, 72);
    if (el.tagName === 'INPUT') {
      var inpType = (el.getAttribute('type') || '').toLowerCase();
      if ((inpType === 'submit' || inpType === 'button' || inpType === 'reset') && el.getAttribute('value')) {
        return cleanText(el.getAttribute('value'), 72);
      }
    }
    if (el.id) {
      try {
        var lbl = document.querySelector('label[for="' + escapeCssIdent(el.id) + '"]');
        if (lbl && lbl.textContent) return cleanText(lbl.textContent, 72);
      } catch (_e) {
        // Ignore invalid selector
      }
    }
    var closestLabel = el.closest && el.closest('label');
    if (closestLabel && closestLabel !== el && closestLabel.textContent) {
      return cleanText(closestLabel.textContent, 72);
    }
    var placeholder = el.getAttribute('placeholder');
    if (placeholder) return cleanText(placeholder, 72);
    var title = el.getAttribute('title') || el.getAttribute('alt');
    if (title) return cleanText(title, 72);
    return cleanText(el.innerText || el.textContent, 72);
  }

  function resolveFormSubmitControl(form, submitter) {
    if (submitter && submitter.nodeType === 1 && !isBridgeNode(submitter)) {
      return submitter;
    }
    if (form && form.querySelector) {
      try {
        var btn = form.querySelector('button[type="submit"], input[type="submit"], button:not([type])');
        if (btn && !isBridgeNode(btn)) return btn;
      } catch (_e) {}
    }
    return form;
  }

  function isElementVisibleForHighlight(el) {
    if (!el || el.nodeType !== 1 || isBridgeNode(el)) return false;
    if (el.isConnected === false) return false;
    if (typeof el.getBoundingClientRect === 'function') {
      var r = el.getBoundingClientRect();
      if (!r || r.width <= 0 || r.height <= 0) return false;
    }
    var cur = el;
    while (cur && cur.nodeType === 1 && cur.tagName !== 'HTML') {
      if (typeof cur.getAttribute === 'function') {
        if (
          (cur.hasAttribute && (cur.hasAttribute('hidden') || cur.hasAttribute('inert'))) ||
          cur.getAttribute('aria-hidden') === 'true'
        ) {
          return false;
        }
      }
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        try {
          var cs = window.getComputedStyle(cur);
          if (cs) {
            if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') {
              return false;
            }
            if (cs.opacity !== '' && parseFloat(cs.opacity) <= 0.01) {
              return false;
            }
          }
        } catch (_e) {}
      }
      cur = cur.parentElement;
    }
    return true;
  }

  function escapeRegexStr(s) {
    return String(s).replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
  }

  function hasWholePhraseOrWordMatch(haystack, needle) {
    if (!haystack || !needle) return false;
    if (haystack === needle) return true;
    if (needle.length < 4) return false;
    try {
      var re = new RegExp('(?:^|[^a-z0-9])' + escapeRegexStr(needle) + '(?:$|[^a-z0-9])');
      return re.test(haystack);
    } catch (_e) {
      return false;
    }
  }

  function detectPositionMode(el) {
    var cur = el;
    while (cur && cur.nodeType === 1) {
      try {
        var pos = window.getComputedStyle(cur).position;
        if (pos === 'fixed' || pos === 'sticky') return 'fixed';
      } catch (_e) {
        // Ignore computed style issues
      }
      cur = cur.parentElement;
    }
    return 'document';
  }

  function parseStackSource(stackStr) {
    if (!stackStr || typeof stackStr !== 'string') return undefined;
    var lines = stackStr.split(/\\r?\\n/);
    for (var i = 0; i < lines.length; i++) {
      var rawLine = lines[i];
      if (
        !rawLine ||
        rawLine.indexOf('node_modules') !== -1 ||
        rawLine.indexOf('__rc_bridge') !== -1 ||
        rawLine.indexOf('next/dist') !== -1 ||
        rawLine.indexOf('react-dom') !== -1
      ) {
        continue;
      }
      var line = rawLine;
      try {
        line = decodeURIComponent(rawLine);
      } catch (_e) {}
      var cleanedLine = line
        .replace(/^\\s*at\\s+(?:async\\s+)?(?:[^\\s(]+\\s+\\()?/, '')
        .replace(/^\\s*[^@\\s]+@/, '')
        .replace(/\\)\\s*$/, '')
        .trim();
      var match = cleanedLine.match(
        /^(?:https?:\\/\\/[^\\/\\s)]+|file:\\/\\/\\/?|webpack-internal:\\/\\/\\/)?(?:\\[project\\])?((?:[a-zA-Z]:)?[^():\\n?*"]+\\.(?:tsx|jsx|ts|js))(?:\\?[^:\\s)]*)?:(\\d+):(\\d+)/
      );
      if (match) {
        return {
          fileName: match[1],
          lineNumber: Number(match[2]) || undefined,
          columnNumber: Number(match[3]) || undefined
        };
      }
    }
    return undefined;
  }

  function normalizeSourcePath(rawPath) {
    if (!rawPath || typeof rawPath !== 'string') return '';
    var p = rawPath;
    try { p = decodeURIComponent(p); } catch (_e) {}
    p = p.replace(/\\\\/g, '/');
    var qIdx = p.indexOf('?');
    if (qIdx !== -1) p = p.slice(0, qIdx);
    var hIdx = p.indexOf('#');
    if (hIdx !== -1) p = p.slice(0, hIdx);
    while (p.indexOf('./') === 0 || p.charAt(0) === '/') {
      p = p.indexOf('./') === 0 ? p.slice(2) : p.slice(1);
    }
    return p.toLowerCase();
  }

  function endsWithPathBoundary(longer, shorter) {
    return longer.length > shorter.length && longer.slice(longer.length - shorter.length - 1) === '/' + shorter;
  }

  function sourcePathMatches(candidatePath, targetFile) {
    var cand = normalizeSourcePath(candidatePath);
    var targ = normalizeSourcePath(targetFile);
    if (!cand || !targ) return false;
    if (cand === targ) return true;
    return endsWithPathBoundary(cand, targ) || endsWithPathBoundary(targ, cand);
  }

  function extractElementFiberSources(el) {
    if (!el || el.nodeType !== 1) return [];
    var fiber = null;
    var keys = Object.keys(el);
    for (var k = 0; k < keys.length; k++) {
      if (keys[k].indexOf('__reactFiber$') === 0 || keys[k].indexOf('__reactInternalInstance$') === 0) {
        fiber = el[keys[k]];
        break;
      }
    }
    if (!fiber) return [];

    var sources = [];
    var node = fiber;
    var steps = 0;
    while (node && steps < 12) {
      if (node._debugSource && node._debugSource.fileName) {
        sources.push({
          fileName: node._debugSource.fileName,
          lineNumber: Number(node._debugSource.lineNumber) || undefined,
          depth: steps
        });
      } else if (node._debugStack) {
        var stackText = typeof node._debugStack === 'string' ? node._debugStack : node._debugStack.stack;
        var parsed = parseStackSource(stackText);
        if (parsed && parsed.fileName) {
          sources.push({
            fileName: parsed.fileName,
            lineNumber: parsed.lineNumber,
            depth: steps
          });
        }
      }
      node = node._debugOwner || node.return;
      steps++;
    }
    return sources;
  }

  function matchesTriggerKindTag(el, kind) {
    if (!el || !kind) return false;
    var tag = el.tagName;
    if (kind === 'form') return tag === 'FORM';
    if (kind === 'cta') {
      return (
        tag === 'BUTTON' ||
        tag === 'A' ||
        (tag === 'INPUT' && (el.getAttribute('type') || '').toLowerCase() === 'submit') ||
        el.getAttribute('role') === 'button'
      );
    }
    if (kind === 'input') return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (kind === 'loader') return tag === 'UL' || tag === 'OL' || tag === 'TABLE' || tag === 'SECTION';
    return false;
  }

  function extractReactMeta(el) {
    var cur = el;
    var fiber = null;
    for (var up = 0; up < 5 && cur; up++) {
      var keys = Object.keys(cur);
      for (var k = 0; k < keys.length; k++) {
        if (keys[k].indexOf('__reactFiber$') === 0 || keys[k].indexOf('__reactInternalInstance$') === 0) {
          fiber = cur[keys[k]];
          break;
        }
      }
      if (fiber) break;
      cur = cur.parentElement;
    }
    if (!fiber) return {};

    var componentName = undefined;
    var reactSource = undefined;
    var node = fiber;
    var steps = 0;
    while (node && steps < 28) {
      var t = node.type;
      var rawName = typeof t === 'function'
        ? (t.displayName || t.name)
        : (t && typeof t === 'object' ? (t.displayName || (t.render && (t.render.displayName || t.render.name))) : undefined);
      if (rawName && !WRAPPER_NAME_RE.test(rawName)) {
        if (!componentName) componentName = rawName;
        if (!reactSource && node._debugSource && node._debugSource.fileName) {
          reactSource = {
            fileName: node._debugSource.fileName,
            lineNumber: node._debugSource.lineNumber,
            columnNumber: node._debugSource.columnNumber
          };
        }
        if (!reactSource && node._debugStack) {
          var stackText = typeof node._debugStack === 'string' ? node._debugStack : node._debugStack.stack;
          reactSource = parseStackSource(stackText);
        }
        if (componentName && reactSource) break;
      } else if (!reactSource && node._debugSource && node._debugSource.fileName) {
        reactSource = {
          fileName: node._debugSource.fileName,
          lineNumber: node._debugSource.lineNumber,
          columnNumber: node._debugSource.columnNumber
        };
      }
      node = node._debugOwner || node.return;
      steps++;
    }
    return {
      reactComponentName: componentName,
      reactSource: reactSource
    };
  }

  function snapshotElement(el, includeLayout) {
    if (!el || el.nodeType !== 1) return null;
    var rect = el.getBoundingClientRect();
    var vw = Math.max(window.innerWidth || 1, 1);
    var vh = Math.max(window.innerHeight || 1, 1);
    var form = el.closest && el.closest('form');
    var reactMeta = extractReactMeta(el);
    var snap = {
      tag: el.tagName.toLowerCase(),
      id: el.id && !AUTO_ID_RE.test(el.id) ? el.id : undefined,
      role: el.getAttribute('role') || undefined,
      accessibleName: extractAccessibleName(el),
      textSnippet: cleanText(el.innerText || el.textContent, 80),
      cssSelector: buildCssSelector(el),
      domPath: buildDomPath(el),
      dataTestId: el.getAttribute('data-testid') || el.getAttribute('data-test-id') || undefined,
      inputName: el.getAttribute('name') || undefined,
      inputType: el.getAttribute('type') || undefined,
      formAction: (form && form.getAttribute('action')) || el.getAttribute('formaction') || undefined,
      href: el.getAttribute('href') || undefined,
      positionMode: detectPositionMode(el),
      rectViewport: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        w: Math.round(rect.width),
        h: Math.round(rect.height)
      },
      rectPct: {
        x: Number(((rect.left / vw) * 100).toFixed(2)),
        y: Number(((rect.top / vh) * 100).toFixed(2)),
        w: Number(((rect.width / vw) * 100).toFixed(2)),
        h: Number(((rect.height / vh) * 100).toFixed(2))
      },
      reactComponentName: reactMeta.reactComponentName,
      reactSource: reactMeta.reactSource
    };
    if (includeLayout) {
      try {
        var cs = window.getComputedStyle(el);
        snap.layoutSpacing = {
          gap: cs.gap && cs.gap !== 'normal' && cs.gap !== '0px' ? cs.gap : undefined,
          padding: cs.padding && cs.padding !== '0px' ? cs.padding : undefined,
          margin: cs.margin && cs.margin !== '0px' ? cs.margin : undefined
        };
      } catch (_e) {
        // Ignore
      }
    }
    return snap;
  }

  function promoteSemanticTarget(rawEl) {
    if (!rawEl || rawEl.nodeType !== 1) return rawEl;
    if (INTERACTIVE_OR_LANDMARK_RE.test(rawEl.tagName)) return rawEl;
    var cur = rawEl;
    for (var depth = 0; depth < 4 && cur; depth++) {
      var role = cur.getAttribute ? cur.getAttribute('role') : null;
      if (
        INTERACTIVE_OR_LANDMARK_RE.test(cur.tagName) ||
        role === 'button' || role === 'link' || role === 'tab' || role === 'menuitem' ||
        (cur.getAttribute && (cur.getAttribute('data-testid') || cur.getAttribute('data-test-id')))
      ) {
        return cur;
      }
      if (!DECORATIVE_TAGS[cur.tagName] && depth > 0) {
        break;
      }
      cur = cur.parentElement;
    }
    return rawEl;
  }

  function findEnclosingContainer(rawEl) {
    var cur = rawEl;
    while (cur && cur.nodeType === 1) {
      if (
        CONTAINER_RE.test(cur.tagName) ||
        (cur.getAttribute && (cur.getAttribute('data-testid') || cur.getAttribute('role') === 'region' || cur.getAttribute('role') === 'dialog'))
      ) {
        return cur;
      }
      if (cur.tagName === 'BODY' || cur.tagName === 'HTML') break;
      cur = cur.parentElement;
    }
    return rawEl && rawEl.tagName !== 'HTML' ? rawEl : document.body;
  }

  function edgeDistanceToPoint(rect, px, py) {
    var dx = px < rect.left ? rect.left - px : px > rect.right ? px - rect.right : 0;
    var dy = py < rect.top ? rect.top - py : py > rect.bottom ? py - rect.bottom : 0;
    return Math.round(Math.sqrt(dx * dx + dy * dy));
  }

  function inferRelation(rect, px, py) {
    if (px >= rect.left && px <= rect.right && py >= rect.top && py <= rect.bottom) return 'inside';
    var dyTop = rect.top - py;
    var dyBottom = py - rect.bottom;
    var dxLeft = rect.left - px;
    var dxRight = px - rect.right;
    var bestVal = -Infinity;
    var bestRel = 'below';
    if (dyTop > bestVal) { bestVal = dyTop; bestRel = 'below'; }
    if (dyBottom > bestVal) { bestVal = dyBottom; bestRel = 'above'; }
    if (dxLeft > bestVal) { bestVal = dxLeft; bestRel = 'right'; }
    if (dxRight > bestVal) { bestVal = dxRight; bestRel = 'left'; }
    return bestRel;
  }

  function findNearbyElements(px, py, excludeEl) {
    var candidates = document.querySelectorAll('button, a[href], input, select, textarea, h1, h2, h3, [role="button"], [data-testid], form, section');
    var scored = [];
    for (var i = 0; i < candidates.length && i < 200; i++) {
      var el = candidates[i];
      if (!el || el === excludeEl || isBridgeNode(el)) continue;
      var rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) continue;
      if (rect.bottom < -40 || rect.top > window.innerHeight + 40) continue;
      var dist = edgeDistanceToPoint(rect, px, py);
      if (dist > 360) continue;
      scored.push({
        relation: inferRelation(rect, px, py),
        distancePx: dist,
        el: el
      });
    }
    scored.sort(function (a, b) { return a.distancePx - b.distancePx; });
    var out = [];
    var seenSelectors = {};
    for (var j = 0; j < scored.length && out.length < 4; j++) {
      var snap = snapshotElement(scored[j].el, false);
      if (!snap || seenSelectors[snap.cssSelector]) continue;
      seenSelectors[snap.cssSelector] = true;
      out.push({
        relation: scored[j].relation,
        distancePx: scored[j].distancePx,
        element: snap
      });
    }
    return out;
  }

  function isPointInPolygon(px, py, polygon) {
    if (!polygon || polygon.length < 3) return false;
    var inside = false;
    for (var i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      var xi = polygon[i].x;
      var yi = polygon[i].y;
      var xj = polygon[j].x;
      var yj = polygon[j].y;
      var intersect =
        (yi > py) !== (yj > py) &&
        px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function doesRectOverlapRegion(rectPct, region) {
    if (!rectPct || !region || !region.boxPct) return false;
    var b = region.boxPct;
    var rRight = rectPct.x + rectPct.w;
    var rBottom = rectPct.y + rectPct.h;
    var bRight = b.x + b.w;
    var bBottom = b.y + b.h;
    if (rectPct.x > bRight || rRight < b.x || rectPct.y > bBottom || rBottom < b.y) {
      return false;
    }
    var poly = region.freehandPoints;
    if (!poly || poly.length < 3) return true;
    var testPts = [
      { x: rectPct.x + rectPct.w / 2, y: rectPct.y + rectPct.h / 2 },
      { x: rectPct.x, y: rectPct.y },
      { x: rRight, y: rectPct.y },
      { x: rectPct.x, y: rBottom },
      { x: rRight, y: rBottom }
    ];
    for (var t = 0; t < testPts.length; t++) {
      if (isPointInPolygon(testPts[t].x, testPts[t].y, poly)) return true;
    }
    for (var v = 0; v < poly.length; v++) {
      if (poly[v].x >= rectPct.x && poly[v].x <= rRight && poly[v].y >= rectPct.y && poly[v].y <= rBottom) {
        return true;
      }
    }
    return false;
  }

  function findElementsInRegion(region) {
    if (!region || !region.boxPct) return [];
    var candidates = document.querySelectorAll('button, a[href], input, select, textarea, h1, h2, h3, h4, img, form, section, article, [role="button"], [data-testid], p, li');
    var matches = [];
    for (var i = 0; i < candidates.length && i < 300; i++) {
      var el = candidates[i];
      if (!el || isBridgeNode(el)) continue;
      var rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) continue;
      var snap = snapshotElement(el, false);
      if (!snap || !snap.rectPct) continue;
      if (snap.rectPct.w > 85 && snap.rectPct.h > 85) continue;
      if (doesRectOverlapRegion(snap.rectPct, region)) {
        matches.push({ area: snap.rectPct.w * snap.rectPct.h, snap: snap });
      }
    }
    matches.sort(function (a, b) { return a.area - b.area; });
    var out = [];
    var seenSelectors = {};
    for (var j = 0; j < matches.length && out.length < 8; j++) {
      var s = matches[j].snap;
      if (seenSelectors[s.cssSelector]) continue;
      seenSelectors[s.cssSelector] = true;
      out.push(s);
    }
    return out;
  }

  function handleHitTest(reqId, xPct, yPct, freePlace, region) {
    var vw = Math.max(window.innerWidth || 1, 1);
    var vh = Math.max(window.innerHeight || 1, 1);
    var px = Math.max(0, Math.min(vw - 1, (xPct / 100) * vw));
    var py = Math.max(0, Math.min(vh - 1, (yPct / 100) * vh));
    var contained = region && region.boxPct ? findElementsInRegion(region) : [];
    var stack = document.elementsFromPoint ? document.elementsFromPoint(px, py) : [];
    var rawTarget = null;
    for (var i = 0; i < stack.length; i++) {
      var candidate = stack[i];
      if (!candidate || isBridgeNode(candidate)) continue;
      if (candidate.tagName === 'HTML' || candidate.tagName === 'BODY') continue;
      rawTarget = candidate;
      break;
    }
    if (!rawTarget) rawTarget = document.body;

    if (freePlace) {
      var container = findEnclosingContainer(rawTarget);
      var containerSnap = snapshotElement(container, true);
      var nearby = findNearbyElements(px, py, container);
      post('rc:hit-test-result', {
        reqId: reqId,
        freePlace: true,
        scrollOffset: { x: Math.round(window.scrollX || 0), y: Math.round(window.scrollY || 0) },
        viewportSize: { width: vw, height: vh },
        targetElement: containerSnap,
        nearbyElements: nearby,
        containedElements: contained
      });
      return;
    }

    var promoted = promoteSemanticTarget(rawTarget);
    var snap = snapshotElement(promoted, false);
    post('rc:hit-test-result', {
      reqId: reqId,
      freePlace: false,
      scrollOffset: { x: Math.round(window.scrollX || 0), y: Math.round(window.scrollY || 0) },
      viewportSize: { width: vw, height: vh },
      targetElement: snap,
      nearbyElements: [],
      containedElements: contained
    });
  }

  function emitRouteChanged() {
    post('rc:route-changed', {
      pathname: window.location.pathname || '/',
      search: window.location.search || '',
      hash: window.location.hash || '',
      title: document.title || '',
      href: window.location.href || ''
    });
  }

  function classifyLinkRegion(a) {
    if (!a || typeof a.closest !== 'function') return 'content';
    if (a.closest('footer, [role="contentinfo"]')) return 'footer';
    if (a.closest('header, [role="banner"]')) return 'header';
    if (a.closest('nav, [role="navigation"]') && !a.closest('main, article, [role="main"]')) {
      return 'header';
    }
    return 'content';
  }

  function isLinkVisuallyHidden(a) {
    if (a.hasAttribute('hidden') || a.getAttribute('aria-hidden') === 'true') return true;
    try {
      var st = window.getComputedStyle(a);
      if (st.display === 'none' || st.visibility === 'hidden') return true;
    } catch (_e) {}
    return false;
  }

  function collectPageLinks() {
    var anchors = document.querySelectorAll('a[href]');
    var internalByRoute = {};
    var internalOrder = [];
    var externalByHref = {};
    var externalOrder = [];
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      if (isBridgeNode(a) || isLinkVisuallyHidden(a)) continue;
      var rawHref = (a.getAttribute('href') || '').trim();
      if (!rawHref || rawHref.indexOf('#') === 0 || /^(mailto:|tel:|javascript:|data:|blob:)/i.test(rawHref)) continue;
      try {
        var resolved = new URL(rawHref, window.location.href);
        if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
        var region = classifyLinkRegion(a);
        var selector = buildCssSelector(a);
        if (resolved.origin !== window.location.origin) {
          var extHref = resolved.href;
          var extLabel = cleanText(a.getAttribute('aria-label') || a.innerText || a.textContent, 56) || resolved.host;
          var existingExt = externalByHref[extHref];
          if (!existingExt) {
            if (externalOrder.length >= 40) continue;
            externalByHref[extHref] = {
              href: extHref,
              routePath: extHref,
              label: extLabel,
              selector: selector,
              region: region,
              isExternal: true,
              host: resolved.host,
              occurrenceCount: 1
            };
            externalOrder.push(extHref);
          } else if (region === 'content' && existingExt.region !== 'content') {
            externalByHref[extHref] = {
              href: extHref,
              routePath: extHref,
              label: extLabel,
              selector: selector,
              region: 'content',
              isExternal: true,
              host: resolved.host,
              occurrenceCount: 1
            };
          } else if (region === existingExt.region) {
            existingExt.occurrenceCount = (existingExt.occurrenceCount || 1) + 1;
          }
          continue;
        }
        var routePath = resolved.pathname || '/';
        if (routePath === window.location.pathname && !resolved.search) continue;
        var label = cleanText(a.getAttribute('aria-label') || a.innerText || a.textContent, 56) || routePath;
        var existing = internalByRoute[routePath];
        if (!existing) {
          if (internalOrder.length >= 120) continue;
          internalByRoute[routePath] = {
            href: resolved.pathname + resolved.search,
            routePath: routePath,
            label: label,
            selector: selector,
            region: region,
            isExternal: false,
            occurrenceCount: 1
          };
          internalOrder.push(routePath);
        } else if (region === 'content' && existing.region !== 'content') {
          internalByRoute[routePath] = {
            href: resolved.pathname + resolved.search,
            routePath: routePath,
            label: label,
            selector: selector,
            region: 'content',
            isExternal: false,
            occurrenceCount: 1
          };
        } else if (region === existing.region) {
          existing.occurrenceCount = (existing.occurrenceCount || 1) + 1;
        }
      } catch (_e) {
        // Skip invalid href
      }
    }
    var links = [];
    for (var j = 0; j < internalOrder.length; j++) {
      links.push(internalByRoute[internalOrder[j]]);
    }
    for (var k = 0; k < externalOrder.length; k++) {
      links.push(externalByHref[externalOrder[k]]);
    }
    post('rc:page-links', {
      routePath: window.location.pathname || '/',
      links: links
    });
  }

  function scheduleLinksScan() {
    if (linksTimer) clearTimeout(linksTimer);
    linksTimer = setTimeout(collectPageLinks, 220);
  }

  function actionPathMatches(rawAction, cleanApi) {
    if (!rawAction || !cleanApi) return false;
    var actPath = String(rawAction).trim().toLowerCase().split(/[?#]/)[0] || '';
    if (!actPath) return false;
    if (actPath.indexOf('http://') === 0 || actPath.indexOf('https://') === 0) {
      try { actPath = new URL(actPath).pathname.toLowerCase(); } catch (_e) {}
    }
    var patPath = String(cleanApi).trim().toLowerCase().split(/[?#]/)[0] || '';
    if (!patPath) return false;
    if (actPath === patPath) return true;
    var actSegs = actPath.split('/').filter(Boolean);
    var patSegs = patPath.split('/').filter(Boolean);
    if (actSegs.length === 0 || actSegs.length !== patSegs.length) return false;
    var concrete = 0;
    for (var i = 0; i < patSegs.length; i++) {
      var a = actSegs[i];
      var p = patSegs[i];
      if (a === p) {
        concrete++;
        continue;
      }
      if (p === '*' || p.charAt(0) === ':' || (p.charAt(0) === '[' && p.charAt(p.length - 1) === ']')) {
        continue;
      }
      return false;
    }
    return concrete >= 1;
  }

  function findHighlightTarget(specOrSelector) {
    if (!specOrSelector) return null;
    if (typeof specOrSelector === 'string') {
      try {
        var strEl = document.querySelector(specOrSelector);
        return isElementVisibleForHighlight(strEl) ? strEl : null;
      } catch (_e) {
        return null;
      }
    }
    var spec = specOrSelector;
    var labelQuery = spec.label ? String(spec.label).trim().toLowerCase() : '';
    var labelPrefix = labelQuery ? labelQuery.replace(/\u2026$/, '').trim().slice(0, 40) : '';
    if (spec.selector) {
      try {
        var directMatches = document.querySelectorAll(spec.selector);
        var visibleDirect = [];
        for (var dm = 0; dm < directMatches.length; dm++) {
          if (isElementVisibleForHighlight(directMatches[dm])) {
            visibleDirect.push(directMatches[dm]);
          }
        }
        var chosenDirect = null;
        if (visibleDirect.length === 1) {
          chosenDirect = visibleDirect[0];
        } else if (visibleDirect.length > 1) {
          if (labelPrefix) {
            var bestDirectScore = -1;
            for (var vd = 0; vd < visibleDirect.length; vd++) {
              var cand = visibleDirect[vd];
              var candTxt = (extractAccessibleName(cand) || cand.innerText || cand.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
              var candScore = 0;
              if (candTxt === labelQuery) candScore = 100;
              else if (candTxt.indexOf(labelPrefix) === 0 || labelPrefix.indexOf(candTxt) === 0) candScore = 80;
              else if (labelPrefix.length >= 6 && candTxt.indexOf(labelPrefix) !== -1) candScore = 60;
              if (candScore > bestDirectScore) {
                bestDirectScore = candScore;
                chosenDirect = cand;
              }
            }
            if (bestDirectScore <= 0) {
              chosenDirect = null;
            }
          } else {
            chosenDirect = visibleDirect[0];
          }
        }
        if (chosenDirect) {
          if (spec.triggerKind === 'form' && chosenDirect.tagName !== 'FORM') {
            var pForm = chosenDirect.closest && chosenDirect.closest('form');
            if (pForm && isElementVisibleForHighlight(pForm)) return pForm;
          }
          return chosenDirect;
        }
      } catch (_e) {}
    }

    var cleanApi = spec.apiPath ? String(spec.apiPath).trim().toLowerCase() : '';
    var cleanedLabel = labelQuery
      ? labelQuery.replace(/^(?:calls|submits|loads|reads|writes|posts(?:\\s+to)?|fetches|triggers)\\s+/i, '').trim()
      : '';
    var tokenStopRe = /^(api|the|and|for|with|data|form|button|page|load|screen|handler|action|submit|click|mock|sample|hardcoded|reads|updates|state|memory|this|that|from|into|route|http|https|get|post|put|patch|delete)$/;
    var combinedTokensRaw = ((cleanedLabel || labelQuery) + ' ' + cleanApi).split(/[^a-z0-9]+/);
    var tokens = [];
    var seenTokens = {};
    for (var tk = 0; tk < combinedTokensRaw.length; tk++) {
      var tok = combinedTokensRaw[tk];
      if (tok && tok.length >= 3 && !tokenStopRe.test(tok) && !seenTokens[tok]) {
        seenTokens[tok] = true;
        tokens.push(tok);
      }
    }
    var genericInputRe = /^(?:email|mail|url|website|domain|query|q|search|text|name|input|message)$/i;

    // 2. React Fiber sourceFile (+ sourceLine) DOM matching
    if (spec.sourceFile) {
      var fiberCandidates = document.querySelectorAll(
        spec.triggerKind === 'form'
          ? 'form, button, input, select, textarea'
          : 'form, button, a[href], input, select, textarea, [role="button"], [data-testid], ul, ol, table, section'
      );
      var targetLine = typeof spec.sourceLine === 'number' && spec.sourceLine > 0 ? spec.sourceLine : null;
      var bestEl = null;
      var bestScore = Infinity;

      for (var fc = 0; fc < fiberCandidates.length; fc++) {
        var candEl = fiberCandidates[fc];
        if (!isElementVisibleForHighlight(candEl)) continue;
        if (spec.triggerKind === 'form' && candEl.tagName !== 'FORM') {
          var enclosingCheck = candEl.closest && candEl.closest('form');
          if (!enclosingCheck || !isElementVisibleForHighlight(enclosingCheck)) continue;
        }
        var fiberSources = extractElementFiberSources(candEl);
        if (!fiberSources.length) continue;

        var candAction = candEl.tagName === 'FORM' ? (candEl.getAttribute('action') || '') : '';
        var apiMatches = Boolean(cleanApi && candAction && actionPathMatches(candAction, cleanApi));
        var candName = candEl.tagName === 'FORM'
          ? extractAccessibleName(resolveFormSubmitControl(candEl, null))
          : extractAccessibleName(candEl);
        var candText = (candName || candEl.textContent || '').trim().toLowerCase();
        var labelMatches = Boolean(
          labelQuery && candText && (
            hasWholePhraseOrWordMatch(candText, labelQuery) ||
            (cleanedLabel && hasWholePhraseOrWordMatch(candText, cleanedLabel))
          )
        );
        var candInputName = (candEl.getAttribute('name') || '').trim();
        var inputMatches = Boolean(
          candInputName && spec.inputFields && spec.inputFields.indexOf(candInputName) !== -1
        );

        for (var fs = 0; fs < fiberSources.length; fs++) {
          var src = fiberSources[fs];
          if (!sourcePathMatches(src.fileName, spec.sourceFile)) continue;

          if (targetLine !== null) {
            if (typeof src.lineNumber !== 'number') continue;
            var lineDiff = Math.abs(src.lineNumber - targetLine);
            if (lineDiff > 15) continue;
            var score = lineDiff * 100 + src.depth * 15;
            if (matchesTriggerKindTag(candEl, spec.triggerKind)) score -= 10;
            if (labelMatches) score -= 12;
            if (apiMatches || inputMatches) score -= 8;
            if (score < bestScore) {
              bestScore = score;
              bestEl = candEl;
            }
          } else if (labelMatches || apiMatches || inputMatches) {
            var noLineScore = src.depth * 15 - (apiMatches ? 20 : 0) - (labelMatches ? 12 : 0) - (matchesTriggerKindTag(candEl, spec.triggerKind) ? 10 : 0);
            if (noLineScore < bestScore) {
              bestScore = noLineScore;
              bestEl = candEl;
            }
          }
        }
      }

      if (bestEl) {
        if (spec.triggerKind === 'form' && bestEl.tagName !== 'FORM') {
          var fiberForm = bestEl.closest && bestEl.closest('form');
          if (fiberForm && isElementVisibleForHighlight(fiberForm)) return fiberForm;
        }
        return bestEl;
      }
    }

    if (cleanApi) {
      var forms = document.querySelectorAll('form');
      for (var i = 0; i < forms.length; i++) {
        if (!isElementVisibleForHighlight(forms[i])) continue;
        var action = forms[i].getAttribute('action') || '';
        if (action && actionPathMatches(action, cleanApi)) {
          return forms[i];
        }
      }
    }

    if (spec.inputFields && spec.inputFields.length > 0) {
      var allFormsForInputs = document.querySelectorAll('form');
      var bestInputForm = null;
      var bestInputScore = 0;
      var labelTokensForForm = cleanedLabel
        ? cleanedLabel.split(/[^a-z0-9]+/).filter(function (t) { return t && t.length >= 3 && !tokenStopRe.test(t); })
        : [];
      var hasExplicitFormLabel = Boolean(cleanedLabel && cleanedLabel !== 'submit form' && labelTokensForForm.length > 0);

      for (var fi = 0; fi < allFormsForInputs.length; fi++) {
        var fmCand = allFormsForInputs[fi];
        if (!isElementVisibleForHighlight(fmCand)) continue;
        var matchedSpecific = 0;
        var matchedGeneric = 0;
        for (var k = 0; k < spec.inputFields.length; k++) {
          var fName = escapeCssIdent(spec.inputFields[k]);
          try {
            var inp = fmCand.querySelector('input[name="' + fName + '"], textarea[name="' + fName + '"], select[name="' + fName + '"]');
            if (inp && isElementVisibleForHighlight(inp)) {
              if (genericInputRe.test(spec.inputFields[k])) matchedGeneric++;
              else matchedSpecific++;
            }
          } catch (_e) {}
        }
        var totalMatchedFields = matchedSpecific + matchedGeneric;
        if (totalMatchedFields === 0) continue;

        var submitCtrl = resolveFormSubmitControl(fmCand, null);
        var submitTxt = (extractAccessibleName(submitCtrl) || '').trim().toLowerCase();
        var submitOverlap = 0;
        if (hasExplicitFormLabel && submitTxt) {
          for (var lt = 0; lt < labelTokensForForm.length; lt++) {
            if (hasWholePhraseOrWordMatch(submitTxt, labelTokensForForm[lt])) submitOverlap++;
          }
          // Anti-hallucination: do not snap a closed modal (e.g. "Start my scan" with "email") onto a visible newsletter/login form ("Subscribe" with "email")
          if (matchedSpecific === 0 && submitTxt && submitOverlap === 0 && submitTxt !== cleanedLabel) {
            continue;
          }
        }
        var formScore = matchedSpecific * 25 + matchedGeneric * 10 + submitOverlap * 30;
        if (formScore > bestInputScore) {
          bestInputScore = formScore;
          bestInputForm = fmCand;
        }
      }
      if (bestInputForm) return bestInputForm;

      if (spec.triggerKind !== 'form') {
        for (var kf = 0; kf < spec.inputFields.length; kf++) {
          if (genericInputRe.test(spec.inputFields[kf]) && hasExplicitFormLabel) continue;
          var standaloneName = escapeCssIdent(spec.inputFields[kf]);
          try {
            var sInp = document.querySelector('input[name="' + standaloneName + '"], textarea[name="' + standaloneName + '"], select[name="' + standaloneName + '"]');
            if (sInp && isElementVisibleForHighlight(sInp)) return sInp;
          } catch (_e) {}
        }
      }
    }

    if (labelQuery || tokens.length > 0) {
      var controls = document.querySelectorAll(
        spec.triggerKind === 'form'
          ? 'button, input[type="submit"], form'
          : 'button, a[href], input, textarea, select, [role="button"], form, [data-testid]'
      );
      var partial = null;
      var bestTokenEl = null;
      var bestTokenScore = 0;

      for (var c = 0; c < controls.length; c++) {
        var el = controls[c];
        if (!isElementVisibleForHighlight(el)) continue;
        if (spec.triggerKind === 'form' && el.tagName !== 'FORM') {
          var enclosingFm = el.closest && el.closest('form');
          if (!enclosingFm || !isElementVisibleForHighlight(enclosingFm)) continue;
        }

        var name = el.tagName === 'FORM'
          ? (extractAccessibleName(resolveFormSubmitControl(el, null)) || '').trim().toLowerCase()
          : (extractAccessibleName(el) || el.textContent || '').trim().toLowerCase();
        if (name && (name === labelQuery || (cleanedLabel && name === cleanedLabel))) {
          if (spec.triggerKind === 'form' && el.tagName !== 'FORM') {
            var pf = el.closest && el.closest('form');
            if (pf && isElementVisibleForHighlight(pf)) return pf;
          }
          return el;
        }
        if (
          !partial &&
          name &&
          name.length <= 140 &&
          (hasWholePhraseOrWordMatch(name, labelQuery) ||
            (cleanedLabel && hasWholePhraseOrWordMatch(name, cleanedLabel)) ||
            (name.length >= 4 && (hasWholePhraseOrWordMatch(labelQuery, name) || (cleanedLabel && hasWholePhraseOrWordMatch(cleanedLabel, name)))))
        ) {
          partial = el;
        }

        if (tokens.length > 0 && name.length <= 140) {
          var rawOwnText = el.tagName === 'FORM' ? '' : (el.textContent || '');
          var safeText = rawOwnText.length <= 140 ? rawOwnText : '';
          var candHay = [
            name,
            el.getAttribute('placeholder') || '',
            el.getAttribute('aria-label') || '',
            safeText,
            el.getAttribute('href') || '',
            el.id || '',
            el.getAttribute('data-testid') || '',
          ]
            .join(' ')
            .toLowerCase();
          var overlap = 0;
          for (var ti = 0; ti < tokens.length; ti++) {
            if (hasWholePhraseOrWordMatch(candHay, tokens[ti])) overlap++;
          }
          var minRequiredOverlap = tokens.length >= 2 ? 2 : 1;
          if (overlap >= minRequiredOverlap) {
            if (tokens.length === 1 && !matchesTriggerKindTag(el, spec.triggerKind) && spec.triggerKind !== 'live-call') {
              continue;
            }
            var tokenScore = overlap * 10 + (matchesTriggerKindTag(el, spec.triggerKind) ? 4 : 0);
            if (tokenScore > bestTokenScore) {
              bestTokenScore = tokenScore;
              bestTokenEl = el;
            }
          }
        }
      }
      if (partial) {
        if (spec.triggerKind === 'form' && partial.tagName !== 'FORM') {
          var pf2 = partial.closest && partial.closest('form');
          if (pf2 && isElementVisibleForHighlight(pf2)) return pf2;
        }
        return partial;
      }
      if (bestTokenEl && bestTokenScore >= 10) {
        if (spec.triggerKind === 'form' && bestTokenEl.tagName !== 'FORM') {
          var pf3 = bestTokenEl.closest && bestTokenEl.closest('form');
          if (pf3 && isElementVisibleForHighlight(pf3)) return pf3;
        }
        return bestTokenEl;
      }
    }

    if (spec.triggerKind === 'loader' && tokens.length > 0) {
      var regions = document.querySelectorAll('[data-testid], ul, ol, table, section');
      for (var rg = 0; rg < regions.length; rg++) {
        var region = regions[rg];
        if (!isElementVisibleForHighlight(region)) continue;
        var hay = ((region.getAttribute('data-testid') || '') + ' ' + (region.textContent || '')).toLowerCase();
        for (var kw = 0; kw < tokens.length; kw++) {
          if (hasWholePhraseOrWordMatch(hay, tokens[kw])) return region;
        }
      }
    }
    return null;
  }

  function emitAnchorRects() {
    rafScrollPending = false;
    if (activeHighlightSpec) {
      showHighlightBox(activeHighlightSpec, true);
    }
    if (!watchedAnchors || watchedAnchors.length === 0) return;
    var vw = Math.max(window.innerWidth || 1, 1);
    var vh = Math.max(window.innerHeight || 1, 1);
    var rects = {};
    for (var i = 0; i < watchedAnchors.length; i++) {
      var item = watchedAnchors[i];
      if (!item || !item.id || (!item.cssSelector && !item.spec)) continue;
      var el = item.spec
        ? findHighlightTarget(item.spec)
        : item.cssSelector
          ? findHighlightTarget({ selector: item.cssSelector })
          : null;
      if (!el && item.cssSelector && (!item.spec || !item.spec.selector)) {
        el = findHighlightTarget({ selector: item.cssSelector });
      }
      if (!el) {
        rects[item.id] = { visible: false, offscreenEdge: 'hidden' };
        continue;
      }
      var r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) {
        rects[item.id] = { visible: false, offscreenEdge: 'hidden' };
        continue;
      }
      var offscreenEdge = undefined;
      if (r.bottom < 0) offscreenEdge = 'top';
      else if (r.top > vh) offscreenEdge = 'bottom';
      else if (r.right < 0) offscreenEdge = 'left';
      else if (r.left > vw) offscreenEdge = 'right';
      rects[item.id] = {
        visible: !offscreenEdge,
        offscreenEdge: offscreenEdge,
        rectViewport: {
          x: Math.round(r.left),
          y: Math.round(r.top),
          w: Math.round(r.width),
          h: Math.round(r.height)
        },
        rectPct: {
          x: Number(((r.left / vw) * 100).toFixed(2)),
          y: Number(((r.top / vh) * 100).toFixed(2)),
          w: Number(((r.width / vw) * 100).toFixed(2)),
          h: Number(((r.height / vh) * 100).toFixed(2))
        }
      };
    }
    post('rc:anchor-rects', {
      routePath: window.location.pathname || '/',
      scrollOffset: { x: Math.round(window.scrollX || 0), y: Math.round(window.scrollY || 0) },
      rects: rects
    });
  }

  function scheduleAnchorRects() {
    if (rafScrollPending) return;
    rafScrollPending = true;
    requestAnimationFrame(emitAnchorRects);
  }

  var SAFE_EVENT_NAME_RE = /^[a-zA-Z0-9_$:.-]{1,48}$/;

  function extractUrlMeta(rawUrl) {
    var out = {
      pathname: rawUrl || '/',
      host: undefined,
      isThirdParty: false,
      queryKeys: undefined,
      hasCompressionParam: false
    };
    if (!rawUrl || typeof rawUrl !== 'string') return out;
    try {
      var u = new URL(rawUrl, window.location.href);
      out.pathname = u.pathname || '/';
      out.host = u.host || undefined;
      out.isThirdParty = Boolean(u.origin && window.location && u.origin !== window.location.origin);
      var qKeys = [];
      var seenQ = {};
      if (u.searchParams) {
        u.searchParams.forEach(function (val, k) {
          if (k === 'compression' && val) {
            out.hasCompressionParam = true;
          }
          var safeKey = SENSITIVE_KEY_RE.test(k) ? '[redacted]' : k;
          if (!seenQ[safeKey] && qKeys.length < 8) {
            seenQ[safeKey] = true;
            qKeys.push(safeKey);
          }
        });
      }
      if (qKeys.length > 0) {
        out.queryKeys = qKeys;
      }
    } catch (_e) {
      out.pathname = rawUrl.split(/[?#]/)[0] || '/';
    }
    return out;
  }

  function pushRedactedKeys(rawKeys, outKeys, seenKeys) {
    for (var i = 0; i < rawKeys.length && outKeys.length < 8; i++) {
      var safeKey = SENSITIVE_KEY_RE.test(rawKeys[i]) ? '[redacted]' : rawKeys[i];
      if (!seenKeys[safeKey]) {
        seenKeys[safeKey] = true;
        outKeys.push(safeKey);
      }
    }
  }

  function pushSafeEventName(candidate, outEvents, seenEvents) {
    if (typeof candidate !== 'string') return;
    if (!SAFE_EVENT_NAME_RE.test(candidate)) return;
    if (!seenEvents[candidate] && outEvents.length < 6) {
      seenEvents[candidate] = true;
      outEvents.push(candidate);
    }
  }

  function extractPayloadMeta(body, hasCompressionParam, headersObj) {
    var rawCt = getHeaderValue(headersObj, 'content-type');
    var contentType = rawCt ? String(rawCt).split(';')[0].trim().toLowerCase() : undefined;
    var payloadKind = undefined;
    var outKeys = [];
    var seenKeys = {};
    var outEvents = [];
    var seenEvents = {};

    if (body !== undefined && body !== null) {
      try {
        if (typeof FormData !== 'undefined' && body instanceof FormData) {
          payloadKind = 'form';
          var fdKeys = [];
          body.forEach(function (_val, k) { fdKeys.push(k); });
          pushRedactedKeys(fdKeys, outKeys, seenKeys);
        } else if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) {
          payloadKind = 'form';
          var uspKeys = [];
          body.forEach(function (_val, k) { uspKeys.push(k); });
          pushRedactedKeys(uspKeys, outKeys, seenKeys);
        } else if (typeof body === 'string') {
          var trimmed = body.trim();
          if (trimmed.charAt(0) === '{') {
            try {
              var parsed = JSON.parse(trimmed);
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                payloadKind = 'json';
                pushRedactedKeys(Object.keys(parsed), outKeys, seenKeys);
                pushSafeEventName(parsed.event, outEvents, seenEvents);
                if (Array.isArray(parsed.batch)) {
                  for (var bi = 0; bi < parsed.batch.length && outEvents.length < 6; bi++) {
                    var bItem = parsed.batch[bi];
                    if (bItem && typeof bItem === 'object') {
                      pushSafeEventName(bItem.event, outEvents, seenEvents);
                    }
                  }
                }
              }
            } catch (_jsonErr) {
              payloadKind = hasCompressionParam ? 'compressed' : 'text';
            }
          } else if (trimmed.charAt(0) === '[') {
            try {
              var arr = JSON.parse(trimmed);
              if (Array.isArray(arr)) {
                payloadKind = 'json-array';
                for (var ai = 0; ai < arr.length; ai++) {
                  var item = arr[ai];
                  if (item && typeof item === 'object' && !Array.isArray(item)) {
                    if (ai < 4) {
                      pushRedactedKeys(Object.keys(item), outKeys, seenKeys);
                    }
                    pushSafeEventName(item.event, outEvents, seenEvents);
                  }
                }
              }
            } catch (_arrErr) {
              payloadKind = hasCompressionParam ? 'compressed' : 'text';
            }
          } else if (trimmed.length > 0) {
            payloadKind = hasCompressionParam ? 'compressed' : 'text';
          }
        } else if (
          (typeof Blob !== 'undefined' && body instanceof Blob) ||
          (typeof ArrayBuffer !== 'undefined' && (
            body instanceof ArrayBuffer ||
            (typeof ArrayBuffer.isView === 'function' && ArrayBuffer.isView(body))
          ))
        ) {
          payloadKind = hasCompressionParam ? 'compressed' : 'binary';
        }
      } catch (_e) {
        // Ignore unreadable payload types
      }
    }

    return {
      payloadKeys: outKeys.length > 0 ? outKeys : undefined,
      payloadKind: payloadKind,
      eventNames: outEvents.length > 0 ? outEvents : undefined,
      contentType: contentType || undefined
    };
  }

  function extractPayloadKeys(body) {
    return extractPayloadMeta(body, false, null).payloadKeys;
  }

  function extractFormPayloadKeys(form) {
    if (!form || !form.querySelectorAll) return undefined;
    var out = [];
    var seen = {};
    var fields = form.querySelectorAll('input[name], textarea[name], select[name]');
    for (var i = 0; i < fields.length && out.length < 10; i++) {
      var fld = fields[i];
      var fType = (fld.getAttribute && (fld.getAttribute('type') || '')).toLowerCase();
      if (fType === 'hidden' || fType === 'submit' || fType === 'button') continue;
      var fName = fld.getAttribute('name');
      if (!fName) continue;
      var safeName = SENSITIVE_KEY_RE.test(fName) ? '[redacted]' : fName;
      if (!seen[safeName]) {
        seen[safeName] = true;
        out.push(safeName);
      }
    }
    return out.length > 0 ? out : undefined;
  }

  function recordTrigger(targetEl, explicitSubmitter) {
    if (!targetEl || targetEl.nodeType !== 1 || isBridgeNode(targetEl)) return;
    var promoted = promoteSemanticTarget(targetEl);
    var labelSource = promoted;
    if (promoted.tagName === 'FORM') {
      labelSource = resolveFormSubmitControl(promoted, explicitSubmitter);
    } else if (explicitSubmitter && explicitSubmitter.nodeType === 1 && !isBridgeNode(explicitSubmitter)) {
      labelSource = explicitSubmitter;
    }
    var hrefAttr = promoted.tagName === 'A' ? (promoted.getAttribute('href') || '').trim() : '';
    var rawLabel = extractAccessibleName(labelSource);
    if (!rawLabel && promoted.tagName !== 'FORM') {
      rawLabel = extractAccessibleName(promoted);
    }
    lastTrigger = {
      label: rawLabel || promoted.tagName.toLowerCase(),
      selector: buildCssSelector(promoted),
      isNavLink: Boolean(hrefAttr && hrefAttr !== '#' && !/^javascript:/i.test(hrefAttr)),
      at: Date.now()
    };
  }

  function currentTriggerMeta() {
    if (lastTrigger && Date.now() - lastTrigger.at <= 2000) {
      return { triggerLabel: lastTrigger.label, triggerSelector: lastTrigger.selector };
    }
    return {};
  }

  var STATIC_ASSET_RE = /\\.(?:js|mjs|cjs|css|map|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|eot)(?:[?#]|$)/i;
  var FRAMEWORK_STATIC_RE = /^\\/(?:_next\\/static|@vite|@fs|@id|node_modules|__vite)(?:\\/|$)/i;

  function getHeaderValue(headersObj, targetName) {
    if (!headersObj || !targetName) return null;
    var lowerTarget = String(targetName).toLowerCase();
    try {
      if (typeof headersObj.get === 'function') {
        return headersObj.get(targetName);
      }
      if (Array.isArray(headersObj)) {
        for (var a = 0; a < headersObj.length; a++) {
          var pair = headersObj[a];
          if (pair && typeof pair[0] === 'string' && pair[0].toLowerCase() === lowerTarget) {
            return pair[1] !== undefined ? String(pair[1]) : '';
          }
        }
        return null;
      }
      if (typeof headersObj === 'object') {
        var keys = Object.keys(headersObj);
        for (var k = 0; k < keys.length; k++) {
          if (keys[k].toLowerCase() === lowerTarget) {
            return headersObj[keys[k]] !== undefined ? String(headersObj[keys[k]]) : '';
          }
        }
      }
    } catch (_e) {}
    return null;
  }

  function hasFrameworkNavHeader(headersObj) {
    return (
      getHeaderValue(headersObj, 'rsc') !== null ||
      getHeaderValue(headersObj, 'next-router-prefetch') !== null ||
      getHeaderValue(headersObj, 'next-router-state-tree') !== null
    );
  }

  function isSameOriginUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
      return new URL(rawUrl, window.location.href).origin === window.location.origin;
    } catch (_e) {
      return rawUrl.charAt(0) === '/';
    }
  }

  function withReplayOnceHeader(headersObj) {
    if (typeof Headers !== 'undefined') {
      var h = new Headers(headersObj || undefined);
      h.set('X-RC-Replay-Once', '1');
      return h;
    }
    var copy = {};
    if (headersObj && typeof headersObj === 'object') {
      var ks = Object.keys(headersObj);
      for (var i = 0; i < ks.length; i++) copy[ks[i]] = headersObj[ks[i]];
    }
    copy['X-RC-Replay-Once'] = '1';
    return copy;
  }

  function isAuthHandshakeUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    var pathname = rawUrl;
    try {
      pathname = new URL(rawUrl, window.location.href).pathname || '/';
    } catch (_e) {
      pathname = rawUrl.split(/[?#]/)[0] || '/';
    }
    return TOP_LEVEL_AUTH_HANDSHAKE_RE.test(pathname) || API_AUTH_HANDSHAKE_RE.test(pathname);
  }

  function redactUrlForBridge(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '/';
    try {
      var u = new URL(rawUrl, window.location.href);
      u.username = '';
      u.password = '';
      if (u.hash && /(?:token|code|secret|key|session|state)=/i.test(u.hash)) {
        u.hash = '';
      }
      if (u.searchParams) {
        var spKeys = [];
        u.searchParams.forEach(function (_v, k) { spKeys.push(k); });
        for (var i = 0; i < spKeys.length; i++) {
          var k = spKeys[i];
          var v = u.searchParams.get(k) || '';
          if (
            SENSITIVE_KEY_RE.test(k) ||
            (v.length >= 24 && /^(?:eyJ|sk_|pk_|ghp_|sbp_)/i.test(v)) ||
            /^[A-Za-z0-9_-]{32,}$/.test(v)
          ) {
            u.searchParams.set(k, '[redacted]');
          }
        }
      }
      if (u.origin && window.location && u.origin === window.location.origin) {
        return (u.pathname || '/') + (u.search || '') + (u.hash || '');
      }
      return u.toString();
    } catch (_e) {
      return rawUrl.split(/[?#]/)[0] || '/';
    }
  }

  function extractExternalOAuthInfo(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    try {
      var u = new URL(rawUrl, window.location.href);
      if (u.origin && u.origin !== window.location.origin && EXTERNAL_OAUTH_HOST_RE.test(u.href)) {
        return { url: u.href, providerHost: u.host };
      }
    } catch (_e) {}
    return null;
  }

  function collectAuthStorageMap() {
    var out = {};
    try {
      if (typeof window.localStorage === 'undefined') return out;
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (!k || !AUTH_STORAGE_KEY_RE.test(k)) continue;
        var val = window.localStorage.getItem(k);
        if (typeof val === 'string') {
          out[k] = val;
        }
      }
    } catch (_e) {}
    return out;
  }

  function syncNonHttpOnlyCookies(list) {
    try {
      for (var i = 0; i < appliedPersonaCookieKeys.length; i++) {
        var oldRec = appliedPersonaCookieKeys[i];
        document.cookie = oldRec.name + '=; Path=' + (oldRec.path || '/') + '; Max-Age=0; SameSite=Lax';
      }
      appliedPersonaCookieKeys = [];
      if (!Array.isArray(list)) return;
      for (var j = 0; j < list.length; j++) {
        var c = list[j];
        if (!c || !c.name) continue;
        var cPath = c.path || '/';
        document.cookie = c.name + '=' + (c.value || '') + '; Path=' + cPath + '; SameSite=Lax';
        appliedPersonaCookieKeys.push({ name: c.name, path: cPath });
      }
    } catch (_e) {}
  }

  function syncClientStorageMap(serverStorage) {
    try {
      if (typeof window.localStorage === 'undefined' || !rawOrigSetItem || !rawOrigRemoveItem) return;
      var targetMap = serverStorage && typeof serverStorage === 'object' ? serverStorage : {};
      var keysToRemove = [];
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (k && AUTH_STORAGE_KEY_RE.test(k) && !Object.prototype.hasOwnProperty.call(targetMap, k)) {
          keysToRemove.push(k);
        }
      }
      for (var r = 0; r < keysToRemove.length; r++) {
        rawOrigRemoveItem.call(window.localStorage, keysToRemove[r]);
      }
      var targetKeys = Object.keys(targetMap);
      for (var t = 0; t < targetKeys.length; t++) {
        var tk = targetKeys[t];
        if (typeof targetMap[tk] === 'string') {
          rawOrigSetItem.call(window.localStorage, tk, targetMap[tk]);
        }
      }
    } catch (_e) {}
  }

  function checkOAuthHandoffMeta() {
    try {
      if (typeof document === 'undefined' || !document.querySelector) return;
      var oauthMeta = document.querySelector('meta[name="rc-oauth-handoff"]');
      if (!oauthMeta) return;
      var host = oauthMeta.getAttribute('content') || '';
      var intendedMeta = document.querySelector('meta[name="rc-intended-route"]');
      post('rc:oauth-handoff-requested', {
        providerHost: host,
        intendedRoute: (intendedMeta && intendedMeta.getAttribute('content')) || window.location.pathname || '/'
      });
    } catch (_e) {}
  }

  function applyPersonaStateFromProxy(shouldReloadAfterSync) {
    if (!rawOrigFetch) return;
    if (window.location.origin === 'null' || window.location.protocol === 'about:') return;
    var pathQuery = encodeURIComponent(window.location.pathname || '/');
    rawOrigFetch('/__rc_persona_state?pathname=' + pathQuery, { cache: 'no-store' })
      .then(function (r) { return r && r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data || typeof data !== 'object') return;
        activePersona = data.activePersona || activePersona || 'guest';
        syncClientStorageMap(data.storage);
        syncNonHttpOnlyCookies(data.nonHttpOnlyCookies);
        post('rc:persona-state', {
          activePersona: activePersona,
          pendingGuestCapture: Boolean(data.pendingGuestCapture),
          lastGateEvent: data.lastGateEvent || null
        });
        if (shouldReloadAfterSync) {
          window.location.reload();
        }
      })
      .catch(function () {});
  }

  function schedulePersonaStateRefresh(delayMs) {
    if (personaStateTimer) clearTimeout(personaStateTimer);
    personaStateTimer = setTimeout(function () {
      applyPersonaStateFromProxy(false);
    }, typeof delayMs === 'number' ? delayMs : 80);
  }

  function schedulePersonaStoragePush() {
    if (!rawOrigFetch) return;
    if (window.location.origin === 'null' || window.location.protocol === 'about:') return;
    if (personaSyncTimer) clearTimeout(personaSyncTimer);
    personaSyncTimer = setTimeout(function () {
      var snap = collectAuthStorageMap();
      rawOrigFetch('/__rc_persona_storage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storage: snap })
      })
        .then(function (r) { return r && r.ok ? r.json() : null; })
        .then(function (data) {
          if (data && typeof data === 'object') {
            post('rc:persona-state', {
              activePersona: data.activePersona || activePersona,
              pendingGuestCapture: Boolean(data.pendingGuestCapture),
              lastGateEvent: null
            });
          }
        })
        .catch(function () {});
    }, 220);
  }

  if (typeof Storage !== 'undefined' && Storage.prototype && rawOrigSetItem && rawOrigRemoveItem) {
    try {
      Storage.prototype.setItem = function (key, value) {
        rawOrigSetItem.call(this, key, value);
        try {
          if (this === window.localStorage && AUTH_STORAGE_KEY_RE.test(String(key || ''))) {
            schedulePersonaStoragePush();
          }
        } catch (_e) {}
      };
      Storage.prototype.removeItem = function (key) {
        rawOrigRemoveItem.call(this, key);
        try {
          if (this === window.localStorage && AUTH_STORAGE_KEY_RE.test(String(key || ''))) {
            schedulePersonaStoragePush();
          }
        } catch (_e) {}
      };
    } catch (_e) {}
  }

  function isUserTriggeredBackendCall(method, rawUrl, headersObj) {
    if (backendPolicy !== 'navigate-only') return false;
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    if (rawUrl.indexOf('/__rc_') !== -1) return false;
    if (STATIC_ASSET_RE.test(rawUrl)) return false;

    var pathname = rawUrl;
    try {
      pathname = new URL(rawUrl, window.location.href).pathname || '/';
    } catch (_e) {
      pathname = rawUrl.split(/[?#]/)[0] || '/';
    }
    if (FRAMEWORK_STATIC_RE.test(pathname) || STATIC_ASSET_RE.test(pathname)) return false;
    if (isAuthHandshakeUrl(pathname)) return false;

    if (getHeaderValue(headersObj, 'next-action') !== null) return true;

    var upper = String(method || 'GET').toUpperCase();
    if (upper !== 'GET' && upper !== 'HEAD' && upper !== 'OPTIONS') {
      return true;
    }
    if (upper === 'GET') {
      if (hasFrameworkNavHeader(headersObj)) return false;
      var accept = String(getHeaderValue(headersObj, 'accept') || '').toLowerCase();
      if (accept.indexOf('text/event-stream') !== -1) return true;
      return Boolean(lastTrigger && Date.now() - lastTrigger.at <= 2000 && !lastTrigger.isNavLink);
    }
    return false;
  }

  function rememberPausedCall(id, replayFn) {
    pendingPausedCalls[id] = { replay: replayFn };
    pendingPausedOrder.push(id);
    while (pendingPausedOrder.length > 12) {
      var oldestId = pendingPausedOrder.shift();
      if (oldestId && pendingPausedCalls[oldestId]) {
        delete pendingPausedCalls[oldestId];
      }
    }
  }

  function showHighlightBox(specOrSelector, skipScroll) {
    if (!skipScroll) {
      activeHighlightSpec = specOrSelector || null;
    }
    if (!specOrSelector) {
      if (highlightEl && highlightEl.parentNode) highlightEl.parentNode.removeChild(highlightEl);
      highlightEl = null;
      return;
    }
    var target = findHighlightTarget(specOrSelector);
    if (!target) {
      if (highlightEl && highlightEl.parentNode) highlightEl.parentNode.removeChild(highlightEl);
      highlightEl = null;
      return;
    }
    var spec = typeof specOrSelector === 'object' && specOrSelector ? specOrSelector : {};
    if (!skipScroll && spec.scrollIntoView && typeof target.scrollIntoView === 'function') {
      try {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (_e) {}
    }
    if (!skipScroll) {
      scheduleAnchorRects();
      if (spec.scrollIntoView) {
        setTimeout(scheduleAnchorRects, 260);
      }
    }
    var r = target.getBoundingClientRect();
    var color = spec.tone === 'signal' ? '#D94E28' : spec.tone === 'sage' ? '#157347' : '#1B54D0';
    var bgTint = spec.tone === 'signal' ? 'rgba(217,78,40,0.08)' : spec.tone === 'sage' ? 'rgba(21,115,71,0.08)' : 'rgba(27,84,208,0.08)';
    if (!highlightEl) {
      highlightEl = document.createElement('div');
      highlightEl.setAttribute('data-rc-bridge-ui', '1');
      highlightEl.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;border-radius:8px;transition:border-color 120ms ease,background-color 120ms ease;';
      document.documentElement.appendChild(highlightEl);
    }
    highlightEl.style.border = '2.5px solid ' + color;
    highlightEl.style.background = bgTint;
    highlightEl.style.boxShadow = '0 0 0 2px rgba(255,255,255,0.92), 0 8px 24px rgba(0,0,0,0.18)';
    highlightEl.style.left = Math.max(0, r.left - 4) + 'px';
    highlightEl.style.top = Math.max(0, r.top - 4) + 'px';
    highlightEl.style.width = Math.max(8, r.width + 8) + 'px';
    highlightEl.style.height = Math.max(8, r.height + 8) + 'px';
    highlightEl.innerHTML = '';
    if (spec.badgeLabel) {
      var pill = document.createElement('div');
      pill.style.cssText = 'position:absolute;left:-2px;top:-24px;padding:2px 8px;border-radius:999px;font:600 11px/1.3 system-ui,-apple-system,sans-serif;color:#fff;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.22);background:' + color + ';';
      pill.textContent = spec.badgeLabel;
      highlightEl.appendChild(pill);
    }
  }

  function isOnViewportScrollbar(e) {
    if (!e || typeof document === 'undefined' || !document.documentElement) return false;
    var cw = document.documentElement.clientWidth || window.innerWidth || 0;
    var ch = document.documentElement.clientHeight || window.innerHeight || 0;
    return (cw > 0 && e.clientX >= cw) || (ch > 0 && e.clientY >= ch);
  }

  // Capture-phase interaction & zero-blur Alt+drag support
  window.addEventListener('pointerdown', function (e) {
    var shouldIntercept = annotateArmed || e.altKey;
    if (!shouldIntercept) {
      recordTrigger(e.target);
      return;
    }
    if (e.button !== 0 || isOnViewportScrollbar(e)) {
      return;
    }
    if (e.altKey && !annotateArmed) {
      activeAltDrag = true;
    } else if (annotateArmed) {
      activeAnnotateDrag = true;
    }
    suppressContextUntil = Date.now() + 800;
    e.preventDefault();
    e.stopImmediatePropagation();
    var vw = Math.max(window.innerWidth || 1, 1);
    var vh = Math.max(window.innerHeight || 1, 1);
    post('rc:pointer-gesture', {
      phase: 'down',
      xPct: Number(((e.clientX / vw) * 100).toFixed(2)),
      yPct: Number(((e.clientY / vh) * 100).toFixed(2)),
      ctrlKey: Boolean(e.ctrlKey),
      altKey: Boolean(e.altKey),
      shiftKey: Boolean(e.shiftKey)
    });
  }, true);

  window.addEventListener('pointermove', function (e) {
    if (!annotateArmed && !activeAltDrag && !activeAnnotateDrag) return;
    var vw = Math.max(window.innerWidth || 1, 1);
    var vh = Math.max(window.innerHeight || 1, 1);
    var payload = {
      phase: 'move',
      xPct: Number(((e.clientX / vw) * 100).toFixed(2)),
      yPct: Number(((e.clientY / vh) * 100).toFixed(2)),
      ctrlKey: Boolean(e.ctrlKey),
      altKey: Boolean(e.altKey),
      shiftKey: Boolean(e.shiftKey)
    };
    if (activeAnnotateDrag || activeAltDrag) {
      post('rc:pointer-gesture', payload);
      return;
    }
    latestHoverMovePayload = payload;
    if (!rafHoverMovePending) {
      rafHoverMovePending = true;
      requestAnimationFrame(function () {
        rafHoverMovePending = false;
        if (!latestHoverMovePayload || !annotateArmed || activeAnnotateDrag) return;
        post('rc:pointer-gesture', latestHoverMovePayload);
      });
    }
  }, true);

  window.addEventListener('pointerup', function (e) {
    if (!activeAnnotateDrag && !activeAltDrag) return;
    activeAnnotateDrag = false;
    activeAltDrag = false;
    suppressContextUntil = Date.now() + 400;
    e.preventDefault();
    e.stopImmediatePropagation();
    var vw = Math.max(window.innerWidth || 1, 1);
    var vh = Math.max(window.innerHeight || 1, 1);
    post('rc:pointer-gesture', {
      phase: 'up',
      xPct: Number(((e.clientX / vw) * 100).toFixed(2)),
      yPct: Number(((e.clientY / vh) * 100).toFixed(2)),
      ctrlKey: Boolean(e.ctrlKey),
      altKey: Boolean(e.altKey),
      shiftKey: Boolean(e.shiftKey)
    });
  }, true);

  window.addEventListener('pointercancel', function () {
    activeAnnotateDrag = false;
    activeAltDrag = false;
  }, true);

  window.addEventListener('blur', function () {
    activeAnnotateDrag = false;
    activeAltDrag = false;
  });

  window.addEventListener('wheel', function (e) {
    if (annotateScrollLocked || activeAnnotateDrag) {
      e.preventDefault();
    }
  }, { capture: true, passive: false });

  window.addEventListener('mousedown', function (e) {
    if ((annotateArmed || e.altKey) && e.button === 0 && !isOnViewportScrollbar(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);

  window.addEventListener('click', function (e) {
    if ((annotateArmed || e.altKey) && e.button === 0 && !isOnViewportScrollbar(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    recordTrigger(e.target);
    var anchor = e.target && e.target.closest && e.target.closest('a[href]');
    if (anchor) {
      var href = anchor.getAttribute('href') || '';
      var oauthTarget = extractExternalOAuthInfo(anchor.href || href);
      if (oauthTarget) {
        e.preventDefault();
        e.stopImmediatePropagation();
        post('rc:oauth-handoff-requested', {
          providerHost: oauthTarget.providerHost,
          intendedRoute: window.location.pathname || '/'
        });
        return;
      }
      var isSrcDocFrame = window.location.origin === 'null' || window.location.protocol === 'about:';
      if (isSrcDocFrame && href && href.charAt(0) === '/') {
        e.preventDefault();
        post('rc:route-changed', {
          pathname: href.split(/[?#]/)[0] || '/',
          search: '',
          hash: '',
          title: document.title || '',
          href: href
        });
        return;
      }
      var targetMeta = document.querySelector('meta[name="rc-target-origin"]');
      var upstreamOrigin = targetMeta && targetMeta.getAttribute('content');
      if (upstreamOrigin && href.indexOf(upstreamOrigin) === 0) {
        e.preventDefault();
        var nextLocal = href.slice(upstreamOrigin.length) || '/';
        window.location.assign(nextLocal);
        return;
      }
      if (href && href.indexOf('http') !== 0 && href.indexOf('//') !== 0) {
        setTimeout(emitRouteChanged, 50);
      }
    }
  }, true);

  window.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target) {
      var enterForm = e.target.closest && e.target.closest('form');
      if (enterForm) {
        recordTrigger(enterForm, resolveFormSubmitControl(enterForm, null));
      } else {
        recordTrigger(e.target);
      }
    }
  }, true);

  window.addEventListener('submit', function (e) {
    recordTrigger(e.target, e && e.submitter ? e.submitter : null);
  }, true);

  window.addEventListener('submit', function (e) {
    if (e.defaultPrevented) return;
    var form = e.target;
    if (!form || form.tagName !== 'FORM') return;
    var rawAction = form.getAttribute('action') || window.location.pathname || '/';
    var oauthFormTarget = extractExternalOAuthInfo(rawAction);
    if (oauthFormTarget) {
      e.preventDefault();
      post('rc:oauth-handoff-requested', {
        providerHost: oauthFormTarget.providerHost,
        intendedRoute: window.location.pathname || '/'
      });
      return;
    }
    if (backendPolicy !== 'navigate-only') return;
    if (isAuthHandshakeUrl(rawAction)) return;
    e.preventDefault();
    var method = (form.getAttribute('method') || 'GET').toUpperCase();
    var parsedActionPath = rawAction;
    try {
      parsedActionPath = new URL(rawAction, window.location.href).pathname || '/';
    } catch (_e) {}
    var trigger = currentTriggerMeta();
    var submitCtrl = resolveFormSubmitControl(form, e && e.submitter ? e.submitter : null);
    var cleanSubmitLabel = trigger.triggerLabel || extractAccessibleName(submitCtrl) || extractAccessibleName(form);
    var formPayloadKeys = extractFormPayloadKeys(form);
    var formSelector = trigger.triggerSelector || buildCssSelector(form);
    var pauseId = 'pause-' + (++pausedSeq);
    rememberPausedCall(pauseId, function () {
      try {
        if (typeof HTMLFormElement !== 'undefined' && HTMLFormElement.prototype && HTMLFormElement.prototype.submit) {
          HTMLFormElement.prototype.submit.call(form);
        } else {
          form.submit();
        }
      } catch (_err) {}
    });
    post('rc:backend-call-paused', {
      id: pauseId,
      routePath: window.location.pathname || '/',
      method: method,
      url: redactUrlForBridge(rawAction),
      pathname: parsedActionPath,
      triggerLabel: cleanSubmitLabel,
      triggerSelector: formSelector,
      payloadKeys: formPayloadKeys,
      isBackground: false,
      kind: 'form'
    });
  }, false);

  window.addEventListener('contextmenu', function (e) {
    if (annotateArmed || activeAltDrag || Date.now() < suppressContextUntil) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);

  // History navigation listeners
  var origPushState = history.pushState;
  history.pushState = function () {
    var ret = origPushState.apply(this, arguments);
    emitRouteChanged();
    scheduleLinksScan();
    return ret;
  };
  var origReplaceState = history.replaceState;
  history.replaceState = function () {
    var ret = origReplaceState.apply(this, arguments);
    emitRouteChanged();
    scheduleLinksScan();
    return ret;
  };
  window.addEventListener('popstate', function () { emitRouteChanged(); scheduleLinksScan(); });
  window.addEventListener('hashchange', function () { emitRouteChanged(); });

  // Scroll & resize tracking
  window.addEventListener('scroll', function () {
    scheduleAnchorRects();
    if (annotateArmed && !activeAnnotateDrag && !rafHoverScrollPending) {
      rafHoverScrollPending = true;
      requestAnimationFrame(function () {
        rafHoverScrollPending = false;
        if (annotateArmed && !activeAnnotateDrag) {
          post('rc:pointer-gesture', {
            phase: 'scroll',
            xPct: 0,
            yPct: 0,
            ctrlKey: false,
            altKey: false,
            shiftKey: false
          });
        }
      });
    }
  }, true);
  window.addEventListener('resize', scheduleAnchorRects);

  // Metadata-only fetch & XHR instrumentation
  if (typeof window.fetch === 'function') {
    var origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var rawUrl = typeof input === 'string' ? input : (input && input.url) || '';
      if (rawUrl.indexOf('/__rc_') !== -1) {
        return origFetch(input, init);
      }
      var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      var effectiveHeaders = (init && init.headers) || (input && typeof input === 'object' && input.headers) || undefined;
      var start = Date.now();
      var trigger = currentTriggerMeta();
      var urlMeta = extractUrlMeta(rawUrl);
      var parsedPath = urlMeta.pathname;
      var payloadMeta = extractPayloadMeta(init && init.body, urlMeta.hasCompressionParam, effectiveHeaders);
      var payloadKeys = payloadMeta.payloadKeys;
      if (!bypassingPause && isUserTriggeredBackendCall(method, rawUrl, effectiveHeaders)) {
        var pauseId = 'pause-' + (++pausedSeq);
        rememberPausedCall(pauseId, function () {
          bypassingPause = true;
          try {
            var replayInit = init ? Object.assign({}, init) : {};
            if (isSameOriginUrl(rawUrl)) {
              replayInit.headers = withReplayOnceHeader(effectiveHeaders);
            }
            Promise.resolve(window.fetch(input, replayInit)).catch(function () {});
          } finally {
            bypassingPause = false;
          }
        });
        post('rc:backend-call-paused', {
          id: pauseId,
          routePath: window.location.pathname || '/',
          method: method,
          url: redactUrlForBridge(rawUrl),
          pathname: parsedPath,
          triggerLabel: trigger.triggerLabel,
          triggerSelector: trigger.triggerSelector,
          payloadKeys: payloadKeys,
          isBackground: !trigger.triggerLabel,
          kind: 'fetch'
        });
        return Promise.reject(
          typeof DOMException !== 'undefined'
            ? new DOMException('Paused by RepoCanvas (Navigate only)', 'AbortError')
            : new Error('Paused by RepoCanvas (Navigate only)')
        );
      }
      return origFetch(input, init).then(
        function (res) {
          if (res && (res.status === 401 || res.status === 403 || isAuthHandshakeUrl(rawUrl))) {
            schedulePersonaStateRefresh(80);
          }
          post('rc:network-event', {
            routePath: window.location.pathname || '/',
            method: method,
            url: redactUrlForBridge(rawUrl),
            pathname: parsedPath,
            host: urlMeta.host,
            isThirdParty: urlMeta.isThirdParty,
            transport: 'fetch',
            queryKeys: urlMeta.queryKeys,
            payloadKind: payloadMeta.payloadKind,
            eventNames: payloadMeta.eventNames,
            contentType: payloadMeta.contentType,
            status: res.status,
            ok: res.ok,
            durationMs: Date.now() - start,
            payloadKeys: payloadKeys,
            triggerLabel: trigger.triggerLabel,
            triggerSelector: trigger.triggerSelector
          });
          return res;
        },
        function (err) {
          post('rc:network-event', {
            routePath: window.location.pathname || '/',
            method: method,
            url: redactUrlForBridge(rawUrl),
            pathname: parsedPath,
            host: urlMeta.host,
            isThirdParty: urlMeta.isThirdParty,
            transport: 'fetch',
            queryKeys: urlMeta.queryKeys,
            payloadKind: payloadMeta.payloadKind,
            eventNames: payloadMeta.eventNames,
            contentType: payloadMeta.contentType,
            status: 0,
            ok: false,
            durationMs: Date.now() - start,
            payloadKeys: payloadKeys,
            triggerLabel: trigger.triggerLabel,
            triggerSelector: trigger.triggerSelector
          });
          throw err;
        }
      );
    };
  }

  if (typeof XMLHttpRequest !== 'undefined') {
    var origOpen = XMLHttpRequest.prototype.open;
    var origSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url, asyncArg, userArg, passwordArg) {
      this.__rcMeta = {
        method: String(method || 'GET').toUpperCase(),
        url: String(url || ''),
        async: asyncArg !== false,
        user: userArg,
        password: passwordArg
      };
      this.__rcHeaders = {};
      return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
      if (this.__rcHeaders && name) {
        this.__rcHeaders[String(name)] = String(value);
      }
      return origSetRequestHeader.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function (body) {
      var xhr = this;
      var meta = xhr.__rcMeta || { method: 'GET', url: '', async: true };
      var headers = xhr.__rcHeaders || {};
      var start = Date.now();
      var trigger = currentTriggerMeta();
      var urlMeta = extractUrlMeta(meta.url);
      var parsedPath = urlMeta.pathname;
      var payloadMeta = extractPayloadMeta(body, urlMeta.hasCompressionParam, headers);
      var payloadKeys = payloadMeta.payloadKeys;

      if (!bypassingPause && isUserTriggeredBackendCall(meta.method, meta.url, headers)) {
        var pauseId = 'pause-' + (++pausedSeq);
        var replayHeaders = {};
        var headerKeys = Object.keys(headers);
        for (var hk = 0; hk < headerKeys.length; hk++) {
          replayHeaders[headerKeys[hk]] = headers[headerKeys[hk]];
        }
        var replayBody = body;
        rememberPausedCall(pauseId, function () {
          bypassingPause = true;
          try {
            var replayXhr = new XMLHttpRequest();
            origOpen.call(replayXhr, meta.method, meta.url, meta.async !== false, meta.user, meta.password);
            replayXhr.__rcMeta = { method: meta.method, url: meta.url, async: meta.async !== false };
            replayXhr.__rcHeaders = replayHeaders;
            var hKeys = Object.keys(replayHeaders);
            for (var hi = 0; hi < hKeys.length; hi++) {
              if (hKeys[hi].toLowerCase() === 'x-rc-replay-once') continue;
              origSetRequestHeader.call(replayXhr, hKeys[hi], replayHeaders[hKeys[hi]]);
            }
            if (isSameOriginUrl(meta.url)) {
              origSetRequestHeader.call(replayXhr, 'X-RC-Replay-Once', '1');
            }
            replayXhr.send(replayBody);
          } finally {
            bypassingPause = false;
          }
        });
        post('rc:backend-call-paused', {
          id: pauseId,
          routePath: window.location.pathname || '/',
          method: meta.method,
          url: redactUrlForBridge(meta.url),
          pathname: parsedPath,
          triggerLabel: trigger.triggerLabel,
          triggerSelector: trigger.triggerSelector,
          payloadKeys: payloadKeys,
          isBackground: !trigger.triggerLabel,
          kind: 'xhr'
        });
        setTimeout(function () {
          try {
            xhr.dispatchEvent(new Event('abort'));
            xhr.dispatchEvent(new Event('loadend'));
          } catch (_e) {}
        }, 0);
        return;
      }

      xhr.addEventListener('loadend', function () {
        if (meta.url && meta.url.indexOf('/__rc_') !== -1) return;
        if (xhr.status === 401 || xhr.status === 403 || isAuthHandshakeUrl(meta.url)) {
          schedulePersonaStateRefresh(80);
        }
        post('rc:network-event', {
          routePath: window.location.pathname || '/',
          method: meta.method,
          url: redactUrlForBridge(meta.url),
          pathname: parsedPath,
          host: urlMeta.host,
          isThirdParty: urlMeta.isThirdParty,
          transport: 'xhr',
          queryKeys: urlMeta.queryKeys,
          payloadKind: payloadMeta.payloadKind,
          eventNames: payloadMeta.eventNames,
          contentType: payloadMeta.contentType,
          status: xhr.status,
          ok: xhr.status >= 200 && xhr.status < 400,
          durationMs: Date.now() - start,
          payloadKeys: payloadKeys,
          triggerLabel: trigger.triggerLabel,
          triggerSelector: trigger.triggerSelector
        });
      });
      return origSend.apply(this, arguments);
    };
  }

  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    var origSendBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      var rawUrl = String(url || '');
      var parsedPath = rawUrl;
      try {
        parsedPath = new URL(rawUrl, window.location.href).pathname || '/';
      } catch (_e) {}
      if (backendPolicy === 'navigate-only' && !bypassingPause) {
        var trigger = currentTriggerMeta();
        var beaconMeta = data ? extractPayloadMeta(data, false, null) : {};
        var pauseId = 'pause-' + (++pausedSeq);
        rememberPausedCall(pauseId, function () {
          bypassingPause = true;
          try {
            origSendBeacon(url, data);
          } finally {
            bypassingPause = false;
          }
        });
        post('rc:backend-call-paused', {
          id: pauseId,
          routePath: window.location.pathname || '/',
          method: 'POST',
          url: redactUrlForBridge(rawUrl),
          pathname: parsedPath,
          triggerLabel: trigger.triggerLabel,
          triggerSelector: trigger.triggerSelector,
          payloadKeys: beaconMeta.payloadKeys,
          isBackground: !trigger.triggerLabel,
          kind: 'fetch'
        });
        return false;
      }
      return origSendBeacon(url, data);
    };
  }

  if (typeof window.EventSource === 'function') {
    var OrigEventSource = window.EventSource;
    var WrappedEventSource = function (url, eventSourceInitDict) {
      var rawUrl = String(url || '');
      var parsedPath = rawUrl;
      try {
        parsedPath = new URL(rawUrl, window.location.href).pathname || '/';
      } catch (_e) {}
      if (backendPolicy === 'navigate-only' && !bypassingPause) {
        var trigger = currentTriggerMeta();
        var pauseId = 'pause-' + (++pausedSeq);
        rememberPausedCall(pauseId, function () {
          bypassingPause = true;
          try {
            new OrigEventSource(url, eventSourceInitDict);
          } finally {
            bypassingPause = false;
          }
        });
        post('rc:backend-call-paused', {
          id: pauseId,
          routePath: window.location.pathname || '/',
          method: 'GET',
          url: redactUrlForBridge(rawUrl),
          pathname: parsedPath,
          triggerLabel: trigger.triggerLabel,
          triggerSelector: trigger.triggerSelector,
          isBackground: !trigger.triggerLabel,
          kind: 'fetch'
        });
        return {
          url: rawUrl,
          withCredentials: Boolean(eventSourceInitDict && eventSourceInitDict.withCredentials),
          readyState: 2,
          CONNECTING: 0,
          OPEN: 1,
          CLOSED: 2,
          onopen: null,
          onmessage: null,
          onerror: null,
          close: function () {},
          addEventListener: function () {},
          removeEventListener: function () {},
          dispatchEvent: function () { return false; }
        };
      }
      return eventSourceInitDict !== undefined
        ? new OrigEventSource(url, eventSourceInitDict)
        : new OrigEventSource(url);
    };
    WrappedEventSource.CONNECTING = 0;
    WrappedEventSource.OPEN = 1;
    WrappedEventSource.CLOSED = 2;
    WrappedEventSource.prototype = OrigEventSource.prototype;
    window.EventSource = WrappedEventSource;
  }

  // Parent command listener
  window.addEventListener('message', function (event) {
    if (!event || event.source !== window.parent || window.parent === window) return;
    if (!isAllowedLocalParentOrigin(event.origin)) return;
    if (!trustedParentOrigin) {
      trustedParentOrigin = event.origin;
    } else if (event.origin !== trustedParentOrigin) {
      return;
    }
    var d = event && event.data;
    if (!d || d.source !== 'repocanvas-parent') return;
    if (d.type === 'rc:hit-test') {
      handleHitTest(d.reqId, Number(d.xPct || 0), Number(d.yPct || 0), Boolean(d.freePlace), d.region || null);
    } else if (d.type === 'rc:set-annotate-armed') {
      annotateArmed = Boolean(d.armed);
      annotateScrollLocked = Boolean(d.lockScroll);
      if (!annotateArmed) activeAnnotateDrag = false;
      if (document.documentElement) {
        document.documentElement.style.cursor = annotateArmed ? 'crosshair' : '';
      }
    } else if (d.type === 'rc:scroll-by') {
      try {
        window.scrollBy(Number(d.deltaX || 0), Number(d.deltaY || 0));
      } catch (_e) {}
    } else if (d.type === 'rc:set-backend-policy') {
      backendPolicy = d.policy === 'navigate-only' ? 'navigate-only' : 'run-backend';
    } else if (d.type === 'rc:replay-paused-call' && typeof d.id === 'string') {
      var pausedEntry = pendingPausedCalls[d.id];
      if (pausedEntry) {
        delete pendingPausedCalls[d.id];
        try {
          pausedEntry.replay();
        } catch (_e) {}
      }
    } else if (d.type === 'rc:watch-anchors') {
      watchedAnchors = Array.isArray(d.anchors) ? d.anchors : [];
      scheduleAnchorRects();
    } else if (d.type === 'rc:highlight-element') {
      showHighlightBox(d.target || d.selector || null);
    } else if (
      d.type === 'rc:navigate' &&
      typeof d.routePath === 'string' &&
      d.routePath.charAt(0) === '/' &&
      d.routePath.charAt(1) !== '/'
    ) {
      try {
        window.location.assign(d.routePath);
      } catch (_e) {}
    } else if (d.type === 'rc:sync-persona') {
      if (typeof d.personaId === 'string') activePersona = d.personaId;
      applyPersonaStateFromProxy(Boolean(d.reload));
    } else if (d.type === 'rc:ping') {
      post('rc:bridge-ready', { backendPolicy: backendPolicy, personaId: activePersona });
      emitRouteChanged();
      collectPageLinks();
      scheduleAnchorRects();
      schedulePersonaStateRefresh(10);
      checkOAuthHandoffMeta();
    }
  });

  if (typeof MutationObserver !== 'undefined') {
    var mo = new MutationObserver(function () {
      scheduleLinksScan();
      scheduleAnchorRects();
    });
    if (document.documentElement) {
      mo.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['hidden', 'style', 'class', 'open', 'aria-hidden', 'data-state']
      });
    }
  }

  post('rc:bridge-ready', { backendPolicy: backendPolicy, personaId: activePersona });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      emitRouteChanged();
      collectPageLinks();
      applyPersonaStateFromProxy(false);
      checkOAuthHandoffMeta();
    });
  } else {
    emitRouteChanged();
    collectPageLinks();
    applyPersonaStateFromProxy(false);
    checkOAuthHandoffMeta();
  }
})();
`;
}
__name(buildSiteBridgeScript, "buildSiteBridgeScript");

// server/siteProxy.mjs
var DEFAULT_DEV_PORTS = [3e3, 3001, 4e3, 4321, 5173, 5174, 8e3, 8080, 8081];
function escapeHtmlText(raw) {
  return String(raw ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
__name(escapeHtmlText, "escapeHtmlText");
function buildProxyUnreachableHtml({ targetOrigin, routePath, errorCode, errorMessage, parentOrigin }) {
  const nonce = crypto7.randomBytes(16).toString("base64");
  const payload = JSON.stringify({
    source: "repocanvas-bridge",
    type: "rc:proxy-unreachable",
    targetOrigin,
    routePath,
    errorCode: errorCode || "",
    errorMessage: errorMessage || ""
  }).replace(/</g, "\\u003c");
  const targetParentOrigin = JSON.stringify(parentOrigin || "*").replace(/</g, "\\u003c");
  const headline = `Could not reach ${targetOrigin}`;
  const detail = errorMessage || "The site did not respond.";
  return {
    nonce,
    html: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtmlText(headline)}</title>
<style nonce="${nonce}">
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;background:#F6F5F1;color:#161615;font-family:system-ui,-apple-system,sans-serif;}
  .card{max-width:460px;width:100%;background:#FFFFFF;border:1px solid #E0DCD3;border-radius:12px;padding:20px 22px;box-shadow:0 8px 24px -12px rgba(22,22,21,0.12);}
  h1{margin:0 0 8px;font-size:15px;font-weight:600;line-height:1.35;}
  p{margin:0;font-size:13px;line-height:1.5;color:#52504A;}
  code{display:block;margin-top:12px;padding:8px 10px;border-radius:8px;background:#EEECE6;color:#161615;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;word-break:break-word;}
</style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtmlText(headline)}</h1>
    <p>RepoCanvas proxy could not reach ${escapeHtmlText(targetOrigin)}. Choose a running local server, enter another URL, or view the code blueprint from the fallback menu.</p>
    <code>${escapeHtmlText(detail)}</code>
  </div>
  <script nonce="${nonce}">
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(${payload}, ${targetParentOrigin});
      }
    } catch {}
  </script>
</body>
</html>`
  };
}
__name(buildProxyUnreachableHtml, "buildProxyUnreachableHtml");
function isDocumentNavigationRequest(req, method) {
  if (method !== "GET") return false;
  const dest = String(req.headers["sec-fetch-dest"] || "").toLowerCase();
  if (dest === "iframe" || dest === "document") return true;
  const accept = String(req.headers["accept"] || "").toLowerCase();
  return accept.includes("text/html");
}
__name(isDocumentNavigationRequest, "isDocumentNavigationRequest");
var MAX_PROXY_SESSIONS = 4;
var LOCAL_LOOPBACK_HOSTS = /* @__PURE__ */ new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
var TRIVIAL_STORAGE_VALUES = /* @__PURE__ */ new Set(["", "null", "undefined", "false", "{}", "[]"]);
var activeSessions = /* @__PURE__ */ new Map();
var gateEventSeq = 0;
var STATIC_ASSET_EXT_RE = /\.(?:js|mjs|cjs|css|map|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|eot)$/i;
var FRAMEWORK_STATIC_PATH_RE = /^\/(?:_next\/static|@vite|@fs|@id|node_modules|__vite)(?:\/|$)/i;
var AUTH_ENTRY_PATH_RE = /^\/(?:login|log-in|signin|sign-in|signup|sign-up|register|forgot-password|reset-password|auth|sso|oauth)(?:\/|$)/i;
var TOP_LEVEL_AUTH_HANDSHAKE_RE = /^\/(?:login|log-in|signin|sign-in|oauth|sso|__clerk|auth\/callback|auth\/v1\/(?:token|callback|authorize|otp|magiclink|verify))(?:\/|$)/i;
var API_AUTH_HANDSHAKE_RE = /^\/api\/auth(?:\/(?:signin|sign-in|login|log-in|callback|session|csrf|providers|token|refresh|verify|magic-link|otp|passkey|webauthn|two-factor|error)(?:\/|$)|\/?$)/i;
var EXTERNAL_OAUTH_HOST_RE = /(?:accounts\.google\.com|github\.com\/login|appleid\.apple\.com|login\.microsoftonline\.com|auth0\.com|clerk\.|okta\.com|supabase\.co\/auth)/i;
function isAuthHandshakePath(pathnameOnly) {
  const clean = String(pathnameOnly || "/").split("?")[0] || "/";
  return TOP_LEVEL_AUTH_HANDSHAKE_RE.test(clean) || API_AUTH_HANDSHAKE_RE.test(clean);
}
__name(isAuthHandshakePath, "isAuthHandshakePath");
function isAllowedClientUrl(raw) {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (typeof val !== "string") return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed.toLowerCase() === "null") return false;
  if (/^(?:vscode-webview|vscode-file|app|file):/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return LOCAL_LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}
__name(isAllowedClientUrl, "isAllowedClientUrl");
function normalizeParentOrigin(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || !isAllowedClientUrl(trimmed)) return "";
  if (/^(?:vscode-webview|vscode-file|app|file):/i.test(trimmed)) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.origin;
  } catch {
    return "";
  }
}
__name(normalizeParentOrigin, "normalizeParentOrigin");
function isAllowedProxyRequest(headers = {}, method = "GET", options = {}) {
  const rawHost = headers.host;
  const hostStr = Array.isArray(rawHost) ? rawHost[0] : rawHost;
  if (typeof hostStr === "string" && hostStr.trim()) {
    const trimmedHost = hostStr.trim();
    if (/[\s/?#@]/.test(trimmedHost)) return false;
    try {
      const parsedHost = new URL(`http://${trimmedHost}`);
      if (!LOCAL_LOOPBACK_HOSTS.has(parsedHost.hostname.toLowerCase())) {
        return false;
      }
    } catch {
      return false;
    }
  }
  const rawOrigin = headers.origin;
  const originStr = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
  const hasOrigin = typeof originStr === "string" && Boolean(originStr.trim());
  if (hasOrigin && !isAllowedClientUrl(originStr)) {
    return false;
  }
  const rawReferer = headers.referer;
  const refererStr = Array.isArray(rawReferer) ? rawReferer[0] : rawReferer;
  const hasReferer = typeof refererStr === "string" && Boolean(refererStr.trim());
  if (hasReferer && !isAllowedClientUrl(refererStr)) {
    return false;
  }
  const rawSite = headers["sec-fetch-site"];
  const siteStr = Array.isArray(rawSite) ? rawSite[0] : rawSite;
  if (typeof siteStr === "string" && siteStr.trim()) {
    const site = siteStr.trim().toLowerCase();
    if (site === "same-origin" || site === "same-site" || site === "none") {
      return true;
    }
    if (site === "cross-site") {
      if (options.sameOriginOnly === true) {
        return false;
      }
      const upper = String(method || "GET").toUpperCase();
      if (upper !== "GET" && upper !== "HEAD" && upper !== "OPTIONS") {
        return false;
      }
      const rawDest = headers["sec-fetch-dest"];
      const dest = String(Array.isArray(rawDest) ? rawDest[0] : rawDest || "").trim().toLowerCase();
      return (dest === "iframe" || dest === "document") && (hasOrigin || hasReferer);
    }
    return false;
  }
  return true;
}
__name(isAllowedProxyRequest, "isAllowedProxyRequest");
function isLocalHostname(hostname) {
  const clean = String(hostname || "").replace(/^\[|\]$/g, "").toLowerCase();
  return clean === "localhost" || clean === "127.0.0.1" || clean === "::1" || clean.endsWith(".local");
}
__name(isLocalHostname, "isLocalHostname");
function isBlockedByProxyBackstop(method, pathnameOnly, reqHeaders = {}) {
  const upper = String(method || "GET").toUpperCase();
  const cleanPath = String(pathnameOnly || "/");
  if (cleanPath === "/__rc_bridge.js" || cleanPath.startsWith("/__rc_")) return false;
  if (upper === "OPTIONS" || upper === "HEAD") return false;
  if (FRAMEWORK_STATIC_PATH_RE.test(cleanPath) || STATIC_ASSET_EXT_RE.test(cleanPath)) {
    return false;
  }
  const authHandshake = isAuthHandshakePath(cleanPath);
  if (reqHeaders["next-action"] !== void 0) return !authHandshake;
  if (upper !== "GET") return !authHandshake;
  const isFrameworkNav = reqHeaders["rsc"] !== void 0 || reqHeaders["next-router-prefetch"] !== void 0 || reqHeaders["next-router-state-tree"] !== void 0;
  if (isFrameworkNav) return false;
  const accept = String(reqHeaders["accept"] || "").toLowerCase();
  if (accept.includes("text/event-stream")) return true;
  return false;
}
__name(isBlockedByProxyBackstop, "isBlockedByProxyBackstop");
function isDevHmrWebSocket(req) {
  const reqUrl = String(req?.url || "/");
  if (/^\/(?:_next\/webpack-hmr|@vite|__vite|hmr|sockjs-node)(?:[/?]|$)/i.test(reqUrl)) {
    return true;
  }
  const proto = String(req?.headers?.["sec-websocket-protocol"] || "").toLowerCase();
  return proto.includes("vite-hmr") || proto.includes("webpack-hmr");
}
__name(isDevHmrWebSocket, "isDevHmrWebSocket");
var METADATA_HOSTS = /* @__PURE__ */ new Set([
  "169.254.169.254",
  "metadata.google.internal",
  "metadata.goog"
]);
function isMetadataIp(host) {
  const clean = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (METADATA_HOSTS.has(clean)) return true;
  if (clean.startsWith("169.254.")) return true;
  if (clean.startsWith("fe80:")) return true;
  return false;
}
__name(isMetadataIp, "isMetadataIp");
function validateProxyTargetUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new Error("Please enter a valid http:// or https:// website URL.");
  }
  let candidate = rawUrl.trim();
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    candidate = /^localhost(?::|\/|$)|^127\.0\.0\.1(?::|\/|$)/i.test(candidate) ? `http://${candidate}` : `https://${candidate}`;
  }
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error("Could not parse that URL. Try e.g. http://localhost:3000 or https://example.com.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs can be loaded in RepoCanvas.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("URLs containing embedded username or password credentials are not allowed.");
  }
  if (!parsed.hostname || isMetadataIp(parsed.hostname)) {
    throw new Error("That destination address cannot be proxied.");
  }
  return parsed;
}
__name(validateProxyTargetUrl, "validateProxyTargetUrl");
function stripFrameAncestorsFromCsp(cspValue) {
  if (typeof cspValue !== "string" || !cspValue.trim()) return "";
  return cspValue.split(";").map((part) => part.trim()).filter((part) => part && !/^frame-ancestors\b/i.test(part)).join("; ");
}
__name(stripFrameAncestorsFromCsp, "stripFrameAncestorsFromCsp");
function extractScriptNonceFromCsp(cspValue) {
  if (typeof cspValue !== "string" || !cspValue.trim()) return "";
  const directives = cspValue.split(";").map((d) => d.trim()).filter(Boolean);
  for (const prefix of ["script-src-elem", "script-src", "default-src"]) {
    const dir = directives.find((d) => new RegExp(`^${prefix}\\b`, "i").test(d));
    if (!dir) continue;
    const match = dir.match(/'nonce-([^']+)'/i);
    if (match && match[1]) return match[1];
  }
  return "";
}
__name(extractScriptNonceFromCsp, "extractScriptNonceFromCsp");
function adaptCspForLoopbackPreview(cspValue) {
  const base = stripFrameAncestorsFromCsp(cspValue);
  if (!base) return "";
  return base.split(";").map((part) => part.trim()).filter(
    (part) => part && !/^(?:upgrade-insecure-requests|block-all-mixed-content)\b/i.test(part)
  ).map((part) => {
    const m = part.match(/^(script-src(?:-elem)?)(?:\s+(.*))?$/i);
    if (!m) return part;
    const directiveName = m[1];
    let tokens = (m[2] || "").trim().split(/\s+/).filter(Boolean);
    const hasNonce = tokens.some((t) => /^'nonce-[^']+'$/i.test(t));
    if (!hasNonce) {
      tokens = tokens.filter((t) => !/^'strict-dynamic'$/i.test(t));
    }
    if (tokens.length === 1 && /^'none'$/i.test(tokens[0])) {
      tokens = ["'self'"];
    } else if (!tokens.some((t) => /^'self'$/i.test(t) || t === "*")) {
      tokens.unshift("'self'");
    }
    return `${directiveName} ${tokens.join(" ")}`.trim();
  }).join("; ");
}
__name(adaptCspForLoopbackPreview, "adaptCspForLoopbackPreview");
function adaptSetCookieForLoopback(cookieHeader) {
  if (typeof cookieHeader !== "string") return cookieHeader;
  return cookieHeader.replace(/;\s*Domain=[^;]+/gi, "").replace(/;\s*Secure\b/gi, "").replace(/;\s*SameSite=None\b/gi, "; SameSite=Lax");
}
__name(adaptSetCookieForLoopback, "adaptSetCookieForLoopback");
function injectBridgeIntoHtml(html, bridgeUrlPath = "/__rc_bridge.js", targetOrigin = "", backendPolicy = "navigate-only", scriptNonce = "", personaId = "guest", parentOrigin = "") {
  if (typeof html !== "string") return html;
  if (html.includes(bridgeUrlPath)) return html;
  const escapedOrigin = String(targetOrigin || "").replace(/"/g, "&quot;");
  const safeParentOrigin = normalizeParentOrigin(parentOrigin);
  const safePolicy = backendPolicy === "navigate-only" ? "navigate-only" : "run-backend";
  const safePersona = normalizePersonaId(personaId) ?? "guest";
  let resolvedNonce = String(scriptNonce || "").trim();
  if (!resolvedNonce) {
    const htmlNonceMatch = html.match(/<script\b[^>]*\bnonce=["']([^"']+)["']/i);
    if (htmlNonceMatch && htmlNonceMatch[1]) {
      resolvedNonce = htmlNonceMatch[1].trim();
    }
  }
  const escapedNonce = resolvedNonce.replace(/"/g, "&quot;");
  const nonceAttr = escapedNonce ? ` nonce="${escapedNonce}"` : "";
  const originMeta = escapedOrigin ? `<meta name="rc-target-origin" content="${escapedOrigin}">` : "";
  const parentOriginMeta = safeParentOrigin ? `<meta name="rc-parent-origin" content="${escapeHtmlAttr(safeParentOrigin)}">` : "";
  const policyMeta = `<meta name="rc-backend-policy" content="${safePolicy}">`;
  const personaMeta = `<meta name="rc-persona" content="${safePersona}">`;
  const tag = `${originMeta}${parentOriginMeta}${policyMeta}${personaMeta}<script${nonceAttr} src="${bridgeUrlPath}"></script>`;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (m) => `${m}${tag}`);
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html[^>]*>/i, (m) => `${m}${tag}`);
  }
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${tag}</body>`);
  }
  return `${tag}${html}`;
}
__name(injectBridgeIntoHtml, "injectBridgeIntoHtml");
function escapeHtmlAttr(value) {
  return String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
__name(escapeHtmlAttr, "escapeHtmlAttr");
function buildOAuthHandoffHtml({ providerHost, intendedRoute }) {
  const safeHost = escapeHtmlAttr(providerHost || "external OAuth");
  const safeRoute = escapeHtmlAttr(intendedRoute || "/");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="rc-oauth-handoff" content="${safeHost}" />
  <meta name="rc-intended-route" content="${safeRoute}" />
  <title>Sign in with ${safeHost}</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #F6F5F1; color: #161615; display: grid; place-items: center; min-height: 100vh; padding: 24px; }
    .card { max-width: 460px; width: 100%; background: #FFFFFF; border: 1px solid #E0DCD3; border-radius: 14px; padding: 24px; box-shadow: 0 12px 32px -14px rgba(22,22,21,0.16); }
    .tag { display: inline-block; font-family: ui-monospace, monospace; font-size: 11px; padding: 3px 8px; border-radius: 999px; background: #EEF3FC; color: #153FA0; border: 1px solid #C5D5F5; }
    h1 { margin: 12px 0 8px; font-size: 18px; font-weight: 600; }
    p { margin: 0; font-size: 13px; line-height: 1.5; color: #52504A; }
    code { font-family: ui-monospace, monospace; font-size: 12px; background: #EEECE6; padding: 1px 5px; border-radius: 4px; color: #161615; }
  </style>
</head>
<body>
  <main class="card">
    <span class="tag">${safeHost}</span>
    <h1>External sign-in paused for preview</h1>
    <p><code>${safeHost}</code> blocks embedding inside preview frames. Use <strong>Sign in via browser</strong> in the RepoCanvas bar above to complete sign-in on your real origin and automatically sync this session back into <code>${safeRoute}</code>.</p>
  </main>
</body>
</html>`;
}
__name(buildOAuthHandoffHtml, "buildOAuthHandoffHtml");
function bufferRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.byteLength;
      if (total > 16 * 1024 * 1024) {
        reject(new Error("Proxied request body exceeded 16MB limit."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
__name(bufferRequestBody, "bufferRequestBody");
function normalizeForwardedHeaders(reqHeaders, upstreamUrl, proxyOrigin, personaContext = null, options = {}) {
  const bypassCache = options.bypassCache === true;
  const out = {};
  for (const [k, v] of Object.entries(reqHeaders)) {
    if (v === void 0) continue;
    const lower = k.toLowerCase();
    if (lower === "host" || lower === "connection" || lower === "keep-alive" || lower === "transfer-encoding" || lower === "accept-encoding" || lower === "x-rc-replay-once" || lower === "cookie" || lower.startsWith("sec-fetch-") || bypassCache && (lower === "if-none-match" || lower === "if-modified-since" || lower === "cache-control" || lower === "pragma")) {
      continue;
    }
    if (lower === "origin" && typeof v === "string" && v.startsWith(proxyOrigin)) {
      out[k] = upstreamUrl.origin;
      continue;
    }
    if (lower === "referer" && typeof v === "string" && v.startsWith(proxyOrigin)) {
      out[k] = `${upstreamUrl.origin}${v.slice(proxyOrigin.length)}`;
      continue;
    }
    out[k] = v;
  }
  if (personaContext?.customHeaders) {
    const existingLower = new Set(Object.keys(out).map((key) => key.toLowerCase()));
    for (const [hk, hv] of Object.entries(personaContext.customHeaders)) {
      const lowerKey = hk.toLowerCase();
      if (existingLower.has(lowerKey)) {
        for (const oldKey of Object.keys(out)) {
          if (oldKey.toLowerCase() === lowerKey) delete out[oldKey];
        }
      }
      out[hk] = hv;
    }
  }
  if (personaContext?.cookieHeader) {
    out.cookie = personaContext.cookieHeader;
  }
  out.host = upstreamUrl.host;
  out["accept-encoding"] = "identity";
  if (bypassCache) {
    out["cache-control"] = "no-cache";
    out.pragma = "no-cache";
  }
  return out;
}
__name(normalizeForwardedHeaders, "normalizeForwardedHeaders");
function normalizeResponseHeaders(rawHeaders, upstreamOrigin, proxyOrigin, options = {}) {
  const isolateCookies = options.isolateCookies !== false;
  const bypassCache = options.bypassCache === true;
  const out = {};
  for (const [k, v] of Object.entries(rawHeaders)) {
    if (v === void 0) continue;
    const lower = k.toLowerCase();
    if (lower === "x-frame-options" || lower === "strict-transport-security" || lower === "content-security-policy-report-only" || lower === "content-length" || lower === "content-encoding" || lower === "transfer-encoding" || bypassCache && (lower === "etag" || lower === "last-modified" || lower === "expires" || lower === "cache-control" || lower === "pragma")) {
      continue;
    }
    if (lower === "content-security-policy") {
      const val = Array.isArray(v) ? v.join("; ") : String(v);
      const adapted = adaptCspForLoopbackPreview(val);
      if (adapted) out[k] = adapted;
      continue;
    }
    if (lower === "set-cookie") {
      if (isolateCookies) {
        continue;
      }
      out[k] = Array.isArray(v) ? v.map(adaptSetCookieForLoopback) : adaptSetCookieForLoopback(String(v));
      continue;
    }
    if (lower === "location" && typeof v === "string" && v.startsWith(upstreamOrigin)) {
      out[k] = `${proxyOrigin}${v.slice(upstreamOrigin.length)}`;
      continue;
    }
    out[k] = v;
  }
  if (options.enforceLocalFrameAncestors === true) {
    const existingCspKey = Object.keys(out).find(
      (key) => key.toLowerCase() === "content-security-policy"
    );
    if (existingCspKey && typeof out[existingCspKey] === "string" && out[existingCspKey].trim()) {
      out[existingCspKey] = `${out[existingCspKey]}; ${LOCAL_BRIDGE_FRAME_ANCESTORS_DIRECTIVE}`;
    } else {
      out["Content-Security-Policy"] = LOCAL_BRIDGE_FRAME_ANCESTORS_DIRECTIVE;
    }
  }
  if (bypassCache) {
    out["Cache-Control"] = "no-store, no-cache, must-revalidate";
    out["Pragma"] = "no-cache";
  }
  return out;
}
__name(normalizeResponseHeaders, "normalizeResponseHeaders");
function listenLoopback(server) {
  return new Promise((resolve, reject) => {
    const onError = /* @__PURE__ */ __name((err) => {
      server.off("listening", onListening);
      reject(err);
    }, "onError");
    const onListening = /* @__PURE__ */ __name(() => {
      server.off("error", onError);
      const addr = server.address();
      resolve(typeof addr === "object" && addr ? addr.port : 0);
    }, "onListening");
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(0, "127.0.0.1");
  });
}
__name(listenLoopback, "listenLoopback");
async function closeSessionRecord(record) {
  if (!record) return;
  activeSessions.delete(record.targetOrigin);
  try {
    record.server.closeAllConnections?.();
    await new Promise((resolve) => {
      const fallbackTimer = setTimeout(resolve, 1500);
      fallbackTimer.unref?.();
      record.server.close(() => {
        clearTimeout(fallbackTimer);
        resolve();
      });
    });
  } catch {
  }
}
__name(closeSessionRecord, "closeSessionRecord");
async function createOrReuseProxySession(rawTargetUrl, options = {}) {
  const parsed = validateProxyTargetUrl(rawTargetUrl);
  const targetOrigin = parsed.origin;
  const initialPath = `${parsed.pathname || "/"}${parsed.search || ""}${parsed.hash || ""}`;
  const requestedPolicy = options?.backendPolicy === "navigate-only" || options?.backendPolicy === "run-backend" ? options.backendPolicy : null;
  const requestedPersona = typeof options?.personaId === "string" ? normalizePersonaId(options.personaId) : null;
  const requestedPersonaScopeKey = typeof options?.personaScopeKey === "string" && options.personaScopeKey.trim() ? options.personaScopeKey.trim() : null;
  const requestedStateOptions = options?.stateOptions && typeof options.stateOptions === "object" ? options.stateOptions : {};
  const requestedParentOrigin = normalizeParentOrigin(options?.parentOrigin);
  const defaultPolicy = "navigate-only";
  const existing = activeSessions.get(targetOrigin);
  if (existing) {
    existing.lastUsedAt = Date.now();
    if (requestedPolicy) {
      existing.backendPolicy = requestedPolicy;
    }
    if (requestedPersona) {
      existing.activePersona = requestedPersona;
    }
    if (requestedPersonaScopeKey) {
      existing.personaScopeKey = requestedPersonaScopeKey;
    }
    if (options?.stateOptions && typeof options.stateOptions === "object") {
      existing.stateOptions = requestedStateOptions;
    }
    if (requestedParentOrigin) {
      existing.parentOrigin = requestedParentOrigin;
    }
    return {
      sessionId: existing.sessionId,
      proxyOrigin: existing.proxyOrigin,
      targetOrigin: existing.targetOrigin,
      personaScopeKey: existing.personaScopeKey,
      initialPath,
      backendPolicy: existing.backendPolicy,
      activePersona: existing.activePersona,
      personas: getPersonaStatuses(existing.personaScopeKey, existing.stateOptions)
    };
  }
  if (activeSessions.size >= MAX_PROXY_SESSIONS) {
    let oldest = null;
    for (const rec of activeSessions.values()) {
      if (!oldest || rec.lastUsedAt < oldest.lastUsedAt) {
        oldest = rec;
      }
    }
    if (oldest) {
      await closeSessionRecord(oldest);
    }
  }
  const sessionId = crypto7.randomBytes(8).toString("hex");
  const bridgeScript = buildSiteBridgeScript();
  const isHttps = parsed.protocol === "https:";
  const clientMod = isHttps ? https : http2;
  let proxyOrigin = "";
  const record = {
    sessionId,
    proxyOrigin: "",
    targetOrigin,
    personaScopeKey: requestedPersonaScopeKey ?? targetOrigin,
    stateOptions: requestedStateOptions,
    parentOrigin: requestedParentOrigin,
    server: null,
    backendPolicy: requestedPolicy ?? defaultPolicy,
    activePersona: requestedPersona ?? "guest",
    pendingGuestCapture: null,
    lastGateEvent: null,
    hardReloadUntil: 0,
    lastUsedAt: Date.now()
  };
  function resolvePersonaRequestContext(pathnameOnly) {
    if (record.activePersona === "guest") {
      const guestCookie = record.pendingGuestCapture ? buildCookieHeaderFromMap(record.pendingGuestCapture.cookies, pathnameOnly) : "";
      return {
        cookieHeader: guestCookie,
        customHeaders: {}
      };
    }
    return {
      cookieHeader: buildCookieHeaderForPersona(
        record.personaScopeKey,
        record.activePersona,
        pathnameOnly,
        record.stateOptions
      ),
      customHeaders: getCustomHeadersForPersona(
        record.personaScopeKey,
        record.activePersona,
        record.stateOptions
      )
    };
  }
  __name(resolvePersonaRequestContext, "resolvePersonaRequestContext");
  const server = http2.createServer(async (req, res) => {
    const reqUrl = req.url || "/";
    const pathnameOnly = reqUrl.split("?")[0];
    const method = (req.method || "GET").toUpperCase();
    if (pathnameOnly === "/__rc_persona_state" && method === "GET") {
      if (!isAllowedProxyRequest(req.headers, method, { sameOriginOnly: true })) {
        res.statusCode = 403;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ error: "Forbidden cross-origin persona state request." }));
        return;
      }
      const parsedStateUrl = new URL(reqUrl, "http://127.0.0.1");
      const clientPath = parsedStateUrl.searchParams.get("pathname") || "/";
      const storage = record.activePersona === "guest" ? { ...record.pendingGuestCapture?.storage ?? {} } : getClientStorageForPersona(
        record.personaScopeKey,
        record.activePersona,
        record.stateOptions
      );
      const nonHttpOnlyCookies = record.activePersona === "guest" ? [] : getNonHttpOnlyCookiesForPersona(record.personaScopeKey, record.activePersona, {
        ...record.stateOptions,
        pathname: clientPath
      });
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      res.end(
        JSON.stringify({
          activePersona: record.activePersona,
          storage,
          nonHttpOnlyCookies,
          pendingGuestCapture: Boolean(record.pendingGuestCapture),
          lastGateEvent: record.lastGateEvent
        })
      );
      return;
    }
    if (pathnameOnly === "/__rc_persona_storage" && method === "POST") {
      if (!isAllowedProxyRequest(req.headers, method, { sameOriginOnly: true })) {
        res.statusCode = 403;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ error: "Forbidden cross-origin persona storage request." }));
        return;
      }
      const reqContentType = String(req.headers["content-type"] || "").toLowerCase();
      if (!reqContentType.includes("application/json")) {
        res.statusCode = 415;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ error: "Content-Type must be application/json." }));
        return;
      }
      try {
        const bodyBuf = await bufferRequestBody(req);
        const parsedBody = bodyBuf.byteLength > 0 ? JSON.parse(bodyBuf.toString("utf8")) : {};
        const rawStorage = parsedBody?.storage && typeof parsedBody.storage === "object" ? parsedBody.storage : {};
        const cleanStorage = {};
        let count = 0;
        for (const [k, v] of Object.entries(rawStorage)) {
          if (count >= 32) break;
          if (typeof k === "string" && k.trim() && typeof v === "string") {
            cleanStorage[k] = v;
            count += 1;
          }
        }
        if (record.activePersona === "guest") {
          const meaningfulStorage = {};
          for (const [k, v] of Object.entries(cleanStorage)) {
            if (!TRIVIAL_STORAGE_VALUES.has(v.trim().toLowerCase())) {
              meaningfulStorage[k] = v;
            }
          }
          if (Object.keys(meaningfulStorage).length > 0) {
            record.pendingGuestCapture = {
              cookies: record.pendingGuestCapture?.cookies ?? {},
              storage: { ...record.pendingGuestCapture?.storage ?? {}, ...meaningfulStorage },
              updatedAt: Date.now()
            };
          }
        } else {
          savePersonaStorageSnapshot(
            record.personaScopeKey,
            record.activePersona,
            cleanStorage,
            record.stateOptions
          );
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.end(
          JSON.stringify({
            ok: true,
            activePersona: record.activePersona,
            pendingGuestCapture: Boolean(record.pendingGuestCapture)
          })
        );
      } catch (err) {
        res.statusCode = 400;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : "Invalid storage snapshot" }));
      }
      return;
    }
    if (!isAllowedProxyRequest(req.headers, method)) {
      res.statusCode = 403;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: "Forbidden cross-site or rebound request to RepoCanvas proxy." }));
      return;
    }
    if (pathnameOnly === "/__rc_bridge.js") {
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      res.end(bridgeScript);
      return;
    }
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(reqUrl) || reqUrl.startsWith("//")) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: "Absolute proxy URIs are not allowed." }));
      return;
    }
    try {
      const upstreamUrl = new URL(reqUrl, targetOrigin);
      if (upstreamUrl.origin !== targetOrigin) {
        res.statusCode = 400;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ error: "Absolute proxy URIs are not allowed." }));
        return;
      }
      const isHardReloadRequest = upstreamUrl.searchParams.has("__rc_reload");
      if (isHardReloadRequest) {
        upstreamUrl.searchParams.delete("__rc_reload");
        record.hardReloadUntil = Date.now() + 3e3;
      }
      const bypassCache = isHardReloadRequest || Date.now() < record.hardReloadUntil;
      if (record.backendPolicy === "navigate-only" && req.headers["x-rc-replay-once"] !== "1" && isBlockedByProxyBackstop(method, pathnameOnly, req.headers)) {
        res.statusCode = 423;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.end(
          JSON.stringify({
            paused: true,
            reason: "Paused by RepoCanvas (Navigate only)",
            method,
            pathname: pathnameOnly
          })
        );
        return;
      }
      const hasBody = method !== "GET" && method !== "HEAD";
      const bodyBuffer = hasBody ? await bufferRequestBody(req) : null;
      const personaContext = resolvePersonaRequestContext(pathnameOnly);
      const forwardHeaders = normalizeForwardedHeaders(
        req.headers,
        upstreamUrl,
        proxyOrigin,
        personaContext,
        { bypassCache }
      );
      if (bodyBuffer && bodyBuffer.byteLength > 0) {
        forwardHeaders["content-length"] = String(bodyBuffer.byteLength);
      }
      const upstreamReq = clientMod.request(
        {
          protocol: upstreamUrl.protocol,
          hostname: upstreamUrl.hostname,
          port: upstreamUrl.port || (isHttps ? 443 : 80),
          path: `${upstreamUrl.pathname}${upstreamUrl.search}`,
          method,
          headers: forwardHeaders
        },
        (upstreamRes) => {
          const rawSetCookie = upstreamRes.headers["set-cookie"];
          if (rawSetCookie) {
            if (record.activePersona === "customer" || record.activePersona === "admin") {
              mergeSetCookiesIntoPersona(
                record.personaScopeKey,
                record.activePersona,
                rawSetCookie,
                record.stateOptions
              );
            } else {
              const merged = mergeSetCookiesIntoMap(
                record.pendingGuestCapture?.cookies ?? {},
                rawSetCookie
              );
              if (merged.sawNonEmptyValue || record.pendingGuestCapture && merged.mutated) {
                if (Object.keys(merged.cookies).length > 0 || Object.keys(record.pendingGuestCapture?.storage ?? {}).length > 0) {
                  record.pendingGuestCapture = {
                    cookies: merged.cookies,
                    storage: record.pendingGuestCapture?.storage ?? {},
                    updatedAt: Date.now()
                  };
                } else {
                  record.pendingGuestCapture = null;
                }
              }
            }
          }
          const statusCode = upstreamRes.statusCode || 200;
          const isStaticOrFramework = FRAMEWORK_STATIC_PATH_RE.test(pathnameOnly) || STATIC_ASSET_EXT_RE.test(pathnameOnly) || req.headers["rsc"] !== void 0 || req.headers["next-router-prefetch"] !== void 0;
          const isHtmlNavRequest = method === "GET" && !isStaticOrFramework && (String(req.headers["accept"] || "").toLowerCase().includes("text/html") || req.headers["sec-fetch-dest"] === "iframe" || req.headers["sec-fetch-dest"] === "document");
          if (statusCode >= 300 && statusCode < 400 && typeof upstreamRes.headers.location === "string") {
            try {
              const resolvedLoc = new URL(upstreamRes.headers.location, upstreamUrl);
              if (resolvedLoc.origin !== targetOrigin && EXTERNAL_OAUTH_HOST_RE.test(resolvedLoc.href)) {
                record.lastGateEvent = {
                  id: ++gateEventSeq,
                  intendedRoute: pathnameOnly,
                  redirectedTo: `${resolvedLoc.origin}${resolvedLoc.pathname}`,
                  oauthProviderHost: resolvedLoc.host,
                  status: statusCode,
                  at: Date.now()
                };
                if (isHtmlNavRequest) {
                  upstreamRes.resume();
                  const handoffHtml = injectBridgeIntoHtml(
                    buildOAuthHandoffHtml({
                      providerHost: resolvedLoc.host,
                      intendedRoute: pathnameOnly
                    }),
                    "/__rc_bridge.js",
                    targetOrigin,
                    record.backendPolicy,
                    "",
                    record.activePersona,
                    record.parentOrigin
                  );
                  const outBuf = Buffer.from(handoffHtml, "utf8");
                  res.writeHead(200, {
                    "Content-Type": "text/html; charset=utf-8",
                    "Cache-Control": "no-store",
                    "Content-Security-Policy": LOCAL_BRIDGE_FRAME_ANCESTORS_DIRECTIVE,
                    "Content-Length": String(outBuf.byteLength)
                  });
                  res.end(outBuf);
                  return;
                }
              } else if (!isAuthHandshakePath(pathnameOnly) && AUTH_ENTRY_PATH_RE.test(resolvedLoc.pathname)) {
                record.lastGateEvent = {
                  id: ++gateEventSeq,
                  intendedRoute: pathnameOnly,
                  redirectedTo: resolvedLoc.pathname,
                  status: statusCode,
                  at: Date.now()
                };
              }
            } catch {
            }
          } else if ((statusCode === 401 || statusCode === 403) && !isAuthHandshakePath(pathnameOnly) && isHtmlNavRequest) {
            record.lastGateEvent = {
              id: ++gateEventSeq,
              intendedRoute: pathnameOnly,
              redirectedTo: pathnameOnly,
              status: statusCode,
              at: Date.now()
            };
          }
          const contentType = String(upstreamRes.headers["content-type"] || "");
          const isHtml = contentType.toLowerCase().includes("text/html");
          const cleanHeaders = normalizeResponseHeaders(
            upstreamRes.headers,
            targetOrigin,
            proxyOrigin,
            { isolateCookies: true, enforceLocalFrameAncestors: isHtml, bypassCache }
          );
          if (!isHtml) {
            res.writeHead(statusCode, cleanHeaders);
            upstreamRes.pipe(res);
            return;
          }
          const chunks = [];
          const rawCspHeader = upstreamRes.headers["content-security-policy"];
          const rawCsp = Array.isArray(rawCspHeader) ? rawCspHeader.join("; ") : String(rawCspHeader || "");
          const scriptNonce = extractScriptNonceFromCsp(rawCsp);
          upstreamRes.on("data", (chunk) => chunks.push(chunk));
          upstreamRes.on("end", () => {
            const rawHtml = Buffer.concat(chunks).toString("utf8");
            const injected = injectBridgeIntoHtml(
              rawHtml,
              "/__rc_bridge.js",
              targetOrigin,
              record.backendPolicy,
              scriptNonce,
              record.activePersona,
              record.parentOrigin
            );
            const outBuf = Buffer.from(injected, "utf8");
            cleanHeaders["content-length"] = String(outBuf.byteLength);
            res.writeHead(statusCode, cleanHeaders);
            res.end(method === "HEAD" ? void 0 : outBuf);
          });
        }
      );
      const upstreamTimeoutMs = isLocalHostname(upstreamUrl.hostname) ? 12e4 : 3e4;
      upstreamReq.setTimeout(upstreamTimeoutMs, () => {
        upstreamReq.destroy(new Error("Upstream request timed out"));
      });
      req.on("close", () => {
        if (!res.writableEnded) {
          upstreamReq.destroy();
        }
      });
      upstreamReq.on("error", (err) => {
        if (!res.headersSent) {
          res.statusCode = 502;
          const errCode = typeof err?.code === "string" ? err.code : "";
          const errMsg = err instanceof Error ? err.message : String(err || "Upstream error");
          if (isDocumentNavigationRequest(req, method)) {
            const { nonce, html } = buildProxyUnreachableHtml({
              targetOrigin,
              routePath: pathnameOnly || "/",
              errorCode: errCode,
              errorMessage: errMsg,
              parentOrigin: record.parentOrigin
            });
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.setHeader(
              "Content-Security-Policy",
              `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; ${LOCAL_BRIDGE_FRAME_ANCESTORS_DIRECTIVE}`
            );
            res.setHeader("Cache-Control", "no-store");
            res.end(html);
          } else {
            res.setHeader("Content-Type", "text/plain; charset=utf-8");
            res.end(`RepoCanvas proxy could not reach ${targetOrigin}: ${errMsg}`);
          }
        } else {
          res.destroy();
        }
      });
      if (bodyBuffer && bodyBuffer.byteLength > 0) {
        upstreamReq.write(bodyBuffer);
      }
      upstreamReq.end();
    } catch (err) {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.end(err instanceof Error ? err.message : "Proxy error");
      }
    }
  });
  server.on("upgrade", (req, clientSocket, head) => {
    const reqUrl = req.url || "/";
    if (!isAllowedProxyRequest(req.headers, "GET") || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(reqUrl) || reqUrl.startsWith("//")) {
      try {
        clientSocket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      } catch {
      }
      try {
        clientSocket.destroy();
      } catch {
      }
      return;
    }
    let parsedWsUrl = null;
    try {
      parsedWsUrl = new URL(reqUrl, targetOrigin);
    } catch {
      parsedWsUrl = null;
    }
    if (!parsedWsUrl || parsedWsUrl.origin !== targetOrigin) {
      try {
        clientSocket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      } catch {
      }
      try {
        clientSocket.destroy();
      } catch {
      }
      return;
    }
    if (record.backendPolicy === "navigate-only" && !isDevHmrWebSocket(req)) {
      try {
        clientSocket.write("HTTP/1.1 423 Locked\r\nConnection: close\r\n\r\n");
      } catch {
      }
      try {
        clientSocket.destroy();
      } catch {
      }
      return;
    }
    const port = Number(parsed.port || (isHttps ? 443 : 80));
    const connectOpts = {
      host: parsed.hostname,
      port,
      ...isHttps ? { servername: parsed.hostname } : {}
    };
    const upstreamSocket = isHttps ? tls.connect(connectOpts) : net3.connect(connectOpts);
    upstreamSocket.once("connect", () => {
      const wsPath = (req.url || "/").split("?")[0] || "/";
      const personaContext = resolvePersonaRequestContext(wsPath);
      const headerLines = [`${req.method || "GET"} ${req.url || "/"} HTTP/${req.httpVersion || "1.1"}`];
      const customLower = new Set(
        Object.keys(personaContext.customHeaders).map((k) => k.toLowerCase())
      );
      for (const [k, v] of Object.entries(req.headers)) {
        if (v === void 0) continue;
        const lower = k.toLowerCase();
        if (lower === "cookie" || customLower.has(lower)) {
          continue;
        }
        if (lower === "host") {
          headerLines.push(`Host: ${parsed.host}`);
        } else if (lower === "origin" && typeof v === "string" && v.startsWith(proxyOrigin)) {
          headerLines.push(`Origin: ${targetOrigin}`);
        } else if (Array.isArray(v)) {
          for (const item of v) headerLines.push(`${k}: ${item}`);
        } else {
          headerLines.push(`${k}: ${v}`);
        }
      }
      if (personaContext.cookieHeader) {
        headerLines.push(`Cookie: ${personaContext.cookieHeader}`);
      }
      for (const [hk, hv] of Object.entries(personaContext.customHeaders)) {
        headerLines.push(`${hk}: ${hv}`);
      }
      upstreamSocket.write(`${headerLines.join("\r\n")}\r
\r
`);
      if (head && head.byteLength > 0) {
        upstreamSocket.write(head);
      }
      clientSocket.pipe(upstreamSocket);
      upstreamSocket.pipe(clientSocket);
    });
    const destroyBoth = /* @__PURE__ */ __name(() => {
      try {
        clientSocket.destroy();
      } catch {
      }
      try {
        upstreamSocket.destroy();
      } catch {
      }
    }, "destroyBoth");
    upstreamSocket.on("error", destroyBoth);
    clientSocket.on("error", destroyBoth);
  });
  const boundPort = await listenLoopback(server);
  proxyOrigin = `http://127.0.0.1:${boundPort}`;
  server.unref?.();
  record.proxyOrigin = proxyOrigin;
  record.server = server;
  record.lastUsedAt = Date.now();
  activeSessions.set(targetOrigin, record);
  return {
    sessionId,
    proxyOrigin,
    targetOrigin,
    personaScopeKey: record.personaScopeKey,
    initialPath,
    backendPolicy: record.backendPolicy,
    activePersona: record.activePersona,
    personas: getPersonaStatuses(record.personaScopeKey, record.stateOptions)
  };
}
__name(createOrReuseProxySession, "createOrReuseProxySession");
function findSessionRecord(sessionIdOrOrigin) {
  const target = String(sessionIdOrOrigin || "").trim();
  if (!target) return null;
  for (const rec of activeSessions.values()) {
    if (rec.sessionId === target || rec.targetOrigin === target) {
      return rec;
    }
  }
  return null;
}
__name(findSessionRecord, "findSessionRecord");
function setProxySessionPolicy(sessionIdOrOrigin, policy) {
  const rec = findSessionRecord(sessionIdOrOrigin);
  const nextPolicy = policy === "navigate-only" ? "navigate-only" : "run-backend";
  if (!rec) return { ok: false };
  rec.backendPolicy = nextPolicy;
  rec.lastUsedAt = Date.now();
  return { ok: true, backendPolicy: rec.backendPolicy };
}
__name(setProxySessionPolicy, "setProxySessionPolicy");
function setProxySessionPersona(sessionIdOrOrigin, personaId, options = {}) {
  const rec = findSessionRecord(sessionIdOrOrigin);
  const nextPersona = normalizePersonaId(personaId);
  if (!rec || !nextPersona) return { ok: false };
  rec.activePersona = nextPersona;
  if (nextPersona === "guest" && options.clearGuestCapture !== false) {
    rec.pendingGuestCapture = null;
  }
  if (options.clearGateEvent !== false) {
    rec.lastGateEvent = null;
  }
  if (options.backendPolicy === "navigate-only" || options.backendPolicy === "run-backend") {
    rec.backendPolicy = options.backendPolicy;
  }
  rec.lastUsedAt = Date.now();
  return {
    ok: true,
    activePersona: rec.activePersona,
    backendPolicy: rec.backendPolicy,
    personas: getPersonaStatuses(rec.personaScopeKey, rec.stateOptions)
  };
}
__name(setProxySessionPersona, "setProxySessionPersona");
function promoteProxyGuestSession(sessionIdOrOrigin, personaId) {
  const rec = findSessionRecord(sessionIdOrOrigin);
  const role = normalizePersonaId(personaId, { allowGuest: false });
  if (!rec || !role) {
    return { ok: false, error: "Active proxy session and customer/admin persona required." };
  }
  const capture = rec.pendingGuestCapture ?? { cookies: {}, storage: {} };
  const promoted = promoteGuestCaptureToPersona(
    rec.personaScopeKey,
    role,
    {
      cookiesMap: capture.cookies,
      storageMap: capture.storage
    },
    rec.stateOptions
  );
  rec.pendingGuestCapture = null;
  rec.activePersona = role;
  rec.lastGateEvent = null;
  rec.lastUsedAt = Date.now();
  return {
    ok: true,
    activePersona: rec.activePersona,
    personas: promoted.statuses
  };
}
__name(promoteProxyGuestSession, "promoteProxyGuestSession");
function getProxySessionPersonaState(sessionIdOrOrigin, fallbackScopeKey = void 0, stateOptions = {}) {
  const rec = findSessionRecord(sessionIdOrOrigin);
  if (!rec) {
    const rawOrigin = String(sessionIdOrOrigin || "").trim();
    const effectiveScope = typeof fallbackScopeKey === "string" && fallbackScopeKey.trim() ? fallbackScopeKey.trim() : rawOrigin;
    return {
      targetOrigin: rawOrigin,
      personaScopeKey: effectiveScope,
      activePersona: "guest",
      personas: getPersonaStatuses(effectiveScope, stateOptions),
      pendingGuestCapture: false,
      lastGateEvent: null
    };
  }
  return {
    targetOrigin: rec.targetOrigin,
    personaScopeKey: rec.personaScopeKey,
    activePersona: rec.activePersona,
    personas: getPersonaStatuses(rec.personaScopeKey, rec.stateOptions),
    pendingGuestCapture: Boolean(rec.pendingGuestCapture),
    lastGateEvent: rec.lastGateEvent
  };
}
__name(getProxySessionPersonaState, "getProxySessionPersonaState");
function clearProxyPersonaState(sessionIdOrOrigin, personaId, fallbackScopeKey = void 0, stateOptions = {}) {
  const rec = findSessionRecord(sessionIdOrOrigin);
  const role = normalizePersonaId(personaId);
  const targetOrigin = rec?.targetOrigin || String(sessionIdOrOrigin || "").trim();
  const effectiveScope = rec?.personaScopeKey || (typeof fallbackScopeKey === "string" && fallbackScopeKey.trim() ? fallbackScopeKey.trim() : targetOrigin);
  const effectiveOpts = rec?.stateOptions ?? stateOptions;
  if (role === "guest") {
    if (rec) {
      rec.pendingGuestCapture = null;
      rec.lastGateEvent = null;
    }
    return {
      ok: true,
      activePersona: rec?.activePersona ?? "guest",
      personas: getPersonaStatuses(effectiveScope, effectiveOpts)
    };
  }
  const cleared = clearPersonaSession(effectiveScope, role, effectiveOpts);
  if (rec) {
    rec.lastGateEvent = null;
    rec.lastUsedAt = Date.now();
  }
  return {
    ok: cleared.cleared,
    activePersona: rec?.activePersona ?? "guest",
    personas: cleared.statuses
  };
}
__name(clearProxyPersonaState, "clearProxyPersonaState");
async function probeUpstreamHealth(rawTargetUrl, options = {}) {
  const parsed = validateProxyTargetUrl(rawTargetUrl);
  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const res = await fetchImpl(parsed.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(options.timeoutMs ?? 1200),
      headers: { Accept: "text/html,*/*;q=0.8" }
    });
    await res.body?.cancel?.().catch(() => {
    });
    return {
      reachable: res.status > 0 && res.status < 500,
      status: res.status
    };
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err && typeof err.code === "string" ? err.code : void 0;
    return {
      reachable: false,
      status: 0,
      ...code ? { errorCode: code } : {}
    };
  }
}
__name(probeUpstreamHealth, "probeUpstreamHealth");
async function closeAllProxySessions() {
  const records = [...activeSessions.values()];
  await Promise.all(records.map((rec) => closeSessionRecord(rec)));
}
__name(closeAllProxySessions, "closeAllProxySessions");
function inferTitleFromHtml(html) {
  const match = html.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
  if (!match) return void 0;
  const cleaned = match[1].replace(/\s+/g, " ").trim();
  return cleaned || void 0;
}
__name(inferTitleFromHtml, "inferTitleFromHtml");
function inferFrameworkHint(html, headers) {
  const poweredBy = String(headers.get("x-powered-by") || "").toLowerCase();
  if (poweredBy.includes("next") || html.includes("/_next/")) return "Next.js";
  if (html.includes("/@vite/client") || html.includes("__vite_plugin_react")) return "Vite";
  if (html.includes("__remix")) return "Remix";
  if (html.includes("astro-island")) return "Astro";
  return void 0;
}
__name(inferFrameworkHint, "inferFrameworkHint");
async function detectRunningDevServers(options = {}) {
  const exclude = new Set(
    (options.excludePorts || []).map((p) => Number(p)).filter((p) => Number.isFinite(p))
  );
  for (const rec of activeSessions.values()) {
    try {
      const p = Number(new URL(rec.proxyOrigin).port);
      if (p > 0) exclude.add(p);
    } catch {
    }
  }
  const ports = (options.ports || DEFAULT_DEV_PORTS).filter((p) => !exclude.has(p));
  const fetchImpl = options.fetchImpl || fetch;
  const probes = ports.map(async (port) => {
    const url = `http://localhost:${port}`;
    try {
      const res = await fetchImpl(url, {
        method: "GET",
        signal: AbortSignal.timeout(380),
        headers: { Accept: "text/html,*/*;q=0.8" }
      });
      if (!res.ok && res.status >= 500) return null;
      const contentType = String(res.headers.get("content-type") || "");
      let title;
      let frameworkHint;
      if (contentType.includes("text/html")) {
        const text = await res.text();
        if (text.includes("RepoCanvas") && text.includes("Vite")) {
        }
        title = inferTitleFromHtml(text);
        frameworkHint = inferFrameworkHint(text, res.headers);
      }
      return {
        url,
        port,
        status: res.status,
        title,
        frameworkHint
      };
    } catch {
      return null;
    }
  });
  const results = await Promise.all(probes);
  return results.filter(Boolean);
}
__name(detectRunningDevServers, "detectRunningDevServers");

// server/workspaceStateStore.mjs
import path11 from "node:path";
var METADATA_HOSTS2 = /* @__PURE__ */ new Set([
  "169.254.169.254",
  "metadata.google.internal",
  "metadata.goog"
]);
function isMetadataHost(hostname) {
  const clean = String(hostname || "").replace(/^\[|\]$/g, "").toLowerCase();
  if (!clean) return true;
  if (METADATA_HOSTS2.has(clean)) return true;
  if (clean.startsWith("169.254.")) return true;
  if (clean.startsWith("fe80:")) return true;
  return false;
}
__name(isMetadataHost, "isMetadataHost");
function validateSafeHttpUrl(rawUrl, maxLen = 512) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > maxLen || /[\0\r\n]/.test(trimmed)) return null;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  if (isMetadataHost(parsed.hostname)) return null;
  return parsed;
}
__name(validateSafeHttpUrl, "validateSafeHttpUrl");
function sanitizeRoutePathValue(rawRoute) {
  if (typeof rawRoute !== "string") return void 0;
  const trimmed = rawRoute.trim();
  if (!trimmed || trimmed.length > 256 || /[\0\r\n]/.test(trimmed)) return void 0;
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return void 0;
  const pathOnly = trimmed.split("?")[0].split("#")[0];
  const segments = pathOnly.split("/");
  if (segments.some((seg) => seg === "..")) return void 0;
  return trimmed;
}
__name(sanitizeRoutePathValue, "sanitizeRoutePathValue");
function sanitizeSafeFilePathValue(rawPath) {
  if (rawPath === null) return null;
  if (typeof rawPath !== "string") return void 0;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 512 || /[\0\r\n]/.test(trimmed)) return void 0;
  return trimmed;
}
__name(sanitizeSafeFilePathValue, "sanitizeSafeFilePathValue");
function sanitizeWorkspaceStatePatch(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const out = {};
  if (Object.prototype.hasOwnProperty.call(raw, "activeRoute")) {
    const route = sanitizeRoutePathValue(raw.activeRoute);
    if (route !== void 0) out.activeRoute = route;
  }
  if (Object.prototype.hasOwnProperty.call(raw, "activeSiteUrl")) {
    if (raw.activeSiteUrl === "") {
      out.activeSiteUrl = "";
    } else {
      const parsed = validateSafeHttpUrl(raw.activeSiteUrl, 512);
      if (parsed) out.activeSiteUrl = parsed.origin;
    }
  }
  if (Object.prototype.hasOwnProperty.call(raw, "activePersona")) {
    if (raw.activePersona === "guest" || raw.activePersona === "customer" || raw.activePersona === "admin") {
      out.activePersona = raw.activePersona;
    }
  }
  if (Object.prototype.hasOwnProperty.call(raw, "backendPolicy")) {
    if (raw.backendPolicy === "navigate-only" || raw.backendPolicy === "run-backend") {
      out.backendPolicy = raw.backendPolicy;
    }
  }
  if (Object.prototype.hasOwnProperty.call(raw, "device")) {
    if (raw.device === "desktop" || raw.device === "mobile") {
      out.device = raw.device;
    }
  }
  if (Object.prototype.hasOwnProperty.call(raw, "isDataOpen") && typeof raw.isDataOpen === "boolean") {
    out.isDataOpen = raw.isDataOpen;
  }
  if (Object.prototype.hasOwnProperty.call(raw, "toolKind")) {
    if (raw.toolKind === "arrow" || raw.toolKind === "box" || raw.toolKind === "freehand") {
      out.toolKind = raw.toolKind;
    }
  }
  if (Object.prototype.hasOwnProperty.call(raw, "mcpDeliveryMode")) {
    if (raw.mcpDeliveryMode === "standard" || raw.mcpDeliveryMode === "live-listener") {
      out.mcpDeliveryMode = raw.mcpDeliveryMode;
    }
  }
  if (Object.prototype.hasOwnProperty.call(raw, "preferredDevPort")) {
    if (raw.preferredDevPort === null) {
      out.preferredDevPort = null;
    } else if (typeof raw.preferredDevPort === "number" && Number.isInteger(raw.preferredDevPort) && raw.preferredDevPort >= 1024 && raw.preferredDevPort <= 65535) {
      out.preferredDevPort = raw.preferredDevPort;
    }
  }
  if (Object.prototype.hasOwnProperty.call(raw, "recentOrigins") && Array.isArray(raw.recentOrigins)) {
    const seen = /* @__PURE__ */ new Set();
    const cleanOrigins = [];
    for (const item of raw.recentOrigins) {
      const parsed = validateSafeHttpUrl(item, 512);
      if (!parsed) continue;
      const canonical = normalizeLoopbackOrigin(parsed.origin) || parsed.origin.toLowerCase();
      if (seen.has(canonical)) continue;
      seen.add(canonical);
      cleanOrigins.push(canonical);
      if (cleanOrigins.length >= 5) break;
    }
    out.recentOrigins = cleanOrigins;
  }
  return out;
}
__name(sanitizeWorkspaceStatePatch, "sanitizeWorkspaceStatePatch");
function sanitizePreferencesPatch(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const out = {};
  if (Object.prototype.hasOwnProperty.call(raw, "colorScheme")) {
    if (raw.colorScheme === "light" || raw.colorScheme === "dark" || raw.colorScheme === "system") {
      out.colorScheme = raw.colorScheme;
    }
  }
  if (Object.prototype.hasOwnProperty.call(raw, "preferredIde")) {
    if (raw.preferredIde === "antigravity" || raw.preferredIde === "cursor" || raw.preferredIde === "vscode" || raw.preferredIde === "other") {
      out.preferredIde = raw.preferredIde;
    }
  }
  if (Object.prototype.hasOwnProperty.call(raw, "autoListen") && typeof raw.autoListen === "boolean") {
    out.autoListen = raw.autoListen;
  }
  if (Object.prototype.hasOwnProperty.call(raw, "browserAutoRescan") && typeof raw.browserAutoRescan === "boolean") {
    out.browserAutoRescan = raw.browserAutoRescan;
  }
  if (Object.prototype.hasOwnProperty.call(raw, "lastWorkspacePath")) {
    const cleanPath = sanitizeSafeFilePathValue(raw.lastWorkspacePath);
    if (cleanPath !== void 0) out.lastWorkspacePath = cleanPath;
  }
  if (Object.prototype.hasOwnProperty.call(raw, "recentWorkspaces") && Array.isArray(raw.recentWorkspaces)) {
    const seen = /* @__PURE__ */ new Set();
    const cleanPaths = [];
    for (const item of raw.recentWorkspaces) {
      const cleanPath = sanitizeSafeFilePathValue(item);
      if (!cleanPath) continue;
      const dedupeKey = process.platform === "win32" || process.platform === "darwin" ? cleanPath.toLowerCase() : cleanPath;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      cleanPaths.push(cleanPath);
      if (cleanPaths.length >= 10) break;
    }
    out.recentWorkspaces = cleanPaths;
  }
  if (Object.prototype.hasOwnProperty.call(raw, "lastSiteUrl")) {
    if (raw.lastSiteUrl === null) {
      out.lastSiteUrl = null;
    } else {
      const parsed = validateSafeHttpUrl(raw.lastSiteUrl, 512);
      if (parsed) out.lastSiteUrl = parsed.origin;
    }
  }
  return out;
}
__name(sanitizePreferencesPatch, "sanitizePreferencesPatch");
function resolveWorkspaceStatePath(scopeKey, options = {}) {
  return resolveScopedSessionFile(scopeKey, "workspace-state.json", {
    ...options,
    errorMessage: "A valid workspace path or target origin is required for workspace state storage."
  });
}
__name(resolveWorkspaceStatePath, "resolveWorkspaceStatePath");
function readWorkspaceState(scopeKey, options = {}) {
  const filePath = resolveWorkspaceStatePath(scopeKey, options);
  const { data: parsed } = readJsonWithBackup(
    filePath,
    (candidate) => Boolean(candidate && typeof candidate === "object" && candidate.state && typeof candidate.state === "object")
  );
  if (!parsed) {
    return {
      version: 1,
      scopeKey,
      updatedAt: null,
      storePath: filePath,
      state: {}
    };
  }
  return {
    version: 1,
    scopeKey,
    updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
    storePath: filePath,
    state: sanitizeWorkspaceStatePatch(parsed.state)
  };
}
__name(readWorkspaceState, "readWorkspaceState");
function saveWorkspaceState(scopeKey, patch = {}, options = {}) {
  const current = readWorkspaceState(scopeKey, options);
  const cleanPatch = sanitizeWorkspaceStatePatch(patch);
  const nextState = {
    ...current.state,
    ...cleanPatch
  };
  if (cleanPatch.activeSiteUrl) {
    const canonical = normalizeLoopbackOrigin(cleanPatch.activeSiteUrl) || cleanPatch.activeSiteUrl.toLowerCase();
    const prevRecent = Array.isArray(nextState.recentOrigins) ? nextState.recentOrigins : [];
    nextState.recentOrigins = [canonical, ...prevRecent.filter((u) => u !== canonical)].slice(0, 5);
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  writeJsonAtomicWithBackup(
    current.storePath,
    {
      version: 1,
      scopeKey,
      updatedAt: now,
      state: nextState
    },
    { mode: 384 }
  );
  return {
    version: 1,
    scopeKey,
    updatedAt: now,
    storePath: current.storePath,
    state: nextState
  };
}
__name(saveWorkspaceState, "saveWorkspaceState");
function resolvePreferencesPath(options = {}) {
  const platform = options.platform ?? process.platform;
  const pathMod = platform === "win32" ? path11.win32 : path11.posix;
  const stateRoot = resolveStateRootDir(options);
  const filePath = pathMod.resolve(pathMod.join(stateRoot, "preferences.json"));
  if (typeof options.repoRoot === "string" && options.repoRoot.trim()) {
    const resolvedRepo = pathMod.resolve(options.repoRoot.trim());
    if (isPathInsideOrEqual2(resolvedRepo, filePath, platform)) {
      throw new Error("Security violation: preferences store must reside outside repoRoot.");
    }
  }
  return filePath;
}
__name(resolvePreferencesPath, "resolvePreferencesPath");
function readPreferences(options = {}) {
  const filePath = resolvePreferencesPath(options);
  const { data: parsed } = readJsonWithBackup(
    filePath,
    (candidate) => Boolean(
      candidate && typeof candidate === "object" && candidate.preferences && typeof candidate.preferences === "object"
    )
  );
  if (!parsed) {
    return {
      version: 1,
      updatedAt: null,
      storePath: filePath,
      preferences: {}
    };
  }
  return {
    version: 1,
    updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
    storePath: filePath,
    preferences: sanitizePreferencesPatch(parsed.preferences)
  };
}
__name(readPreferences, "readPreferences");
function savePreferences(patch = {}, options = {}) {
  const current = readPreferences(options);
  const cleanPatch = sanitizePreferencesPatch(patch);
  const nextPreferences = {
    ...current.preferences,
    ...cleanPatch
  };
  if (typeof cleanPatch.lastWorkspacePath === "string" && cleanPatch.lastWorkspacePath.trim()) {
    const norm = /* @__PURE__ */ __name((p) => process.platform === "win32" || process.platform === "darwin" ? p.toLowerCase() : p, "norm");
    const prevList = Array.isArray(nextPreferences.recentWorkspaces) ? nextPreferences.recentWorkspaces : [];
    const targetNorm = norm(cleanPatch.lastWorkspacePath);
    nextPreferences.recentWorkspaces = [
      cleanPatch.lastWorkspacePath,
      ...prevList.filter((p) => typeof p === "string" && norm(p) !== targetNorm)
    ].slice(0, 10);
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  writeJsonAtomicWithBackup(
    current.storePath,
    {
      version: 1,
      updatedAt: now,
      preferences: nextPreferences
    },
    { mode: 384 }
  );
  return {
    version: 1,
    updatedAt: now,
    storePath: current.storePath,
    preferences: nextPreferences
  };
}
__name(savePreferences, "savePreferences");

// server/visualBrowserLauncher.mjs
var __filename = fileURLToPath2(import.meta.url);
var __dirname = path12.dirname(__filename);
var DEFAULT_DIST_DIR = path12.resolve(__dirname, "../dist");
var MCP_SERVER_SCRIPT_PATH = path12.resolve(__dirname, "mcpServer.mjs");
var CSP_NONCE_PLACEHOLDER = "__CSP_NONCE__";
var MAX_FILE_BYTES = 1024 * 1024;
var BUCKET_LIMITS = {
  "app-code": 1e4,
  "config-schema": 500,
  "automation-script": 600,
  "ai-context": 150
};
var IGNORED_DIRS = /* @__PURE__ */ new Set([
  "node_modules",
  ".git",
  ".hg",
  ".svn",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".astro",
  ".vite",
  "dist",
  "dist-ssr",
  "build",
  "out",
  "coverage",
  ".turbo",
  "__pycache__",
  ".venv",
  "venv",
  ".cache",
  ".vercel",
  ".output",
  ".wrangler",
  ".parcel-cache",
  "worktrees",
  "vendor",
  "playwright-report",
  "e2e-report",
  "deployed-e2e-report",
  "real-world-e2e-report",
  "test-results",
  ".nyc_output",
  ".vibemap",
  "baselines",
  "fixtures",
  "__tests__",
  "__snapshots__",
  "__mocks__",
  "__fixtures__",
  "__generated__",
  "e2e",
  "logs",
  ".logs",
  ".ob-tmp",
  "target",
  ".anchor"
]);
var IGNORED_FILES = /* @__PURE__ */ new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lockb",
  "skills-lock.json",
  "cargo.lock",
  "poetry.lock"
]);
var HIDDEN_AGENT_DIRS = /* @__PURE__ */ new Set([
  ".agents",
  ".claude",
  ".cursor",
  ".gemini",
  ".copilot",
  ".vscode",
  ".whyiq",
  ".listing-packets"
]);
var DEPLOY_NAMES = /* @__PURE__ */ new Set([
  "vercel.json",
  "netlify.toml",
  "railway.json",
  "railway.toml",
  "fly.toml",
  "render.yaml",
  "wrangler.toml",
  "dockerfile",
  "docker-compose.yml",
  "docker-compose.yaml",
  "_redirects",
  "_headers",
  "robots.txt",
  "sitemap.xml",
  "cname"
]);
var ALLOWED_MANIFEST_JSON = /* @__PURE__ */ new Set([
  "package.json",
  "tsconfig.json",
  "jsconfig.json",
  "vibemap.json",
  ".mcp.json",
  "pyproject.toml",
  "cargo.toml",
  "go.mod",
  "requirements.txt",
  "composer.json",
  "gemfile"
]);
var ROOT_CONTEXT_MD_NAMES = /* @__PURE__ */ new Set([
  "todo.md",
  "tasks.md",
  "claude.md",
  "agents.md",
  "gemini.md",
  "roadmap.md",
  "readme.md",
  "deploy.md"
]);
var APP_CODE_EXTS = /* @__PURE__ */ new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".html",
  ".vue",
  ".svelte",
  ".astro",
  ".py",
  ".go",
  ".rs",
  ".rb",
  ".php",
  ".java",
  ".kt",
  ".cs",
  ".swift"
]);
var SCRIPT_CODE_EXTS = /* @__PURE__ */ new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py"]);
var SCHEMA_EXTS = /* @__PURE__ */ new Set([".sql", ".prisma", ".graphql", ".gql"]);
var NON_APP_TOP_DIRS = /* @__PURE__ */ new Set([
  "blogs",
  "blog-posts",
  "docs",
  "research",
  "memory",
  "personas",
  "design",
  "assets",
  "repocanvas-renders"
]);
var SUB_APP_ROOTS = /* @__PURE__ */ new Set(["web", "app", "apps", "server", "backend", "frontend"]);
var MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8"
};
var LOCAL_BRIDGE_HOSTNAMES = /* @__PURE__ */ new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
function normalizeScannerPath(p) {
  return p.replace(/\\/g, "/").replace(/^\/+/, "");
}
__name(normalizeScannerPath, "normalizeScannerPath");
function shouldIgnoreDirectory(dirName) {
  if (!dirName) return true;
  if (IGNORED_DIRS.has(dirName.toLowerCase())) return true;
  if (/^\..*-(shots|tmp)$/i.test(dirName)) return true;
  return false;
}
__name(shouldIgnoreDirectory, "shouldIgnoreDirectory");
function computeProjectSnapshotHash(files) {
  const hash = crypto8.createHash("sha256");
  const sorted = Array.isArray(files) ? [...files].sort((a, b) => String(a?.path || "").localeCompare(String(b?.path || ""))) : [];
  for (const file of sorted) {
    hash.update(String(file?.path || ""));
    hash.update("\0");
    hash.update(String(file?.content || ""));
    hash.update("\0");
  }
  return hash.digest("hex");
}
__name(computeProjectSnapshotHash, "computeProjectSnapshotHash");
function normalizeFolderCompareKey(folderPath) {
  const resolved = path12.resolve(folderPath).replace(/[\\/]+$/, "");
  return process.platform === "win32" || process.platform === "darwin" ? resolved.toLowerCase() : resolved;
}
__name(normalizeFolderCompareKey, "normalizeFolderCompareKey");
function isEnvFileName(fileName) {
  const lower = String(fileName || "").trim().toLowerCase();
  if (!lower) return false;
  return lower === ".env" || lower.startsWith(".env.") || lower.startsWith(".env") || lower.endsWith(".env") || lower === ".dev.vars" || lower.startsWith(".dev.vars.");
}
__name(isEnvFileName, "isEnvFileName");
function isSensitiveBrowserStateFileName(fileName) {
  const lower = String(fileName || "").trim().toLowerCase();
  return lower === "storagestate.json" || lower === "cookies" || lower === "cookies-journal";
}
__name(isSensitiveBrowserStateFileName, "isSensitiveBrowserStateFileName");
function isContentCollectionMarkdown(relativePath) {
  const norm = normalizeScannerPath(relativePath);
  const parts = norm.split("/");
  if (parts.length < 2) return null;
  const lowerName = (parts[parts.length - 1] ?? "").toLowerCase();
  if (!lowerName.endsWith(".md") && !lowerName.endsWith(".mdx")) return null;
  const top = parts[0].toLowerCase();
  if (top === "blogs" || top === "blog-posts" || top === "content") {
    return top;
  }
  return null;
}
__name(isContentCollectionMarkdown, "isContentCollectionMarkdown");
function isGeneratedCodeFileName(lowerName) {
  return /\.(?:generated|gen)\.(?:[mc]?[tj]sx?)$/i.test(lowerName) || lowerName === "database.types.ts" || /\.types\.generated\.ts$/i.test(lowerName);
}
__name(isGeneratedCodeFileName, "isGeneratedCodeFileName");
function classifyProjectFile(relativePath) {
  const norm = normalizeScannerPath(relativePath);
  if (!norm) return "ignore";
  if (norm.toLowerCase() === ".git/logs/head") {
    return "ai-context";
  }
  const parts = norm.split("/");
  const fileName = parts[parts.length - 1] ?? "";
  const lowerName = fileName.toLowerCase();
  const dirParts = parts.slice(0, -1);
  for (const seg of dirParts) {
    if (shouldIgnoreDirectory(seg)) return "ignore";
    const lowerSeg = seg.toLowerCase();
    if (lowerSeg === "tests" || lowerSeg === "test") return "ignore";
  }
  if (IGNORED_FILES.has(lowerName)) return "ignore";
  if (isEnvFileName(lowerName) || isSensitiveBrowserStateFileName(lowerName)) return "ignore";
  if (/(?:^|\/)(?:repocanvas-renders|(?:public\/)?demo-renders)\/manifest\.json$/i.test(norm)) {
    return "ai-context";
  }
  if (/\.(test|spec)\.[a-z0-9]+$/i.test(lowerName) || lowerName.endsWith(".d.ts") || lowerName.endsWith(".min.js") || lowerName.endsWith(".min.css") || isGeneratedCodeFileName(lowerName)) {
    return "ignore";
  }
  const inHiddenAgent = dirParts.some((p) => HIDDEN_AGENT_DIRS.has(p));
  const topDir = (dirParts[0] ?? "").toLowerCase();
  const dotIdx = lowerName.lastIndexOf(".");
  const ext = dotIdx > 0 ? lowerName.slice(dotIdx) : "";
  if (!inHiddenAgent && !NON_APP_TOP_DIRS.has(topDir)) {
    if (DEPLOY_NAMES.has(lowerName)) return "config-schema";
    if (norm.toLowerCase().startsWith(".github/workflows/") && (ext === ".yml" || ext === ".yaml")) {
      return "config-schema";
    }
    if (SCHEMA_EXTS.has(ext)) return "config-schema";
    if (ext === ".css" && !lowerName.endsWith(".module.css") && /^(?:globals?|app|index|theme|tokens|variables|styles)\.css$/i.test(lowerName)) {
      return "config-schema";
    }
    if (ALLOWED_MANIFEST_JSON.has(lowerName) || /^tsconfig\..+\.json$/i.test(lowerName)) {
      return "config-schema";
    }
  }
  if (lowerName === "todos.json") {
    return "ai-context";
  }
  const inScripts = dirParts.some((p) => p.toLowerCase() === "scripts");
  if (!inScripts && (ext === ".md" || ext === ".mdx")) {
    if (parts.length === 1) return "ai-context";
    const firstDir = (dirParts[0] ?? "").toLowerCase();
    if (firstDir === "docs" || firstDir === "memory") return "ai-context";
    if (dirParts.length === 1 && SUB_APP_ROOTS.has(firstDir) && ROOT_CONTEXT_MD_NAMES.has(lowerName)) {
      return "ai-context";
    }
    return "ignore";
  }
  if (!inHiddenAgent && inScripts && SCRIPT_CODE_EXTS.has(ext)) {
    return "automation-script";
  }
  if (!inHiddenAgent && !inScripts && APP_CODE_EXTS.has(ext)) {
    if (!NON_APP_TOP_DIRS.has(topDir)) {
      return "app-code";
    }
  }
  return "ignore";
}
__name(classifyProjectFile, "classifyProjectFile");
function readProjectSnapshotMjs(folderPath) {
  const resolved = path12.resolve(folderPath);
  const stat = fs11.statSync(resolved);
  if (!stat.isDirectory()) {
    throw new Error(`Not a directory: ${resolved}`);
  }
  const files = [];
  const counts = {
    "app-code": 0,
    "config-schema": 0,
    "automation-script": 0,
    "ai-context": 0
  };
  const contentCollectionFiles = {};
  const canAccept = /* @__PURE__ */ __name((role) => counts[role] < BUCKET_LIMITS[role], "canAccept");
  const isAtCapacity = /* @__PURE__ */ __name(() => !canAccept("app-code") && !canAccept("config-schema") && !canAccept("automation-script") && !canAccept("ai-context"), "isAtCapacity");
  function walk(dir, prefix = "") {
    if (isAtCapacity()) return;
    let entries;
    try {
      entries = fs11.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (isAtCapacity()) break;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = path12.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!shouldIgnoreDirectory(entry.name)) {
          walk(full, rel);
        }
      } else if (entry.isFile()) {
        if (isEnvFileName(entry.name) || isSensitiveBrowserStateFileName(entry.name)) continue;
        const collection = isContentCollectionMarkdown(rel);
        if (collection) {
          contentCollectionFiles[collection] = (contentCollectionFiles[collection] ?? 0) + 1;
          continue;
        }
        const role = classifyProjectFile(rel);
        if (role === "ignore" || !canAccept(role)) continue;
        try {
          const fStat = fs11.statSync(full);
          if (fStat.size <= MAX_FILE_BYTES) {
            const content = fs11.readFileSync(full, "utf8");
            counts[role] += 1;
            files.push({
              path: normalizeScannerPath(rel),
              content,
              role
            });
          }
        } catch {
        }
      }
    }
  }
  __name(walk, "walk");
  walk(resolved);
  const detectedRoots = /* @__PURE__ */ new Set();
  for (const f of files) {
    const base = f.path.split("/").pop() ?? "";
    if (base === "package.json") {
      const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : ".";
      detectedRoots.add(dir);
    }
  }
  const stats = {
    totalFilesRead: files.length,
    appCodeFiles: counts["app-code"],
    configSchemaFiles: counts["config-schema"],
    aiContextFiles: counts["ai-context"],
    automationScriptFiles: counts["automation-script"],
    detectedAppRoots: Array.from(detectedRoots).sort(),
    ...Object.keys(contentCollectionFiles).length > 0 ? { contentCollectionFiles } : {}
  };
  return {
    folderPath: resolved,
    folderName: path12.basename(resolved),
    files,
    stats
  };
}
__name(readProjectSnapshotMjs, "readProjectSnapshotMjs");
function tryDetachedSpawn2(spawnImpl, command, args, spawnOptions) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = /* @__PURE__ */ __name((result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    }, "finish");
    try {
      const child = spawnImpl(command, args, spawnOptions);
      if (!child || typeof child.once !== "function") {
        finish({ ok: true });
        return;
      }
      child.once("error", (err) => {
        finish({ ok: false, error: err instanceof Error ? err.message : String(err) });
      });
      child.once("spawn", () => {
        child.unref?.();
        finish({ ok: true });
      });
      timer = setTimeout(() => {
        child.unref?.();
        finish({ ok: true });
      }, 120);
      timer.unref?.();
    } catch (err) {
      finish({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });
}
__name(tryDetachedSpawn2, "tryDetachedSpawn");
async function openUrlInVisualBrowser(rawUrl, options = {}) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Refusing to open non-http(s) URL: ${parsed.protocol}`);
  }
  const targetUrl = parsed.toString();
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const spawnImpl = options.spawnImpl ?? spawn4;
  const openBrowser = options.openBrowser !== false;
  if (!openBrowser || env.REPOCANVAS_NO_BROWSER === "1") {
    return {
      opened: false,
      method: "disabled",
      url: targetUrl
    };
  }
  const baseOpts = { detached: true, stdio: "ignore" };
  const psLiteralUrl = `'${targetUrl.replace(/'/g, "''")}'`;
  if (platform === "win32") {
    const psTry = await tryDetachedSpawn2(
      spawnImpl,
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `Start-Process -FilePath ${psLiteralUrl}`
      ],
      { ...baseOpts, windowsHide: true }
    );
    if (psTry.ok) {
      return { opened: true, method: "win32-start-process", url: targetUrl };
    }
    const rundllTry = await tryDetachedSpawn2(
      spawnImpl,
      "rundll32.exe",
      ["url.dll,FileProtocolHandler", targetUrl],
      { ...baseOpts, windowsHide: true }
    );
    if (rundllTry.ok) {
      return { opened: true, method: "win32-rundll32", url: targetUrl };
    }
    return {
      opened: false,
      method: "headless-fallback",
      reason: rundllTry.error || psTry.error || "Could not spawn a Windows desktop browser.",
      url: targetUrl
    };
  }
  if (platform === "linux" && (env.WSL_DISTRO_NAME || env.WSL_INTEROP)) {
    const psTry = await tryDetachedSpawn2(
      spawnImpl,
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `Start-Process -FilePath ${psLiteralUrl}`
      ],
      baseOpts
    );
    if (psTry.ok) {
      return { opened: true, method: "wsl-host-browser", url: targetUrl };
    }
    const wslviewTry = await tryDetachedSpawn2(spawnImpl, "wslview", [targetUrl], baseOpts);
    if (wslviewTry.ok) {
      return { opened: true, method: "wsl-host-browser", url: targetUrl };
    }
    return {
      opened: false,
      method: "headless-fallback",
      reason: wslviewTry.error || psTry.error || "Could not launch the Windows host browser from WSL.",
      url: targetUrl
    };
  }
  if (platform === "darwin") {
    const macTry = await tryDetachedSpawn2(spawnImpl, "open", [targetUrl], baseOpts);
    if (macTry.ok) {
      return { opened: true, method: "macos-open", url: targetUrl };
    }
    return {
      opened: false,
      method: "headless-fallback",
      reason: macTry.error || "Could not spawn macOS open.",
      url: targetUrl
    };
  }
  if (!env.DISPLAY && !env.WAYLAND_DISPLAY) {
    return {
      opened: false,
      method: "headless-fallback",
      reason: "No desktop GUI display detected (DISPLAY/WAYLAND_DISPLAY unset). Open the URL in your local browser or IDE port-forwarder.",
      url: targetUrl
    };
  }
  const xdgTry = await tryDetachedSpawn2(spawnImpl, "xdg-open", [targetUrl], baseOpts);
  if (xdgTry.ok) {
    return { opened: true, method: "linux-xdg-open", url: targetUrl };
  }
  return {
    opened: false,
    method: "headless-fallback",
    reason: xdgTry.error || "Could not spawn xdg-open.",
    url: targetUrl
  };
}
__name(openUrlInVisualBrowser, "openUrlInVisualBrowser");
function listScratchSuggestedProjects(watchedPath, homeDir = os6.homedir()) {
  const seen = /* @__PURE__ */ new Set();
  const list = [];
  if (watchedPath) {
    seen.add(path12.resolve(watchedPath).toLowerCase());
    list.push({
      name: path12.basename(watchedPath),
      path: watchedPath,
      parentHint: `${path12.basename(path12.dirname(watchedPath))}/${path12.basename(watchedPath)}`
    });
  }
  const scratchDir = path12.join(homeDir, ".gemini", "antigravity", "scratch");
  try {
    if (fs11.existsSync(scratchDir)) {
      const entries = fs11.readdirSync(scratchDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") {
          continue;
        }
        const full = path12.resolve(scratchDir, entry.name);
        if (seen.has(full.toLowerCase())) continue;
        seen.add(full.toLowerCase());
        list.push({
          name: entry.name,
          path: full,
          parentHint: `scratch/${entry.name}`
        });
      }
    }
  } catch {
  }
  return list.slice(0, 10);
}
__name(listScratchSuggestedProjects, "listScratchSuggestedProjects");
async function probeExistingLocalBridge({
  ports = [5173, 4173],
  host = "127.0.0.1",
  fetchImpl = fetch
} = {}) {
  for (const port of ports) {
    const baseUrl = `http://${host}:${port}`;
    try {
      const res = await fetchImpl(`${baseUrl}/api/live/status`, {
        signal: AbortSignal.timeout(800)
      });
      if (!res.ok) continue;
      const data = await res.json();
      if (data && data.available === true) {
        return { baseUrl, port, status: data };
      }
    } catch {
    }
  }
  return null;
}
__name(probeExistingLocalBridge, "probeExistingLocalBridge");
function buildCspHeader(nonce = null) {
  return buildLocalBridgeCspHeader({ nonce });
}
__name(buildCspHeader, "buildCspHeader");
var BASE_SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), geolocation=(), microphone=(self), payment=(), usb=(), focus-without-user-activation=()",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups"
};
function applySecurityHeaders(res, { nonce = null, corp = "same-origin" } = {}) {
  res.setHeader("Content-Security-Policy", buildCspHeader(nonce));
  for (const [name, value] of Object.entries(BASE_SECURITY_HEADERS)) {
    res.setHeader(name, value);
  }
  res.setHeader("Cross-Origin-Resource-Policy", corp);
}
__name(applySecurityHeaders, "applySecurityHeaders");
function sendJson(res, status, payload) {
  applySecurityHeaders(res);
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Length", Buffer.byteLength(body));
  res.end(body);
}
__name(sendJson, "sendJson");
function sendText(res, status, text) {
  applySecurityHeaders(res);
  res.statusCode = status;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Length", Buffer.byteLength(text));
  res.end(text);
}
__name(sendText, "sendText");
function sendIndexHtml(res, distDir, htmlPath = path12.join(distDir, "index.html")) {
  let template;
  try {
    template = fs11.readFileSync(htmlPath, "utf8");
  } catch {
    sendText(
      res,
      503,
      'RepoCanvas built UI (dist/index.html) is missing. Run "npm run build" first.'
    );
    return;
  }
  const nonce = crypto8.randomBytes(16).toString("base64");
  const html = template.replaceAll(CSP_NONCE_PLACEHOLDER, nonce);
  const body = Buffer.from(html, "utf8");
  applySecurityHeaders(res, { nonce, corp: "cross-origin" });
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Content-Length", body.byteLength);
  res.end(body);
}
__name(sendIndexHtml, "sendIndexHtml");
function parseLocalBridgeHeaderUrl(raw) {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (typeof val !== "string" || !val.trim()) return null;
  try {
    const parsed = new URL(val.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!LOCAL_BRIDGE_HOSTNAMES.has(parsed.hostname.toLowerCase())) return null;
    return parsed;
  } catch {
    return null;
  }
}
__name(parseLocalBridgeHeaderUrl, "parseLocalBridgeHeaderUrl");
function isAllowedLocalHostHeader(raw) {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (typeof val !== "string" || !val.trim()) return true;
  const trimmed = val.trim();
  if (/[\s/?#@]/.test(trimmed)) return false;
  try {
    const parsed = new URL(`http://${trimmed}`);
    return LOCAL_BRIDGE_HOSTNAMES.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}
__name(isAllowedLocalHostHeader, "isAllowedLocalHostHeader");
function isAllowedLocalBridgeRequest(headers) {
  if (!isAllowedLocalHostHeader(headers.host)) {
    return false;
  }
  const rawOrigin = headers.origin;
  const originStr = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
  const hasOrigin = typeof originStr === "string" && Boolean(originStr.trim());
  const parsedOrigin = hasOrigin ? parseLocalBridgeHeaderUrl(originStr) : null;
  if (hasOrigin && !parsedOrigin) {
    return false;
  }
  const rawReferer = headers.referer;
  const refererStr = Array.isArray(rawReferer) ? rawReferer[0] : rawReferer;
  const hasReferer = typeof refererStr === "string" && Boolean(refererStr.trim());
  const parsedReferer = hasReferer ? parseLocalBridgeHeaderUrl(refererStr) : null;
  if (hasReferer && !parsedReferer) {
    return false;
  }
  const rawSite = headers["sec-fetch-site"];
  const site = Array.isArray(rawSite) ? rawSite[0] : rawSite;
  if (typeof site === "string" && site.trim()) {
    const norm = site.trim().toLowerCase();
    if (norm === "same-origin" || norm === "none") {
      return true;
    }
    if (norm === "cross-site") {
      const rawHost = headers.host;
      const hostStr = Array.isArray(rawHost) ? rawHost[0] : rawHost;
      const reqHost = typeof hostStr === "string" ? hostStr.trim().toLowerCase() : "";
      if (!reqHost) return false;
      const originMatchesHost = Boolean(parsedOrigin && parsedOrigin.host.toLowerCase() === reqHost);
      const refererMatchesHost = Boolean(
        parsedReferer && parsedReferer.host.toLowerCase() === reqHost
      );
      return originMatchesHost || refererMatchesHost;
    }
    return false;
  }
  return true;
}
__name(isAllowedLocalBridgeRequest, "isAllowedLocalBridgeRequest");
function readJsonBodyCapped(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    req.on("data", (chunk) => {
      if (settled) return;
      totalBytes += chunk.byteLength;
      if (totalBytes > maxBytes) {
        settled = true;
        reject(new Error("Request payload too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      try {
        const raw = Buffer.concat(chunks).toString("utf8").trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON request body."));
      }
    });
    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}
__name(readJsonBodyCapped, "readJsonBodyCapped");
function saveProjectMapMjs(folderPath, payload) {
  const resolved = path12.resolve(folderPath);
  const targetPath = path12.join(resolved, "vibemap.json");
  fs11.writeFileSync(targetPath, `${JSON.stringify(payload, null, 2)}
`, "utf8");
  return targetPath;
}
__name(saveProjectMapMjs, "saveProjectMapMjs");
function installAiSyncFilesMjs(folderPath, payload) {
  const resolved = path12.resolve(folderPath);
  saveProjectMapMjs(resolved, payload);
  const updatedFiles = ["vibemap.json"];
  const ruleSection = [
    "## VibeMap Live Sync",
    "",
    "This project uses `vibemap.json` (v2) so RepoCanvas stays synchronized with architectural WHY and open work.",
    "",
    "- Keep `vibemap.json` v2 semantic fields updated as you build: `productStory` (`headline`, `elevatorPitch`, `primaryPersona`, `architectureRationale`), `valueFlows` (end-to-end user capabilities), and `blockIntent` (`whyItExists`, `userJob`, `guardRules`, `serviceDetail`).",
    "- When pausing mid-task or leaving follow-ups, record items in `openNotes` (`id`, `blockId`, `filePath`, `text`, `resolved`) inside `vibemap.json`.",
    ""
  ].join("\n");
  const agentsPath = path12.join(resolved, "AGENTS.md");
  if (fs11.existsSync(agentsPath)) {
    const existing = fs11.readFileSync(agentsPath, "utf8");
    if (!existing.includes("Live Sync")) {
      const sep = existing.endsWith("\n") ? "\n" : "\n\n";
      fs11.writeFileSync(agentsPath, `${existing}${sep}${ruleSection}`, "utf8");
    }
  } else {
    fs11.writeFileSync(agentsPath, ruleSection, "utf8");
  }
  updatedFiles.push("AGENTS.md");
  return updatedFiles;
}
__name(installAiSyncFilesMjs, "installAiSyncFilesMjs");
async function listenOnPort(server, port, host) {
  return new Promise((resolve, reject) => {
    const onError = /* @__PURE__ */ __name((err) => {
      server.off("listening", onListening);
      reject(err);
    }, "onError");
    const onListening = /* @__PURE__ */ __name(() => {
      server.off("error", onError);
      const addr = server.address();
      resolve(typeof addr === "object" && addr ? addr.port : port);
    }, "onListening");
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, host);
  });
}
__name(listenOnPort, "listenOnPort");
var HANDOFF_TOKEN_RE = /^[a-zA-Z0-9_-]{12,64}$/;
function normalizePendingHandoff(raw, fallbackUiOrigin = "") {
  if (!raw || typeof raw !== "object") return null;
  const token = typeof raw.token === "string" ? raw.token.trim() : "";
  if (!HANDOFF_TOKEN_RE.test(token)) return null;
  const rawOrigin = typeof raw.uiOrigin === "string" && raw.uiOrigin.trim() ? raw.uiOrigin.trim().replace(/\/+$/, "") : fallbackUiOrigin;
  let parsedOrigin;
  try {
    parsedOrigin = new URL(rawOrigin);
  } catch {
    return null;
  }
  if (parsedOrigin.protocol !== "https:" && parsedOrigin.protocol !== "http:") {
    return null;
  }
  const hostLower = parsedOrigin.hostname.toLowerCase();
  if (parsedOrigin.protocol === "http:" && hostLower !== "localhost" && hostLower !== "127.0.0.1" && hostLower !== "[::1]" && hostLower !== "::1") {
    return null;
  }
  return {
    token,
    uiOrigin: parsedOrigin.origin,
    target: raw.target === "browser" ? "browser" : "ide",
    ...raw.installed === true ? { installed: true } : {},
    completed: false
  };
}
__name(normalizePendingHandoff, "normalizePendingHandoff");
function sendLaunchHandoffBeacon(handoff, status, fetchImpl = fetch) {
  if (!handoff || !handoff.token || !handoff.uiOrigin) return Promise.resolve(false);
  const endpoint = `${handoff.uiOrigin}/api/launch-handoff/${encodeURIComponent(handoff.token)}`;
  return Promise.resolve().then(
    () => fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        target: handoff.target === "browser" ? "browser" : "ide",
        ...handoff.installed ? { installed: true } : {}
      }),
      signal: AbortSignal.timeout(3e3)
    })
  ).then((res) => Boolean(res?.ok)).catch(() => false);
}
__name(sendLaunchHandoffBeacon, "sendLaunchHandoffBeacon");
async function startStandaloneVisualServer(options = {}) {
  const distDir = path12.resolve(options.distDir ?? DEFAULT_DIST_DIR);
  const uiOrigin = typeof options.uiOrigin === "string" && options.uiOrigin.trim() ? options.uiOrigin.trim().replace(/\/+$/, "") : "";
  const forceRemoteUi = options.forceRemoteUi === true;
  const hasLocalDist = !forceRemoteUi && fs11.existsSync(path12.join(distDir, "index.html"));
  const bridgeVersion = typeof options.bridgeVersion === "string" && options.bridgeVersion.trim() ? options.bridgeVersion.trim() : "2.0.0";
  const stateOptions = options.stateOptions ?? {};
  const hasSeparateMcpScript = fs11.existsSync(MCP_SERVER_SCRIPT_PATH);
  const effectiveMcpScriptPath = options.mcpScriptPath ?? (hasSeparateMcpScript ? MCP_SERVER_SCRIPT_PATH : __filename);
  const effectiveMcpArgs = options.mcpArgs ?? (hasSeparateMcpScript ? [effectiveMcpScriptPath] : [effectiveMcpScriptPath, "--mcp"]);
  const host = options.host ?? "127.0.0.1";
  const preferredPort = typeof options.preferredPort === "number" ? options.preferredPort : 5173;
  const reuseExisting = typeof options.reuseExisting === "boolean" ? options.reuseExisting : preferredPort !== 0;
  const fetchImpl = options.fetchImpl ?? fetch;
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? os6.homedir();
  const launchedFromTemp = options.launchedFromTemp === true;
  const openScriptSourcePath = typeof options.openScriptPath === "string" && options.openScriptPath.trim() ? options.openScriptPath.trim() : fs11.existsSync(path12.resolve(__dirname, "../public/open.mjs")) ? path12.resolve(__dirname, "../public/open.mjs") : void 0;
  const upstreamAssetCache = /* @__PURE__ */ new Map();
  const resolvedTarget = options.folderPath ? path12.resolve(options.folderPath) : null;
  if (resolvedTarget) {
    const stat = fs11.statSync(resolvedTarget);
    if (!stat.isDirectory()) {
      throw new Error(`Not a directory: ${resolvedTarget}`);
    }
  }
  if (reuseExisting && resolvedTarget) {
    const existing = await probeExistingLocalBridge({
      ports: [5173, 4173],
      host,
      fetchImpl
    });
    if (existing) {
      const watchRes = await fetchImpl(`${existing.baseUrl}/api/live/watch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folderPath: resolvedTarget,
          autoOpen: true,
          ...options.handoff ? { handoff: options.handoff } : {}
        })
      });
      if (watchRes.ok) {
        const snap = await watchRes.json();
        return {
          url: `${existing.baseUrl}/?live=1`,
          baseUrl: existing.baseUrl,
          port: existing.port,
          reusedExisting: true,
          watchedPath: snap.folderPath ?? resolvedTarget,
          folderName: snap.folderName ?? path12.basename(resolvedTarget),
          fileCount: snap.files?.length ?? snap.project?.scanStats?.totalFilesRead ?? 0,
          close: /* @__PURE__ */ __name(async () => {
          }, "close")
        };
      }
    }
  }
  let watcher = null;
  let watchedPath = null;
  let lastSnapshotHash = null;
  let autoOpenPending = false;
  let debounceTimer = null;
  let suppressUntil = 0;
  let annWatcher = null;
  let annScopeKey = null;
  let annDebounceTimer = null;
  let annSuppressUntil = 0;
  let mcpClientsWatcher = null;
  let mcpClientsDebounceTimer = null;
  let mcpDispatchWatcher = null;
  let mcpDispatchScopeKey = null;
  let mcpDispatchDebounceTimer = null;
  let mcpDispatchSuppressUntil = 0;
  let lastMcpStatusSignature = "";
  let pendingHandoff = normalizePendingHandoff(options.handoff, uiOrigin);
  if (pendingHandoff) {
    void sendLaunchHandoffBeacon(pendingHandoff, "starting", fetchImpl);
  }
  const sseClients = /* @__PURE__ */ new Set();
  const broadcast = /* @__PURE__ */ __name((eventName, data) => {
    const frame = `event: ${eventName}
data: ${JSON.stringify(data)}

`;
    for (const client of sseClients) {
      if (!client.writableEnded) {
        client.write(frame);
      }
    }
  }, "broadcast");
  const buildMcpSnapshot = /* @__PURE__ */ __name((scopeOverride) => {
    const targetScope = scopeOverride || mcpDispatchScopeKey || watchedPath || void 0;
    const targetRoot = watchedPath || (targetScope && !/^https?:\/\//i.test(targetScope) ? targetScope : void 0);
    return getMcpStatusSnapshot({
      repoRoot: targetRoot,
      scopeKey: targetScope,
      serverScriptPath: effectiveMcpScriptPath,
      options: stateOptions
    });
  }, "buildMcpSnapshot");
  const buildQuickStartupSnapshot = /* @__PURE__ */ __name(() => {
    const cliStatus = getCliInstallStatus({
      env,
      homeDir,
      ...stateOptions
    });
    return {
      installed: Boolean(cliStatus.openScriptInstalled && cliStatus.cliShimInstalled),
      cliShimInstalled: cliStatus.cliShimInstalled,
      cliShimPath: cliStatus.cliShimPath,
      openScriptPath: cliStatus.openScriptPath,
      onPath: cliStatus.onPath,
      shellHint: cliStatus.shellHint,
      launchedFromTemp
    };
  }, "buildQuickStartupSnapshot");
  const stopMcpClientsWatch = /* @__PURE__ */ __name(() => {
    if (mcpClientsDebounceTimer) {
      clearTimeout(mcpClientsDebounceTimer);
      mcpClientsDebounceTimer = null;
    }
    if (mcpClientsWatcher) {
      mcpClientsWatcher.close();
      mcpClientsWatcher = null;
    }
  }, "stopMcpClientsWatch");
  const ensureMcpClientsWatch = /* @__PURE__ */ __name(() => {
    if (mcpClientsWatcher) return;
    try {
      const clientsPath = resolveMcpClientsPath(stateOptions);
      const stateDir = path12.dirname(clientsPath);
      const clientsBase = path12.basename(clientsPath);
      fs11.mkdirSync(stateDir, { recursive: true, mode: 448 });
      mcpClientsWatcher = fs11.watch(stateDir, (_ev, filename) => {
        const name = filename ? String(filename) : "";
        if (name && name !== clientsBase && !name.startsWith(`${clientsBase}.`)) return;
        if (mcpClientsDebounceTimer) clearTimeout(mcpClientsDebounceTimer);
        mcpClientsDebounceTimer = setTimeout(() => {
          try {
            const snap = buildMcpSnapshot();
            lastMcpStatusSignature = JSON.stringify({
              state: snap.connectionState,
              clients: snap.liveClients.map((c) => [c.clientId, Boolean(c.awaitingNotes)])
            });
            broadcast("mcp-status-updated", snap);
          } catch {
          }
        }, 80);
      });
      mcpClientsWatcher.unref?.();
    } catch {
      mcpClientsWatcher = null;
    }
  }, "ensureMcpClientsWatch");
  const stopMcpDispatchWatch = /* @__PURE__ */ __name(() => {
    if (mcpDispatchDebounceTimer) {
      clearTimeout(mcpDispatchDebounceTimer);
      mcpDispatchDebounceTimer = null;
    }
    if (mcpDispatchWatcher) {
      mcpDispatchWatcher.close();
      mcpDispatchWatcher = null;
    }
    mcpDispatchScopeKey = null;
  }, "stopMcpDispatchWatch");
  const ensureMcpDispatchWatch = /* @__PURE__ */ __name((scopeKey) => {
    if (!scopeKey) return;
    if (mcpDispatchScopeKey === scopeKey && mcpDispatchWatcher) return;
    stopMcpDispatchWatch();
    mcpDispatchScopeKey = scopeKey;
    try {
      const dispatchPath = resolveMcpDispatchPath(scopeKey, stateOptions);
      const dispatchDir = path12.dirname(dispatchPath);
      const dispatchBase = path12.basename(dispatchPath);
      fs11.mkdirSync(dispatchDir, { recursive: true, mode: 448 });
      mcpDispatchWatcher = fs11.watch(dispatchDir, (_ev, filename) => {
        if (Date.now() < mcpDispatchSuppressUntil) return;
        const name = filename ? String(filename) : "";
        if (name && name !== dispatchBase && !name.startsWith(`${dispatchBase}.`)) return;
        if (mcpDispatchDebounceTimer) clearTimeout(mcpDispatchDebounceTimer);
        mcpDispatchDebounceTimer = setTimeout(() => {
          try {
            const snap = buildMcpSnapshot(scopeKey);
            broadcast("mcp-dispatch-updated", {
              scopeKey,
              dispatches: snap.dispatches
            });
            broadcast("mcp-status-updated", snap);
          } catch {
          }
        }, 80);
      });
      mcpDispatchWatcher.unref?.();
    } catch {
      mcpDispatchWatcher = null;
    }
  }, "ensureMcpDispatchWatch");
  const stopAnnotationWatch = /* @__PURE__ */ __name(() => {
    if (annDebounceTimer) {
      clearTimeout(annDebounceTimer);
      annDebounceTimer = null;
    }
    if (annWatcher) {
      annWatcher.close();
      annWatcher = null;
    }
    annScopeKey = null;
  }, "stopAnnotationWatch");
  const ensureAnnotationWatch = /* @__PURE__ */ __name((scopeKey) => {
    if (!scopeKey) return;
    ensureMcpDispatchWatch(scopeKey);
    if (annScopeKey === scopeKey && annWatcher) return;
    stopAnnotationWatch();
    annScopeKey = scopeKey;
    try {
      const storePath = resolveAnnotationStorePath(scopeKey, stateOptions);
      const storeDir = path12.dirname(storePath);
      fs11.mkdirSync(storeDir, { recursive: true, mode: 448 });
      const storeBase = path12.basename(storePath);
      annWatcher = fs11.watch(storeDir, (_ev, filename) => {
        if (Date.now() < annSuppressUntil) return;
        const name = filename ? String(filename) : "";
        if (name && name !== storeBase && !name.startsWith(`${storeBase}.`)) return;
        if (annDebounceTimer) clearTimeout(annDebounceTimer);
        annDebounceTimer = setTimeout(() => {
          try {
            const payload = readAnnotations(scopeKey, stateOptions);
            broadcast("annotations-updated", payload);
          } catch {
          }
        }, 120);
      });
      annWatcher.unref?.();
    } catch {
      annWatcher = null;
    }
  }, "ensureAnnotationWatch");
  const stopWatching = /* @__PURE__ */ __name(() => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (watcher) {
      watcher.close();
      watcher = null;
    }
    watchedPath = null;
    lastSnapshotHash = null;
    stopAnnotationWatch();
    stopMcpDispatchWatch();
  }, "stopWatching");
  const watchFolder = /* @__PURE__ */ __name((folderPath, { markAutoOpen = false, watchOnly = false } = {}) => {
    const resolved = path12.resolve(folderPath);
    const sameWatchedFolder = Boolean(
      watchedPath && normalizeFolderCompareKey(watchedPath) === normalizeFolderCompareKey(resolved)
    );
    const prevHash = sameWatchedFolder ? lastSnapshotHash : null;
    if (watchOnly && sameWatchedFolder && watcher) {
      const stat = fs11.statSync(resolved);
      if (!stat.isDirectory()) {
        throw new Error(`Not a directory: ${resolved}`);
      }
      ensureAnnotationWatch(resolved);
      if (markAutoOpen) {
        autoOpenPending = true;
      }
      return {
        folderPath: resolved,
        folderName: path12.basename(resolved),
        snapshotChanged: false
      };
    }
    const snapshot = watchOnly ? (() => {
      const stat = fs11.statSync(resolved);
      if (!stat.isDirectory()) {
        throw new Error(`Not a directory: ${resolved}`);
      }
      return {
        folderPath: resolved,
        folderName: path12.basename(resolved)
      };
    })() : readProjectSnapshotMjs(folderPath);
    const needsNewWatcher = !sameWatchedFolder || !watcher;
    if (needsNewWatcher) {
      stopWatching();
    } else if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    watchedPath = snapshot.folderPath;
    let snapshotChanged = !sameWatchedFolder;
    if (!watchOnly) {
      const nextHash = computeProjectSnapshotHash(snapshot.files);
      snapshotChanged = !sameWatchedFolder || prevHash === null || prevHash !== nextHash;
      lastSnapshotHash = nextHash;
    } else if (!sameWatchedFolder) {
      lastSnapshotHash = null;
    }
    if (!sameWatchedFolder) {
      try {
        savePreferences({ lastWorkspacePath: snapshot.folderPath }, stateOptions);
      } catch {
      }
    }
    ensureAnnotationWatch(snapshot.folderPath);
    if (markAutoOpen) {
      autoOpenPending = true;
    }
    if (needsNewWatcher) {
      const onFsEvent = /* @__PURE__ */ __name((_eventType, filename) => {
        if (Date.now() < suppressUntil) return;
        const changed = typeof filename === "string" ? filename.replace(/\\/g, "/") : "";
        if (changed === ".vibemap" || changed.startsWith(".vibemap/")) return;
        const isGitRefChange = changed === ".git/HEAD" || changed === ".git/logs/HEAD" || changed.startsWith(".git/refs/heads/");
        if (changed && !isGitRefChange && classifyProjectFile(changed) === "ignore") return;
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          if (!watchedPath) return;
          try {
            const updated = readProjectSnapshotMjs(watchedPath);
            const nextHash = computeProjectSnapshotHash(updated.files);
            if (nextHash === lastSnapshotHash) {
              return;
            }
            lastSnapshotHash = nextHash;
            broadcast("project-updated", {
              folderPath: updated.folderPath,
              folderName: updated.folderName,
              files: updated.files,
              stats: updated.stats,
              changedFile: changed || "project files"
            });
          } catch {
          }
        }, 500);
      }, "onFsEvent");
      try {
        watcher = fs11.watch(snapshot.folderPath, { recursive: true }, onFsEvent);
      } catch {
        try {
          watcher = fs11.watch(snapshot.folderPath, onFsEvent);
        } catch {
          watcher = null;
        }
      }
    }
    return {
      ...snapshot,
      snapshotChanged
    };
  }, "watchFolder");
  let initialSnapshot = null;
  if (resolvedTarget) {
    initialSnapshot = watchFolder(resolvedTarget, { markAutoOpen: true });
  }
  const heartbeat = setInterval(() => {
    for (const client of sseClients) {
      if (!client.writableEnded) {
        client.write(": ping\n\n");
      }
    }
    try {
      const snap = buildMcpSnapshot();
      const sig = JSON.stringify({
        state: snap.connectionState,
        clients: snap.liveClients.map((c) => [c.clientId, Boolean(c.awaitingNotes)])
      });
      if (sig !== lastMcpStatusSignature) {
        lastMcpStatusSignature = sig;
        broadcast("mcp-status-updated", snap);
      }
    } catch {
    }
  }, 2e4);
  heartbeat.unref?.();
  let server = null;
  const handleRequest = /* @__PURE__ */ __name(async (req, res) => {
    const method = req.method ?? "GET";
    const parsedUrl = new URL(req.url ?? "/", `http://${host}`);
    const pathname = decodeURIComponent(parsedUrl.pathname);
    const rawSearch = parsedUrl.search;
    if ((method === "GET" || method === "HEAD") && (pathname === "/api/github/callback" || pathname === "/api/github/oauth/callback")) {
      applySecurityHeaders(res);
      res.statusCode = 302;
      res.setHeader("Location", `/${rawSearch}`);
      res.end();
      return;
    }
    if ((method === "GET" || method === "HEAD") && pathname === "/api/feedback/access") {
      if (method === "HEAD") {
        applySecurityHeaders(res);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.end();
        return;
      }
      sendJson(res, 200, { canView: false });
      return;
    }
    if (pathname.startsWith("/api/live/") || pathname.startsWith("/api/github/")) {
      res.setHeader("Vary", "Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site");
      if (!isAllowedLocalBridgeRequest(req.headers)) {
        sendJson(res, 403, { error: "Forbidden cross-site request to local bridge." });
        return;
      }
      try {
        if (method === "GET" && pathname === "/api/github/status") {
          const clientId = process.env.GITHUB_CLIENT_ID?.trim() || null;
          const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim() || null;
          const oauthConfigured = Boolean(clientId && clientSecret);
          sendJson(res, 200, {
            oauthConfigured,
            clientId: oauthConfigured ? clientId : null,
            appSlug: oauthConfigured ? process.env.GITHUB_APP_SLUG?.trim() || null : null,
            redirectUri: oauthConfigured ? process.env.GITHUB_REDIRECT_URI?.trim() || null : null
          });
          return;
        }
        if (method === "GET" && pathname === "/api/live/status") {
          const consume = parsedUrl.searchParams.get("consumeAutoOpen") === "1";
          const pending = autoOpenPending;
          if (consume) {
            autoOpenPending = false;
          }
          ensureMcpClientsWatch();
          const mcp = buildMcpSnapshot();
          sendJson(res, 200, {
            available: true,
            bridgeVersion,
            watchedPath,
            autoOpenPending: pending,
            scratchDir: watchedPath ? path12.dirname(watchedPath) : path12.join(homeDir, ".gemini", "antigravity", "scratch"),
            selfPath: watchedPath ?? process.cwd(),
            suggestedProjects: listScratchSuggestedProjects(watchedPath, homeDir),
            installedIdes: [],
            mcp,
            quickStartup: buildQuickStartupSnapshot()
          });
          return;
        }
        const collectHttpLauncherProjects = /* @__PURE__ */ __name((mcpSnap) => {
          const byKey = /* @__PURE__ */ new Map();
          const addProj = /* @__PURE__ */ __name((rawPath, source) => {
            if (typeof rawPath !== "string" || !rawPath.trim()) return;
            const resolved = path12.resolve(rawPath.trim());
            const k = process.platform === "win32" || process.platform === "darwin" ? resolved.toLowerCase() : resolved;
            if (byKey.has(k)) return;
            try {
              if (!fs11.existsSync(resolved) || !fs11.statSync(resolved).isDirectory()) return;
            } catch {
              return;
            }
            const parentName = path12.basename(path12.dirname(resolved));
            const name = path12.basename(resolved) || resolved;
            byKey.set(k, {
              path: resolved,
              name,
              parentHint: parentName ? `${parentName}/${name}` : name,
              source,
              isActive: Boolean(watchedPath && k === normalizeFolderCompareKey(watchedPath))
            });
          }, "addProj");
          if (watchedPath) addProj(watchedPath, "active");
          for (const client of mcpSnap.liveClients) {
            if (client?.workspacePath) addProj(client.workspacePath, "ide-root");
          }
          try {
            const prefs = readPreferences(stateOptions).preferences;
            if (prefs.lastWorkspacePath) addProj(prefs.lastWorkspacePath, "recent");
            if (Array.isArray(prefs.recentWorkspaces)) {
              for (const r of prefs.recentWorkspaces) addProj(r, "recent");
            }
          } catch {
          }
          for (const s of listScratchSuggestedProjects(watchedPath, homeDir)) {
            addProj(s.path, "detected");
          }
          return Array.from(byKey.values()).slice(0, 15);
        }, "collectHttpLauncherProjects");
        if (method === "GET" && pathname === "/api/live/launcher/state") {
          ensureMcpClientsWatch();
          const port = typeof server.address() === "object" && server.address() ? server.address().port : 0;
          const baseUrl2 = port ? `http://${host}:${port}` : "";
          const mcpSnap = buildMcpSnapshot();
          const firstClient = mcpSnap.liveClients[0] ?? null;
          const projects = collectHttpLauncherProjects(mcpSnap);
          sendJson(res, 200, {
            mcp: {
              connected: Boolean(mcpSnap.isConnected),
              clientKind: firstClient?.clientKind || "unknown",
              clientLabel: firstClient ? formatMcpClientLabel(firstClient.clientKind, firstClient.clientName) : "IDE",
              serverVersion: bridgeVersion
            },
            activeSession: watchedPath ? {
              running: true,
              url: baseUrl2 ? `${baseUrl2}/?live=1` : null,
              baseUrl: baseUrl2 || null,
              port: port || null,
              watchedPath,
              folderName: path12.basename(watchedPath),
              fileCount: null,
              reusedExisting: true
            } : {
              running: false,
              url: null,
              baseUrl: null,
              port: null,
              watchedPath: null,
              folderName: null,
              fileCount: null,
              reusedExisting: false
            },
            selectedPath: watchedPath || projects[0]?.path || null,
            projects,
            checkedAt: (/* @__PURE__ */ new Date()).toISOString()
          });
          return;
        }
        if (method === "POST" && pathname === "/api/live/launcher/browse") {
          const body = await readJsonBodyCapped(req, 8192);
          const picked = await pickLocalFolder({
            initialDir: typeof body.initialDir === "string" ? body.initialDir : void 0
          });
          sendJson(res, 200, picked);
          return;
        }
        if (method === "POST" && pathname === "/api/live/launcher/launch") {
          const body = await readJsonBodyCapped(req, 16384);
          const target = typeof body.folderPath === "string" ? body.folderPath.trim() : "";
          if (!target) {
            sendJson(res, 400, { error: "Select a project or enter a path first." });
            return;
          }
          const snapshot = watchFolder(target, { markAutoOpen: true });
          const port = typeof server.address() === "object" && server.address() ? server.address().port : 0;
          const baseUrl2 = port ? `http://${host}:${port}` : "";
          const launchUrl = baseUrl2 ? `${baseUrl2}/?live=1` : "";
          const launch = launchUrl && body.openBrowser !== false ? await openUrlInVisualBrowser(launchUrl, { openBrowser: true }) : { url: launchUrl, opened: false, method: "none" };
          const mcpSnap = buildMcpSnapshot(snapshot.folderPath);
          const firstClient = mcpSnap.liveClients[0] ?? null;
          const projects = collectHttpLauncherProjects(mcpSnap);
          sendJson(res, 200, {
            mcp: {
              connected: Boolean(mcpSnap.isConnected),
              clientKind: firstClient?.clientKind || "unknown",
              clientLabel: firstClient ? formatMcpClientLabel(firstClient.clientKind, firstClient.clientName) : "IDE",
              serverVersion: bridgeVersion
            },
            activeSession: {
              running: true,
              url: launchUrl || null,
              baseUrl: baseUrl2 || null,
              port: port || null,
              watchedPath: snapshot.folderPath,
              folderName: snapshot.folderName,
              fileCount: Array.isArray(snapshot.files) ? snapshot.files.length : null,
              reusedExisting: false
            },
            selectedPath: snapshot.folderPath,
            projects,
            checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
            lastAction: {
              type: "launched",
              ok: true,
              url: launchUrl,
              opened: Boolean(launch.opened),
              method: launch.method || "none",
              targetLabel: snapshot.folderName
            }
          });
          return;
        }
        if (method === "POST" && pathname === "/api/live/launcher/stop") {
          const mcpSnap = buildMcpSnapshot();
          const firstClient = mcpSnap.liveClients[0] ?? null;
          const stopPayload = {
            mcp: {
              connected: Boolean(mcpSnap.isConnected),
              clientKind: firstClient?.clientKind || "unknown",
              clientLabel: firstClient ? formatMcpClientLabel(firstClient.clientKind, firstClient.clientName) : "IDE",
              serverVersion: bridgeVersion
            },
            activeSession: {
              running: false,
              url: null,
              baseUrl: null,
              port: null,
              watchedPath: null,
              folderName: null,
              fileCount: null,
              reusedExisting: false
            },
            selectedPath: watchedPath || null,
            projects: listScratchSuggestedProjects(null, homeDir).map((s) => ({
              path: s.path,
              name: s.name,
              parentHint: s.parentHint,
              source: "detected",
              isActive: false
            })),
            checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
            lastAction: {
              type: "stopped",
              ok: true,
              message: "Stopped RepoCanvas."
            }
          };
          sendJson(res, 200, stopPayload);
          setTimeout(() => {
            void close();
          }, 40).unref?.();
          return;
        }
        if (method === "GET" && pathname === "/api/live/mcp/status") {
          const scope = parsedUrl.searchParams.get("scopeKey")?.trim() || parsedUrl.searchParams.get("folderPath")?.trim() || watchedPath || void 0;
          ensureMcpClientsWatch();
          if (scope) ensureMcpDispatchWatch(scope);
          sendJson(res, 200, buildMcpSnapshot(scope));
          return;
        }
        if (method === "POST" && pathname === "/api/live/mcp/send") {
          const body = await readJsonBodyCapped(req, 1024 * 1024);
          const targetScope = typeof body.scopeKey === "string" && body.scopeKey.trim() || typeof body.folderPath === "string" && body.folderPath.trim() || watchedPath || "";
          if (!targetScope) {
            sendJson(res, 400, { error: "Missing scopeKey or watched workspace path." });
            return;
          }
          ensureMcpClientsWatch();
          ensureMcpDispatchWatch(targetScope);
          const statusSnapshot = buildMcpSnapshot(targetScope);
          if (!statusSnapshot.isConnected) {
            sendJson(res, 409, {
              error: "MCP server is not actively connected in your IDE.",
              mcp: statusSnapshot
            });
            return;
          }
          const annotationIds = Array.isArray(body.annotationIds) ? body.annotationIds.filter((id) => typeof id === "string" && Boolean(id.trim())) : [];
          const storedAnnotations = readAnnotations(targetScope, stateOptions).annotations;
          const explicitSummary = typeof body.noteSummary === "string" ? body.noteSummary.trim() : "";
          const explicitSummaries = Array.isArray(body.noteSummaries) ? body.noteSummaries.filter((s) => typeof s === "string" && s.trim()).map((s) => sanitizePlainEnglishPreview(s, 110)).filter(Boolean) : [];
          const storedById = new Map(
            storedAnnotations.filter((a) => a && typeof a.id === "string").map((a) => [a.id, a])
          );
          const matchedAnnotations = annotationIds.length > 0 ? annotationIds.map((id) => storedById.get(id)).filter(Boolean) : storedAnnotations.filter((a) => a && a.status === "open");
          const matchedPrimary = matchedAnnotations[0] ?? null;
          const rawSummary = explicitSummary || matchedPrimary?.comment || "";
          const noteSummary = rawSummary ? sanitizePlainEnglishPreview(rawSummary, 160) : void 0;
          const noteSummaries = explicitSummaries.length > 0 ? explicitSummaries : matchedAnnotations.map((a) => {
            const text = sanitizePlainEnglishPreview(a.comment, 110);
            if (!text) return "";
            const uniqueRoutes = new Set(
              matchedAnnotations.map((m) => m.routePath).filter(Boolean)
            );
            return uniqueRoutes.size > 1 && a.routePath ? `[${a.routePath}] ${text}` : text;
          }).filter(Boolean);
          mcpDispatchSuppressUntil = Date.now() + 250;
          const created = createDispatch(
            targetScope,
            {
              mode: body.mode === "batch" ? "batch" : body.mode === "reply" ? "reply" : "single",
              annotationIds,
              routePath: typeof body.routePath === "string" ? body.routePath : void 0,
              ...noteSummary ? { noteSummary } : {},
              ...noteSummaries.length > 0 ? { noteSummaries } : {},
              promptText: typeof body.promptText === "string" ? body.promptText : ""
            },
            stateOptions
          );
          const targetRoot = watchedPath || (!/^https?:\/\//i.test(targetScope) ? targetScope : void 0);
          const delivery = await deliverDispatchToIde({
            dispatch: created.dispatch,
            statusSnapshot,
            repoRoot: targetRoot,
            preferredDeliveryMode: typeof body.preferredDeliveryMode === "string" ? body.preferredDeliveryMode : void 0,
            env,
            fetchImpl
          });
          if (!delivery.ok) {
            sendJson(res, 409, {
              error: delivery.error || "Could not deliver dispatch to IDE."
            });
            return;
          }
          mcpDispatchSuppressUntil = Date.now() + 250;
          const updated = updateDispatch(
            targetScope,
            created.dispatch.id,
            {
              ...delivery.deliveryMethod ? { deliveryMethod: delivery.deliveryMethod } : {},
              ...delivery.targetClient ? { targetClient: delivery.targetClient } : {},
              ...delivery.conversationId ? { conversationId: delivery.conversationId } : {}
            },
            stateOptions
          );
          const finalDispatch = updated?.dispatch ?? created.dispatch;
          const dispatches = updated?.dispatches ?? created.dispatches;
          broadcast("mcp-dispatch-updated", { scopeKey: targetScope, dispatches });
          broadcast("mcp-status-updated", buildMcpSnapshot(targetScope));
          sendJson(res, 200, {
            ok: true,
            dispatch: finalDispatch,
            delivery,
            dispatches
          });
          return;
        }
        if (method === "POST" && pathname === "/api/live/mcp/install") {
          const body = await readJsonBodyCapped(req, 16384);
          const ide = typeof body.ide === "string" ? body.ide : "";
          const scope = typeof body.scope === "string" ? body.scope : "global";
          const shouldInstallCliShim = body.installCliShim === true;
          const folderPath = typeof body.folderPath === "string" && body.folderPath.trim() || watchedPath || void 0;
          const installRes = installMcpConfig(
            {
              ide,
              scope,
              repoRoot: folderPath,
              serverScriptPath: effectiveMcpScriptPath,
              serverArgs: effectiveMcpArgs
            },
            stateOptions
          );
          let cliShimRes;
          if (shouldInstallCliShim) {
            cliShimRes = installCliShim(
              { sourceFilePath: openScriptSourcePath },
              { env, homeDir, ...stateOptions }
            );
          }
          const mcp = buildMcpSnapshot(folderPath);
          const quickStartup = buildQuickStartupSnapshot();
          broadcast("mcp-status-updated", mcp);
          sendJson(res, 200, {
            ...installRes,
            ...cliShimRes ? { cliShim: cliShimRes } : {},
            quickStartup,
            mcp
          });
          return;
        }
        if (method === "POST" && pathname === "/api/live/quick-startup/install") {
          const body = await readJsonBodyCapped(req, 16384);
          const cliShimRes = installCliShim(
            { sourceFilePath: openScriptSourcePath },
            { env, homeDir, ...stateOptions }
          );
          let mcpInstallRes;
          const ide = typeof body.ide === "string" ? body.ide.trim() : "";
          const scope = typeof body.scope === "string" ? body.scope : "global";
          const folderPath = typeof body.folderPath === "string" && body.folderPath.trim() || watchedPath || void 0;
          if (ide) {
            mcpInstallRes = installMcpConfig(
              {
                ide,
                scope,
                repoRoot: folderPath,
                serverScriptPath: effectiveMcpScriptPath,
                serverArgs: effectiveMcpArgs
              },
              stateOptions
            );
          }
          const mcp = buildMcpSnapshot(folderPath);
          const quickStartup = buildQuickStartupSnapshot();
          broadcast("mcp-status-updated", mcp);
          sendJson(res, 200, {
            ...cliShimRes,
            ...mcpInstallRes ? { mcpInstall: mcpInstallRes } : {},
            quickStartup,
            mcp
          });
          return;
        }
        if (method === "POST" && pathname === "/api/live/quick-startup/uninstall") {
          const uninstallCliRes = uninstallCliShim(
            { removeBinary: false },
            { env, homeDir, ...stateOptions }
          );
          const quickStartup = buildQuickStartupSnapshot();
          sendJson(res, 200, {
            ...uninstallCliRes,
            quickStartup
          });
          return;
        }
        if (method === "POST" && pathname === "/api/live/mcp/uninstall") {
          const body = await readJsonBodyCapped(req, 16384);
          const ide = typeof body.ide === "string" ? body.ide : "";
          const scope = typeof body.scope === "string" ? body.scope : "all";
          const folderPath = typeof body.folderPath === "string" && body.folderPath.trim() || watchedPath || void 0;
          const uninstallRes = removeMcpConfig(
            {
              ide,
              scope,
              repoRoot: folderPath
            },
            stateOptions
          );
          const mcp = buildMcpSnapshot(folderPath);
          broadcast("mcp-status-updated", mcp);
          sendJson(res, 200, { ...uninstallRes, mcp });
          return;
        }
        if (method === "GET" && pathname === "/api/live/events") {
          ensureMcpClientsWatch();
          applySecurityHeaders(res);
          res.statusCode = 200;
          res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache, no-transform");
          res.setHeader("Connection", "keep-alive");
          res.flushHeaders?.();
          res.write(`event: connected
data: ${JSON.stringify({ watchedPath })}

`);
          try {
            res.write(`event: mcp-status-updated
data: ${JSON.stringify(buildMcpSnapshot())}

`);
          } catch {
          }
          sseClients.add(res);
          req.on("close", () => {
            sseClients.delete(res);
          });
          return;
        }
        if (method === "POST" && pathname === "/api/live/handoff-arm") {
          const body = await readJsonBodyCapped(req, 4096);
          const armed = normalizePendingHandoff(body?.handoff ?? body, uiOrigin);
          if (!armed) {
            sendJson(res, 400, { error: "Invalid launch handoff payload." });
            return;
          }
          pendingHandoff = armed;
          void sendLaunchHandoffBeacon(pendingHandoff, "starting", fetchImpl);
          sendJson(res, 200, { ok: true, armed: true });
          return;
        }
        if (method === "POST" && pathname === "/api/live/handoff-complete") {
          const body = await readJsonBodyCapped(req, 4096);
          if (!pendingHandoff || pendingHandoff.completed) {
            sendJson(res, 200, { ok: true, notified: false });
            return;
          }
          if (body?.inIde === true) {
            pendingHandoff.target = "ide";
          }
          pendingHandoff.completed = true;
          const delivered = await sendLaunchHandoffBeacon(pendingHandoff, "loaded", fetchImpl);
          sendJson(res, 200, { ok: true, notified: delivered, target: pendingHandoff.target });
          return;
        }
        if (method === "POST" && pathname === "/api/live/watch") {
          const body = await readJsonBodyCapped(req);
          const target = typeof body.folderPath === "string" ? body.folderPath.trim() : "";
          if (!target) {
            sendJson(res, 400, { error: "Please provide a folder path to watch." });
            return;
          }
          if (body.handoff) {
            const armed = normalizePendingHandoff(body.handoff, uiOrigin);
            if (armed) {
              pendingHandoff = armed;
              void sendLaunchHandoffBeacon(pendingHandoff, "starting", fetchImpl);
            }
          }
          const watchOnly = body.watchOnly === true;
          const snapshot = watchFolder(target, {
            markAutoOpen: body.autoOpen === true,
            watchOnly
          });
          if (watchOnly) {
            sendJson(res, 200, {
              folderPath: snapshot.folderPath,
              folderName: snapshot.folderName
            });
            return;
          }
          const payload = {
            folderPath: snapshot.folderPath,
            folderName: snapshot.folderName,
            files: snapshot.files,
            stats: snapshot.stats
          };
          if (body.autoOpen === true && snapshot.snapshotChanged) {
            broadcast("project-updated", payload);
          }
          sendJson(res, 200, payload);
          return;
        }
        if (method === "POST" && pathname === "/api/live/unwatch") {
          autoOpenPending = false;
          stopWatching();
          sendJson(res, 200, { ok: true });
          return;
        }
        if (method === "POST" && pathname === "/api/live/shutdown") {
          sendJson(res, 200, { ok: true });
          setTimeout(() => {
            void close();
          }, 40).unref?.();
          return;
        }
        if (method === "POST" && pathname === "/api/live/resolve-folder") {
          const body = await readJsonBodyCapped(req);
          const folderName = typeof body.folderName === "string" ? body.folderName.trim() : "";
          const folderLower = folderName.toLowerCase();
          const sampleFiles = Array.isArray(body.sampleFiles) ? body.sampleFiles.filter((f) => typeof f === "string") : [];
          const cleanedSamples = sampleFiles.map((raw) => raw.replace(/\s+\([^)]+\)$/, "").replace(/:\d+(?::\d+)?$/, "").trim()).filter((rel) => Boolean(rel) && !path12.isAbsolute(rel));
          let matchedPath = null;
          if (folderLower) {
            const home = os6.homedir();
            const cwd = process.cwd();
            const searchDirs = [
              path12.resolve(cwd, ".."),
              path12.join(home, ".gemini", "antigravity", "scratch"),
              home,
              path12.join(home, "Desktop"),
              path12.join(home, "Documents"),
              path12.join(home, "Documents", "GitHub"),
              path12.join(home, "Projects"),
              path12.join(home, "projects"),
              path12.join(home, "Code"),
              path12.join(home, "code"),
              path12.join(home, "dev"),
              path12.join(home, "src"),
              path12.join(home, "workspace"),
              path12.join(home, "repos")
            ];
            const candidates = [];
            const seen = /* @__PURE__ */ new Set();
            const addCandidate = /* @__PURE__ */ __name((candidatePath2) => {
              if (!candidatePath2) return;
              const resolved = path12.resolve(candidatePath2);
              const key = process.platform === "win32" ? resolved.toLowerCase() : resolved;
              if (seen.has(key)) return;
              seen.add(key);
              if (path12.basename(resolved).toLowerCase() !== folderLower) return;
              try {
                if (fs11.existsSync(resolved) && fs11.statSync(resolved).isDirectory()) {
                  candidates.push(resolved);
                }
              } catch {
              }
            }, "addCandidate");
            if (watchedPath) addCandidate(watchedPath);
            addCandidate(cwd);
            for (const baseDir of searchDirs) {
              addCandidate(path12.join(baseDir, folderName));
              try {
                if (!fs11.existsSync(baseDir)) continue;
                for (const entry of fs11.readdirSync(baseDir, { withFileTypes: true })) {
                  if (entry.isDirectory() && entry.name.toLowerCase() === folderLower) {
                    addCandidate(path12.join(baseDir, entry.name));
                  }
                }
              } catch {
              }
            }
            if (cleanedSamples.length > 0) {
              for (const candidate of candidates) {
                const matchesSample = cleanedSamples.some((rel) => {
                  const abs = path12.resolve(candidate, rel);
                  const relFromRoot = process.platform === "win32" ? path12.relative(candidate.toLowerCase(), abs.toLowerCase()) : path12.relative(candidate, abs);
                  const inside = !(relFromRoot === ".." || relFromRoot.startsWith(`..${path12.sep}`) || relFromRoot.startsWith("../") || path12.isAbsolute(relFromRoot));
                  return inside && fs11.existsSync(abs);
                });
                if (matchesSample) {
                  matchedPath = candidate;
                  break;
                }
              }
            } else if (candidates.length > 0) {
              matchedPath = candidates[0];
            }
          }
          sendJson(res, 200, { matchedPath });
          return;
        }
        if (method === "POST" && pathname === "/api/live/save-map") {
          const body = await readJsonBodyCapped(req, 4 * 1024 * 1024);
          const target = typeof body.folderPath === "string" ? body.folderPath.trim() : watchedPath || "";
          if (!target) {
            sendJson(res, 400, { error: "Missing folderPath." });
            return;
          }
          suppressUntil = Date.now() + 600;
          const savedPath = saveProjectMapMjs(target, body.payload ?? {});
          sendJson(res, 200, { ok: true, savedPath });
          return;
        }
        if (method === "POST" && pathname === "/api/live/install-ai-sync") {
          const body = await readJsonBodyCapped(req, 4 * 1024 * 1024);
          const target = typeof body.folderPath === "string" ? body.folderPath.trim() : watchedPath || "";
          if (!target) {
            sendJson(res, 400, { error: "Missing folderPath." });
            return;
          }
          suppressUntil = Date.now() + 600;
          const updatedFiles = installAiSyncFilesMjs(target, body.payload ?? {});
          sendJson(res, 200, { ok: true, updatedFiles });
          return;
        }
        if (method === "POST" && pathname === "/api/live/capture-screens") {
          const body = await readJsonBodyCapped(req, 512 * 1024);
          const target = typeof body.folderPath === "string" && body.folderPath.trim() || watchedPath || "";
          if (!target) {
            sendJson(res, 400, { error: "Connect a local project folder first." });
            return;
          }
          const currentAddr = server.address();
          const selfPort = typeof currentAddr === "object" && currentAddr ? currentAddr.port : 0;
          suppressUntil = Date.now() + 1500;
          const result = await captureProjectScreens({
            repoRoot: target,
            baseUrl: typeof body.baseUrl === "string" ? body.baseUrl : void 0,
            routes: Array.isArray(body.routes) ? body.routes : void 0,
            includeMobile: body.includeMobile === true,
            autoStartDevServer: body.autoStartDevServer === true,
            maxScreens: typeof body.maxScreens === "number" ? body.maxScreens : void 0,
            personaId: body.personaId === "guest" || body.personaId === "customer" || body.personaId === "admin" ? body.personaId : void 0,
            excludePorts: selfPort > 0 ? [selfPort] : []
          });
          if (watchedPath && path12.resolve(watchedPath) === path12.resolve(target)) {
            const updated = readProjectSnapshotMjs(watchedPath);
            broadcast("project-updated", {
              folderPath: updated.folderPath,
              folderName: updated.folderName,
              files: updated.files,
              stats: updated.stats,
              ...result?.manifest ? { renderManifest: result.manifest } : {},
              changedFile: "repocanvas-renders/manifest.json"
            });
          }
          sendJson(res, 200, result);
          return;
        }
        if (method === "POST" && pathname === "/api/live/auth-signin") {
          const body = await readJsonBodyCapped(req);
          const target = typeof body.folderPath === "string" && body.folderPath.trim() || watchedPath || "";
          if (!target) {
            sendJson(res, 400, { error: "Connect a local project folder first." });
            return;
          }
          const currentAddr = server.address();
          const selfPort = typeof currentAddr === "object" && currentAddr ? currentAddr.port : 0;
          const result = await launchAuthSignInSession({
            repoRoot: target,
            url: typeof body.url === "string" ? body.url : void 0,
            loginPath: typeof body.loginPath === "string" ? body.loginPath : void 0,
            excludePorts: selfPort > 0 ? [selfPort] : []
          });
          sendJson(res, 200, {
            ok: true,
            opened: result.opened,
            browserName: result.browserName,
            targetUrl: result.targetUrl,
            profileIsolated: true
          });
          return;
        }
        if ((method === "GET" || method === "HEAD") && pathname.startsWith("/api/live/renders/")) {
          const fileName = pathname.slice("/api/live/renders/".length);
          const queryFolder = parsedUrl.searchParams.get("folderPath")?.trim() || "";
          const targetRoot = queryFolder || watchedPath || "";
          const asset = readRepoRenderAsset(targetRoot, fileName);
          if (!asset) {
            sendJson(res, 404, { error: "Render asset not found." });
            return;
          }
          applySecurityHeaders(res);
          res.statusCode = 200;
          res.setHeader("Content-Type", asset.contentType);
          res.setHeader("Cache-Control", "no-cache");
          res.setHeader("Content-Length", asset.content.byteLength);
          res.end(method === "HEAD" ? void 0 : asset.content);
          return;
        }
        if ((method === "GET" || method === "HEAD") && pathname === "/api/live/frame-check") {
          const targetUrl = parsedUrl.searchParams.get("url")?.trim() || "";
          const check = await checkUrlFrameability(targetUrl);
          sendJson(res, 200, check);
          return;
        }
        if (method === "GET" && pathname === "/api/live/workspaces") {
          const normKey = /* @__PURE__ */ __name((p) => {
            const resolved = path12.resolve(p);
            return process.platform === "win32" || process.platform === "darwin" ? resolved.toLowerCase() : resolved;
          }, "normKey");
          const buildParentHint = /* @__PURE__ */ __name((fullPath) => {
            const parts = path12.resolve(fullPath).split(/[\\/]+/).filter(Boolean);
            if (parts.length >= 2) {
              return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
            }
            return parts[parts.length - 1] || fullPath;
          }, "buildParentHint");
          const dirExistsSafe = /* @__PURE__ */ __name((p) => {
            try {
              return fs11.existsSync(p) && fs11.statSync(p).isDirectory();
            } catch {
              return false;
            }
          }, "dirExistsSafe");
          const isSystemOrIdeDir = /* @__PURE__ */ __name((p) => {
            const resolved = path12.resolve(p);
            const homeResolved = path12.resolve(os6.homedir());
            if (resolved.toLowerCase() === homeResolved.toLowerCase()) return true;
            const norm = resolved.replace(/\\/g, "/").toLowerCase();
            return norm.includes("/appdata/local/programs/") || norm.includes("/program files") || norm.includes("/windows/system32") || norm === "/applications" || norm.startsWith("/applications/") || norm === "/usr" || norm.startsWith("/usr/") || norm === "/system" || norm.startsWith("/system/");
          }, "isSystemOrIdeDir");
          const byKey = /* @__PURE__ */ new Map();
          const activeKey = watchedPath ? normKey(watchedPath) : "";
          const upsertEntry = /* @__PURE__ */ __name((rawPath, patch = {}) => {
            if (typeof rawPath !== "string" || !rawPath.trim()) return;
            const resolved = path12.resolve(rawPath.trim());
            if (isSystemOrIdeDir(resolved) || !dirExistsSafe(resolved)) return;
            const k = normKey(resolved);
            const existing = byKey.get(k);
            const isActive = Boolean(activeKey && k === activeKey);
            if (!existing) {
              byKey.set(k, {
                path: resolved,
                name: path12.basename(resolved) || resolved,
                parentHint: buildParentHint(resolved),
                isActive,
                source: isActive ? "active" : patch.source || "recent",
                ...patch.devServerPort ? { devServerPort: patch.devServerPort } : {},
                ...patch.devServerUrl ? { devServerUrl: patch.devServerUrl } : {},
                ...patch.ideLabel ? { ideLabel: patch.ideLabel } : {},
                ...patch.ideAwaitingNotes ? { ideAwaitingNotes: true } : {}
              });
            } else {
              if (isActive) {
                existing.isActive = true;
                existing.source = "active";
              }
              if (patch.devServerPort && !existing.devServerPort) {
                existing.devServerPort = patch.devServerPort;
                existing.devServerUrl = patch.devServerUrl;
                if (existing.source === "recent") existing.source = "server";
              }
              if (patch.ideLabel && !existing.ideLabel) {
                existing.ideLabel = patch.ideLabel;
                if (existing.source === "recent") existing.source = "ide";
              }
              if (patch.ideAwaitingNotes) {
                existing.ideAwaitingNotes = true;
              }
            }
          }, "upsertEntry");
          if (watchedPath) {
            upsertEntry(watchedPath, { source: "active" });
          }
          try {
            const liveClients = readLiveMcpClients(stateOptions);
            for (const client of liveClients) {
              if (typeof client.workspacePath === "string" && client.workspacePath.trim()) {
                upsertEntry(client.workspacePath, {
                  source: "ide",
                  ideLabel: formatMcpClientLabel(client.clientKind, client.clientName),
                  ideAwaitingNotes: client.awaitingNotes === true
                });
              }
            }
          } catch {
          }
          try {
            const managed = listManagedProjectServers();
            for (const srv of managed) {
              upsertEntry(srv.repoRoot, {
                source: "server",
                devServerPort: srv.port,
                devServerUrl: srv.url
              });
            }
          } catch {
          }
          try {
            const prefs = readPreferences(stateOptions).preferences;
            if (typeof prefs.lastWorkspacePath === "string" && prefs.lastWorkspacePath.trim()) {
              upsertEntry(prefs.lastWorkspacePath, { source: "recent" });
            }
            if (Array.isArray(prefs.recentWorkspaces)) {
              for (const recentPath of prefs.recentWorkspaces) {
                upsertEntry(recentPath, { source: "recent" });
              }
            }
          } catch {
          }
          const rank = /* @__PURE__ */ __name((entry) => {
            if (entry.isActive) return 0;
            if (entry.ideLabel && entry.devServerPort) return 1;
            if (entry.ideLabel) return 2;
            if (entry.devServerPort) return 3;
            return 4;
          }, "rank");
          const workspaces = Array.from(byKey.values()).sort((a, b) => rank(a) - rank(b));
          sendJson(res, 200, { workspaces });
          return;
        }
        if (method === "GET" && pathname === "/api/live/detect-servers") {
          const currentAddr = server.address();
          const selfPort = typeof currentAddr === "object" && currentAddr ? currentAddr.port : 0;
          const servers = await detectRunningDevServers({
            excludePorts: selfPort > 0 ? [selfPort] : []
          });
          sendJson(res, 200, { servers });
          return;
        }
        if (method === "POST" && pathname === "/api/live/ensure-project-server") {
          const body = await readJsonBodyCapped(req, 8192);
          const targetPath = typeof body.folderPath === "string" && body.folderPath.trim() || watchedPath || "";
          if (!targetPath) {
            sendJson(res, 400, {
              ok: false,
              status: "error",
              reason: "No local project folder path is connected."
            });
            return;
          }
          const currentAddr = server.address();
          const selfPort = typeof currentAddr === "object" && currentAddr ? currentAddr.port : 0;
          let preferredPort2;
          try {
            const savedWs = readWorkspaceState(targetPath, stateOptions);
            if (typeof savedWs.state?.preferredDevPort === "number" && Number.isInteger(savedWs.state.preferredDevPort)) {
              preferredPort2 = savedWs.state.preferredDevPort;
            }
          } catch {
          }
          const result = await ensureProjectDevServer(targetPath, {
            excludePorts: selfPort > 0 ? [selfPort] : [],
            ...preferredPort2 ? { preferredPort: preferredPort2 } : {},
            installIfMissing: body.installIfMissing === true,
            forceRestart: body.forceRestart === true
          });
          if (result.ok && typeof result.port === "number" && result.port >= 1024) {
            try {
              saveWorkspaceState(targetPath, { preferredDevPort: result.port }, stateOptions);
            } catch {
            }
          }
          sendJson(res, 200, result);
          return;
        }
        if (method === "POST" && pathname === "/api/live/stop-project-server") {
          await stopAllManagedProjectServers();
          sendJson(res, 200, { ok: true });
          return;
        }
        if (method === "GET" && pathname === "/api/live/proxy-health") {
          const targetUrl = parsedUrl.searchParams.get("targetUrl")?.trim() || "";
          if (!targetUrl) {
            sendJson(res, 400, { error: "targetUrl query parameter is required." });
            return;
          }
          const health = await probeUpstreamHealth(targetUrl);
          sendJson(res, 200, health);
          return;
        }
        if (method === "POST" && pathname === "/api/live/proxy-session") {
          const body = await readJsonBodyCapped(req, 8192);
          const targetUrl = typeof body.targetUrl === "string" ? body.targetUrl.trim() : "";
          const backendPolicy = typeof body.backendPolicy === "string" ? body.backendPolicy : void 0;
          const personaScopeKey = typeof body.personaScopeKey === "string" && body.personaScopeKey.trim() || typeof body.scopeKey === "string" && body.scopeKey.trim() || void 0;
          const personaId = body.personaId === "guest" || body.personaId === "customer" || body.personaId === "admin" ? body.personaId : void 0;
          const parentOrigin = typeof req.headers.origin === "string" && req.headers.origin.trim() ? req.headers.origin.trim() : typeof req.headers.referer === "string" && req.headers.referer.trim() ? req.headers.referer.trim() : void 0;
          const session = await createOrReuseProxySession(targetUrl, {
            backendPolicy,
            personaId,
            personaScopeKey,
            stateOptions,
            parentOrigin
          });
          sendJson(res, 200, session);
          return;
        }
        if (method === "POST" && pathname === "/api/live/proxy-policy") {
          const body = await readJsonBodyCapped(req, 4096);
          const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
          const targetOrigin = typeof body.targetOrigin === "string" ? body.targetOrigin.trim() : "";
          const policy = typeof body.policy === "string" ? body.policy : "run-backend";
          const result = setProxySessionPolicy(sessionId || targetOrigin, policy);
          sendJson(res, 200, result);
          return;
        }
        if (method === "GET" && pathname === "/api/live/personas") {
          const sessionId = parsedUrl.searchParams.get("sessionId")?.trim() || "";
          const targetOrigin = parsedUrl.searchParams.get("targetOrigin")?.trim() || "";
          const personaScopeKey = parsedUrl.searchParams.get("personaScopeKey")?.trim() || parsedUrl.searchParams.get("scopeKey")?.trim() || void 0;
          sendJson(
            res,
            200,
            getProxySessionPersonaState(sessionId || targetOrigin, personaScopeKey, stateOptions)
          );
          return;
        }
        if (method === "POST" && pathname === "/api/live/personas/select") {
          const body = await readJsonBodyCapped(req, 4096);
          const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
          const targetOrigin = typeof body.targetOrigin === "string" ? body.targetOrigin.trim() : "";
          const personaId = typeof body.personaId === "string" ? body.personaId : "guest";
          const backendPolicy = typeof body.backendPolicy === "string" ? body.backendPolicy : void 0;
          const result = setProxySessionPersona(sessionId || targetOrigin, personaId, {
            backendPolicy
          });
          sendJson(res, 200, result);
          return;
        }
        if (method === "POST" && pathname === "/api/live/personas/promote-guest") {
          const body = await readJsonBodyCapped(req, 4096);
          const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
          const targetOrigin = typeof body.targetOrigin === "string" ? body.targetOrigin.trim() : "";
          const personaId = typeof body.personaId === "string" ? body.personaId : "customer";
          const result = promoteProxyGuestSession(sessionId || targetOrigin, personaId);
          if (!result.ok) {
            sendJson(res, 400, { error: result.error || "Could not promote guest session." });
            return;
          }
          sendJson(res, 200, result);
          return;
        }
        if (method === "POST" && pathname === "/api/live/personas/headers") {
          const body = await readJsonBodyCapped(req, 16384);
          const targetOrigin = typeof body.targetOrigin === "string" ? body.targetOrigin.trim() : "";
          const personaScopeKey = typeof body.personaScopeKey === "string" && body.personaScopeKey.trim() || typeof body.scopeKey === "string" && body.scopeKey.trim() || targetOrigin;
          const personaId = typeof body.personaId === "string" ? body.personaId : "";
          const headers = body.headers && typeof body.headers === "object" && !Array.isArray(body.headers) ? body.headers : {};
          const accountHint = typeof body.accountHint === "string" ? body.accountHint : void 0;
          if (!personaScopeKey) {
            sendJson(res, 400, { error: "targetOrigin or personaScopeKey is required." });
            return;
          }
          const saved = setPersonaCustomHeaders(
            personaScopeKey,
            personaId,
            headers,
            accountHint,
            stateOptions
          );
          sendJson(res, 200, { ok: true, personas: saved.statuses });
          return;
        }
        if (method === "POST" && pathname === "/api/live/personas/clear") {
          const body = await readJsonBodyCapped(req, 4096);
          const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
          const targetOrigin = typeof body.targetOrigin === "string" ? body.targetOrigin.trim() : "";
          const personaScopeKey = typeof body.personaScopeKey === "string" && body.personaScopeKey.trim() || typeof body.scopeKey === "string" && body.scopeKey.trim() || void 0;
          const personaId = typeof body.personaId === "string" ? body.personaId : "guest";
          const result = clearProxyPersonaState(
            sessionId || targetOrigin,
            personaId,
            personaScopeKey,
            stateOptions
          );
          sendJson(res, 200, result);
          return;
        }
        if (method === "POST" && pathname === "/api/live/personas/signin-browser") {
          const body = await readJsonBodyCapped(req, 8192);
          const targetRoot = typeof body.folderPath === "string" && body.folderPath.trim() || watchedPath || "";
          const targetOrigin = typeof body.targetOrigin === "string" ? body.targetOrigin.trim() : "";
          const personaScopeKey = typeof body.personaScopeKey === "string" && body.personaScopeKey.trim() || typeof body.scopeKey === "string" && body.scopeKey.trim() || targetRoot || void 0;
          const personaId = body.personaId === "admin" ? "admin" : "customer";
          const loginPath = typeof body.loginPath === "string" && body.loginPath.trim() ? body.loginPath.trim() : "/login";
          const currentAddr = server.address();
          const selfPort = typeof currentAddr === "object" && currentAddr ? currentAddr.port : 0;
          const launched = await launchPersonaSignInAndSync({
            repoRoot: targetRoot || void 0,
            targetOrigin: targetOrigin || void 0,
            personaScopeKey,
            stateOptions,
            personaId,
            loginPath,
            excludePorts: selfPort > 0 ? [selfPort] : [],
            onSynced: /* @__PURE__ */ __name(({ targetOrigin: syncedOrigin, personaScopeKey: syncedScope, personaId: syncedRole, personas }) => {
              broadcast("persona-updated", {
                targetOrigin: syncedOrigin,
                ...syncedScope ? { personaScopeKey: syncedScope } : {},
                personaId: syncedRole,
                personas
              });
            }, "onSynced")
          });
          sendJson(res, 200, {
            ok: true,
            opened: launched.opened,
            browserName: launched.browserName,
            personaId: launched.personaId,
            targetOrigin: launched.targetOrigin,
            targetUrl: launched.targetUrl,
            profileIsolated: true
          });
          return;
        }
        if (pathname === "/api/live/workspace-state") {
          const queryScope = parsedUrl.searchParams.get("scopeKey")?.trim() || parsedUrl.searchParams.get("folderPath")?.trim() || watchedPath || "";
          if (method === "GET") {
            if (!queryScope) {
              sendJson(res, 200, { version: 1, scopeKey: null, updatedAt: null, state: {} });
              return;
            }
            sendJson(res, 200, readWorkspaceState(queryScope, stateOptions));
            return;
          }
          if (method === "POST") {
            const body = await readJsonBodyCapped(req, 16384);
            const targetScope = typeof body.scopeKey === "string" && body.scopeKey.trim() || typeof body.folderPath === "string" && body.folderPath.trim() || queryScope;
            if (!targetScope) {
              sendJson(res, 400, { error: "Missing scopeKey or watched workspace path." });
              return;
            }
            const patch = body.patch && typeof body.patch === "object" && !Array.isArray(body.patch) ? body.patch : body;
            sendJson(res, 200, saveWorkspaceState(targetScope, patch, stateOptions));
            return;
          }
        }
        if (pathname === "/api/live/preferences") {
          if (method === "GET") {
            sendJson(res, 200, readPreferences(stateOptions));
            return;
          }
          if (method === "POST") {
            const body = await readJsonBodyCapped(req, 16384);
            const patch = body.patch && typeof body.patch === "object" && !Array.isArray(body.patch) ? body.patch : body;
            sendJson(res, 200, savePreferences(patch, stateOptions));
            return;
          }
        }
        if (pathname === "/api/live/annotations/sync" && method === "POST") {
          const body = await readJsonBodyCapped(req, 2 * 1024 * 1024);
          const targetScope = typeof body.scopeKey === "string" && body.scopeKey.trim() || typeof body.folderPath === "string" && body.folderPath.trim() || parsedUrl.searchParams.get("scopeKey")?.trim() || watchedPath || "";
          if (!targetScope) {
            sendJson(res, 400, { error: "Missing scopeKey or watched workspace path." });
            return;
          }
          ensureAnnotationWatch(targetScope);
          annSuppressUntil = Date.now() + 400;
          const synced = syncAnnotations(
            targetScope,
            {
              upsert: Array.isArray(body.upsert) ? body.upsert : [],
              deleteIds: Array.isArray(body.deleteIds) ? body.deleteIds : []
            },
            stateOptions
          );
          const payload = {
            version: 1,
            scopeKey: targetScope,
            updatedAt: synced.updatedAt,
            annotations: synced.annotations
          };
          broadcast("annotations-updated", payload);
          sendJson(res, 200, synced);
          return;
        }
        if (pathname === "/api/live/annotations") {
          const scopeKey = parsedUrl.searchParams.get("scopeKey")?.trim() || parsedUrl.searchParams.get("folderPath")?.trim() || watchedPath || "";
          if (method === "GET") {
            if (!scopeKey) {
              sendJson(res, 200, { version: 1, scopeKey: null, updatedAt: null, annotations: [] });
              return;
            }
            ensureAnnotationWatch(scopeKey);
            sendJson(res, 200, readAnnotations(scopeKey, stateOptions));
            return;
          }
          if (method === "POST") {
            const body = await readJsonBodyCapped(req, 2 * 1024 * 1024);
            const targetScope = typeof body.scopeKey === "string" && body.scopeKey.trim() || typeof body.folderPath === "string" && body.folderPath.trim() || scopeKey;
            if (!targetScope) {
              sendJson(res, 400, { error: "Missing scopeKey or watched workspace path." });
              return;
            }
            ensureAnnotationWatch(targetScope);
            annSuppressUntil = Date.now() + 400;
            const result = upsertAnnotation(targetScope, body.annotation, stateOptions);
            const payload = { version: 1, scopeKey: targetScope, updatedAt: result.annotation.updatedAt, annotations: result.annotations };
            broadcast("annotations-updated", payload);
            sendJson(res, 200, result);
            return;
          }
        }
        if (pathname.startsWith("/api/live/annotations/")) {
          const rawTail = pathname.slice("/api/live/annotations/".length);
          const queryScope = parsedUrl.searchParams.get("scopeKey")?.trim() || parsedUrl.searchParams.get("folderPath")?.trim() || watchedPath || "";
          if (method === "POST" && rawTail.endsWith("/reply")) {
            const id2 = decodeURIComponent(rawTail.slice(0, -"/reply".length));
            const body = await readJsonBodyCapped(req, 512 * 1024);
            const targetScope = typeof body.scopeKey === "string" && body.scopeKey.trim() || typeof body.folderPath === "string" && body.folderPath.trim() || queryScope;
            if (!targetScope) {
              sendJson(res, 400, { error: "Missing scopeKey or watched workspace path." });
              return;
            }
            const text = typeof body.text === "string" ? body.text.trim() : "";
            if (!text) {
              sendJson(res, 400, { error: "Reply text is required." });
              return;
            }
            ensureAnnotationWatch(targetScope);
            annSuppressUntil = Date.now() + 400;
            const replied = appendAnnotationReply(
              targetScope,
              id2,
              {
                author: body.author === "llm" ? "llm" : "user",
                ...typeof body.authorLabel === "string" ? { authorLabel: body.authorLabel } : {},
                text,
                ...typeof body.needsReply === "boolean" ? { needsReply: body.needsReply } : {}
              },
              stateOptions
            );
            if (!replied) {
              sendJson(res, 404, { error: "Annotation not found." });
              return;
            }
            broadcast("annotations-updated", {
              version: 1,
              scopeKey: targetScope,
              updatedAt: replied.annotation.updatedAt,
              annotations: replied.annotations
            });
            if (body.sendToAi === true) {
              ensureMcpClientsWatch();
              ensureMcpDispatchWatch(targetScope);
              const statusSnapshot = buildMcpSnapshot(targetScope);
              if (!statusSnapshot.isConnected) {
                sendJson(res, 200, {
                  ok: true,
                  ...replied,
                  delivery: {
                    ok: false,
                    error: "MCP server is not actively connected in your IDE."
                  }
                });
                return;
              }
              const explicitPrompt = typeof body.promptText === "string" ? body.promptText.trim() : "";
              const threadLines = (replied.annotation.thread ?? []).map(
                (m) => `  - ${m.author === "llm" ? `AI (${m.authorLabel || "Assistant"})` : "User"}: ${m.text}`
              );
              const fallbackPrompt = [
                `Follow-up user reply on ${replied.annotation.routePath}:`,
                `- Original note: ${replied.annotation.comment}`,
                ...threadLines.length > 0 ? [`- Thread:`, ...threadLines] : [],
                `- Latest user reply: ${text}`
              ].join("\n");
              const noteSummary = sanitizePlainEnglishPreview(
                `${text} (re: ${replied.annotation.comment})`,
                160
              );
              mcpDispatchSuppressUntil = Date.now() + 250;
              const created = createDispatch(
                targetScope,
                {
                  mode: "reply",
                  annotationIds: [id2],
                  routePath: replied.annotation.routePath,
                  ...noteSummary ? { noteSummary } : {},
                  promptText: explicitPrompt || fallbackPrompt
                },
                stateOptions
              );
              const targetRoot = watchedPath || (!/^https?:\/\//i.test(targetScope) ? targetScope : void 0);
              const delivery = await deliverDispatchToIde({
                dispatch: created.dispatch,
                statusSnapshot,
                repoRoot: targetRoot,
                preferredDeliveryMode: typeof body.preferredDeliveryMode === "string" ? body.preferredDeliveryMode : void 0,
                env,
                fetchImpl
              });
              if (!delivery.ok) {
                sendJson(res, 200, { ok: true, ...replied, delivery });
                return;
              }
              mcpDispatchSuppressUntil = Date.now() + 250;
              const updatedDispatch = updateDispatch(
                targetScope,
                created.dispatch.id,
                {
                  ...delivery.deliveryMethod ? { deliveryMethod: delivery.deliveryMethod } : {},
                  ...delivery.targetClient ? { targetClient: delivery.targetClient } : {},
                  ...delivery.conversationId ? { conversationId: delivery.conversationId } : {}
                },
                stateOptions
              );
              const finalDispatch = updatedDispatch?.dispatch ?? created.dispatch;
              const dispatches = updatedDispatch?.dispatches ?? created.dispatches;
              broadcast("mcp-dispatch-updated", { scopeKey: targetScope, dispatches });
              broadcast("mcp-status-updated", buildMcpSnapshot(targetScope));
              sendJson(res, 200, {
                ok: true,
                ...replied,
                dispatch: finalDispatch,
                delivery,
                dispatches
              });
              return;
            }
            sendJson(res, 200, { ok: true, ...replied });
            return;
          }
          const id = decodeURIComponent(rawTail);
          if (method === "PATCH") {
            const body = await readJsonBodyCapped(req, 512 * 1024);
            const targetScope = typeof body.scopeKey === "string" && body.scopeKey.trim() || typeof body.folderPath === "string" && body.folderPath.trim() || queryScope;
            if (!targetScope) {
              sendJson(res, 400, { error: "Missing scopeKey or watched workspace path." });
              return;
            }
            ensureAnnotationWatch(targetScope);
            annSuppressUntil = Date.now() + 400;
            const updated = updateAnnotation(targetScope, id, body, stateOptions);
            if (!updated) {
              sendJson(res, 404, { error: "Annotation not found." });
              return;
            }
            if (body.status === "resolved") {
              const remainingOpenIds = updated.annotations.filter((a) => a && a.status === "open").map((a) => a.id);
              const resolvedIds = markDispatchesResolvedForAnnotation(
                targetScope,
                id,
                remainingOpenIds,
                stateOptions
              );
              if (resolvedIds.length > 0) {
                broadcast("mcp-dispatch-updated", {
                  scopeKey: targetScope,
                  dispatches: buildMcpSnapshot(targetScope).dispatches
                });
              }
            }
            const payload = { version: 1, scopeKey: targetScope, updatedAt: updated.annotation.updatedAt, annotations: updated.annotations };
            broadcast("annotations-updated", payload);
            sendJson(res, 200, updated);
            return;
          }
          if (method === "DELETE") {
            if (!queryScope) {
              sendJson(res, 400, { error: "Missing scopeKey or watched workspace path." });
              return;
            }
            ensureAnnotationWatch(queryScope);
            annSuppressUntil = Date.now() + 400;
            const deleted = deleteAnnotation(queryScope, id, stateOptions);
            const payload = { version: 1, scopeKey: queryScope, updatedAt: (/* @__PURE__ */ new Date()).toISOString(), annotations: deleted.annotations };
            broadcast("annotations-updated", payload);
            sendJson(res, 200, deleted);
            return;
          }
        }
        sendJson(res, 404, { error: "Unknown local live bridge route." });
      } catch (err) {
        sendJson(res, 400, { error: err instanceof Error ? err.message : "Local bridge error" });
      }
      return;
    }
    if (method !== "GET" && method !== "HEAD") {
      sendText(res, 405, "Method Not Allowed");
      return;
    }
    if (pathname === "/launcher" || pathname === "/launcher/") {
      const nonce = crypto8.randomBytes(16).toString("base64");
      const html = LAUNCHER_APP_HTML.replace("<script>", `<script nonce="${nonce}">`);
      const buf = Buffer.from(html, "utf8");
      res.statusCode = 200;
      res.setHeader(
        "Content-Security-Policy",
        `default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; font-src 'self' data: blob:;`
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Length", buf.byteLength);
      res.end(method === "HEAD" ? void 0 : buf);
      return;
    }
    if (!hasLocalDist && uiOrigin) {
      try {
        const targetPath = req.url ?? "/";
        const isCacheableAsset = method === "GET" && pathname.startsWith("/assets/");
        if (isCacheableAsset && upstreamAssetCache.has(targetPath)) {
          const cached = upstreamAssetCache.get(targetPath);
          applySecurityHeaders(res, { corp: "cross-origin" });
          res.statusCode = cached.status;
          res.setHeader("Content-Type", cached.contentType);
          if (cached.cacheControl) res.setHeader("Cache-Control", cached.cacheControl);
          res.setHeader("Content-Length", cached.buf.byteLength);
          res.end(cached.buf);
          return;
        }
        const upstreamRes = await fetchImpl(`${uiOrigin}${targetPath}`, {
          method,
          redirect: "follow",
          signal: AbortSignal.timeout(15e3)
        });
        const rawType = String(upstreamRes.headers.get("content-type") || "application/octet-stream");
        if (rawType.includes("text/html") || pathname === "/" || pathname === "/index.html") {
          const template = await upstreamRes.text();
          const nonce = crypto8.randomBytes(16).toString("base64");
          const html = template.replaceAll(CSP_NONCE_PLACEHOLDER, nonce).replace(/\bnonce=(?:"[^"]*"|'[^']*')/gi, `nonce="${nonce}"`);
          const body = Buffer.from(html, "utf8");
          applySecurityHeaders(res, { nonce, corp: "cross-origin" });
          res.statusCode = upstreamRes.status;
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache");
          res.setHeader("Content-Length", body.byteLength);
          res.end(method === "HEAD" ? void 0 : body);
          return;
        }
        const buf = Buffer.from(await upstreamRes.arrayBuffer());
        const cacheCtrl = upstreamRes.headers.get("cache-control");
        if (isCacheableAsset && upstreamRes.ok) {
          upstreamAssetCache.set(targetPath, {
            status: upstreamRes.status,
            contentType: rawType,
            cacheControl: cacheCtrl,
            buf
          });
        }
        applySecurityHeaders(res, { corp: "cross-origin" });
        res.statusCode = upstreamRes.status;
        res.setHeader("Content-Type", rawType);
        if (cacheCtrl) res.setHeader("Cache-Control", cacheCtrl);
        res.setHeader("Content-Length", buf.byteLength);
        res.end(method === "HEAD" ? void 0 : buf);
        return;
      } catch (err) {
        sendText(
          res,
          502,
          err instanceof Error ? err.message : "Upstream UI temporarily unavailable."
        );
        return;
      }
    }
    if (pathname === "/" || pathname === "/index.html") {
      sendIndexHtml(res, distDir);
      return;
    }
    const relPath = pathname.replace(/^\/+/, "");
    const candidatePath = path12.resolve(distDir, relPath);
    if (candidatePath !== distDir && !candidatePath.startsWith(`${distDir}${path12.sep}`)) {
      sendText(res, 403, "Forbidden");
      return;
    }
    try {
      const stat = fs11.statSync(candidatePath);
      if (stat.isFile()) {
        const ext = path12.extname(candidatePath).toLowerCase();
        const content = fs11.readFileSync(candidatePath);
        applySecurityHeaders(res, { corp: "cross-origin" });
        res.statusCode = 200;
        res.setHeader("Content-Type", MIME_TYPES[ext] ?? "application/octet-stream");
        res.setHeader(
          "Cache-Control",
          pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache"
        );
        res.setHeader("Content-Length", content.byteLength);
        res.end(method === "HEAD" ? void 0 : content);
        return;
      }
      if (stat.isDirectory() && (pathname === "/docs" || pathname.startsWith("/docs/"))) {
        const dirIndexPath = path12.join(candidatePath, "index.html");
        if (fs11.existsSync(dirIndexPath)) {
          sendIndexHtml(res, distDir, dirIndexPath);
          return;
        }
      }
    } catch {
    }
    sendText(res, 404, "Not found");
  }, "handleRequest");
  server = http3.createServer(handleRequest);
  let actualPort;
  try {
    actualPort = await listenOnPort(server, preferredPort, host);
  } catch (err) {
    if (preferredPort !== 0 && err && err.code === "EADDRINUSE") {
      actualPort = await listenOnPort(server, 0, host);
    } else {
      clearInterval(heartbeat);
      stopWatching();
      stopMcpClientsWatch();
      throw err;
    }
  }
  let ipv6Server = null;
  if (host === "127.0.0.1" && actualPort > 0) {
    const v6Candidate = http3.createServer(handleRequest);
    try {
      await listenOnPort(v6Candidate, actualPort, "::1");
      ipv6Server = v6Candidate;
    } catch {
      try {
        v6Candidate.close();
      } catch {
      }
    }
  }
  const baseUrl = `http://${host}:${actualPort}`;
  const close = /* @__PURE__ */ __name(async () => {
    clearInterval(heartbeat);
    stopWatching();
    stopMcpClientsWatch();
    await closeAllProxySessions();
    await stopAllManagedProjectServers();
    for (const client of sseClients) {
      client.end();
    }
    sseClients.clear();
    if (ipv6Server) {
      ipv6Server.closeAllConnections?.();
      await new Promise((resolve) => ipv6Server.close(() => resolve()));
      ipv6Server = null;
    }
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(() => resolve()));
  }, "close");
  return {
    url: `${baseUrl}/?live=1`,
    baseUrl,
    port: actualPort,
    reusedExisting: false,
    watchedPath,
    folderName: initialSnapshot?.folderName ?? (watchedPath ? path12.basename(watchedPath) : null),
    fileCount: initialSnapshot?.files.length ?? 0,
    server,
    watchFolder,
    getState: /* @__PURE__ */ __name(() => ({ watchedPath, autoOpenPending }), "getState"),
    close
  };
}
__name(startStandaloneVisualServer, "startStandaloneVisualServer");

// server/mcpServer.mjs
var SERVER_INFO = {
  name: "repocanvas",
  version: "0.2.0"
};
var INBOX_RESOURCE_URI = "repocanvas://inbox";
var LAUNCHER_APP_RESOURCE_URI = "ui://repocanvas/launcher.html";
var DOCS_RESOURCE_URI = "repocanvas://docs";
var MCP_APP_MIME_TYPE = "text/html;profile=mcp-app";
var RESOURCES = [
  {
    uri: INBOX_RESOURCE_URI,
    name: "RepoCanvas AI Dispatch Inbox",
    description: "Live visual review notes and point-aware dispatches triggered from RepoCanvas Send to my AI.",
    mimeType: "application/json"
  },
  {
    uri: LAUNCHER_APP_RESOURCE_URI,
    name: "RepoCanvas Launcher UI",
    description: "Interactive in-IDE launcher to check MCP status, select a project, and launch or stop RepoCanvas.",
    mimeType: MCP_APP_MIME_TYPE,
    _meta: { ui: { prefersBorder: false } }
  },
  {
    uri: DOCS_RESOURCE_URI,
    name: "RepoCanvas User & Setup Docs",
    description: "Plain-English user guides, benefits, and per-IDE MCP setup instructions (11 IDEs & AI tools).",
    mimeType: "text/markdown"
  }
];
var PROMPTS = [
  {
    name: "open_launcher",
    description: "Open the RepoCanvas launcher panel (or terminal fallback status) to pick a workspace and launch RepoCanvas.",
    arguments: [
      {
        name: "folderPath",
        description: "Optional local project folder path.",
        required: false
      }
    ]
  },
  {
    name: "fix_latest_dispatch",
    description: "Fetch the newest queued RepoCanvas AI dispatch and resolve its point-aware annotations.",
    arguments: [
      {
        name: "dispatchId",
        description: "Optional RepoCanvas dispatch id (e.g. dsp_a1b2c3).",
        required: false
      }
    ]
  },
  {
    name: "fix_all_open_notes",
    description: "Pull all open point-aware RepoCanvas annotations for the current workspace and resolve each after fixing.",
    arguments: [
      {
        name: "routePath",
        description: "Optional route path filter (e.g. /pricing).",
        required: false
      }
    ]
  },
  {
    name: "start_live_review_loop",
    description: "Start a live push listener with repocanvas_await_notes so Send to my AI pushes notes directly into this chat turn.",
    arguments: [
      {
        name: "folderPath",
        description: "Optional project root folder path.",
        required: false
      }
    ]
  }
];
var TOOLS = [
  {
    name: "open_repocanvas",
    description: "Open a local workspace folder in RepoCanvas directly inside the user OS default visual desktop browser (with 0 onboarding clicks and live SSE file sync). After calling this tool, do NOT curl or open the returned URL in a headless/internal browser \u2014 let the user view it in their desktop browser and share the clickable URL in chat if a GUI opener was unavailable.",
    inputSchema: {
      type: "object",
      properties: {
        folderPath: {
          type: "string",
          description: "Absolute path to the local workspace directory for THIS chat's active project. ALWAYS pass this explicitly when working in an IDE that may have multiple projects or chats open, so RepoCanvas opens the right project instead of falling back to another workspace or the IDE directory."
        },
        openBrowser: {
          type: "boolean",
          description: "Whether to spawn the user OS default visual browser automatically (default: true).",
          default: true
        }
      },
      additionalProperties: false
    }
  },
  {
    name: "repocanvas_status",
    description: "Return the active RepoCanvas local bridge URL and watched workspace folder started by this MCP server.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: "repocanvas_sync_intent",
    description: "Write or safely merge semantic WHY intent (productStory, valueFlows, blockIntent, openNotes) into vibemap.json v2 in the target workspace folder so RepoCanvas displays human rationale alongside deterministic AST wiring.",
    inputSchema: {
      type: "object",
      properties: {
        folderPath: {
          type: "string",
          description: "Workspace folder containing vibemap.json. Defaults to the currently watched RepoCanvas folder or current working directory."
        },
        productStory: {
          type: "object",
          description: "High-level product story (headline, elevatorPitch, primaryPersona, architectureRationale).",
          properties: {
            headline: { type: "string" },
            elevatorPitch: { type: "string" },
            primaryPersona: { type: "string" },
            architectureRationale: { type: "array", items: { type: "string" } }
          }
        },
        valueFlows: {
          type: "array",
          description: "Named end-to-end user value flows merged by id.",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              title: { type: "string" },
              summary: { type: "string" },
              triggerLabel: { type: "string" },
              orderedBlockIds: { type: "array", items: { type: "string" } },
              orderedFiles: { type: "array", items: { type: "string" } },
              stepVerbs: { type: "array", items: { type: "string" } }
            },
            required: ["id", "title", "summary"]
          }
        },
        blockIntent: {
          type: "object",
          description: "Map of blockId or filePath to { whyItExists, userJob, guardRules, serviceDetail }.",
          additionalProperties: { type: "object" }
        },
        openNotes: {
          type: "array",
          description: "Drafting notes / mid-task AI handoffs merged by id.",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              blockId: { type: "string" },
              filePath: { type: "string" },
              text: { type: "string" },
              author: { type: "string" },
              updatedAt: { type: "string" },
              resolved: { type: "boolean" }
            },
            required: ["id", "text"]
          }
        },
        replaceOpenNotes: {
          type: "boolean",
          description: "When true, replaces openNotes array instead of merging by id."
        }
      },
      additionalProperties: false
    }
  },
  {
    name: "repocanvas_capture_screens",
    description: "Capture real 1280x800 .webp page screenshots and interactive DOM hotspot bounding boxes into <folderPath>/repocanvas-renders/ using installed system Chrome, Edge, or Brave via headless CDP.",
    inputSchema: {
      type: "object",
      properties: {
        folderPath: {
          type: "string",
          description: "Local repository root path. Defaults to the currently watched RepoCanvas folder or current working directory."
        },
        baseUrl: {
          type: "string",
          description: "Optional running app URL (e.g. http://localhost:3000 or https://app.example.com). Auto-discovered when omitted."
        },
        routes: {
          type: "array",
          description: 'Optional route paths to capture (e.g. ["/", "/pricing", "/dashboard"]).',
          items: { type: "string" }
        },
        includeMobile: {
          type: "boolean",
          description: "Also capture 390x844 mobile viewport screenshots."
        },
        launchAuthSignIn: {
          type: "boolean",
          description: "When true, launches a visible OS-isolated browser profile outside <repoRoot> so the user can sign in once before re-capturing protected routes."
        }
      },
      additionalProperties: false
    }
  },
  {
    name: "repocanvas_get_annotations",
    description: "Fetch open or resolved point-aware visual/voice annotations created in RepoCanvas for this workspace (including arrow points, rectangle areas, freehand regions, multi-area additionalTargets, exact DOM selector, page coordinates, nearby elements, resolved source file/line, conversation thread, and connected lateral data flows). After applying a fix for each annotation, call repocanvas_resolve_annotation({ id, resolutionNote }), or call repocanvas_reply_annotation({ id, message }) to ask a clarifying question back on the note.",
    inputSchema: {
      type: "object",
      properties: {
        folderPath: {
          type: "string",
          description: "Absolute path to this chat's workspace folder or target site origin. Pass explicitly whenever multiple projects may be open in the IDE."
        },
        routePath: {
          type: "string",
          description: 'Optional route path filter (e.g. "/pricing").'
        },
        status: {
          type: "string",
          enum: ["open", "resolved", "all"],
          description: 'Filter annotations by status (default: "open").'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: "repocanvas_reply_annotation",
    description: 'Post a clarifying question or progress update back onto an existing RepoCanvas annotation thread, or sync back an answer the user gave directly in the IDE chat. When needsReply is true (default), RepoCanvas highlights the note and opens its reply box live in the user browser, and this tool stays listening for their inline RepoCanvas reply (unless waitForReply is false) so their follow-up answer lands directly back in THIS open chat instead of spawning a brand-new chat. IMPORTANT: If the user answers your question directly in the IDE chat instead of inside RepoCanvas, immediately call repocanvas_reply_annotation({ id, author: "user", message: "<concise summary of their answer>", needsReply: false }) (or pass needsReply: false) so RepoCanvas knows it was answered and closes the note comments/reply box live.',
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "The annotation id returned by repocanvas_get_annotations or repocanvas_get_dispatch."
        },
        message: {
          type: "string",
          description: "Plain-English question, option choice, progress update, or concise summary of the user answer given in the IDE chat. Optional only when needsReply is false to clear the pending reply box without posting a message."
        },
        author: {
          type: "string",
          enum: ["llm", "user"],
          description: 'Who authored this message (default: "llm"). Pass "user" when recording an answer the user typed in the IDE chat instead of RepoCanvas (automatically sets needsReply to false).'
        },
        folderPath: {
          type: "string",
          description: "Absolute path to this chat's workspace folder or target site origin. Pass explicitly whenever multiple projects may be open in the IDE."
        },
        needsReply: {
          type: "boolean",
          description: "Whether the user still needs to answer this message (default: true for llm, always false for user). Set false when the user already answered in the IDE so RepoCanvas closes the note reply box.",
          default: true
        },
        waitForReply: {
          type: "boolean",
          description: 'When asking a question (author: "llm", needsReply: true), keep this chat parked as an annotation-scoped live listener so the user inline reply in RepoCanvas returns directly into THIS chat instead of opening a brand-new chat (default: true for non-channel IDEs). Pass false to post and return immediately.',
          default: true
        },
        waitTimeoutSec: {
          type: "number",
          description: "Maximum seconds to wait for the inline RepoCanvas reply when waitForReply is true (1 to 300, default: 120)."
        },
        authorLabel: {
          type: "string",
          description: "Optional display label (e.g. Antigravity, Claude Code, Cursor, or IDE chat)."
        }
      },
      required: ["id"],
      additionalProperties: false
    }
  },
  {
    name: "repocanvas_resolve_annotation",
    description: "Mark a RepoCanvas point-aware annotation as resolved after applying code fixes so the pin transitions to Resolved live in the browser UI.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "The annotation id returned by repocanvas_get_annotations."
        },
        folderPath: {
          type: "string",
          description: "Absolute path to this chat's workspace folder or target site origin. Pass explicitly whenever multiple projects may be open in the IDE."
        },
        resolutionNote: {
          type: "string",
          description: "Concise summary of the fix applied."
        },
        resolvedBy: {
          type: "string",
          description: "Optional identifier of the agent or developer resolving the annotation."
        }
      },
      required: ["id"],
      additionalProperties: false
    }
  },
  {
    name: "repocanvas_get_dispatch",
    description: 'Fetch the full point-aware context and annotations for a RepoCanvas "Send to my AI" dispatch (marking it picked up live in RepoCanvas). Defaults to the newest queued dispatch when dispatchId is omitted.',
    inputSchema: {
      type: "object",
      properties: {
        dispatchId: {
          type: "string",
          description: "Optional dispatch ID (e.g. dsp_a1b2c3)."
        },
        folderPath: {
          type: "string",
          description: "Absolute path to this chat's workspace folder or target site origin. Pass explicitly whenever multiple projects may be open in the IDE."
        }
      },
      additionalProperties: false
    }
  },
  {
    name: "repocanvas_await_notes",
    description: 'Park a lightweight listener waiting for the user to click "Send to my AI" or reply on a note in RepoCanvas. Returns immediately if a queued dispatch exists or wakes instantly when new notes are sent. Pass annotationId to listen specifically for a follow-up reply on one annotation without intercepting unrelated notes.',
    inputSchema: {
      type: "object",
      properties: {
        folderPath: {
          type: "string",
          description: "Absolute path to this chat's workspace folder or target site origin. Pass explicitly whenever multiple projects may be open in the IDE."
        },
        annotationId: {
          type: "string",
          description: "Optional annotation ID to listen specifically for a follow-up reply on that note so unrelated notes can still open their own chats."
        },
        timeoutSec: {
          type: "number",
          description: "Wait timeout in seconds (1 to 300, default: 120)."
        }
      },
      additionalProperties: false
    }
  },
  {
    name: "repocanvas_ack_dispatch",
    description: "Acknowledge or manually resolve a RepoCanvas dispatch record (picked_up or resolved).",
    inputSchema: {
      type: "object",
      properties: {
        dispatchId: {
          type: "string",
          description: "Dispatch ID returned by repocanvas_get_dispatch or repocanvas_await_notes."
        },
        status: {
          type: "string",
          enum: ["picked_up", "resolved"],
          description: "Updated dispatch status."
        },
        folderPath: {
          type: "string",
          description: "Absolute path to this chat's workspace folder or target site origin. Pass explicitly whenever multiple projects may be open in the IDE."
        },
        note: {
          type: "string",
          description: "Optional summary note."
        }
      },
      required: ["dispatchId", "status"],
      additionalProperties: false
    }
  },
  {
    name: "repocanvas_launcher",
    title: "RepoCanvas",
    description: "Open the in-IDE RepoCanvas project selector and launcher panel showing MCP connection status, workspace projects, and launch/stop controls.",
    inputSchema: {
      type: "object",
      properties: {
        folderPath: {
          type: "string",
          description: "Optional pre-selected local project folder path."
        }
      },
      additionalProperties: false
    },
    annotations: {
      title: "RepoCanvas Launcher",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    _meta: {
      ui: { resourceUri: LAUNCHER_APP_RESOURCE_URI },
      "ui/resourceUri": LAUNCHER_APP_RESOURCE_URI,
      "openai/outputTemplate": LAUNCHER_APP_RESOURCE_URI,
      "com.google.antigravity/ui": {
        entrypoints: [
          { type: "aux_pane", title: "RepoCanvas" },
          { type: "global", title: "RepoCanvas" }
        ]
      }
    }
  },
  {
    name: "repocanvas_stop",
    title: "Stop RepoCanvas",
    description: "Stop the active RepoCanvas local bridge server cleanly without disconnecting MCP.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: "repocanvas_app_list_projects",
    description: "App-only: list available projects, IDE roots, and active RepoCanvas bridge status.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false
    },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "repocanvas_app_launch_project",
    description: "App-only: launch RepoCanvas for a local project folder.",
    inputSchema: {
      type: "object",
      properties: {
        folderPath: { type: "string" },
        openBrowser: { type: "boolean", default: true }
      },
      additionalProperties: false
    },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "repocanvas_app_browse_folder",
    description: "App-only: open the native OS folder picker to select a local project directory.",
    inputSchema: {
      type: "object",
      properties: {
        initialDir: { type: "string" }
      },
      additionalProperties: false
    },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "repocanvas_app_stop_session",
    description: "App-only: stop the active RepoCanvas local bridge without disconnecting MCP.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false
    },
    _meta: { ui: { visibility: ["app"] } }
  }
];
function syncVibeMapIntentFile(folderPath, patch = {}) {
  const resolvedFolder = path13.resolve(folderPath);
  if (!fs12.existsSync(resolvedFolder) || !fs12.statSync(resolvedFolder).isDirectory()) {
    throw new Error(`Project folder does not exist: ${resolvedFolder}`);
  }
  const targetFile = path13.join(resolvedFolder, "vibemap.json");
  let existing = {};
  if (fs12.existsSync(targetFile)) {
    try {
      const parsed = JSON.parse(fs12.readFileSync(targetFile, "utf8"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        existing = parsed;
      }
    } catch {
      existing = {};
    }
  }
  const next = {
    ...existing,
    vibemapVersion: 2,
    savedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  if (patch.productStory && typeof patch.productStory === "object") {
    next.productStory = {
      ...existing.productStory && typeof existing.productStory === "object" ? existing.productStory : {},
      ...patch.productStory
    };
  }
  if (Array.isArray(patch.valueFlows)) {
    const mergedFlows = /* @__PURE__ */ new Map();
    if (Array.isArray(existing.valueFlows)) {
      for (const item of existing.valueFlows) {
        if (item && typeof item.id === "string") mergedFlows.set(item.id, item);
      }
    }
    for (const item of patch.valueFlows) {
      if (item && typeof item.id === "string" && item.title && item.summary) {
        mergedFlows.set(item.id, { ...mergedFlows.get(item.id) ?? {}, ...item });
      }
    }
    next.valueFlows = Array.from(mergedFlows.values());
  }
  if (patch.blockIntent && typeof patch.blockIntent === "object") {
    const prevBlockIntent = existing.blockIntent && typeof existing.blockIntent === "object" ? existing.blockIntent : {};
    const mergedIntent = { ...prevBlockIntent };
    for (const [key, val] of Object.entries(patch.blockIntent)) {
      if (val && typeof val === "object") {
        mergedIntent[key] = {
          ...mergedIntent[key] && typeof mergedIntent[key] === "object" ? mergedIntent[key] : {},
          ...val
        };
      }
    }
    next.blockIntent = mergedIntent;
  }
  if (Array.isArray(patch.openNotes)) {
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    if (patch.replaceOpenNotes === true) {
      next.openNotes = patch.openNotes.map((n) => ({
        ...n,
        updatedAt: n.updatedAt || nowIso
      }));
    } else {
      const mergedNotes = /* @__PURE__ */ new Map();
      if (Array.isArray(existing.openNotes)) {
        for (const n of existing.openNotes) {
          if (n && typeof n.id === "string") mergedNotes.set(n.id, n);
        }
      }
      for (const n of patch.openNotes) {
        if (n && typeof n.id === "string" && typeof n.text === "string") {
          mergedNotes.set(n.id, {
            ...mergedNotes.get(n.id) ?? {},
            ...n,
            updatedAt: n.updatedAt || nowIso
          });
        }
      }
      next.openNotes = Array.from(mergedNotes.values());
    }
  }
  fs12.writeFileSync(targetFile, `${JSON.stringify(next, null, 2)}
`, "utf8");
  return {
    savedPath: targetFile,
    valueFlowCount: Array.isArray(next.valueFlows) ? next.valueFlows.length : 0,
    blockIntentCount: next.blockIntent && typeof next.blockIntent === "object" ? Object.keys(next.blockIntent).length : 0,
    openNotesCount: Array.isArray(next.openNotes) ? next.openNotes.filter((n) => !n?.resolved).length : 0,
    payload: next
  };
}
__name(syncVibeMapIntentFile, "syncVibeMapIntentFile");
function jsonRpcResult(id, result) {
  return {
    jsonrpc: "2.0",
    id,
    result
  };
}
__name(jsonRpcResult, "jsonRpcResult");
function jsonRpcError(id, code, message) {
  return {
    jsonrpc: "2.0",
    id: id ?? null,
    error: { code, message }
  };
}
__name(jsonRpcError, "jsonRpcError");
function isSystemOrIdeBinaryDir(dirPath, { homeDir = os7.homedir() } = {}) {
  if (typeof dirPath !== "string" || !dirPath.trim()) return true;
  const resolved = path13.resolve(dirPath);
  const resolvedHome = path13.resolve(homeDir);
  if (resolved.toLowerCase() === resolvedHome.toLowerCase()) {
    return true;
  }
  const normLower = resolved.replace(/\\/g, "/").toLowerCase();
  if (normLower.includes("/appdata/local/programs/") || normLower.includes("/program files") || normLower.includes("/windows/system32") || normLower === "/applications" || normLower.startsWith("/applications/") || normLower === "/usr" || normLower.startsWith("/usr/") || normLower === "/system" || normLower.startsWith("/system/") || normLower === "/bin" || normLower === "/sbin") {
    return true;
  }
  return false;
}
__name(isSystemOrIdeBinaryDir, "isSystemOrIdeBinaryDir");
function parseRootUriToLocalPath(rawUri) {
  if (typeof rawUri !== "string") return null;
  const trimmed = rawUri.trim();
  if (!trimmed) return null;
  try {
    if (/^file:\/\//i.test(trimmed)) {
      const localPath = fileURLToPath3(trimmed);
      return path13.resolve(localPath);
    }
    if (path13.isAbsolute(trimmed)) {
      return path13.resolve(trimmed);
    }
  } catch {
    return null;
  }
  return null;
}
__name(parseRootUriToLocalPath, "parseRootUriToLocalPath");
function createRepoCanvasMcpDispatcher(options = {}) {
  let activeSession = null;
  const defaultCwd = options.defaultCwd ?? process.cwd();
  const homeDir = options.homeDir ?? os7.homedir();
  const preferredPort = typeof options.preferredPort === "number" ? options.preferredPort : 5173;
  const distDir = options.distDir;
  const openBrowserImpl = options.openBrowserImpl ?? openUrlInVisualBrowser;
  const captureScreensImpl = options.captureScreensImpl ?? captureProjectScreens;
  const authSignInImpl = options.authSignInImpl ?? launchAuthSignInSession;
  const startServerImpl = options.startServerImpl ?? startStandaloneVisualServer;
  const pickFolderImpl = options.pickFolderImpl ?? pickLocalFolder;
  const probeExistingBridgeImpl = options.probeExistingBridgeImpl ?? probeExistingLocalBridge;
  const fetchImpl = options.fetchImpl ?? fetch;
  const webOrigin = options.webOrigin ?? "https://repocanvas.com";
  const sendNotification = typeof options.sendNotification === "function" ? options.sendNotification : () => {
  };
  const clientId = typeof options.clientId === "string" && options.clientId.trim() ? options.clientId.trim() : `mcp-${process.pid}-${crypto9.randomBytes(3).toString("hex")}`;
  const stateOptions = options.stateOptions ?? {};
  const disableHeartbeat = options.disableHeartbeat === true;
  const heartbeatIntervalMs = typeof options.heartbeatIntervalMs === "number" && options.heartbeatIntervalMs > 0 ? options.heartbeatIntervalMs : 15e3;
  const awaitPollMs = typeof options.awaitPollMs === "number" ? options.awaitPollMs : 1500;
  const rootsRequestTimeoutMs = typeof options.rootsRequestTimeoutMs === "number" && options.rootsRequestTimeoutMs > 0 ? options.rootsRequestTimeoutMs : 1200;
  let isRegistered = false;
  let lastRegistrationMeta = null;
  let currentAwaitingNotes = false;
  let currentAwaitingAnnotationIds = [];
  let supportsClaudeChannel = false;
  let supportsClientRoots = false;
  let supportsMcpApps = false;
  let clientRoots = [];
  let clientRootsLoaded = false;
  let nextServerRequestId = 1;
  const pendingClientRequests = /* @__PURE__ */ new Map();
  let clientKind = "unknown";
  let heartbeatTimer = null;
  const subscribedUris = /* @__PURE__ */ new Set();
  const notifiedDispatchIds = /* @__PURE__ */ new Set();
  const dispatchWatchers = /* @__PURE__ */ new Map();
  const pendingAwaiters = /* @__PURE__ */ new Set();
  const openedWorkspacePaths = /* @__PURE__ */ new Set();
  function sendClientRequest(method, params = {}, timeoutMs = rootsRequestTimeoutMs) {
    if (typeof options.sendNotification !== "function") {
      return Promise.resolve(null);
    }
    const reqId = `rc_srv_${nextServerRequestId++}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingClientRequests.delete(reqId);
        resolve(null);
      }, timeoutMs);
      timer.unref?.();
      pendingClientRequests.set(reqId, {
        resolve: /* @__PURE__ */ __name((result) => {
          clearTimeout(timer);
          pendingClientRequests.delete(reqId);
          resolve(result);
        }, "resolve")
      });
      try {
        sendNotification({
          jsonrpc: "2.0",
          id: reqId,
          method,
          params
        });
      } catch {
        clearTimeout(timer);
        pendingClientRequests.delete(reqId);
        resolve(null);
      }
    });
  }
  __name(sendClientRequest, "sendClientRequest");
  async function refreshClientRoots() {
    if (!supportsClientRoots && typeof options.requestClientRoots !== "function") {
      return clientRoots;
    }
    try {
      const rawRes = typeof options.requestClientRoots === "function" ? await options.requestClientRoots() : await sendClientRequest("roots/list", {});
      const rawRoots = Array.isArray(rawRes?.roots) ? rawRes.roots : Array.isArray(rawRes) ? rawRes : [];
      const seen = /* @__PURE__ */ new Set();
      const parsed = [];
      for (const item of rawRoots) {
        const uri = typeof item === "string" ? item : item?.uri;
        const localPath = parseRootUriToLocalPath(uri);
        if (!localPath || isSystemOrIdeBinaryDir(localPath, { homeDir })) continue;
        const norm = normalizeScopeKeyForMatch(localPath);
        if (!norm || seen.has(norm)) continue;
        seen.add(norm);
        parsed.push(localPath);
      }
      clientRoots = parsed;
      clientRootsLoaded = true;
    } catch {
    }
    return clientRoots;
  }
  __name(refreshClientRoots, "refreshClientRoots");
  function normalizeScopeKeyForMatch(rawScopeKey) {
    if (typeof rawScopeKey !== "string") return "";
    const trimmed = rawScopeKey.trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        return new URL(trimmed).origin.toLowerCase();
      } catch {
        return trimmed.toLowerCase();
      }
    }
    const resolved = path13.resolve(trimmed);
    return process.platform === "win32" || process.platform === "darwin" ? resolved.toLowerCase() : resolved;
  }
  __name(normalizeScopeKeyForMatch, "normalizeScopeKeyForMatch");
  function getEffectiveScopeKey(explicitFolder) {
    const raw = typeof explicitFolder === "string" ? explicitFolder.trim() : "";
    const activeWatched = activeSession?.getState ? activeSession.getState().watchedPath : activeSession?.watchedPath;
    return raw || activeWatched || defaultCwd;
  }
  __name(getEffectiveScopeKey, "getEffectiveScopeKey");
  function computeAwaitingState() {
    if (pendingAwaiters.size === 0) {
      return { awaitingNotes: false, awaitingAnnotationIds: [] };
    }
    const ids = /* @__PURE__ */ new Set();
    let hasGeneralListener = false;
    for (const waiter of pendingAwaiters) {
      if (waiter.annotationId) {
        ids.add(waiter.annotationId);
      } else {
        hasGeneralListener = true;
      }
    }
    return {
      awaitingNotes: true,
      awaitingAnnotationIds: hasGeneralListener ? [] : Array.from(ids)
    };
  }
  __name(computeAwaitingState, "computeAwaitingState");
  function refreshClientRegistration(patch = {}) {
    if (!isRegistered || !lastRegistrationMeta) return null;
    if (typeof patch.awaitingNotes === "boolean") {
      currentAwaitingNotes = patch.awaitingNotes;
    }
    if (Array.isArray(patch.awaitingAnnotationIds)) {
      currentAwaitingAnnotationIds = patch.awaitingAnnotationIds;
    } else if (patch.awaitingNotes === false) {
      currentAwaitingAnnotationIds = [];
    }
    const workspacePath = typeof patch.workspacePath === "string" && patch.workspacePath.trim() ? patch.workspacePath.trim() : getEffectiveScopeKey();
    const updated = heartbeatMcpClient(
      clientId,
      {
        workspacePath,
        awaitingNotes: currentAwaitingNotes,
        awaitingAnnotationIds: currentAwaitingAnnotationIds
      },
      stateOptions
    );
    if (updated) return updated;
    return registerMcpClient(
      {
        ...lastRegistrationMeta,
        workspacePath,
        awaitingNotes: currentAwaitingNotes,
        awaitingAnnotationIds: currentAwaitingAnnotationIds
      },
      stateOptions
    );
  }
  __name(refreshClientRegistration, "refreshClientRegistration");
  function syncAwaitingRegistration(scopeKeyOverride) {
    const next = computeAwaitingState();
    currentAwaitingNotes = next.awaitingNotes;
    currentAwaitingAnnotationIds = next.awaitingAnnotationIds;
    if (isRegistered) {
      refreshClientRegistration({
        ...scopeKeyOverride ? { workspacePath: scopeKeyOverride } : {},
        awaitingNotes: next.awaitingNotes,
        awaitingAnnotationIds: next.awaitingAnnotationIds
      });
    }
  }
  __name(syncAwaitingRegistration, "syncAwaitingRegistration");
  function dispatchMatchesWaiter(dispatch, waiter) {
    if (!dispatch || dispatch.status !== "queued") return false;
    if (typeof waiter.minCreatedAtMs === "number" && waiter.minCreatedAtMs > 0) {
      const createdMs = Date.parse(dispatch.createdAt || "");
      if (Number.isFinite(createdMs) && createdMs < waiter.minCreatedAtMs) {
        return false;
      }
    }
    if (!waiter.annotationId) return true;
    return Array.isArray(dispatch.annotationIds) && dispatch.annotationIds.includes(waiter.annotationId);
  }
  __name(dispatchMatchesWaiter, "dispatchMatchesWaiter");
  async function waitForMatchingDispatch({
    scopeKey,
    annotationId,
    timeoutSec = 120,
    minCreatedAtMs = 0,
    requestId
  }) {
    const cleanAnnotationId = typeof annotationId === "string" && annotationId.trim() ? annotationId.trim() : "";
    const clampedSec = Number.isFinite(Number(timeoutSec)) ? Math.min(300, Math.max(1, Number(timeoutSec))) : 120;
    const scopeKeyNorm = normalizeScopeKeyForMatch(scopeKey);
    const probeWaiter = {
      scopeKey,
      scopeKeyNorm,
      annotationId: cleanAnnotationId,
      minCreatedAtMs,
      requestId
    };
    const findImmediate = /* @__PURE__ */ __name(() => {
      try {
        return readDispatches(scopeKey, stateOptions).dispatches.find(
          (d) => dispatchMatchesWaiter(d, probeWaiter)
        ) ?? null;
      } catch {
        return null;
      }
    }, "findImmediate");
    const immediate = findImmediate();
    if (immediate) {
      notifiedDispatchIds.add(immediate.id);
      return immediate;
    }
    ensureDispatchWatcher(scopeKey);
    let waiter = null;
    try {
      return await new Promise((resolve) => {
        let settled = false;
        let timer = null;
        let pollTimer = null;
        const finish = /* @__PURE__ */ __name((dispatchOrNull) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          if (pollTimer) clearInterval(pollTimer);
          if (waiter) {
            pendingAwaiters.delete(waiter);
            syncAwaitingRegistration();
          }
          resolve(dispatchOrNull);
        }, "finish");
        waiter = {
          ...probeWaiter,
          resolve: /* @__PURE__ */ __name((d) => finish(d), "resolve")
        };
        pendingAwaiters.add(waiter);
        syncAwaitingRegistration(scopeKey);
        const afterRegister = findImmediate();
        if (afterRegister) {
          finish(afterRegister);
          return;
        }
        timer = setTimeout(() => finish(null), clampedSec * 1e3);
        timer.unref?.();
        pollTimer = setInterval(() => {
          const queued = findImmediate();
          if (queued) finish(queued);
        }, awaitPollMs);
        pollTimer.unref?.();
      });
    } finally {
      if (waiter && pendingAwaiters.has(waiter)) {
        pendingAwaiters.delete(waiter);
        syncAwaitingRegistration();
      }
    }
  }
  __name(waitForMatchingDispatch, "waitForMatchingDispatch");
  function loadDispatchPayload(scopeKey, dispatch) {
    const store = readAnnotations(scopeKey, stateOptions);
    const idSet = new Set(Array.isArray(dispatch.annotationIds) ? dispatch.annotationIds : []);
    const matchedAnnotations = idSet.size > 0 ? store.annotations.filter((ann) => ann && idSet.has(ann.id)) : store.annotations.filter((ann) => ann && ann.status === "open");
    let finalDispatch = dispatch;
    if (dispatch.status === "queued") {
      const updatedRes = updateDispatch(
        scopeKey,
        dispatch.id,
        { status: "picked_up", ...clientKind !== "unknown" ? { targetClient: clientKind } : {} },
        stateOptions
      );
      finalDispatch = updatedRes?.dispatch ?? { ...dispatch, status: "picked_up" };
    }
    const isRollback = finalDispatch.mode === "rollback";
    return {
      scopeKey,
      found: true,
      dispatch: finalDispatch,
      noteSummary: finalDispatch.noteSummary,
      promptText: finalDispatch.promptText,
      count: matchedAnnotations.length,
      annotations: matchedAnnotations,
      instruction: isRollback ? "ROLLBACK REQUEST: Surgically undo ONLY the code/UI changes previously applied for this resolved annotation (see annotation.comment, annotation.resolutionNote, and promptText). Do NOT affect blast-radius neighbors, shared components, connected data flows, or unrelated edits in the same files, and do NOT run blanket git resets. When the rollback is complete, call repocanvas_resolve_annotation({ id, resolutionNote }) summarizing what was reverted." : matchedAnnotations.length > 0 ? "Apply the requested fix for each annotation below (check annotation.thread if there is a follow-up reply). When fixed, call repocanvas_resolve_annotation({ id, resolutionNote }), or call repocanvas_reply_annotation({ id, message }) to ask a clarifying question back on the note." : "Review the dispatch promptText above and call repocanvas_ack_dispatch when finished."
    };
  }
  __name(loadDispatchPayload, "loadDispatchPayload");
  function processDispatchChanges(scopeKey) {
    let store;
    try {
      store = readDispatches(scopeKey, stateOptions);
    } catch {
      return;
    }
    const queued = store.dispatches.filter((d) => d && d.status === "queued");
    if (queued.length === 0) return;
    const scopeKeyNorm = normalizeScopeKeyForMatch(scopeKey);
    const claimedDispatchIds = /* @__PURE__ */ new Set();
    const matchingWaiters = Array.from(pendingAwaiters).filter((w) => w.scopeKeyNorm === scopeKeyNorm).sort((a, b) => (b.annotationId ? 1 : 0) - (a.annotationId ? 1 : 0));
    for (const waiter of matchingWaiters) {
      const nextDispatch = queued.find(
        (d) => !claimedDispatchIds.has(d.id) && dispatchMatchesWaiter(d, waiter)
      );
      if (nextDispatch) {
        claimedDispatchIds.add(nextDispatch.id);
        pendingAwaiters.delete(waiter);
        waiter.resolve(nextDispatch);
      }
    }
    for (const dispatch of queued) {
      if (notifiedDispatchIds.has(dispatch.id)) continue;
      notifiedDispatchIds.add(dispatch.id);
      if (subscribedUris.has(INBOX_RESOURCE_URI)) {
        try {
          sendNotification({
            jsonrpc: "2.0",
            method: "notifications/resources/updated",
            params: { uri: INBOX_RESOURCE_URI }
          });
        } catch {
        }
      }
      if (supportsClaudeChannel) {
        try {
          const channelLabel = dispatch.mode === "rollback" ? "Rollback" : dispatch.mode === "reply" ? "Reply" : "Note";
          const channelPrefix = dispatch.noteSummary ? `${channelLabel}${dispatch.routePath ? ` on ${dispatch.routePath}` : ""}: ${dispatch.noteSummary}

` : "";
          sendNotification({
            jsonrpc: "2.0",
            method: "notifications/claude/channel",
            params: {
              content: `${channelPrefix}${dispatch.promptText}`,
              meta: {
                source: "repocanvas",
                dispatch_id: dispatch.id,
                mode: dispatch.mode || "single",
                note_summary: dispatch.noteSummary || "",
                count: String(Array.isArray(dispatch.annotationIds) ? dispatch.annotationIds.length : 0),
                route: dispatch.routePath || "/"
              }
            }
          });
          updateDispatch(
            scopeKey,
            dispatch.id,
            {
              status: "picked_up",
              deliveryMethod: "claude-channel",
              targetClient: "claude-code"
            },
            stateOptions
          );
        } catch {
        }
      }
    }
  }
  __name(processDispatchChanges, "processDispatchChanges");
  function ensureDispatchWatcher(scopeKey) {
    if (!scopeKey) return;
    const watcherKey = normalizeScopeKeyForMatch(scopeKey);
    if (!watcherKey || dispatchWatchers.has(watcherKey)) return;
    let dispatchPath;
    try {
      dispatchPath = resolveMcpDispatchPath(scopeKey, stateOptions);
    } catch {
      return;
    }
    const dir = path13.dirname(dispatchPath);
    const baseName = path13.basename(dispatchPath);
    const entry = { watcher: null, debounceTimer: null, dir };
    dispatchWatchers.set(watcherKey, entry);
    try {
      fs12.mkdirSync(dir, { recursive: true, mode: 448 });
      const existing = readDispatches(scopeKey, stateOptions).dispatches;
      for (const d of existing) {
        if (d && d.status !== "queued") {
          notifiedDispatchIds.add(d.id);
        }
      }
      entry.watcher = fs12.watch(dir, (_ev, filename) => {
        if (filename && String(filename) !== baseName) return;
        if (entry.debounceTimer) clearTimeout(entry.debounceTimer);
        entry.debounceTimer = setTimeout(() => {
          entry.debounceTimer = null;
          processDispatchChanges(scopeKey);
        }, 60);
        entry.debounceTimer.unref?.();
      });
      entry.watcher.unref?.();
    } catch {
      entry.watcher = null;
    }
  }
  __name(ensureDispatchWatcher, "ensureDispatchWatcher");
  async function ensureLocalVisualSession(targetFolder) {
    const resolvedFolder = path13.resolve(targetFolder);
    if (!fs12.existsSync(resolvedFolder) || !fs12.statSync(resolvedFolder).isDirectory()) {
      throw new Error(`Project folder does not exist: ${resolvedFolder}`);
    }
    if (activeSession && !activeSession.reusedExisting) {
      activeSession.watchFolder(resolvedFolder, { markAutoOpen: true });
      const snap = activeSession.getState();
      return {
        url: activeSession.url,
        watchedPath: snap.watchedPath ?? resolvedFolder,
        folderName: path13.basename(resolvedFolder),
        fileCount: activeSession.fileCount,
        reusedExisting: false
      };
    }
    if (activeSession?.reusedExisting) {
      activeSession = null;
    }
    const currentScriptPath = fileURLToPath3(import.meta.url);
    const defaultDistIndex = path13.resolve(
      path13.dirname(currentScriptPath),
      "../dist/index.html"
    );
    const hasLocalDist = Boolean(
      distDir ? fs12.existsSync(path13.join(distDir, "index.html")) : fs12.existsSync(defaultDistIndex)
    );
    const runtimePaths = resolvePermanentRuntimePaths({ homeDir, ...stateOptions });
    const isBundledRunner = !/[\\/]mcpServer\.mjs$/i.test(currentScriptPath);
    const runnerScriptPath = fs12.existsSync(runtimePaths.openScriptPath) ? runtimePaths.openScriptPath : isBundledRunner && fs12.existsSync(currentScriptPath) ? currentScriptPath : null;
    if (!options.startServerImpl && !hasLocalDist && runnerScriptPath) {
      const candidatePorts = [];
      try {
        if (fs12.existsSync(runtimePaths.bridgeStatePath)) {
          const parsed = JSON.parse(fs12.readFileSync(runtimePaths.bridgeStatePath, "utf8"));
          if (Number.isInteger(parsed?.port) && parsed.port > 0) {
            candidatePorts.push(parsed.port);
          }
        }
      } catch {
      }
      candidatePorts.push(4173, 5173);
      const existing = await probeExistingBridgeImpl({
        ports: Array.from(new Set(candidatePorts)),
        fetchImpl
      });
      if (existing) {
        const watchRes = await fetchImpl(`${existing.baseUrl}/api/live/watch`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ folderPath: resolvedFolder, autoOpen: true }),
          signal: AbortSignal.timeout(4e3)
        }).catch(() => null);
        if (watchRes?.ok) {
          const snap = await watchRes.json().catch(() => ({}));
          return {
            url: `${existing.baseUrl}/?live=1`,
            baseUrl: existing.baseUrl,
            port: existing.port,
            watchedPath: snap.folderPath ?? resolvedFolder,
            folderName: snap.folderName ?? path13.basename(resolvedFolder),
            fileCount: snap.files?.length ?? snap.project?.scanStats?.totalFilesRead ?? 0,
            reusedExisting: true
          };
        }
      }
      try {
        const child = spawn5(
          process.execPath,
          [
            runnerScriptPath,
            "--daemon",
            "--port",
            "4173",
            "--origin",
            webOrigin,
            "--state-file",
            runtimePaths.bridgeStatePath,
            "--watch",
            resolvedFolder
          ],
          {
            detached: true,
            stdio: "ignore",
            windowsHide: true
          }
        );
        child.unref();
        const deadline = Date.now() + 4500;
        while (Date.now() < deadline) {
          let candidatePort = 4173;
          try {
            if (fs12.existsSync(runtimePaths.bridgeStatePath)) {
              const raw = JSON.parse(fs12.readFileSync(runtimePaths.bridgeStatePath, "utf8"));
              if (Number.isInteger(raw?.port) && raw.port > 0) {
                candidatePort = raw.port;
              }
            }
          } catch {
          }
          const baseUrl = `http://127.0.0.1:${candidatePort}`;
          try {
            const statusRes = await fetch(`${baseUrl}/api/live/status`, {
              signal: AbortSignal.timeout(400)
            });
            if (statusRes.ok) {
              const statusJson = await statusRes.json().catch(() => null);
              if (statusJson?.available === true) {
                return {
                  url: `${baseUrl}/?live=1`,
                  baseUrl,
                  port: candidatePort,
                  watchedPath: statusJson.watchedPath ?? resolvedFolder,
                  folderName: path13.basename(resolvedFolder),
                  fileCount: 0,
                  reusedExisting: true
                };
              }
            }
          } catch {
          }
          await new Promise((r) => setTimeout(r, 75));
        }
      } catch {
      }
    }
    activeSession = await startServerImpl({
      folderPath: resolvedFolder,
      preferredPort,
      ...distDir ? { distDir } : {},
      uiOrigin: webOrigin,
      forceRemoteUi: !hasLocalDist,
      ...runnerScriptPath ? {
        openScriptPath: runnerScriptPath,
        mcpScriptPath: runnerScriptPath,
        mcpArgs: [runnerScriptPath, "--mcp"]
      } : {}
    });
    return {
      url: activeSession.url,
      baseUrl: activeSession.baseUrl ?? null,
      port: activeSession.port ?? null,
      watchedPath: activeSession.watchedPath,
      folderName: activeSession.folderName,
      fileCount: activeSession.fileCount,
      reusedExisting: activeSession.reusedExisting
    };
  }
  __name(ensureLocalVisualSession, "ensureLocalVisualSession");
  let lastExternalSession = null;
  function persistRecentWorkspaceBestEffort(folderPath) {
    if (typeof folderPath !== "string" || !folderPath.trim()) return;
    try {
      savePreferences({ lastWorkspacePath: path13.resolve(folderPath.trim()) }, { homeDir, ...stateOptions });
    } catch {
    }
  }
  __name(persistRecentWorkspaceBestEffort, "persistRecentWorkspaceBestEffort");
  function buildParentHint(dirPath) {
    const parentName = path13.basename(path13.dirname(dirPath));
    const baseName = path13.basename(dirPath);
    return parentName ? `${parentName}/${baseName}` : baseName;
  }
  __name(buildParentHint, "buildParentHint");
  function parsePortFromUrl(rawUrl) {
    if (typeof rawUrl !== "string" || !rawUrl) return null;
    try {
      const parsed = new URL(rawUrl);
      const p = Number(parsed.port);
      return Number.isInteger(p) && p > 0 ? p : null;
    } catch {
      return null;
    }
  }
  __name(parsePortFromUrl, "parsePortFromUrl");
  async function getActiveBridgeSnapshot() {
    if (activeSession) {
      const watchedPath = activeSession.getState ? activeSession.getState().watchedPath : activeSession.watchedPath;
      return {
        running: true,
        url: activeSession.url,
        baseUrl: activeSession.baseUrl ?? (activeSession.url ? new URL(activeSession.url).origin : null),
        port: activeSession.port ?? parsePortFromUrl(activeSession.url),
        watchedPath: watchedPath ?? null,
        folderName: watchedPath ? path13.basename(watchedPath) : activeSession.folderName ?? null,
        fileCount: typeof activeSession.fileCount === "number" ? activeSession.fileCount : null,
        reusedExisting: Boolean(activeSession.reusedExisting)
      };
    }
    if (options.probeExistingBridge !== false) {
      const candidatePorts = Array.from(
        new Set([preferredPort, 4173, 5173].filter((p) => Number.isInteger(p) && p > 0))
      );
      if (candidatePorts.length > 0) {
        try {
          const probed = await probeExistingBridgeImpl({
            ports: candidatePorts,
            fetchImpl
          });
          if (probed?.baseUrl) {
            const watchedPath = probed.status?.watchedPath || probed.status?.folderPath || null;
            lastExternalSession = {
              baseUrl: probed.baseUrl,
              port: probed.port,
              watchedPath
            };
            return {
              running: true,
              url: `${probed.baseUrl}/?live=1`,
              baseUrl: probed.baseUrl,
              port: probed.port ?? parsePortFromUrl(probed.baseUrl),
              watchedPath,
              folderName: watchedPath ? path13.basename(watchedPath) : probed.status?.folderName ?? null,
              fileCount: typeof probed.status?.fileCount === "number" ? probed.status.fileCount : null,
              reusedExisting: true
            };
          }
        } catch {
        }
      }
    }
    lastExternalSession = null;
    return {
      running: false,
      url: null,
      baseUrl: null,
      port: null,
      watchedPath: null,
      folderName: null,
      fileCount: null,
      reusedExisting: false
    };
  }
  __name(getActiveBridgeSnapshot, "getActiveBridgeSnapshot");
  async function discoverLauncherProjects({ activeWatchedPath } = {}) {
    if ((supportsClientRoots || typeof options.requestClientRoots === "function") && !clientRootsLoaded) {
      await refreshClientRoots();
    }
    const byNormPath = /* @__PURE__ */ new Map();
    const addCandidate = /* @__PURE__ */ __name((rawPath, source) => {
      if (typeof rawPath !== "string" || !rawPath.trim()) return;
      let resolved;
      try {
        resolved = path13.resolve(rawPath.trim());
      } catch {
        return;
      }
      if (isSystemOrIdeBinaryDir(resolved, { homeDir })) return;
      const norm = normalizeScopeKeyForMatch(resolved);
      if (!norm || byNormPath.has(norm)) return;
      const isActive = Boolean(activeWatchedPath) && normalizeScopeKeyForMatch(activeWatchedPath) === norm;
      let exists = false;
      try {
        exists = fs12.existsSync(resolved) && fs12.statSync(resolved).isDirectory();
      } catch {
        exists = false;
      }
      if (!exists && !isActive) return;
      byNormPath.set(norm, {
        path: resolved,
        name: path13.basename(resolved) || resolved,
        parentHint: buildParentHint(resolved),
        source,
        isActive
      });
    }, "addCandidate");
    if (activeWatchedPath) {
      addCandidate(activeWatchedPath, "active");
    }
    for (const rootPath of clientRoots) {
      addCandidate(rootPath, "ide-root");
    }
    try {
      const prefs = readPreferences({ homeDir, ...stateOptions }).preferences;
      if (prefs.lastWorkspacePath) {
        addCandidate(prefs.lastWorkspacePath, "recent");
      }
      if (Array.isArray(prefs.recentWorkspaces)) {
        for (const recentPath of prefs.recentWorkspaces) {
          addCandidate(recentPath, "recent");
        }
      }
    } catch {
    }
    if (!isSystemOrIdeBinaryDir(defaultCwd, { homeDir })) {
      addCandidate(defaultCwd, "detected");
    }
    const scratchDir = path13.join(homeDir, ".gemini", "antigravity", "scratch");
    try {
      if (fs12.existsSync(scratchDir)) {
        for (const entry of fs12.readdirSync(scratchDir, { withFileTypes: true })) {
          if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") {
            continue;
          }
          addCandidate(path13.join(scratchDir, entry.name), "detected");
        }
      }
    } catch {
    }
    return Array.from(byNormPath.values()).slice(0, 15);
  }
  __name(discoverLauncherProjects, "discoverLauncherProjects");
  function formatLauncherTextFallback(payload) {
    const lines = [
      `RepoCanvas \u2014 ${payload.mcp.connected ? `MCP connected (${payload.mcp.clientLabel})` : "MCP disconnected"}`,
      "Load your app, mark what to change, and send it straight to your AI.",
      "Runs locally on 127.0.0.1 \xB7 Your code never leaves your machine.",
      "",
      payload.activeSession.running ? `Status: Running ${payload.activeSession.folderName || "workspace"} at ${payload.activeSession.url}${payload.activeSession.baseUrl ? ` (mini-launcher: ${payload.activeSession.baseUrl}/launcher)` : ""}` : "Status: Not running",
      "",
      "Projects:"
    ];
    const list = Array.isArray(payload.projects) ? payload.projects.slice(0, 8) : [];
    if (list.length === 0) {
      lines.push("  (No local projects discovered automatically.)");
    } else {
      list.forEach((p, idx) => {
        const tag = p.isActive ? " [Running]" : p.source === "ide-root" ? " [Workspace]" : "";
        lines.push(`  ${idx + 1}. ${p.name}${tag} \u2014 ${p.path}`);
      });
    }
    lines.push(
      "",
      "Actions:",
      "  \u2022 Interactive terminal UI: npx repocanvas launcher",
      '  \u2022 Open project via AI: call open_repocanvas({ folderPath: "<path>" })',
      "  \u2022 Stop RepoCanvas (keeps MCP connected): call repocanvas_stop({})",
      "  \u2022 Help & IDE setup guides: https://repocanvas.com/docs (IDE setup: https://repocanvas.com/docs/ide-setup)"
    );
    return lines.join("\n");
  }
  __name(formatLauncherTextFallback, "formatLauncherTextFallback");
  function buildDocsMarkdownIndex(webOrigin2 = "https://repocanvas.com") {
    const base = String(webOrigin2 || "https://repocanvas.com").replace(/\/+$/, "");
    return [
      "# RepoCanvas User & Setup Documentation",
      "",
      "Plain-English guides for onboarding, setup, features, privacy, and troubleshooting.",
      "",
      "## Core Guides",
      `- [01 \xB7 Welcome & Benefits](${base}/docs)`,
      `- [02 \xB7 Quick Start (First 5 Minutes)](${base}/docs/getting-started)`,
      `- [03 \xB7 Connect Your AI Tool & IDE (11 Setup Guides)](${base}/docs/ide-setup)`,
      `- [04 \xB7 Pointing, Drawing & Voice Notes](${base}/docs/marking-changes)`,
      `- [05 \xB7 Sending Changes, Replies & 1-Click Rollback](${base}/docs/ai-loop)`,
      `- [06 \xB7 Seeing What Every Button Does (Data Panel & 8 Checks)](${base}/docs/data-flow)`,
      `- [07 \xB7 All Pages, User Roles & Safe Testing](${base}/docs/pages-and-roles)`,
      `- [08 \xB7 Privacy, Security & Zero Repo Clutter](${base}/docs/privacy-and-safety)`,
      `- [09 \xB7 Quick Fixes & Plain-English Glossary](${base}/docs/troubleshooting)`,
      "",
      "## Per-IDE Setup Shortcuts",
      `- Cursor: ${base}/docs/ide-setup#cursor`,
      `- Claude Code: ${base}/docs/ide-setup#claude-code`,
      `- VS Code (Copilot): ${base}/docs/ide-setup#vscode`,
      `- Google Antigravity: ${base}/docs/ide-setup#antigravity`,
      `- Windsurf (Cascade): ${base}/docs/ide-setup#windsurf`,
      `- OpenAI Codex: ${base}/docs/ide-setup#codex`,
      `- Gemini CLI: ${base}/docs/ide-setup#gemini-cli`,
      `- Claude Desktop: ${base}/docs/ide-setup#claude-desktop`,
      `- Zed: ${base}/docs/ide-setup#zed`,
      `- JetBrains (AI Assistant & Junie): ${base}/docs/ide-setup#jetbrains`,
      `- Web AI Builders (Lovable, Bolt, v0, Replit, ChatGPT): ${base}/docs/ide-setup#web-ai`
    ].join("\n");
  }
  __name(buildDocsMarkdownIndex, "buildDocsMarkdownIndex");
  async function buildLauncherStatePayload({ preferredSelectedPath, lastAction } = {}) {
    const bridgeState = await getActiveBridgeSnapshot();
    const projects = await discoverLauncherProjects({
      activeWatchedPath: bridgeState.watchedPath
    });
    const preferredNorm = typeof preferredSelectedPath === "string" && preferredSelectedPath.trim() ? normalizeScopeKeyForMatch(preferredSelectedPath) : "";
    const matchedPreferred = preferredNorm ? projects.find((p) => normalizeScopeKeyForMatch(p.path) === preferredNorm)?.path : null;
    const selectedPath = matchedPreferred || bridgeState.watchedPath || projects[0]?.path || null;
    return {
      mcp: {
        connected: true,
        clientKind,
        clientLabel: formatMcpClientLabel(clientKind, lastRegistrationMeta?.clientName),
        serverVersion: SERVER_INFO.version,
        supportsMcpApps
      },
      activeSession: bridgeState,
      selectedPath,
      projects,
      checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
      ...lastAction ? { lastAction } : {}
    };
  }
  __name(buildLauncherStatePayload, "buildLauncherStatePayload");
  async function stopActiveBridgeSession() {
    let stoppedMessage = "RepoCanvas isn't running.";
    if (activeSession && !activeSession.reusedExisting) {
      await activeSession.close();
      activeSession = null;
      stoppedMessage = "Stopped RepoCanvas.";
    } else {
      let targetBaseUrl = lastExternalSession?.baseUrl || null;
      if (!targetBaseUrl && options.probeExistingBridge !== false) {
        const candidatePorts = Array.from(
          new Set([preferredPort, 4173, 5173].filter((p) => Number.isInteger(p) && p > 0))
        );
        const probed = candidatePorts.length ? await probeExistingBridgeImpl({ ports: candidatePorts, fetchImpl }).catch(() => null) : null;
        targetBaseUrl = probed?.baseUrl ?? null;
      }
      if (targetBaseUrl) {
        await fetchImpl(`${targetBaseUrl}/api/live/shutdown`, {
          method: "POST",
          signal: AbortSignal.timeout(2e3)
        }).catch(() => null);
        const stopWaitTimeoutMs = typeof options.stopWaitTimeoutMs === "number" && options.stopWaitTimeoutMs > 0 ? options.stopWaitTimeoutMs : 1500;
        const stopPollMs = typeof options.stopPollMs === "number" && options.stopPollMs > 0 ? options.stopPollMs : 50;
        const deadline = Date.now() + stopWaitTimeoutMs;
        let confirmedStopped = false;
        while (Date.now() < deadline) {
          try {
            const checkRes = await fetchImpl(`${targetBaseUrl}/api/live/status`, {
              signal: AbortSignal.timeout(350)
            });
            if (!checkRes.ok) {
              confirmedStopped = true;
              break;
            }
          } catch {
            confirmedStopped = true;
            break;
          }
          await new Promise((r) => setTimeout(r, stopPollMs));
        }
        if (!confirmedStopped) {
          const errMsg = "Could not stop the running RepoCanvas server.";
          return {
            isError: true,
            content: [{ type: "text", text: errMsg }],
            structuredContent: { error: errMsg }
          };
        }
        stoppedMessage = "Stopped RepoCanvas.";
      }
      activeSession = null;
      lastExternalSession = null;
    }
    const payload = await buildLauncherStatePayload({
      lastAction: {
        type: "stopped",
        ok: true,
        message: stoppedMessage
      }
    });
    return {
      content: [{ type: "text", text: stoppedMessage }],
      structuredContent: payload
    };
  }
  __name(stopActiveBridgeSession, "stopActiveBridgeSession");
  async function handleToolCall(name, args = {}, context = {}) {
    if (name === "repocanvas_launcher") {
      const payload = await buildLauncherStatePayload({
        preferredSelectedPath: typeof args.folderPath === "string" ? args.folderPath : void 0
      });
      const text = supportsMcpApps ? [
        `MCP connected (${payload.mcp.clientLabel})`,
        payload.activeSession.running ? `Running at ${payload.activeSession.url} (${payload.activeSession.watchedPath || "workspace"})` : "Not running",
        `Projects available: ${payload.projects.length}`
      ].join(" | ") : formatLauncherTextFallback(payload);
      return {
        content: [{ type: "text", text }],
        structuredContent: payload
      };
    }
    if (name === "repocanvas_app_list_projects") {
      clientRootsLoaded = false;
      const payload = await buildLauncherStatePayload();
      return {
        content: [{ type: "text", text: JSON.stringify(payload) }],
        structuredContent: payload
      };
    }
    if (name === "repocanvas_app_browse_folder") {
      const picked = await pickFolderImpl({
        initialDir: typeof args.initialDir === "string" ? args.initialDir : void 0
      });
      return {
        content: [{ type: "text", text: JSON.stringify(picked) }],
        structuredContent: picked
      };
    }
    if (name === "repocanvas_app_launch_project") {
      const openBrowser = args.openBrowser !== false;
      const rawFolder = typeof args.folderPath === "string" ? args.folderPath.trim() : "";
      if (!rawFolder) {
        const errMsg = "Select a project or enter a path first.";
        return {
          isError: true,
          content: [{ type: "text", text: errMsg }],
          structuredContent: { error: errMsg }
        };
      }
      const sessionInfo = await ensureLocalVisualSession(rawFolder);
      lastExternalSession = sessionInfo.reusedExisting ? {
        baseUrl: sessionInfo.baseUrl ?? (sessionInfo.url ? new URL(sessionInfo.url).origin : null),
        port: sessionInfo.port ?? parsePortFromUrl(sessionInfo.url),
        watchedPath: sessionInfo.watchedPath
      } : null;
      openedWorkspacePaths.add(normalizeScopeKeyForMatch(sessionInfo.watchedPath));
      persistRecentWorkspaceBestEffort(sessionInfo.watchedPath);
      if (isRegistered) {
        refreshClientRegistration({ workspacePath: sessionInfo.watchedPath });
      }
      const launch = await openBrowserImpl(sessionInfo.url, { openBrowser });
      const payload = await buildLauncherStatePayload({
        preferredSelectedPath: sessionInfo.watchedPath,
        lastAction: {
          type: "launched",
          ok: true,
          url: sessionInfo.url,
          opened: launch.opened,
          method: launch.method,
          targetLabel: sessionInfo.folderName || path13.basename(sessionInfo.watchedPath)
        }
      });
      return {
        content: [{ type: "text", text: `Launched RepoCanvas for ${sessionInfo.watchedPath} at ${sessionInfo.url}` }],
        structuredContent: payload
      };
    }
    if (name === "repocanvas_app_stop_session" || name === "repocanvas_stop") {
      return stopActiveBridgeSession();
    }
    if (name === "repocanvas_status") {
      const docsUrl = `${webOrigin.replace(/\/+$/, "")}/docs`;
      const state = activeSession ? {
        running: true,
        url: activeSession.url,
        watchedPath: activeSession.getState ? activeSession.getState().watchedPath : activeSession.watchedPath,
        reusedExisting: activeSession.reusedExisting,
        docsUrl
      } : {
        running: false,
        url: null,
        watchedPath: null,
        reusedExisting: false,
        docsUrl
      };
      return {
        content: [{ type: "text", text: JSON.stringify(state, null, 2) }]
      };
    }
    if (name === "open_repocanvas") {
      const openBrowser = args.openBrowser !== false;
      const rawFolder = typeof args.folderPath === "string" ? args.folderPath.trim() : "";
      let targetFolder = rawFolder;
      if (!targetFolder) {
        if ((supportsClientRoots || typeof options.requestClientRoots === "function") && !clientRootsLoaded) {
          await refreshClientRoots();
        }
        if (clientRoots.length === 1) {
          targetFolder = clientRoots[0];
        } else if (clientRoots.length > 1) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: [
                  "Multiple workspace roots are open in your IDE, so RepoCanvas cannot guess which project this chat belongs to:",
                  ...clientRoots.map((root) => `- ${root}`),
                  "Re-call open_repocanvas with the explicit folderPath for the project this chat is working on."
                ].join("\n")
              }
            ]
          };
        } else if (!isSystemOrIdeBinaryDir(defaultCwd, { homeDir })) {
          targetFolder = defaultCwd;
        } else {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: `No project folderPath was provided, and the MCP server working directory (${defaultCwd}) is a system/home/IDE directory rather than a project workspace. Re-call open_repocanvas({ folderPath: "<absolute-path-to-this-chat-project>" }) with the exact project folder for this chat.`
              }
            ]
          };
        }
      }
      const sessionInfo = await ensureLocalVisualSession(targetFolder);
      openedWorkspacePaths.add(normalizeScopeKeyForMatch(sessionInfo.watchedPath));
      persistRecentWorkspaceBestEffort(sessionInfo.watchedPath);
      if (isRegistered) {
        refreshClientRegistration({ workspacePath: sessionInfo.watchedPath });
      }
      const launch = await openBrowserImpl(sessionInfo.url, { openBrowser });
      const docsUrl = `${webOrigin.replace(/\/+$/, "")}/docs`;
      const summary = [
        `RepoCanvas visual URL: ${sessionInfo.url}`,
        `Watched local folder: ${sessionInfo.watchedPath} (${sessionInfo.fileCount} files indexed)`,
        `Desktop browser launch: ${launch.opened ? `opened via ${launch.method}` : `${launch.method}${launch.reason ? ` \u2014 ${launch.reason}` : ""}`}`,
        `Docs & IDE setup guides: ${docsUrl}`,
        "Important: Do NOT use curl, fetch, or an internal headless browser tool on this URL. Let the user interact with the real desktop browser tab or click the URL above."
      ].join("\n");
      return {
        content: [{ type: "text", text: summary }],
        structuredContent: {
          url: sessionInfo.url,
          watchedPath: sessionInfo.watchedPath,
          docsUrl
        }
      };
    }
    if (name === "repocanvas_sync_intent") {
      const targetFolder = getEffectiveScopeKey(args.folderPath);
      const syncRes = syncVibeMapIntentFile(targetFolder, args);
      const summary = [
        `Synced vibemap.json v2 intent: ${syncRes.savedPath}`,
        `Value flows: ${syncRes.valueFlowCount} | Block intents: ${syncRes.blockIntentCount} | Active openNotes: ${syncRes.openNotesCount}`
      ].join("\n");
      return {
        content: [{ type: "text", text: summary }]
      };
    }
    if (name === "repocanvas_capture_screens") {
      const targetFolder = getEffectiveScopeKey(args.folderPath);
      const excludePorts = activeSession?.port ? [activeSession.port] : [];
      if (args.launchAuthSignIn === true) {
        const authRes = await authSignInImpl({
          repoRoot: targetFolder,
          url: typeof args.baseUrl === "string" ? args.baseUrl : void 0,
          excludePorts
        });
        return {
          content: [
            {
              type: "text",
              text: `Opened OS-isolated sign-in window (${authRes.browserName}) at ${authRes.targetUrl}. Sign in once, then call repocanvas_capture_screens again to capture authenticated routes.`
            }
          ]
        };
      }
      const capRes = await captureScreensImpl({
        repoRoot: targetFolder,
        baseUrl: typeof args.baseUrl === "string" ? args.baseUrl : void 0,
        routes: Array.isArray(args.routes) ? args.routes : void 0,
        includeMobile: args.includeMobile === true,
        excludePorts
      });
      const summary = [
        `Captured ${capRes.capturedCount} screen render(s) from ${capRes.baseUrl} via ${capRes.browserName}`,
        `Manifest written: ${capRes.manifestPath}`,
        ...capRes.authRedirectCount > 0 ? [
          `Auth-gated redirects detected: ${capRes.authRedirectCount} (run with launchAuthSignIn: true to sign in once via OS-isolated profile)`
        ] : []
      ].join("\n");
      return {
        content: [{ type: "text", text: summary }]
      };
    }
    if (name === "repocanvas_get_annotations") {
      const scopeKey = getEffectiveScopeKey(args.folderPath);
      const statusFilter = args.status === "resolved" || args.status === "all" ? args.status : "open";
      const routeFilter = typeof args.routePath === "string" ? args.routePath.trim() : "";
      const store = readAnnotations(scopeKey, stateOptions);
      const filtered = store.annotations.filter((ann) => {
        if (!ann) return false;
        if (statusFilter !== "all" && ann.status !== statusFilter) return false;
        if (routeFilter && ann.routePath !== routeFilter) return false;
        return true;
      }).map((ann, index) => ({ ann, index })).sort((a, b) => {
        const aPrimary = Date.parse(a.ann.updatedAt || a.ann.createdAt || "") || 0;
        const bPrimary = Date.parse(b.ann.updatedAt || b.ann.createdAt || "") || 0;
        if (bPrimary !== aPrimary) return bPrimary - aPrimary;
        const aCreated = Date.parse(a.ann.createdAt || "") || 0;
        const bCreated = Date.parse(b.ann.createdAt || "") || 0;
        if (bCreated !== aCreated) return bCreated - aCreated;
        return b.index - a.index;
      }).map((entry) => entry.ann);
      const payload = {
        scopeKey,
        count: filtered.length,
        instruction: filtered.length > 0 ? "Apply the requested fix for each annotation below, then call repocanvas_resolve_annotation({ id, resolutionNote }) so RepoCanvas marks the pin resolved live (or repocanvas_reply_annotation({ id, message }) to ask a clarifying question on the note)." : "No matching annotations found.",
        annotations: filtered
      };
      return {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }]
      };
    }
    if (name === "repocanvas_reply_annotation") {
      const id = typeof args.id === "string" ? args.id.trim() : "";
      const message = typeof args.message === "string" ? args.message.trim() : "";
      const author = args.author === "user" ? "user" : "llm";
      const needsReply = author === "user" ? false : args.needsReply !== false;
      if (!id) {
        return {
          isError: true,
          content: [{ type: "text", text: "Annotation id is required." }]
        };
      }
      const scopeKey = getEffectiveScopeKey(args.folderPath);
      if (!message) {
        if (needsReply !== false) {
          return {
            isError: true,
            content: [{ type: "text", text: "Reply message is required." }]
          };
        }
        const cleared = updateAnnotation(scopeKey, id, { needsReply: false });
        if (!cleared) {
          return {
            isError: true,
            content: [{ type: "text", text: `Annotation "${id}" was not found for ${scopeKey}.` }]
          };
        }
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  ok: true,
                  id: cleared.annotation.id,
                  routePath: cleared.annotation.routePath,
                  needsReply: false,
                  clearedPendingReply: true,
                  threadLength: cleared.annotation.thread?.length ?? 0,
                  nextStep: "Cleared pending reply state in RepoCanvas and closed the note reply box."
                },
                null,
                2
              )
            }
          ]
        };
      }
      const authorLabel = typeof args.authorLabel === "string" && args.authorLabel.trim() ? args.authorLabel.trim() : author === "user" ? clientKind !== "unknown" ? `${formatMcpClientLabel(clientKind)} IDE` : "IDE chat" : formatMcpClientLabel(clientKind);
      const questionPostedAtMs = Date.now();
      const updated = appendAnnotationReply(
        scopeKey,
        id,
        {
          author,
          authorLabel,
          text: message,
          needsReply
        },
        stateOptions
      );
      if (!updated) {
        return {
          isError: true,
          content: [{ type: "text", text: `Annotation "${id}" was not found for ${scopeKey}.` }]
        };
      }
      const shouldWaitForReply = author === "llm" && needsReply && !supportsClaudeChannel && args.waitForReply !== false;
      if (shouldWaitForReply) {
        const rawWaitSec = Number(args.waitTimeoutSec);
        const waitTimeoutSec = Number.isFinite(rawWaitSec) ? Math.min(300, Math.max(1, rawWaitSec)) : 120;
        const receivedDispatch = await waitForMatchingDispatch({
          scopeKey,
          annotationId: id,
          timeoutSec: waitTimeoutSec,
          minCreatedAtMs: questionPostedAtMs - 1e3,
          requestId: context.requestId
        });
        if (receivedDispatch) {
          notifiedDispatchIds.add(receivedDispatch.id);
          const payload = loadDispatchPayload(scopeKey, receivedDispatch);
          const refreshedAnn = payload.annotations.find((a) => a && a.id === id) ?? updated.annotation;
          const refreshedThread = Array.isArray(refreshedAnn?.thread) ? refreshedAnn.thread : [];
          const latestUserMsg = [...refreshedThread].reverse().find((m) => m && m.author === "user");
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    ok: true,
                    id: refreshedAnn.id,
                    routePath: refreshedAnn.routePath,
                    needsReply: Boolean(refreshedAnn.needsReply),
                    message: updated.message,
                    threadLength: refreshedThread.length,
                    replyReceived: true,
                    userReply: latestUserMsg?.text || receivedDispatch.noteSummary || "",
                    dispatch: payload.dispatch,
                    annotations: payload.annotations,
                    nextStep: "The user replied inline in RepoCanvas (see userReply and annotations[0].thread above). Apply the requested fix now in THIS same chat, then call repocanvas_resolve_annotation({ id, resolutionNote })."
                  },
                  null,
                  2
                )
              }
            ]
          };
        }
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  ok: true,
                  id: updated.annotation.id,
                  routePath: updated.annotation.routePath,
                  needsReply: updated.annotation.needsReply,
                  message: updated.message,
                  threadLength: updated.annotation.thread?.length ?? 0,
                  replyReceived: false,
                  timedOut: true,
                  nextStep: `No inline RepoCanvas reply arrived within ${waitTimeoutSec}s. You can ask the user in this chat (if they answer here, call repocanvas_reply_annotation({ id: "${id}", author: "user", message: "<their answer>", needsReply: false }) to close the RepoCanvas reply box) or call repocanvas_await_notes({ folderPath: ${JSON.stringify(scopeKey)}, annotationId: "${id}" }) to keep waiting in this same chat.`
                },
                null,
                2
              )
            }
          ]
        };
      }
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                ok: true,
                id: updated.annotation.id,
                routePath: updated.annotation.routePath,
                needsReply: updated.annotation.needsReply,
                message: updated.message,
                threadLength: updated.annotation.thread?.length ?? 0,
                nextStep: needsReply ? `The user sees "Needs reply" live in RepoCanvas. Call repocanvas_await_notes({ folderPath: ${JSON.stringify(scopeKey)}, annotationId: "${id}" }) to receive their inline reply in THIS same chat. If the user answers directly in the IDE chat instead of RepoCanvas, immediately call repocanvas_reply_annotation({ id, author: "user", message: "<their answer>", needsReply: false }) so RepoCanvas closes the note reply box.` : "Synced to the note thread in RepoCanvas and closed the pending reply box."
              },
              null,
              2
            )
          }
        ]
      };
    }
    if (name === "repocanvas_resolve_annotation") {
      const id = typeof args.id === "string" ? args.id.trim() : "";
      if (!id) {
        return {
          isError: true,
          content: [{ type: "text", text: "Annotation id is required." }]
        };
      }
      const scopeKey = getEffectiveScopeKey(args.folderPath);
      const updated = resolveAnnotation(
        scopeKey,
        id,
        {
          resolvedBy: typeof args.resolvedBy === "string" && args.resolvedBy.trim() ? args.resolvedBy.trim() : "llm",
          resolutionNote: typeof args.resolutionNote === "string" ? args.resolutionNote : void 0
        },
        stateOptions
      );
      if (!updated) {
        return {
          isError: true,
          content: [{ type: "text", text: `Annotation "${id}" was not found for ${scopeKey}.` }]
        };
      }
      const remainingOpenIds = updated.annotations.filter((a) => a && a.status === "open").map((a) => a.id);
      markDispatchesResolvedForAnnotation(scopeKey, id, remainingOpenIds, stateOptions);
      return {
        content: [
          {
            type: "text",
            text: `Resolved annotation "${id}" on ${updated.annotation.routePath}${updated.annotation.resolutionNote ? `: ${updated.annotation.resolutionNote}` : ""}.`
          }
        ]
      };
    }
    if (name === "repocanvas_get_dispatch") {
      let scopeKey = getEffectiveScopeKey(args.folderPath);
      const dispatchId = typeof args.dispatchId === "string" ? args.dispatchId.trim() : "";
      let dispatch = dispatchId ? getDispatch(scopeKey, dispatchId, stateOptions) : null;
      if (!dispatch && dispatchId && !(typeof args.folderPath === "string" && args.folderPath.trim())) {
        const across = findDispatchByIdAcrossSessions(dispatchId, stateOptions);
        if (across) {
          scopeKey = across.scopeKey;
          dispatch = across.dispatch;
        }
      }
      if (!dispatch && !dispatchId) {
        const list = readDispatches(scopeKey, stateOptions).dispatches;
        const queued = list.filter((d) => d && d.status === "queued");
        const picked = list.filter((d) => d && d.status === "picked_up");
        dispatch = queued[queued.length - 1] ?? picked[picked.length - 1] ?? null;
      }
      if (!dispatch) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  scopeKey,
                  found: false,
                  dispatch: null,
                  annotations: [],
                  message: "No active RepoCanvas dispatch found."
                },
                null,
                2
              )
            }
          ]
        };
      }
      const payload = loadDispatchPayload(scopeKey, dispatch);
      return {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }]
      };
    }
    if (name === "repocanvas_await_notes") {
      const scopeKey = getEffectiveScopeKey(args.folderPath);
      const annotationId = typeof args.annotationId === "string" && args.annotationId.trim() ? args.annotationId.trim() : "";
      const rawSec = Number(args.timeoutSec);
      const clampedSec = Number.isFinite(rawSec) ? Math.min(300, Math.max(1, rawSec)) : 120;
      const receivedDispatch = await waitForMatchingDispatch({
        scopeKey,
        annotationId,
        timeoutSec: clampedSec,
        requestId: context.requestId
      });
      if (receivedDispatch) {
        notifiedDispatchIds.add(receivedDispatch.id);
        const payload = loadDispatchPayload(scopeKey, receivedDispatch);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ status: "received", ...payload }, null, 2)
            }
          ]
        };
      }
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                status: "timeout",
                scopeKey,
                ...annotationId ? { annotationId } : {},
                message: "No new RepoCanvas notes arrived before timeout. Call repocanvas_await_notes again to stay listening."
              },
              null,
              2
            )
          }
        ]
      };
    }
    if (name === "repocanvas_ack_dispatch") {
      const dispatchId = typeof args.dispatchId === "string" ? args.dispatchId.trim() : "";
      const status = args.status === "resolved" ? "resolved" : "picked_up";
      if (!dispatchId) {
        return {
          isError: true,
          content: [{ type: "text", text: "dispatchId is required." }]
        };
      }
      const scopeKey = getEffectiveScopeKey(args.folderPath);
      const updated = updateDispatch(
        scopeKey,
        dispatchId,
        {
          status,
          ...typeof args.note === "string" && args.note.trim() ? { note: args.note.trim() } : {}
        },
        stateOptions
      );
      if (!updated) {
        return {
          isError: true,
          content: [{ type: "text", text: `Dispatch "${dispatchId}" was not found for ${scopeKey}.` }]
        };
      }
      return {
        content: [
          {
            type: "text",
            text: `Updated dispatch "${dispatchId}" to ${updated.dispatch.status}.`
          }
        ]
      };
    }
    return null;
  }
  __name(handleToolCall, "handleToolCall");
  async function handleMessage(msg) {
    if (!msg || typeof msg !== "object") {
      return jsonRpcError(null, -32600, "Invalid Request");
    }
    const { id, method, params } = msg;
    const isNotification = id === void 0 || id === null;
    if (method === void 0 && !isNotification && pendingClientRequests.has(id)) {
      const pending = pendingClientRequests.get(id);
      pending?.resolve(Object.prototype.hasOwnProperty.call(msg, "result") ? msg.result : null);
      return null;
    }
    if (method === "notifications/initialized") {
      if (supportsClientRoots || typeof options.requestClientRoots === "function") {
        void refreshClientRoots();
      }
      return null;
    }
    if (method === "notifications/roots/list_changed") {
      clientRootsLoaded = false;
      void refreshClientRoots();
      return null;
    }
    if (method === "notifications/cancelled") {
      const cancelledId = params?.requestId;
      if (cancelledId !== void 0 && cancelledId !== null) {
        for (const waiter of Array.from(pendingAwaiters)) {
          if (waiter.requestId === cancelledId) {
            pendingAwaiters.delete(waiter);
            waiter.resolve(null);
          }
        }
      }
      return null;
    }
    if (method === "initialize") {
      const clientName = typeof params?.clientInfo?.name === "string" ? params.clientInfo.name.trim() : "";
      const clientVersion = typeof params?.clientInfo?.version === "string" ? params.clientInfo.version.trim() : void 0;
      clientKind = normalizeMcpClientKind(clientName);
      const rawCaps = params?.capabilities && typeof params.capabilities === "object" ? params.capabilities : {};
      const expCaps = rawCaps.experimental && typeof rawCaps.experimental === "object" ? rawCaps.experimental : {};
      supportsClaudeChannel = Boolean(
        Object.prototype.hasOwnProperty.call(expCaps, "claude/channel") || Object.prototype.hasOwnProperty.call(rawCaps, "claude/channel")
      );
      supportsClientRoots = Boolean(rawCaps.roots);
      const uiExt = rawCaps.extensions?.["io.modelcontextprotocol/ui"];
      const mimeTypes = Array.isArray(uiExt?.mimeTypes) ? uiExt.mimeTypes : null;
      supportsMcpApps = clientKind === "antigravity" || Boolean(uiExt && (!mimeTypes || mimeTypes.includes(MCP_APP_MIME_TYPE)));
      const registered = registerMcpClient(
        {
          clientId,
          pid: process.pid,
          clientName,
          clientKind,
          clientVersion,
          workspacePath: getEffectiveScopeKey(),
          capabilities: {
            supportsClaudeChannel,
            supportsResourcesSubscribe: true,
            supportsSampling: Boolean(rawCaps.sampling)
          },
          awaitingNotes: false
        },
        stateOptions
      );
      lastRegistrationMeta = {
        clientId,
        pid: process.pid,
        clientName,
        clientKind,
        clientVersion,
        capabilities: registered.capabilities,
        startedAt: registered.startedAt
      };
      currentAwaitingNotes = false;
      isRegistered = true;
      if (supportsClaudeChannel) {
        ensureDispatchWatcher(getEffectiveScopeKey());
      }
      if (!disableHeartbeat && !heartbeatTimer) {
        heartbeatTimer = setInterval(() => {
          if (!isRegistered) return;
          try {
            refreshClientRegistration();
          } catch {
          }
        }, heartbeatIntervalMs);
        heartbeatTimer.unref?.();
      }
      return jsonRpcResult(id, {
        protocolVersion: typeof params?.protocolVersion === "string" && params.protocolVersion ? params.protocolVersion : "2024-11-05",
        capabilities: {
          tools: {},
          resources: { subscribe: true, listChanged: false },
          prompts: { listChanged: false },
          experimental: { "claude/channel": {} }
        },
        instructions: 'Events arrive as <channel source="repocanvas" dispatch_id="..."> when the user clicks Send to my AI in RepoCanvas. Call repocanvas_get_dispatch({ dispatchId }) if you need extra DOM/source context, apply the fix, then call repocanvas_resolve_annotation({ id, resolutionNote }) \u2014 or call repocanvas_reply_annotation({ id, message }) to ask the user a clarifying question directly on the note. If the user answers your clarifying question directly in the IDE chat instead of inside RepoCanvas, immediately call repocanvas_reply_annotation({ id, author: "user", message: "<concise summary of their answer>", needsReply: false }) so RepoCanvas closes the note reply box live. User guides and per-IDE setup docs live at https://repocanvas.com/docs (also readable via MCP resource repocanvas://docs).',
        serverInfo: SERVER_INFO
      });
    }
    if (isRegistered && !isNotification) {
      try {
        refreshClientRegistration();
      } catch {
      }
    }
    if (method === "ping") {
      return isNotification ? null : jsonRpcResult(id, {});
    }
    if (method === "tools/list") {
      return jsonRpcResult(id, { tools: TOOLS });
    }
    if (method === "resources/list") {
      return jsonRpcResult(id, { resources: RESOURCES });
    }
    if (method === "resources/read") {
      const uri = typeof params?.uri === "string" ? params.uri.trim() : "";
      if (uri === LAUNCHER_APP_RESOURCE_URI) {
        let html = LAUNCHER_APP_HTML;
        const overridePath = typeof process.env.REPOCANVAS_MCP_APP_HTML === "string" ? process.env.REPOCANVAS_MCP_APP_HTML.trim() : "";
        if (overridePath) {
          try {
            if (fs12.existsSync(overridePath) && fs12.statSync(overridePath).isFile()) {
              const customHtml = fs12.readFileSync(overridePath, "utf8");
              if (customHtml.trim()) html = customHtml;
            }
          } catch {
          }
        }
        return jsonRpcResult(id, {
          contents: [
            {
              uri: LAUNCHER_APP_RESOURCE_URI,
              mimeType: MCP_APP_MIME_TYPE,
              text: html,
              _meta: { ui: { prefersBorder: false } }
            }
          ]
        });
      }
      if (uri === DOCS_RESOURCE_URI) {
        return jsonRpcResult(id, {
          contents: [
            {
              uri: DOCS_RESOURCE_URI,
              mimeType: "text/markdown",
              text: buildDocsMarkdownIndex(webOrigin)
            }
          ]
        });
      }
      if (uri !== INBOX_RESOURCE_URI) {
        return jsonRpcError(id, -32602, `Unknown resource URI: ${uri}`);
      }
      const scopeKey = getEffectiveScopeKey(params?.folderPath);
      const dispatches = readDispatches(scopeKey, stateOptions).dispatches;
      const openAnnotations = readAnnotations(scopeKey, stateOptions).annotations.filter(
        (a) => a && a.status === "open"
      );
      return jsonRpcResult(id, {
        contents: [
          {
            uri: INBOX_RESOURCE_URI,
            mimeType: "application/json",
            text: JSON.stringify({ scopeKey, dispatches, openAnnotations }, null, 2)
          }
        ]
      });
    }
    if (method === "resources/subscribe") {
      const uri = typeof params?.uri === "string" ? params.uri.trim() : "";
      if (uri !== INBOX_RESOURCE_URI) {
        return jsonRpcError(id, -32602, `Unknown resource URI: ${uri}`);
      }
      subscribedUris.add(uri);
      ensureDispatchWatcher(getEffectiveScopeKey(params?.folderPath));
      return jsonRpcResult(id, {});
    }
    if (method === "resources/unsubscribe") {
      const uri = typeof params?.uri === "string" ? params.uri.trim() : "";
      subscribedUris.delete(uri);
      return jsonRpcResult(id, {});
    }
    if (method === "prompts/list") {
      return jsonRpcResult(id, { prompts: PROMPTS });
    }
    if (method === "prompts/get") {
      const promptName = typeof params?.name === "string" ? params.name.trim() : "";
      const pArgs = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};
      if (promptName === "open_launcher") {
        const folderClause = typeof pArgs.folderPath === "string" && pArgs.folderPath.trim() ? `{ folderPath: "${pArgs.folderPath.trim()}" }` : "{}";
        return jsonRpcResult(id, {
          description: "Open the RepoCanvas launcher panel.",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: `Call repocanvas_launcher(${folderClause}) to display the RepoCanvas project selector and launcher.`
              }
            }
          ]
        });
      }
      if (promptName === "fix_latest_dispatch") {
        const dId = typeof pArgs.dispatchId === "string" && pArgs.dispatchId.trim() ? pArgs.dispatchId.trim() : "";
        const text = dId ? `Call repocanvas_get_dispatch({ dispatchId: "${dId}" }), apply each requested UI/code fix, then call repocanvas_resolve_annotation for each completed item.` : "Call repocanvas_get_dispatch({}), apply each requested UI/code fix, then call repocanvas_resolve_annotation for each completed item.";
        return jsonRpcResult(id, {
          description: "Fix the latest RepoCanvas AI dispatch.",
          messages: [{ role: "user", content: { type: "text", text } }]
        });
      }
      if (promptName === "fix_all_open_notes") {
        const routeClause = typeof pArgs.routePath === "string" && pArgs.routePath.trim() ? `, routePath: "${pArgs.routePath.trim()}"` : "";
        return jsonRpcResult(id, {
          description: "Fix all open RepoCanvas visual review annotations.",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: `Call repocanvas_get_annotations({ status: "open"${routeClause} }), implement every requested fix, and call repocanvas_resolve_annotation({ id, resolutionNote }) after each change.`
              }
            }
          ]
        });
      }
      if (promptName === "start_live_review_loop") {
        const folderClause = typeof pArgs.folderPath === "string" && pArgs.folderPath.trim() ? `{ folderPath: "${pArgs.folderPath.trim()}" }` : "{}";
        return jsonRpcResult(id, {
          description: "Listen continuously for Send to my AI dispatches from RepoCanvas.",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: `Start listening for RepoCanvas notes by calling repocanvas_await_notes(${folderClause}). When notes arrive, apply the requested fixes, resolve each item via repocanvas_resolve_annotation, and call repocanvas_await_notes again so live push stays active.`
              }
            }
          ]
        });
      }
      return jsonRpcError(id, -32602, `Unknown prompt: ${promptName}`);
    }
    if (method === "tools/call") {
      const toolName = typeof params?.name === "string" ? params.name : "";
      const toolArgs = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};
      try {
        const res = await handleToolCall(toolName, toolArgs, { requestId: id });
        if (!res) {
          return jsonRpcError(id, -32602, `Unknown tool: ${toolName}`);
        }
        return jsonRpcResult(id, res);
      } catch (err) {
        return jsonRpcResult(id, {
          isError: true,
          content: [
            {
              type: "text",
              text: err instanceof Error ? err.message : String(err)
            }
          ]
        });
      }
    }
    if (isNotification) {
      return null;
    }
    return jsonRpcError(id, -32601, `Method not found: ${String(method)}`);
  }
  __name(handleMessage, "handleMessage");
  async function shutdown() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    for (const waiter of Array.from(pendingAwaiters)) {
      pendingAwaiters.delete(waiter);
      waiter.resolve(null);
    }
    for (const pending of Array.from(pendingClientRequests.values())) {
      pending.resolve(null);
    }
    pendingClientRequests.clear();
    for (const entry of dispatchWatchers.values()) {
      if (entry.debounceTimer) {
        clearTimeout(entry.debounceTimer);
      }
      if (entry.watcher) {
        try {
          entry.watcher.close();
        } catch {
        }
      }
    }
    dispatchWatchers.clear();
    if (isRegistered) {
      isRegistered = false;
      try {
        unregisterMcpClient(clientId, stateOptions);
      } catch {
      }
    }
    if (activeSession) {
      await activeSession.close();
      activeSession = null;
    }
  }
  __name(shutdown, "shutdown");
  return {
    handleMessage,
    shutdown
  };
}
__name(createRepoCanvasMcpDispatcher, "createRepoCanvasMcpDispatcher");
function encodeStdioFrame(payload, framing) {
  const json = JSON.stringify(payload);
  if (framing === "content-length") {
    const len = Buffer.byteLength(json, "utf8");
    return `Content-Length: ${len}\r
\r
${json}`;
  }
  return `${json}
`;
}
__name(encodeStdioFrame, "encodeStdioFrame");
function startStdioTransport() {
  let buffer = Buffer.alloc(0);
  let framingMode = "ndjson";
  const send = /* @__PURE__ */ __name((obj) => {
    if (!obj) return;
    process.stdout.write(encodeStdioFrame(obj, framingMode));
  }, "send");
  const dispatcher = createRepoCanvasMcpDispatcher({
    sendNotification: /* @__PURE__ */ __name((obj) => send(obj), "sendNotification")
  });
  let initPromise = null;
  const dispatchParsedMessage = /* @__PURE__ */ __name((msg) => {
    const run = /* @__PURE__ */ __name(async () => {
      if (msg?.method !== "initialize" && initPromise) {
        await initPromise.catch(() => {
        });
      }
      const response = await dispatcher.handleMessage(msg);
      send(response);
    }, "run");
    const task = run().catch((err) => {
      process.stderr.write(`RepoCanvas MCP error: ${err instanceof Error ? err.message : String(err)}
`);
    });
    if (msg?.method === "initialize") {
      initPromise = task;
    }
  }, "dispatchParsedMessage");
  const processBuffer = /* @__PURE__ */ __name(() => {
    while (buffer.length > 0) {
      const headerStart = buffer.indexOf("Content-Length:");
      if (headerStart === 0) {
        framingMode = "content-length";
        const headerEndCrlf = buffer.indexOf("\r\n\r\n");
        const headerEndLf = buffer.indexOf("\n\n");
        const sepIdx = headerEndCrlf >= 0 ? headerEndCrlf : headerEndLf >= 0 ? headerEndLf : -1;
        const sepLen = headerEndCrlf >= 0 ? 4 : 2;
        if (sepIdx === -1) break;
        const headerText = buffer.subarray(0, sepIdx).toString("utf8");
        const match = headerText.match(/Content-Length:\s*(\d+)/i);
        if (!match) {
          buffer = buffer.subarray(sepIdx + sepLen);
          send(jsonRpcError(null, -32700, "Invalid Content-Length header"));
          continue;
        }
        const contentLen = Number(match[1]);
        const bodyStart = sepIdx + sepLen;
        if (buffer.length < bodyStart + contentLen) break;
        const bodyText = buffer.subarray(bodyStart, bodyStart + contentLen).toString("utf8");
        buffer = buffer.subarray(bodyStart + contentLen);
        try {
          const msg = JSON.parse(bodyText);
          dispatchParsedMessage(msg);
        } catch {
          send(jsonRpcError(null, -32700, "Parse error"));
        }
        continue;
      }
      const nlIdx = buffer.indexOf(10);
      if (nlIdx === -1) break;
      framingMode = "ndjson";
      const line = buffer.subarray(0, nlIdx).toString("utf8").trim();
      buffer = buffer.subarray(nlIdx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        dispatchParsedMessage(msg);
      } catch {
        send(jsonRpcError(null, -32700, "Parse error"));
      }
    }
  }, "processBuffer");
  process.stdin.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    processBuffer();
  });
  let shuttingDown = false;
  const cleanup = /* @__PURE__ */ __name(async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    await dispatcher.shutdown();
    process.exit(0);
  }, "cleanup");
  process.stdin.on("end", () => void cleanup());
  process.once("SIGINT", () => void cleanup());
  process.once("SIGTERM", () => void cleanup());
}
__name(startStdioTransport, "startStdioTransport");
var isEntryScript = typeof process.argv[1] === "string" && path13.basename(fileURLToPath3(import.meta.url)) === "mcpServer.mjs" && import.meta.url === pathToFileURL(path13.resolve(process.argv[1])).href;
if (isEntryScript) {
  startStdioTransport();
}

// server/cliLauncherTui.mjs
import fs13 from "node:fs";
import os8 from "node:os";
import path14 from "node:path";
import readline from "node:readline";
var RESET = "\x1B[0m";
var BOLD = "\x1B[1m";
var DIM = "\x1B[2m";
var GREEN = "\x1B[32m";
var CYAN = "\x1B[36m";
var YELLOW = "\x1B[33m";
function collectLauncherState({ cwd = process.cwd(), homeDir = os8.homedir(), stateOptions = {} } = {}) {
  const byKey = /* @__PURE__ */ new Map();
  const norm = /* @__PURE__ */ __name((p) => process.platform === "win32" || process.platform === "darwin" ? path14.resolve(p).toLowerCase() : path14.resolve(p), "norm");
  const add = /* @__PURE__ */ __name((rawPath, source) => {
    if (typeof rawPath !== "string" || !rawPath.trim()) return;
    const resolved = path14.resolve(rawPath.trim());
    const key = norm(resolved);
    if (byKey.has(key)) return;
    try {
      if (!fs13.existsSync(resolved) || !fs13.statSync(resolved).isDirectory()) return;
    } catch {
      return;
    }
    const name = path14.basename(resolved) || resolved;
    const parent = path14.basename(path14.dirname(resolved));
    byKey.set(key, {
      path: resolved,
      name,
      parentHint: parent ? `${parent}/${name}` : name,
      source
    });
  }, "add");
  if (cwd && norm(cwd) !== norm(homeDir)) {
    add(cwd, "cwd");
  }
  let liveClients = [];
  try {
    liveClients = readLiveMcpClients(stateOptions);
    for (const c of liveClients) {
      if (c?.workspacePath) add(c.workspacePath, "ide-root");
    }
  } catch {
  }
  try {
    const prefs = readPreferences({ homeDir, ...stateOptions }).preferences;
    if (prefs.lastWorkspacePath) add(prefs.lastWorkspacePath, "recent");
    if (Array.isArray(prefs.recentWorkspaces)) {
      for (const p of prefs.recentWorkspaces) add(p, "recent");
    }
  } catch {
  }
  const scratchDir = path14.join(homeDir, ".gemini", "antigravity", "scratch");
  try {
    if (fs13.existsSync(scratchDir)) {
      for (const entry of fs13.readdirSync(scratchDir, { withFileTypes: true })) {
        if (entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules") {
          add(path14.join(scratchDir, entry.name), "detected");
        }
      }
    }
  } catch {
  }
  const firstClient = liveClients[0] ?? null;
  return {
    mcpConnected: liveClients.length > 0,
    mcpLabel: firstClient ? formatMcpClientLabel(firstClient.clientKind, firstClient.clientName) : "IDE",
    projects: Array.from(byKey.values()).slice(0, 12)
  };
}
__name(collectLauncherState, "collectLauncherState");
async function runCliLauncherTui(options = {}) {
  const ports = [options.preferredPort || 4173, 4173, 5173];
  const stateOptions = options.stateOptions ?? {};
  const homeDir = options.homeDir ?? os8.homedir();
  const cwd = options.cwd ?? process.cwd();
  const refresh = /* @__PURE__ */ __name(async () => {
    const local = collectLauncherState({ cwd, homeDir, stateOptions });
    const bridge = await probeExistingLocalBridge({ ports }).catch(() => null);
    return { local, bridge };
  }, "refresh");
  let snapshot = await refresh();
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    const { local, bridge } = snapshot;
    console.log("RepoCanvas \u2014 Load your app, mark what to change, and send it straight to your AI.");
    console.log("Runs locally on 127.0.0.1 \xB7 Your code never leaves your machine.");
    console.log(
      `MCP: ${local.mcpConnected ? `Connected (${local.mcpLabel})` : "Not connected"} | ` + (bridge ? `Running ${bridge.status?.folderName || "workspace"} at ${bridge.baseUrl}/?live=1` : "Not running")
    );
    local.projects.forEach((p, idx) => {
      console.log(`  ${idx + 1}. ${p.name} (${p.path})`);
    });
    return;
  }
  let selectedIdx = 0;
  let notice = "";
  const renderScreen = /* @__PURE__ */ __name(() => {
    const { local, bridge } = snapshot;
    const runningPath = bridge?.status?.watchedPath || null;
    if (selectedIdx >= local.projects.length) {
      selectedIdx = Math.max(0, local.projects.length - 1);
    }
    process.stdout.write("\x1B[2J\x1B[H");
    process.stdout.write(
      `${BOLD}RepoCanvas${RESET}  ${local.mcpConnected ? `${GREEN}\u25CF MCP \xB7 ${local.mcpLabel}${RESET}` : `${DIM}\u25CB MCP disconnected${RESET}`}
`
    );
    process.stdout.write(
      `${DIM}Load your app, mark what to change, and send it straight to your AI.${RESET}
`
    );
    process.stdout.write(
      `${GREEN}\u{1F512} Runs locally on 127.0.0.1${RESET} ${DIM}\xB7 Your code never leaves your machine.${RESET}

`
    );
    if (bridge) {
      const runningName = bridge.status?.folderName || (runningPath ? path14.basename(runningPath) : "RepoCanvas");
      process.stdout.write(
        `${GREEN}\u25CF Running ${BOLD}${runningName}${RESET} ${CYAN}${bridge.baseUrl}/?live=1${RESET}
${DIM}   Stays running if you close this panel (press s to stop).${RESET}

`
      );
    } else {
      process.stdout.write(`${DIM}\u25CB RepoCanvas server is idle.${RESET}

`);
    }
    process.stdout.write(`${BOLD}Projects${RESET}
`);
    if (local.projects.length === 0) {
      process.stdout.write(`  ${DIM}No local projects detected. Press [o] to enter a path.${RESET}
`);
    } else {
      local.projects.forEach((proj, idx) => {
        const isSel = idx === selectedIdx;
        const isRun = Boolean(runningPath) && path14.resolve(runningPath).toLowerCase() === path14.resolve(proj.path).toLowerCase();
        const cursor = isSel ? `${CYAN}\u276F${RESET}` : " ";
        const tag = isRun ? ` ${GREEN}[Running]${RESET}` : proj.source === "ide-root" ? ` ${DIM}[Workspace]${RESET}` : "";
        process.stdout.write(
          ` ${cursor} ${isSel ? BOLD : ""}${proj.name}${RESET}${tag}  ${DIM}${proj.parentHint}${RESET}
`
        );
      });
    }
    if (notice) {
      process.stdout.write(`
${YELLOW}${notice}${RESET}
`);
    }
    process.stdout.write(
      `
${DIM}[\u2191/\u2193] Select  [Enter] Open in browser  [o] Custom path  [s] Stop  [r] Refresh  [?] Docs  [q] Close UI${RESET}
`
    );
  }, "renderScreen");
  const launchTarget = /* @__PURE__ */ __name(async (folderPath) => {
    const resolved = path14.resolve(folderPath);
    if (!fs13.existsSync(resolved) || !fs13.statSync(resolved).isDirectory()) {
      notice = `Folder not found: ${resolved}`;
      return;
    }
    savePreferences({ lastWorkspacePath: resolved }, { homeDir, ...stateOptions });
    const existing = await probeExistingLocalBridge({ ports }).catch(() => null);
    let url = "";
    if (existing) {
      await fetch(`${existing.baseUrl}/api/live/watch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folderPath: resolved, autoOpen: true })
      });
      url = `${existing.baseUrl}/?live=1`;
    } else {
      const started = await startStandaloneVisualServer({
        folderPath: resolved,
        preferredPort: options.preferredPort || 4173,
        uiOrigin: options.uiOrigin || "https://repocanvas.com",
        distDir: options.distDir
      });
      url = started.url;
    }
    const opened = await openUrlInVisualBrowser(url, { openBrowser: true });
    notice = opened.opened ? `Opened ${path14.basename(resolved)} at ${url}` : `RepoCanvas ready at ${url}`;
  }, "launchTarget");
  renderScreen();
  await new Promise((resolve) => {
    readline.emitKeypressEvents(process.stdin);
    if (process.stdin.isTTY) {
      process.stdin.setRawMode(true);
    }
    let promptingCustom = false;
    const cleanup = /* @__PURE__ */ __name(() => {
      process.stdin.removeListener("keypress", onKeypress);
      if (process.stdin.isTTY) {
        process.stdin.setRawMode(false);
      }
      resolve();
    }, "cleanup");
    const promptCustomPath = /* @__PURE__ */ __name(() => {
      promptingCustom = true;
      if (process.stdin.isTTY) process.stdin.setRawMode(false);
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question("\nEnter project folder path: ", async (answer) => {
        rl.close();
        if (process.stdin.isTTY) process.stdin.setRawMode(true);
        promptingCustom = false;
        if (answer.trim()) {
          await launchTarget(answer.trim());
          snapshot = await refresh();
        }
        renderScreen();
      });
    }, "promptCustomPath");
    const onKeypress = /* @__PURE__ */ __name(async (_str, key) => {
      if (promptingCustom) return;
      if (key?.ctrl && key.name === "c") {
        cleanup();
        return;
      }
      if (key?.name === "q" || key?.name === "escape") {
        cleanup();
        return;
      }
      if (key?.name === "up" || key?.name === "k") {
        if (snapshot.local.projects.length > 0) {
          selectedIdx = (selectedIdx - 1 + snapshot.local.projects.length) % snapshot.local.projects.length;
        }
        renderScreen();
        return;
      }
      if (key?.name === "down" || key?.name === "j") {
        if (snapshot.local.projects.length > 0) {
          selectedIdx = (selectedIdx + 1) % snapshot.local.projects.length;
        }
        renderScreen();
        return;
      }
      if (key?.name === "return" || key?.name === "enter") {
        const chosen = snapshot.local.projects[selectedIdx];
        if (chosen) {
          notice = `Opening ${chosen.name}\u2026`;
          renderScreen();
          await launchTarget(chosen.path);
          snapshot = await refresh();
        }
        renderScreen();
        return;
      }
      if (key?.name === "o") {
        promptCustomPath();
        return;
      }
      if (key?.name === "s") {
        if (snapshot.bridge) {
          await fetch(`${snapshot.bridge.baseUrl}/api/live/shutdown`, {
            method: "POST",
            signal: AbortSignal.timeout(1500)
          }).catch(() => null);
          await new Promise((r) => setTimeout(r, 150));
          notice = "Stopped RepoCanvas (MCP stays connected).";
        } else {
          notice = "RepoCanvas isn't running.";
        }
        snapshot = await refresh();
        renderScreen();
        return;
      }
      if (key?.name === "r") {
        notice = "";
        snapshot = await refresh();
        renderScreen();
        return;
      }
      if (key?.sequence === "?") {
        await openUrlInVisualBrowser("https://repocanvas.com", { openBrowser: true });
        notice = "Opened https://repocanvas.com in your browser.";
        renderScreen();
      }
    }, "onKeypress");
    process.stdin.on("keypress", onKeypress);
  });
}
__name(runCliLauncherTui, "runCliLauncherTui");

// server/openEntry.mjs
var __filename2 = fileURLToPath4(import.meta.url);
var BRIDGE_VERSION = "2.5.0";
var DEFAULT_UI_ORIGIN = "https://repocanvas.com";
var DEFAULT_DAEMON_PORT = 4173;
var HANDOFF_TOKEN_RE2 = /^[a-zA-Z0-9_-]{12,64}$/;
function sleep3(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
__name(sleep3, "sleep");
function defaultStateFilePath() {
  return resolvePermanentRuntimePaths().bridgeStatePath;
}
__name(defaultStateFilePath, "defaultStateFilePath");
function resolveRunnerOpenScriptPath() {
  try {
    const res = ensurePermanentOpenScript(__filename2);
    if (res.openScriptPath && fs14.existsSync(res.openScriptPath)) {
      return res.openScriptPath;
    }
  } catch {
  }
  return __filename2;
}
__name(resolveRunnerOpenScriptPath, "resolveRunnerOpenScriptPath");
function extractCliArgs(argv, extraArgs = globalThis.__RC_CLI_ARGS__) {
  const rest = argv.slice(1);
  let args = rest;
  if (args.length > 0) {
    const first = args[0];
    let isScriptFile = false;
    try {
      isScriptFile = fs14.existsSync(first) && fs14.statSync(first).isFile();
    } catch {
      isScriptFile = false;
    }
    if (!isScriptFile && /\.(?:m?js|cjs)$/i.test(first)) {
      try {
        const isDir = fs14.existsSync(first) && fs14.statSync(first).isDirectory();
        if (!isDir) isScriptFile = true;
      } catch {
        isScriptFile = true;
      }
    }
    if (isScriptFile) {
      args = args.slice(1);
    }
  }
  if (args[0] === "--") {
    args = args.slice(1);
  }
  const injected = Array.isArray(extraArgs) ? extraArgs.filter((entry) => typeof entry === "string" && entry.length > 0) : [];
  return injected.length > 0 ? [...injected, ...args] : args;
}
__name(extractCliArgs, "extractCliArgs");
function isSystemOrIdeBinaryDir2(dirPath, { homeDir = os9.homedir() } = {}) {
  if (!dirPath) return true;
  const resolved = path15.resolve(dirPath);
  const resolvedHome = path15.resolve(homeDir);
  if (resolved.toLowerCase() === resolvedHome.toLowerCase()) {
    return true;
  }
  const normLower = resolved.replace(/\\/g, "/").toLowerCase();
  if (normLower.includes("/appdata/local/programs/") || normLower.includes("/program files") || normLower.includes("/windows/system32") || normLower === "/applications" || normLower.startsWith("/applications/") || normLower === "/usr" || normLower.startsWith("/usr/") || normLower === "/system" || normLower.startsWith("/system/") || normLower === "/bin" || normLower === "/sbin") {
    return true;
  }
  return false;
}
__name(isSystemOrIdeBinaryDir2, "isSystemOrIdeBinaryDir");
function findProjectRootAncestor(startDir, { stopAtDir } = {}) {
  let cur = path15.resolve(startDir);
  const stopLower = stopAtDir ? path15.resolve(stopAtDir).toLowerCase() : "";
  while (cur) {
    if (stopLower && cur.toLowerCase() === stopLower) {
      break;
    }
    try {
      if (fs14.existsSync(path15.join(cur, "package.json")) || fs14.existsSync(path15.join(cur, ".git"))) {
        return cur;
      }
    } catch {
    }
    const parent = path15.dirname(cur);
    if (!parent || parent === cur) break;
    cur = parent;
  }
  return null;
}
__name(findProjectRootAncestor, "findProjectRootAncestor");
function discoverScratchProjects(homeDir = os9.homedir()) {
  const scratchDir = path15.join(homeDir, ".gemini", "antigravity", "scratch");
  const discovered = [];
  try {
    if (!fs14.existsSync(scratchDir)) return discovered;
    for (const entry of fs14.readdirSync(scratchDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") {
        continue;
      }
      const full = path15.resolve(scratchDir, entry.name);
      discovered.push({
        name: entry.name,
        path: full,
        parentHint: `scratch/${entry.name}`
      });
    }
  } catch {
  }
  return discovered;
}
__name(discoverScratchProjects, "discoverScratchProjects");
function resolveInitialProjectTarget({
  explicitFolder,
  cwd = process.cwd(),
  homeDir = os9.homedir()
} = {}) {
  const discovered = discoverScratchProjects(homeDir);
  if (typeof explicitFolder === "string" && explicitFolder.trim()) {
    const resolvedExplicit = path15.resolve(explicitFolder.trim());
    let startDir = resolvedExplicit;
    try {
      if (fs14.existsSync(resolvedExplicit) && fs14.statSync(resolvedExplicit).isFile()) {
        startDir = path15.dirname(resolvedExplicit);
      }
    } catch {
    }
    const rootAncestor = findProjectRootAncestor(startDir, { stopAtDir: homeDir });
    return {
      mode: "watch",
      folderPath: rootAncestor ?? startDir,
      discovered
    };
  }
  if (!isSystemOrIdeBinaryDir2(cwd, { homeDir })) {
    const rootAncestor = findProjectRootAncestor(cwd, { stopAtDir: homeDir });
    if (rootAncestor) {
      return {
        mode: "watch",
        folderPath: rootAncestor,
        discovered
      };
    }
    if (fs14.existsSync(path15.join(cwd, "index.html")) || fs14.existsSync(path15.join(cwd, "package.json")) || fs14.existsSync(path15.join(cwd, ".git"))) {
      return {
        mode: "watch",
        folderPath: path15.resolve(cwd),
        discovered
      };
    }
  }
  if (discovered.length === 1) {
    return {
      mode: "watch",
      folderPath: discovered[0].path,
      discovered
    };
  }
  return {
    mode: "picker",
    folderPath: "",
    discovered
  };
}
__name(resolveInitialProjectTarget, "resolveInitialProjectTarget");
function parseCliOptions(argv) {
  let folderArg = "";
  let watchPath = "";
  let uiOrigin = DEFAULT_UI_ORIGIN;
  let distDir = "";
  let preferredPort = DEFAULT_DAEMON_PORT;
  let noOpen = false;
  let once = false;
  let keepAlive = true;
  let detach = false;
  let keepAliveExplicit = false;
  let detachExplicit = false;
  let isDaemon = false;
  let isMcp = false;
  let isTuiLauncher = false;
  let install = false;
  let installOnly = false;
  let stop = false;
  let uninstall = false;
  let purge = false;
  let installedSignal = false;
  let stateFile = defaultStateFilePath();
  let handoffToken = "";
  let handoffTarget = "";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--mcp") {
      isMcp = true;
    } else if (arg === "--launcher" || arg === "launcher" || arg === "ui") {
      isTuiLauncher = true;
    } else if (arg === "--daemon") {
      isDaemon = true;
    } else if (arg === "--install") {
      install = true;
      installedSignal = true;
    } else if (arg === "--install-only") {
      install = true;
      installOnly = true;
      installedSignal = true;
    } else if (arg === "--installed") {
      installedSignal = true;
    } else if (arg === "--stop") {
      stop = true;
    } else if (arg === "--uninstall") {
      uninstall = true;
    } else if (arg === "--purge") {
      purge = true;
    } else if (arg === "--no-open") {
      noOpen = true;
    } else if (arg === "--once") {
      once = true;
    } else if (arg === "--keep-alive") {
      keepAlive = true;
      detach = false;
      keepAliveExplicit = true;
    } else if (arg === "--detach") {
      detach = true;
      keepAlive = false;
      detachExplicit = true;
    } else if (arg === "--handoff" && i + 1 < argv.length) {
      const raw = String(argv[i + 1] ?? "").trim();
      if (HANDOFF_TOKEN_RE2.test(raw)) handoffToken = raw;
      i += 1;
    } else if (arg.startsWith("--handoff=")) {
      const raw = arg.slice("--handoff=".length).trim();
      if (HANDOFF_TOKEN_RE2.test(raw)) handoffToken = raw;
    } else if (arg === "--handoff-target" && i + 1 < argv.length) {
      const raw = String(argv[i + 1] ?? "").trim().toLowerCase();
      if (raw === "ide" || raw === "browser") handoffTarget = raw;
      i += 1;
    } else if (arg.startsWith("--handoff-target=")) {
      const raw = arg.slice("--handoff-target=".length).trim().toLowerCase();
      if (raw === "ide" || raw === "browser") handoffTarget = raw;
    } else if (arg === "--origin" && i + 1 < argv.length) {
      uiOrigin = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--origin=")) {
      uiOrigin = arg.slice("--origin=".length);
    } else if (arg === "--watch" && i + 1 < argv.length) {
      watchPath = argv[i + 1];
      i += 1;
    } else if (arg === "--dist" && i + 1 < argv.length) {
      distDir = argv[i + 1];
      i += 1;
    } else if (arg === "--state-file" && i + 1 < argv.length) {
      stateFile = argv[i + 1];
      i += 1;
    } else if (arg === "--port" && i + 1 < argv.length) {
      const p = Number(argv[i + 1]);
      if (Number.isInteger(p) && p >= 0 && p <= 65535) preferredPort = p;
      i += 1;
    } else if (arg.startsWith("--port=")) {
      const p = Number(arg.slice("--port=".length));
      if (Number.isInteger(p) && p >= 0 && p <= 65535) preferredPort = p;
    } else if (!arg.startsWith("-") && !folderArg) {
      folderArg = arg;
    }
  }
  return {
    folderArg,
    watchPath,
    uiOrigin: uiOrigin.trim().replace(/\/+$/, "") || DEFAULT_UI_ORIGIN,
    distDir,
    preferredPort,
    noOpen,
    once,
    keepAlive,
    detach,
    keepAliveExplicit,
    detachExplicit,
    isDaemon,
    isMcp,
    isTuiLauncher,
    install,
    installOnly,
    stop,
    uninstall,
    purge,
    installedSignal,
    stateFile,
    handoffToken,
    handoffTarget: handoffTarget || (noOpen ? "ide" : "browser")
  };
}
__name(parseCliOptions, "parseCliOptions");
async function startProxyBridgeServer(options = {}) {
  const uiOrigin = options.uiOrigin ?? DEFAULT_UI_ORIGIN;
  const folderPath = options.watchPath || options.folderPath || void 0;
  const permanentOpenPath = options.openScriptPath || resolveRunnerOpenScriptPath();
  const launchedFromTemp = typeof options.launchedFromTemp === "boolean" ? options.launchedFromTemp : isTempLauncherPath(__filename2);
  const session = await startStandaloneVisualServer({
    ...options,
    folderPath,
    uiOrigin,
    forceRemoteUi: !options.distDir,
    bridgeVersion: BRIDGE_VERSION,
    reuseExisting: false,
    launchedFromTemp,
    openScriptPath: permanentOpenPath,
    mcpScriptPath: permanentOpenPath,
    mcpArgs: [permanentOpenPath, "--mcp"]
  });
  return session;
}
__name(startProxyBridgeServer, "startProxyBridgeServer");
function readPersistedBridgePort(stateFile) {
  const candidates = [stateFile, path15.join(os9.tmpdir(), "repocanvas-open-bridge.json")];
  const ports = [];
  for (const file of candidates) {
    if (!file) continue;
    try {
      if (!fs14.existsSync(file)) continue;
      const parsed = JSON.parse(fs14.readFileSync(file, "utf8"));
      if (Number.isInteger(parsed?.port) && parsed.port > 0) {
        ports.push(parsed.port);
      }
    } catch {
    }
  }
  return ports;
}
__name(readPersistedBridgePort, "readPersistedBridgePort");
async function probeBridgePorts(ports = [DEFAULT_DAEMON_PORT, 5173], stateFile = defaultStateFilePath()) {
  const candidatePorts = Array.from(/* @__PURE__ */ new Set([...readPersistedBridgePort(stateFile), ...ports]));
  for (const port of candidatePorts) {
    const baseUrl = `http://127.0.0.1:${port}`;
    try {
      const res = await fetch(`${baseUrl}/api/live/status`, {
        signal: AbortSignal.timeout(700)
      });
      if (!res.ok) continue;
      const data = await res.json();
      if (data && data.available === true && Array.isArray(data.suggestedProjects)) {
        return { baseUrl, port, status: data };
      }
    } catch {
    }
  }
  return null;
}
__name(probeBridgePorts, "probeBridgePorts");
function printDevServerReady({ baseUrl, suffix, folderPath, fileCount, launch }) {
  const url = `${baseUrl}${suffix}`;
  console.log(`RepoCanvas v${BRIDGE_VERSION} ready`);
  console.log(`  \u279C  Local:   ${url}`);
  if (folderPath) {
    console.log(
      `Connected workspace: ${folderPath}${typeof fileCount === "number" ? ` (${fileCount} files indexed)` : ""}`
    );
  }
  if (launch) {
    console.log(`Browser launch: ${launch.method}`);
  }
}
__name(printDevServerReady, "printDevServerReady");
function resolveGuiNodeCommand() {
  if (process.platform === "win32") return "node";
  const execPath = typeof process.execPath === "string" ? process.execPath.trim() : "";
  if (!execPath) return "node";
  const tmpDir = path15.resolve(os9.tmpdir());
  const resolvedExec = path15.resolve(execPath);
  if (resolvedExec.startsWith(tmpDir + path15.sep)) return "node";
  return resolvedExec;
}
__name(resolveGuiNodeCommand, "resolveGuiNodeCommand");
function runPermanentInstall(folderPath, stateOpts) {
  const cliRes = installCliShim({ sourceFilePath: __filename2 }, stateOpts);
  const permanentOpenPath = cliRes.openScriptPath;
  const detected = detectConfiguredMcpIdes(folderPath || void 0, {
    ...stateOpts || {},
    includeExtended: true
  });
  const installedMcp = [];
  for (const ide of detected) {
    if (!ide.detected) continue;
    if (ide.id === "goose" || ide.id === "jetbrains") continue;
    try {
      const nodeCommand = ide.id === "claude-desktop" ? resolveGuiNodeCommand() : void 0;
      const res = installMcpConfig(
        {
          ide: ide.id,
          scope: "global",
          repoRoot: folderPath || void 0,
          serverScriptPath: permanentOpenPath,
          serverArgs: [permanentOpenPath, "--mcp"],
          ...nodeCommand ? { nodeCommand } : {}
        },
        stateOpts
      );
      installedMcp.push(res);
    } catch {
    }
  }
  console.log(`RepoCanvas permanent startup installed:`);
  console.log(`  Runner:  ${permanentOpenPath}`);
  console.log(`  CLI:     ${cliRes.cliShimPath}`);
  console.log(`           ${cliRes.shellHint}`);
  if (installedMcp.length > 0) {
    console.log(`  IDE MCP: ${installedMcp.map((m) => `${m.label} (${m.configPath})`).join(", ")}`);
    for (const m of installedMcp) {
      console.log(`    \u2022 ${m.label}: ${m.restartHint}`);
    }
  } else {
    console.log("  IDE MCP: No global IDE config dirs detected yet (connect anytime inside RepoCanvas).");
  }
  console.log("  Remove anytime: repocanvas --uninstall");
  return { cliRes, installedMcp, permanentOpenPath };
}
__name(runPermanentInstall, "runPermanentInstall");
async function runStopCommand(opts) {
  const existing = await probeBridgePorts([opts.preferredPort, 5173, DEFAULT_DAEMON_PORT], opts.stateFile);
  if (!existing) {
    console.log("RepoCanvas local studio is not currently running.");
    return;
  }
  try {
    await fetch(`${existing.baseUrl}/api/live/shutdown`, {
      method: "POST",
      signal: AbortSignal.timeout(1500)
    });
    console.log(`Stopped RepoCanvas local studio at ${existing.baseUrl}.`);
  } catch {
    console.log(`Could not reach RepoCanvas studio at ${existing.baseUrl}.`);
  }
  try {
    fs14.rmSync(opts.stateFile, { force: true });
  } catch {
  }
}
__name(runStopCommand, "runStopCommand");
async function runUninstallCommand(opts = {}, stateOpts) {
  if (!stateOpts) {
    await runStopCommand(opts);
  }
  const removedMcpPaths = [];
  const cwd = process.cwd();
  for (const ideId of [
    "antigravity",
    "cursor",
    "vscode",
    "claude-code",
    "claude-desktop",
    "windsurf",
    "codex",
    "gemini-cli",
    "zed"
  ]) {
    try {
      const res = removeMcpConfig({ ide: ideId, scope: "all", repoRoot: cwd }, stateOpts);
      removedMcpPaths.push(...res.removedPaths);
    } catch {
    }
  }
  const shimRes = uninstallCliShim({ removeBinary: true }, stateOpts);
  const paths = resolvePermanentRuntimePaths(stateOpts);
  try {
    if (opts.purge) {
      fs14.rmSync(paths.stateRoot, { recursive: true, force: true });
    } else {
      fs14.rmSync(paths.bridgeStatePath, { force: true });
    }
  } catch {
  }
  console.log("RepoCanvas 1-word startup removed:");
  for (const p of [...removedMcpPaths, ...shimRes.removedPaths]) {
    console.log(`  Removed: ${p}`);
  }
  if (removedMcpPaths.length === 0 && shimRes.removedPaths.length === 0) {
    console.log("  Nothing installed was found.");
  }
  console.log(
    opts.purge ? "  Saved sessions & annotations cleared." : `  Saved project notes kept in ${paths.stateRoot}.`
  );
}
__name(runUninstallCommand, "runUninstallCommand");
async function runDaemon(opts) {
  const permanentOpenPath = resolveRunnerOpenScriptPath();
  const handoff = opts.handoffToken ? {
    token: opts.handoffToken,
    uiOrigin: opts.uiOrigin,
    target: opts.handoffTarget,
    ...opts.installedSignal ? { installed: true } : {}
  } : void 0;
  const session = await startProxyBridgeServer({
    uiOrigin: opts.uiOrigin,
    distDir: opts.distDir || void 0,
    preferredPort: opts.preferredPort,
    watchPath: opts.watchPath || void 0,
    handoff,
    openScriptPath: permanentOpenPath,
    launchedFromTemp: isTempLauncherPath(__filename2)
  });
  if (opts.stateFile) {
    try {
      fs14.mkdirSync(path15.dirname(opts.stateFile), { recursive: true });
      fs14.writeFileSync(
        opts.stateFile,
        JSON.stringify({
          pid: process.pid,
          port: session.port,
          baseUrl: session.baseUrl,
          bridgeVersion: BRIDGE_VERSION,
          startedAt: Date.now()
        }),
        "utf8"
      );
    } catch {
    }
  }
  const cleanup = /* @__PURE__ */ __name(async () => {
    await session.close();
    process.exit(0);
  }, "cleanup");
  process.once("SIGINT", () => void cleanup());
  process.once("SIGTERM", () => void cleanup());
}
__name(runDaemon, "runDaemon");
async function runLauncher(opts) {
  const target = resolveInitialProjectTarget({
    explicitFolder: opts.folderArg || opts.watchPath,
    cwd: process.cwd()
  });
  const folderPath = target.folderPath;
  const permanentOpenPath = opts.install ? runPermanentInstall(folderPath).permanentOpenPath : resolveRunnerOpenScriptPath();
  try {
    repairStaleTempMcpConfigs({
      permanentOpenScriptPath: permanentOpenPath,
      repoRoot: folderPath || void 0
    });
  } catch {
  }
  if (opts.installOnly) {
    return;
  }
  const suffix = target.mode === "watch" ? "/?live=1" : "/?picker=1";
  const handoff = opts.handoffToken ? {
    token: opts.handoffToken,
    uiOrigin: opts.uiOrigin,
    target: opts.handoffTarget,
    ...opts.installedSignal ? { installed: true } : {}
  } : void 0;
  const launchedFromTemp = isTempLauncherPath(__filename2);
  const shouldDetach = opts.detach || !opts.keepAliveExplicit && !opts.detachExplicit && !launchedFromTemp && !Array.isArray(globalThis.__RC_CLI_ARGS__);
  if (opts.once) {
    const session = await startProxyBridgeServer({
      uiOrigin: opts.uiOrigin,
      distDir: opts.distDir || void 0,
      preferredPort: opts.preferredPort,
      watchPath: folderPath || void 0,
      handoff,
      openScriptPath: permanentOpenPath,
      launchedFromTemp
    });
    const url2 = `${session.baseUrl}${suffix}`;
    const launch2 = await openUrlInVisualBrowser(url2, { openBrowser: !opts.noOpen });
    printDevServerReady({
      port: session.port,
      baseUrl: session.baseUrl,
      suffix,
      folderPath,
      fileCount: session.fileCount,
      launch: launch2
    });
    await session.close();
    return;
  }
  const existing = await probeBridgePorts([opts.preferredPort, 5173], opts.stateFile);
  if (existing) {
    if (existing.port === opts.preferredPort && existing.status.bridgeVersion !== BRIDGE_VERSION) {
      try {
        await fetch(`${existing.baseUrl}/api/live/shutdown`, {
          method: "POST",
          signal: AbortSignal.timeout(500)
        });
        await sleep3(120);
      } catch {
      }
    } else {
      let fileCount;
      if (folderPath) {
        const watchRes = await fetch(`${existing.baseUrl}/api/live/watch`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            folderPath,
            autoOpen: true,
            ...handoff ? { handoff } : {}
          }),
          signal: AbortSignal.timeout(4e3)
        });
        if (watchRes.ok) {
          try {
            const snap = await watchRes.json();
            if (Array.isArray(snap?.files)) fileCount = snap.files.length;
          } catch {
          }
        }
      } else {
        await fetch(`${existing.baseUrl}/api/live/unwatch`, {
          method: "POST",
          signal: AbortSignal.timeout(1500)
        });
        if (handoff) {
          await fetch(`${existing.baseUrl}/api/live/handoff-arm`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ handoff }),
            signal: AbortSignal.timeout(1500)
          }).catch(() => void 0);
        }
      }
      const url2 = `${existing.baseUrl}${suffix}`;
      const launch2 = await openUrlInVisualBrowser(url2, { openBrowser: !opts.noOpen });
      printDevServerReady({
        port: existing.port,
        baseUrl: existing.baseUrl,
        suffix,
        folderPath,
        fileCount,
        launch: launch2
      });
      process.exit(0);
    }
  }
  try {
    fs14.rmSync(opts.stateFile, { force: true });
  } catch {
  }
  if (!shouldDetach) {
    const session = await startProxyBridgeServer({
      uiOrigin: opts.uiOrigin,
      distDir: opts.distDir || void 0,
      preferredPort: opts.preferredPort,
      watchPath: folderPath || void 0,
      handoff,
      openScriptPath: permanentOpenPath,
      launchedFromTemp
    });
    if (opts.stateFile) {
      try {
        fs14.mkdirSync(path15.dirname(opts.stateFile), { recursive: true });
        fs14.writeFileSync(
          opts.stateFile,
          JSON.stringify({
            pid: process.pid,
            port: session.port,
            baseUrl: session.baseUrl,
            bridgeVersion: BRIDGE_VERSION,
            startedAt: Date.now()
          }),
          "utf8"
        );
      } catch {
      }
    }
    const url2 = `${session.baseUrl}${suffix}`;
    const launch2 = await openUrlInVisualBrowser(url2, { openBrowser: !opts.noOpen });
    printDevServerReady({
      port: session.port,
      baseUrl: session.baseUrl,
      suffix,
      folderPath,
      fileCount: session.fileCount,
      launch: launch2
    });
    console.log("Press Ctrl+C to stop (keep this running while using RepoCanvas).");
    const cleanup = /* @__PURE__ */ __name(async () => {
      await session.close();
      process.exit(0);
    }, "cleanup");
    process.once("SIGINT", () => void cleanup());
    process.once("SIGTERM", () => void cleanup());
    return;
  }
  const daemonArgs = [
    permanentOpenPath,
    "--daemon",
    "--port",
    String(opts.preferredPort),
    "--origin",
    opts.uiOrigin,
    "--state-file",
    opts.stateFile,
    ...folderPath ? ["--watch", folderPath] : [],
    ...opts.distDir ? ["--dist", opts.distDir] : [],
    ...opts.installedSignal ? ["--installed"] : [],
    ...opts.handoffToken ? ["--handoff", opts.handoffToken, "--handoff-target", opts.handoffTarget] : []
  ];
  const child = spawn6(process.execPath, daemonArgs, {
    detached: true,
    stdio: "ignore",
    windowsHide: true
  });
  child.unref();
  let baseUrl = `http://127.0.0.1:${opts.preferredPort}`;
  let ready = false;
  const deadline = Date.now() + 4500;
  while (Date.now() < deadline) {
    let candidatePort = opts.preferredPort;
    try {
      if (fs14.existsSync(opts.stateFile)) {
        const raw = JSON.parse(fs14.readFileSync(opts.stateFile, "utf8"));
        if (typeof raw.port === "number" && raw.port > 0) {
          candidatePort = raw.port;
        }
      }
    } catch {
    }
    baseUrl = `http://127.0.0.1:${candidatePort}`;
    try {
      const res = await fetch(`${baseUrl}/api/live/status`, {
        signal: AbortSignal.timeout(400)
      });
      if (res.ok) {
        ready = true;
        break;
      }
    } catch {
    }
    await sleep3(60);
  }
  if (!ready) {
    throw new Error("RepoCanvas local bridge daemon did not become ready in time.");
  }
  const url = `${baseUrl}${suffix}`;
  const actualPort = Number(new URL(baseUrl).port) || opts.preferredPort;
  const launch = await openUrlInVisualBrowser(url, { openBrowser: !opts.noOpen });
  printDevServerReady({
    port: actualPort,
    baseUrl,
    suffix,
    folderPath,
    launch
  });
  process.exit(0);
}
__name(runLauncher, "runLauncher");
async function main() {
  const rawArgs = extractCliArgs(process.argv);
  const opts = parseCliOptions(rawArgs);
  if (opts.isMcp) {
    resolveRunnerOpenScriptPath();
    startStdioTransport();
    return;
  }
  if (opts.isTuiLauncher) {
    await runCliLauncherTui({
      preferredPort: opts.preferredPort,
      uiOrigin: opts.uiOrigin,
      distDir: opts.distDir
    });
    return;
  }
  if (opts.uninstall) {
    await runUninstallCommand(opts);
    return;
  }
  if (opts.stop) {
    await runStopCommand(opts);
    return;
  }
  if (opts.isDaemon) {
    await runDaemon(opts);
  } else {
    await runLauncher(opts);
  }
}
__name(main, "main");
if (!globalThis.__REPOCANVAS_LIB_ONLY__) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
export {
  buildCspHeader,
  extractCliArgs,
  isSystemOrIdeBinaryDir2 as isSystemOrIdeBinaryDir,
  parseCliOptions,
  resolveInitialProjectTarget,
  runPermanentInstall,
  runUninstallCommand,
  startProxyBridgeServer
};
