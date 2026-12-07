import { HybridSyncEngine } from '../../ops/hybrid_sync.js';

export function registerHybridSyncRoutes(router, ctx, injectedSyncEngine = null) {
  const {
    sqliteDb,
    db,
    resolveTenantId,
    resolveUserRole,
    requireOwnerRole,
    rejectRestrictedRole,
    recordAudit
  } = ctx;

  let localFallbackEngine = null;
  const getEngine = () => {
    if (injectedSyncEngine) return injectedSyncEngine;
    if (!localFallbackEngine) {
      localFallbackEngine = new HybridSyncEngine({ sqliteDb, db });
    }
    return localFallbackEngine;
  };

  router.get('/sync-status', rejectRestrictedRole(['student', 'parent']), (req, res) => {
    const tenantId = resolveTenantId(req);
    const includeHealthy = String(req.query?.includeHealthy || '').toLowerCase() === 'true';
    const engine = getEngine();
    return res.json(engine.getStatus({ tenantId, includeHealthy }));
  });

  router.post('/sync-now', rejectRestrictedRole(['student', 'parent', 'teacher']), async (req, res) => {
    const tenantId = resolveTenantId(req);
    const directionRaw = String(req.body?.direction || 'both').trim().toLowerCase();
    const direction = directionRaw === 'push' || directionRaw === 'pull' ? directionRaw : 'both';
    const forceRetry = Boolean(req.body?.forceRetry);
    const engine = getEngine();

    const result = await engine.syncOnce({
      direction,
      tenantId,
      forceRetry,
      batchSize: Math.max(10, Math.min(200, Number(req.body?.batchSize) || 50))
    });

    const status = engine.getStatus({ tenantId, includeHealthy: false });
    recordAudit(tenantId, {
      operatorName: String(req.user?.fullName || req.user?.email || 'School Operator'),
      operatorRole: resolveUserRole(req) || 'owner',
      actionType: 'Triggered Hybrid Dual-DB Sync',
      category: 'System Sync',
      entityId: tenantId,
      entityDescription: `Direction: ${direction}, pushed=${result.pushed || 0}, pulled=${result.pulled || 0}, conflicts=${result.conflicts || 0}`,
      details: JSON.stringify({ targets: result.targets || {}, pendingAfter: status.summary?.pendingTotal || 0 }),
      severity: (result.errors || 0) > 0 ? 'Warning' : 'Normal Audit',
      verifiedBy: 'Hybrid Sync Engine'
    });

    return res.json({
      ...result,
      statusSnapshot: status
    });
  });

  router.post('/sync-conflicts/:id/resolve', requireOwnerRole, async (req, res) => {
    const tenantId = resolveTenantId(req);
    const conflictId = String(req.params.id || '').trim();
    const strategy = String(req.body?.strategy || '').trim();
    const resolvedBy = String(req.user?.email || req.user?.id || 'school-owner');
    const engine = getEngine();

    const outcome = await engine.resolveConflict({
      conflictId,
      strategy,
      resolvedBy,
      tenantIdScope: tenantId
    });

    if (!outcome.ok) {
      return res.status(outcome.status || 400).json({
        ok: false,
        code: outcome.code,
        message: outcome.message
      });
    }

    recordAudit(tenantId, {
      operatorName: String(req.user?.fullName || resolvedBy),
      operatorRole: resolveUserRole(req) || 'owner',
      actionType: 'Resolved Sync Conflict',
      category: 'System Sync',
      entityId: conflictId,
      entityDescription: `Strategy: ${strategy} on ${outcome.conflict?.table_name || 'record'}`,
      details: `Key=${outcome.conflict?.record_key || ''}, Resolution=${outcome.conflict?.resolution || ''}`,
      severity: 'Normal Audit',
      verifiedBy: 'School Owner Governance'
    });

    return res.json(outcome);
  });
}
