import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function prepareSupabase(root: string, destination = resolve(root, 'deployment/supabase')) {
  const legacyUpgradeName = '202611170001_secure_workflows.sql';
  const oauthUpgradeName = '202611260001_google_oauth_sessions.sql';
  const v4UpgradeName = '202611270001_finder_delete_and_accept_claim.sql';
  const [schema, legacyUpgrade, oauthUpgrade, v4Upgrade] = await Promise.all([
    readFile(resolve(root, 'supabase/schema.sql'), 'utf8'),
    readFile(resolve(root, 'supabase/migrations', legacyUpgradeName), 'utf8'),
    readFile(resolve(root, 'supabase/migrations', oauthUpgradeName), 'utf8'),
    readFile(resolve(root, 'supabase/migrations', v4UpgradeName), 'utf8'),
  ]);
  const files = {
    'schema.sql': schema,
    [legacyUpgradeName]: legacyUpgrade,
    [oauthUpgradeName]: oauthUpgrade,
    [v4UpgradeName]: v4Upgrade,
  };
  await mkdir(destination, { recursive: true });
  const manifest: Record<string, { sha256: string; bytes: number }> = {};
  for (const [name, content] of Object.entries(files)) {
    await writeFile(resolve(destination, name), content);
    manifest[name] = { sha256: createHash('sha256').update(content).digest('hex'), bytes: Buffer.byteLength(content) };
  }
  await writeFile(resolve(destination, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  await writeFile(resolve(destination, 'README.txt'), `SpartanTrace Supabase deployment package\n\nGenerated only from repository source. No .env or API keys are included.\n\n1. In the project's SQL Editor, run schema.sql for a fresh install, ${v4UpgradeName} to upgrade a v3 installation, ${oauthUpgradeName} for a v2 installation, or ${legacyUpgradeName} if upgrading from the original tables.\n2. In Supabase Auth -> Providers, enable Google and enter your Google OAuth Client ID and Client Secret.\n3. In Supabase Auth -> URL Configuration, add your app origin(s) (e.g. http://localhost:5173 and http://127.0.0.1:5173) to Redirect URLs.\n4. Run npm run supabase:check to verify public readiness.\n\nThe migrations preserve records, replace permissive policies, and install server-authorized transactional workflows. Review them before running against an existing project. See docs/SUPABASE_SETUP.md in the repository for full instructions.\n`);
  return { destination, manifest };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const result = await prepareSupabase(process.cwd());
  console.log(`Prepared ${relative(process.cwd(), result.destination)} with schema, upgrade migrations, instructions, and SHA-256 manifest. No hosted changes were made.`);
}
