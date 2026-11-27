import { loadEnv } from 'vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSupabaseConfig } from '../src/lib/supabaseConfig.ts';

export interface HealthCheck { name: string; ok: boolean; detail: string; status?: number }
export interface HealthReport { projectUrl: string; ready: boolean; checks: HealthCheck[] }

// This probe never supplies real credentials or writes application records.
export async function checkSupabase(url: string, key: string, _origin = 'http://localhost:5173', requestFetch: typeof fetch = fetch): Promise<HealthReport> {
  const config = parseSupabaseConfig(url, key);
  const checks: HealthCheck[] = [];
  if (!config.isConfigured) return { projectUrl: config.url, ready: false, checks: [{ name: 'Configuration', ok: false, detail: 'Set a valid VITE_SUPABASE_URL and public VITE_SUPABASE_ANON_KEY.' }] };
  const probe = async (path: string, init: RequestInit = {}) => {
    const response = await requestFetch(`${config.url}${path}`, { ...init, headers: { apikey: config.key, Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json', ...init.headers }, signal: AbortSignal.timeout(15000) });
    const body: unknown = await response.json().catch(() => null);
    return { response, body };
  };
  const run = async (name: string, inspect: () => Promise<Omit<HealthCheck, 'name'>>) => {
    try { checks.push({ name, ...await inspect() }); }
    catch { checks.push({ name, ok: false, detail: 'Request failed or timed out. Check project availability and network access.' }); }
  };
  await run('Database schema', async () => {
    const { response, body } = await probe('/rest/v1/rpc/app_version');
    return { ok: response.ok && body === 4, status: response.status, detail: response.ok && body === 4 ? 'Workflow schema version 4 is installed.' : 'Apply supabase/schema.sql, or supabase/migrations/202611270001_finder_delete_and_accept_claim.sql for an existing v3 installation.' };
  });
  await run('Public listings', async () => {
    const { response } = await probe('/rest/v1/listings?select=id&limit=0');
    return { ok: response.ok, status: response.status, detail: response.ok ? 'The public key can read the listing projection.' : 'Check the public key, listing schema, and row-level security grants.' };
  });
  await run('Google authentication', async () => {
    const { response, body } = await probe('/auth/v1/settings');
    const settings = body as { external?: { google?: boolean }; disable_signup?: boolean } | null;
    const ok = response.ok && settings?.external?.google === true && settings?.disable_signup === false;
    return { ok, status: response.status, detail: ok ? 'Google OAuth sign-in is enabled.' : 'Enable the Google provider and allow OAuth signups in Supabase Auth.' };
  });
  return { projectUrl: config.url, ready: checks.every((check) => check.ok), checks };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const env = loadEnv('development', process.cwd(), 'VITE_');
  const originIndex = process.argv.indexOf('--origin');
  const origin = originIndex >= 0 ? process.argv[originIndex + 1] : 'http://localhost:5173';
  try {
    if (!origin || new URL(origin).origin !== origin) throw new Error('Pass an exact origin, such as http://localhost:5173, after --origin.');
    const report = await checkSupabase(env.VITE_SUPABASE_URL || '', env.VITE_SUPABASE_ANON_KEY || '', origin);
    console.log(`Supabase project: ${report.projectUrl || '(not configured)'}`);
    for (const check of report.checks) console.log(`${check.ok ? 'PASS' : 'PENDING'} ${check.name}: ${check.detail}${check.status ? ` (HTTP ${check.status})` : ''}`);
    console.log('Google/Okta SSO redirect, authenticated writes, and role isolation require live browser verification.');
    process.exitCode = report.ready ? 0 : 1;
  } catch (error) { console.error(error instanceof Error ? error.message : 'Could not inspect Supabase.'); process.exitCode = 1; }
}
