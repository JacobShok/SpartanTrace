import { test, expect } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { checkSupabase } from '../scripts/supabase-check.ts';
import { prepareSupabase } from '../scripts/supabase-prepare.ts';

const key = 'sb_publishable_test_only';
function healthyTransport(calls: {path: string; init?: RequestInit}[]): typeof fetch {
  return async (input, init) => {
    const path = new URL(String(input)).pathname;
    calls.push({path,init});
    if (path.endsWith('app_version')) return Response.json(4);
    if (path.endsWith('/listings')) return Response.json([]);
    if (path.endsWith('/settings')) return Response.json({external:{google:true},disable_signup:false});
    return Response.json({error:'Unexpected endpoint'},{status:404});
  };
}
test('public readiness probe checks schema/listings/Google Auth without attempting a login or mutation', async () => {
  const calls: {path:string; init?:RequestInit}[]=[];
  const report=await checkSupabase('https://project.supabase.co/',key,undefined,healthyTransport(calls));
  expect(report.ready).toBe(true); expect(report.checks).toHaveLength(3);
  expect(calls.every((call)=>!call.init?.method || call.init.method==='GET')).toBe(true);
  expect(JSON.stringify(report)).not.toContain(key);
});
test('old schema and disabled Google provider remain pending even if listings are readable', async () => {
  const healthy=healthyTransport([]);
  const report=await checkSupabase('https://project.supabase.co',key,undefined,async(input,init)=>{
    if (String(input).includes('app_version')) return Response.json(2);
    if (String(input).includes('/settings')) return Response.json({external:{google:false},disable_signup:false});
    return healthy(input,init);
  });
  expect(report.ready).toBe(false);
  expect(report.checks.filter((check)=>!check.ok).map((check)=>check.name)).toEqual(['Database schema','Google authentication']);
});
test('diagnostic errors never expose transport credentials', async () => {
  const report=await checkSupabase('https://project.supabase.co',key,undefined,async()=>{throw new Error(key);});
  expect(report.ready).toBe(false);expect(JSON.stringify(report)).not.toContain(key);
});
test('deployment package is self-contained, reproducible, and excludes local configuration', async () => {
  const directory=await mkdtemp(join(tmpdir(),'spartantrace-deploy-'));
  try {
    const prepared=await prepareSupabase(process.cwd(),directory);
    expect(Object.keys(prepared.manifest).sort()).toEqual([
      '202611170001_secure_workflows.sql',
      '202611260001_google_oauth_sessions.sql',
      '202611270001_finder_delete_and_accept_claim.sql',
      'schema.sql',
    ]);
    for (const [name,metadata] of Object.entries(prepared.manifest)) {
      const bytes=await readFile(join(directory,name));
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(metadata.sha256);
    }
    const instructions = await readFile(join(directory, 'README.txt'), 'utf8');
    expect(instructions).toContain('Google');
    expect(instructions).toContain('202611260001_google_oauth_sessions.sql');
  } finally { await rm(directory,{recursive:true,force:true}); }
});
