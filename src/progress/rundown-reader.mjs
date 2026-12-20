/**
 * Zero-dependency read-only Morning Rundown snapshot reader for the Web Dashboard.
 * Reads `latest.json` (or newest `YYYY-MM-DD.json`) from `rundown.dataDir`.
 * Returns `null` cleanly if disabled, missing, unreadable, or malformed.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SNAPSHOT_FILE_RE = /^(\d{4}-\d{2}-\d{2})\.json$/;

function safeReadJson(filePath) {
  try {
    if (!existsSync(filePath)) return null;
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function normalizeSnapshot(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.date !== 'string' || !DATE_RE.test(raw.date)) return null;

  const nextAction =
    raw.nextAction && typeof raw.nextAction === 'object' && typeof raw.nextAction.title === 'string' && raw.nextAction.title.trim()
      ? {
          title: raw.nextAction.title.trim(),
          reason: typeof raw.nextAction.reason === 'string' ? raw.nextAction.reason : '',
          project: typeof raw.nextAction.project === 'string' ? raw.nextAction.project : ''
        }
      : null;

  return {
    date: raw.date,
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : null,
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    blockers: safeArray(raw.blockers).filter((b) => b && typeof b.title === 'string' && b.title.trim()),
    agenda: safeArray(raw.agenda).filter((a) => a && typeof a.title === 'string' && a.title.trim()),
    emails: safeArray(raw.emails).filter((e) => e && typeof e.subject === 'string' && e.subject.trim()),
    github: safeArray(raw.github).filter((g) => g && typeof g.title === 'string' && g.title.trim()),
    notion: safeArray(raw.notion).filter((n) => n && typeof n.title === 'string' && n.title.trim()),
    nextAction
  };
}

function listAvailableDates(dataDir) {
  try {
    return readdirSync(dataDir)
      .map((name) => {
        const m = name.match(SNAPSHOT_FILE_RE);
        return m ? m[1] : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a));
  } catch {
    return [];
  }
}

function computeDiff(current, previous) {
  if (!current || !previous) return null;
  const prevTitles = new Set(previous.blockers.map((b) => b.title));
  const currTitles = new Set(current.blockers.map((b) => b.title));
  return {
    previousDate: previous.date,
    newBlockers: current.blockers.filter((b) => !prevTitles.has(b.title)).map((b) => b.title),
    resolvedBlockers: previous.blockers.filter((b) => !currTitles.has(b.title)).map((b) => b.title)
  };
}

export function readLatestRundownSnapshot(rundownConfig) {
  if (!rundownConfig || rundownConfig.enabled === false || !rundownConfig.dataDir) {
    return null;
  }

  const dataDir = resolve(String(rundownConfig.dataDir));
  if (!existsSync(dataDir)) return null;

  const availableDates = listAvailableDates(dataDir);
  const latestFile = join(dataDir, 'latest.json');
  let raw = safeReadJson(latestFile);

  if (!raw && availableDates.length > 0) {
    raw = safeReadJson(join(dataDir, `${availableDates[0]}.json`));
  }

  const snapshot = normalizeSnapshot(raw);
  if (!snapshot) return null;

  const prevDate = availableDates.find((d) => d < snapshot.date) || null;
  const prevRaw = prevDate ? safeReadJson(join(dataDir, `${prevDate}.json`)) : null;
  const previousSnapshot = normalizeSnapshot(prevRaw);

  return {
    date: snapshot.date,
    timezone: typeof rundownConfig.timezone === 'string' ? rundownConfig.timezone : 'UTC',
    snapshot,
    diff: computeDiff(snapshot, previousSnapshot),
    availableDatesCount: availableDates.length
  };
}
