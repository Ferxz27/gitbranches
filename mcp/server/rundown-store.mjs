/**
 * Configurable Morning Rundown snapshot store & live-portfolio blocker merger.
 * Strictly validates YYYY-MM-DD dates (prevents path traversal), supports any
 * user-configured dataDir and IANA timezone, computes day-over-day diffs, and
 * merges live GitBranches portfolio health in read-only mode.
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { DEFAULT_RUNDOWN_DIR, isValidTimezone } from '../../src/config.mjs';

export { DEFAULT_RUNDOWN_DIR };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const BlockerSchema = z.object({
  title: z.string().min(1).max(240),
  severity: z.enum(['high', 'medium', 'low']).default('medium'),
  source: z.string().max(60).default('portfolio'),
  detail: z.string().max(400).optional(),
  url: z.string().url().optional()
});

export const AgendaItemSchema = z.object({
  title: z.string().min(1).max(200),
  start: z.string().min(1).max(40),
  end: z.string().max(40).optional(),
  clash: z.boolean().default(false),
  location: z.string().max(160).optional(),
  url: z.string().url().optional()
});

export const EmailItemSchema = z.object({
  subject: z.string().min(1).max(240),
  from: z.string().min(1).max(160),
  urgent: z.boolean().default(false),
  snippet: z.string().max(320).optional(),
  receivedAt: z.string().max(60).optional(),
  url: z.string().url().optional()
});

export const GithubItemSchema = z.object({
  repo: z.string().min(1).max(140),
  number: z.number().int().positive(),
  kind: z.enum(['pr', 'issue']).default('pr'),
  title: z.string().min(1).max(240),
  state: z.string().max(40).default('open'),
  author: z.string().max(80).optional(),
  critical: z.boolean().default(false),
  url: z.string().url().optional()
});

export const NotionItemSchema = z.object({
  title: z.string().min(1).max(240),
  due: z.string().max(40).optional(),
  status: z.string().max(60).optional(),
  url: z.string().url().optional()
});

export const NextActionSchema = z.object({
  title: z.string().min(1).max(240),
  reason: z.string().max(400).optional(),
  project: z.string().max(80).optional()
});

export const SnapshotInputSchema = z.object({
  date: z.string().regex(DATE_RE, 'La fecha debe tener formato YYYY-MM-DD'),
  generatedAt: z.string().optional(),
  summary: z.string().max(2000).default(''),
  blockers: z.array(BlockerSchema).default([]),
  agenda: z.array(AgendaItemSchema).default([]),
  emails: z.array(EmailItemSchema).default([]),
  github: z.array(GithubItemSchema).default([]),
  notion: z.array(NotionItemSchema).default([]),
  nextAction: NextActionSchema.nullable().optional(),
  notes: z.string().max(1000).optional()
});

export function getTodayDateIso(now = new Date(), timezone = null) {
  const tz = isValidTimezone(timezone)
    ? timezone
    : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  return formatter.format(now);
}

function assertSafeDate(date) {
  if (typeof date !== 'string' || !DATE_RE.test(date)) {
    throw new Error(`Fecha inválida "${date}". Se espera formato YYYY-MM-DD.`);
  }
}

function snapshotFilePath(dataDir, date) {
  assertSafeDate(date);
  return join(resolve(dataDir), `${date}.json`);
}

export function listSnapshotDates(dataDir = DEFAULT_RUNDOWN_DIR) {
  const dir = resolve(dataDir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => /^\d{4}-\d{2}-\d{2}\.json$/.test(name))
    .map((name) => name.slice(0, 10))
    .sort((a, b) => b.localeCompare(a));
}

export function loadSnapshotByDate(dataDir = DEFAULT_RUNDOWN_DIR, date) {
  if (!date) return null;
  const filePath = snapshotFilePath(dataDir, date);
  if (!existsSync(filePath)) return null;
  try {
    const raw = JSON.parse(readFileSync(filePath, 'utf8'));
    return SnapshotInputSchema.parse(raw);
  } catch {
    return null;
  }
}

export function saveSnapshot(dataDir = DEFAULT_RUNDOWN_DIR, input) {
  const parsed = SnapshotInputSchema.parse({
    ...input,
    generatedAt: input?.generatedAt || new Date().toISOString()
  });
  const dir = resolve(dataDir);
  mkdirSync(dir, { recursive: true });

  const filePath = snapshotFilePath(dir, parsed.date);
  const serialized = JSON.stringify(parsed, null, 2);
  writeFileSync(filePath, serialized, 'utf8');
  writeFileSync(join(dir, 'latest.json'), serialized, 'utf8');
  return parsed;
}

export function computeSnapshotDiff(current, previous) {
  if (!current || !previous) return null;
  const prevBlockerTitles = new Set((previous.blockers || []).map((b) => b.title));
  const currBlockerTitles = new Set((current.blockers || []).map((b) => b.title));

  return {
    previousDate: previous.date,
    deltas: {
      blockers: (current.blockers?.length || 0) - (previous.blockers?.length || 0),
      agenda: (current.agenda?.length || 0) - (previous.agenda?.length || 0),
      emails: (current.emails?.length || 0) - (previous.emails?.length || 0),
      github: (current.github?.length || 0) - (previous.github?.length || 0),
      notion: (current.notion?.length || 0) - (previous.notion?.length || 0)
    },
    newBlockers: (current.blockers || [])
      .filter((b) => !prevBlockerTitles.has(b.title))
      .map((b) => b.title),
    resolvedBlockers: (previous.blockers || [])
      .filter((b) => !currBlockerTitles.has(b.title))
      .map((b) => b.title)
  };
}

export function extractLiveBlockers(portfolio) {
  if (!portfolio?.projects) return [];
  const blockers = [];
  for (const project of portfolio.projects) {
    const name = project.shortName || project.folder;
    if (project.diverged) {
      blockers.push({
        title: `${name}: ramas divergentes frente a ${project.rootBranch || 'main'}`,
        severity: 'high',
        source: 'gitbranches-live',
        detail: `Flujo: ${project.primaryAgent} · ${project.totalDirty} cambios sin commit · Avance ${project.progressPercent}%`
      });
    } else if (project.totalDirty > 0) {
      blockers.push({
        title: `${name}: ${project.totalDirty} cambios locales pendientes`,
        severity: 'medium',
        source: 'gitbranches-live',
        detail: `Flujo: ${project.primaryAgent} · Avance ${project.progressPercent}%`
      });
    }
  }
  return blockers;
}

export function buildRundownPayload({
  dataDir = DEFAULT_RUNDOWN_DIR,
  date = null,
  timezone = null,
  sources = ['github', 'notion', 'gmail', 'calendar'],
  workflowPreset = 'default',
  workspaceLabel = '',
  loadPortfolio = null
} = {}) {
  const availableDates = listSnapshotDates(dataDir);
  const targetDate = date && DATE_RE.test(date) ? date : availableDates[0] || null;
  const snapshot = targetDate ? loadSnapshotByDate(dataDir, targetDate) : null;

  const prevDate = targetDate
    ? availableDates.find((d) => d < targetDate) || null
    : null;
  const previousSnapshot = prevDate ? loadSnapshotByDate(dataDir, prevDate) : null;
  const diff = computeSnapshotDiff(snapshot, previousSnapshot);

  let livePortfolio = null;
  let portfolioError = null;
  if (typeof loadPortfolio === 'function') {
    try {
      livePortfolio = loadPortfolio();
    } catch (err) {
      portfolioError = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    today: getTodayDateIso(new Date(), timezone),
    timezone: isValidTimezone(timezone) ? timezone : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    sources,
    workflowPreset,
    workspaceLabel,
    selectedDate: targetDate,
    availableDates,
    snapshot,
    diff,
    livePortfolio,
    liveBlockers: extractLiveBlockers(livePortfolio),
    portfolioError,
    fetchedAt: new Date().toISOString()
  };
}
