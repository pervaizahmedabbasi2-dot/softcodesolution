#!/usr/bin/env node
import 'dotenv/config';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { evaluateDeploymentReadiness } from '../backend/ops/deployment_readiness.js';

const args = new Set(process.argv.slice(2));
const jsonMode = args.has('--json');
const strictMode = args.has('--strict');
const rootDir = path.resolve('.');

function checkSchemaFile(relPath, requiredTokens = []) {
  const fullPath = path.join(rootDir, relPath);
  if (!fs.existsSync(fullPath)) {
    return { path: relPath, exists: false, sizeBytes: 0, missingTokens: requiredTokens, ok: false };
  }
  const sql = fs.readFileSync(fullPath, 'utf8');
  const missingTokens = requiredTokens.filter((tok) => !sql.includes(tok));
  return {
    path: relPath,
    exists: true,
    sizeBytes: Buffer.byteLength(sql, 'utf8'),
    missingTokens,
    ok: sql.trim().length > 0 && missingTokens.length === 0
  };
}

function collectAllSchemaFiles() {
  const backendDir = path.join(rootDir, 'backend');
  const files = [];
  if (!fs.existsSync(backendDir)) return files;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.sql')) files.push(path.relative(rootDir, full));
    }
  };
  walk(backendDir);
  return files.sort();
}

function parsePgTarget(env) {
  const dbUrl = String(env.DATABASE_URL || '').trim();
  if (dbUrl) {
    try {
      const u = new URL(dbUrl);
      return {
        configured: true,
        host: u.hostname,
        port: Number(u.port || 5432),
        database: u.pathname.replace(/^\//, '') || 'postgres',
        sslMode: u.searchParams.get('sslmode') || String(env.PGSSLMODE || '').trim() || 'prefer'
      };
    } catch {
      return { configured: false, invalidUrl: true };
    }
  }
  const host = String(env.PGHOST || '').trim();
  const database = String(env.PGDATABASE || '').trim();
  const user = String(env.PGUSER || '').trim();
  if (host && database && user) {
    return {
      configured: true,
      host,
      port: Number(env.PGPORT || 5432),
      database,
      sslMode: String(env.PGSSLMODE || '').trim() || 'prefer'
    };
  }
  return { configured: false };
}

function testTcpReachability(host, port, timeoutMs = 2000) {
  return new Promise((resolve) => {
    if (!host || !port) return resolve({ reachable: false, skipped: true });
    const socket = net.createConnection({ host, port });
    const started = Date.now();
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch {}
      resolve({ ...result, durationMs: Math.max(1, Date.now() - started) });
    };
    socket.setTimeout(timeoutMs);
    socket.on('connect', () => finish({ reachable: true, skipped: false }));
    socket.on('timeout', () => finish({ reachable: false, skipped: false, reason: 'TCP connect timeout' }));
    socket.on('error', (err) => finish({ reachable: false, skipped: false, reason: err?.message || 'TCP error' }));
  });
}

async function main() {
  const cloudSchema = checkSchemaFile('backend/auth/database/cloud_schema.sql', [
    'CREATE TABLE IF NOT EXISTS tenants',
    'CREATE TABLE IF NOT EXISTS auth_users',
    'CREATE TABLE IF NOT EXISTS local_school_payment_transactions',
    'ENABLE ROW LEVEL SECURITY'
  ]);
  const schoolPgSchema = checkSchemaFile('backend/school_business/school_postgres_schema.sql', [
    'CREATE TABLE IF NOT EXISTS local_school_workspaces',
    'CREATE TABLE IF NOT EXISTS local_school_live_recordings',
    'ENABLE ROW LEVEL SECURITY'
  ]);
  const platformSchema = checkSchemaFile('backend/softcodesolution_platform/platform_schema.sql', [
    'CREATE TABLE IF NOT EXISTS platform_business_types',
    'CREATE TABLE IF NOT EXISTS platform_webhooks'
  ]);

  const allSchemas = collectAllSchemaFiles();
  const readiness = evaluateDeploymentReadiness({ env: process.env, rootDir });
  const pgTarget = parsePgTarget(process.env);
  let tcpCheck = { reachable: false, skipped: true, reason: 'PostgreSQL target not configured in .env' };

  if (pgTarget.configured && pgTarget.host) {
    tcpCheck = await testTcpReachability(pgTarget.host, pgTarget.port);
  }

  const schemasOk = cloudSchema.ok && schoolPgSchema.ok && platformSchema.ok;
  const hasRedChecks = readiness.counts.red > 0 || !schemasOk || Boolean(pgTarget.invalidUrl);
  const passStrict = !hasRedChecks && readiness.readyForProduction && (!pgTarget.configured || tcpCheck.reachable);

  const summary = {
    ok: strictMode ? passStrict : !hasRedChecks,
    strictMode,
    checkedAt: readiness.checkedAt,
    overallStatus: hasRedChecks ? 'missing' : readiness.overallStatus,
    readyForProduction: readiness.readyForProduction,
    schemas: {
      totalSqlFiles: allSchemas.length,
      schemasOk,
      core: [cloudSchema, schoolPgSchema, platformSchema]
    },
    postgresTarget: {
      ...pgTarget,
      tcpCheck
    },
    readiness
  };

  if (jsonMode) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`[SoftCode PostgreSQL & Storage Preflight] Overall: ${summary.overallStatus.toUpperCase()} (green=${readiness.counts.green}, amber=${readiness.counts.amber}, red=${readiness.counts.red})`);
    console.log(`  SQL Schemas Verified: ${allSchemas.length} files | core RLS schemas ok=${schemasOk}`);
    if (pgTarget.configured) {
      console.log(`  PostgreSQL Target: ${pgTarget.host}:${pgTarget.port}/${pgTarget.database} (ssl=${pgTarget.sslMode}) | tcpReachable=${tcpCheck.reachable}`);
    } else {
      console.log('  PostgreSQL Target: Not configured yet (SQLite offline engine active; configure DATABASE_URL on hosting day).');
    }
    for (const check of readiness.checks) {
      const badge = check.status === 'ready' ? 'GREEN' : (check.status === 'missing' ? 'RED  ' : 'AMBER');
      console.log(`  [${badge}] ${check.title}: ${check.summary}`);
    }
  }

  process.exit(summary.ok ? 0 : 1);
}

main().catch((err) => {
  console.error('[verify-postgres-readiness] Fatal error:', err?.message || err);
  process.exit(1);
});
