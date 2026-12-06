import { doc, setDoc, deleteDoc } from '../../auth_security/firebase_admin_db.js';
import { SCHOOL_BRANCHES, SCHOOL_WINGS } from '../models/school.seed.js';

export function registerBranchesWingsRoutes(router, ctx) {
  const {
    sqliteDb, db, getCollectionDocs, memorySeedData, vault,
    resolveTenantId, OWNER_ROLES, resolveUserRole, requireOwnerRole, rejectRestrictedRole,
    defaultStudentsSeed, defaultFeesSeed, defaultTeachersSeed, dec, enc,
    normalizeScopeVal, isWingLockedHeader, resolveBranchWingScope, sendScopeError, assertRecordScopeAllowed, buildScopeSql,
    mapBranchRow, mapWingRow, ensureTenantBranchesAndWings, getBranchWingNameMaps, recordAudit,
    mapStudentRow, mapFeeRow, mapTeacherRow, mapStaffRow, mapPrincipalRow, mapPaymentTransactionRow,
    sanitizeTurnUrlsString, getDefaultLiveClassPolicy, mergeLiveClassPolicy, resolveLiveMediaConfig,
    sanitizeLivePolicyForClient, readLiveClassPolicy, saveLiveClassPolicy
  } = ctx;

  router.get('/branches', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    let branches = [];
    if (sqliteDb) {
      ensureTenantBranchesAndWings(tid);
      const rows = sqliteDb.prepare('SELECT * FROM local_school_branches WHERE tenant_id = ? ORDER BY created_at ASC, id ASC').all(tid);
      branches = rows.map((r) => mapBranchRow(r, tid));
    } else {
      branches = SCHOOL_BRANCHES.map((b) => ({ ...b, tenantId: tid }));
    }
    if (scope.branchFilter) {
      branches = branches.filter((b) => b.id === scope.branchFilter || b.code === scope.branchFilter);
    }
    const statusFilter = String(req.query?.status || '').trim().toUpperCase();
    if (statusFilter) {
      branches = branches.filter((b) => String(b.status || '').toUpperCase() === statusFilter);
    }
    res.json({ ok: true, tenantId: tid, branches });
  });

  router.post('/branches', requireOwnerRole, async (req, res) => {
    const tid = resolveTenantId(req);
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const code = String(b.code || '').trim().toUpperCase();
    if (!name || !code) {
      return res.status(400).json({ ok: false, message: 'Branch name and code are required.' });
    }
    if (sqliteDb) ensureTenantBranchesAndWings(tid);
    const branchId = String(b.id || `BR-${code.replace(/[^A-Z0-9-]/g, '')}-${Date.now().toString().slice(-4)}`).trim();
    const branch = {
      id: branchId,
      tenantId: tid,
      code,
      name,
      city: String(b.city || '').trim(),
      address: String(b.address || '').trim(),
      phone: String(b.phone || '').trim(),
      principalName: String(b.principalName || '').trim(),
      accountantName: String(b.accountantName || '').trim(),
      establishedYear: String(b.establishedYear || new Date().getFullYear()).trim(),
      status: String(b.status || 'ACTIVE').toUpperCase()
    };
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_branches
        (id, tenant_id, code, name, city, address, phone, principal_name, accountant_name, established_year, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        branch.id, tid, branch.code, branch.name, branch.city, branch.address, branch.phone,
        branch.principalName, branch.accountantName, branch.establishedYear, branch.status
      );
      recordAudit(tid, {
        branchId: branch.id,
        operatorName: String(req.headers['x-user-name'] || 'School Owner'),
        operatorRole: 'School Owner',
        actionType: 'Campus Branch Registered',
        category: 'Administrative',
        entityId: branch.id,
        entityDescription: `${branch.name} (${branch.code}) · ${branch.city || 'Campus'}`,
        details: `Created/updated branch ${branch.name} under tenant ${tid}.`,
        severity: 'Normal Audit'
      });
    }
    res.status(201).json({ ok: true, branch });
  });

  router.put('/branches/:id', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    const id = req.params.id;
    const b = req.body || {};
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    ensureTenantBranchesAndWings(tid);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_branches WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!existing) return res.status(404).json({ ok: false, message: 'Branch not found for this tenant' });
    sqliteDb.prepare(`
      UPDATE local_school_branches SET
        code = COALESCE(?, code),
        name = COALESCE(?, name),
        city = COALESCE(?, city),
        address = COALESCE(?, address),
        phone = COALESCE(?, phone),
        principal_name = COALESCE(?, principal_name),
        accountant_name = COALESCE(?, accountant_name),
        established_year = COALESCE(?, established_year),
        status = COALESCE(?, status)
      WHERE id = ? AND tenant_id = ?
    `).run(
      b.code ? String(b.code).trim().toUpperCase() : null,
      b.name !== undefined ? String(b.name).trim() : null,
      b.city ?? null,
      b.address ?? null,
      b.phone ?? null,
      b.principalName ?? null,
      b.accountantName ?? null,
      b.establishedYear ?? null,
      b.status ? String(b.status).toUpperCase() : null,
      id, tid
    );
    const updated = sqliteDb.prepare('SELECT * FROM local_school_branches WHERE id = ? AND tenant_id = ?').get(id, tid);
    res.json({ ok: true, branch: mapBranchRow(updated, tid) });
  });

  router.delete('/branches/:id', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    const id = req.params.id;
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    ensureTenantBranchesAndWings(tid);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_branches WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!existing) return res.status(404).json({ ok: false, message: 'Branch not found for this tenant' });
    sqliteDb.prepare('DELETE FROM local_school_wings WHERE branch_id = ? AND tenant_id = ?').run(id, tid);
    sqliteDb.prepare('DELETE FROM local_school_branches WHERE id = ? AND tenant_id = ?').run(id, tid);
    res.json({ ok: true, id });
  });

  router.get('/wings', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    let wings = [];
    if (sqliteDb) {
      ensureTenantBranchesAndWings(tid);
      const rows = sqliteDb.prepare('SELECT * FROM local_school_wings WHERE tenant_id = ? ORDER BY created_at ASC, id ASC').all(tid);
      wings = rows.map((r) => mapWingRow(r, tid));
    } else {
      wings = SCHOOL_WINGS.map((w) => ({ ...w, tenantId: tid }));
    }
    if (scope.branchFilter) {
      wings = wings.filter((w) => w.branchId === scope.branchFilter);
    }
    if (scope.wingFilter) {
      wings = wings.filter((w) => w.id === scope.wingFilter);
    }
    res.json({ ok: true, tenantId: tid, wings });
  });

  router.post('/wings', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    const w = req.body || {};
    const branchId = String(w.branchId || w.branch_id || '').trim();
    const name = String(w.name || '').trim();
    if (!branchId || !name) {
      return res.status(400).json({ ok: false, message: 'branchId and wing name are required.' });
    }
    if (sqliteDb) {
      ensureTenantBranchesAndWings(tid);
      const branchExists = sqliteDb.prepare('SELECT id FROM local_school_branches WHERE id = ? AND tenant_id = ?').get(branchId, tid);
      if (!branchExists) {
        return res.status(404).json({ ok: false, message: `Parent branch '${branchId}' not found for this tenant.` });
      }
    }
    const type = String(w.type || w.wingType || 'General').trim();
    const code = String(w.code || `${branchId.replace(/^BR-/, '')}-${type.slice(0, 3).toUpperCase()}`).trim().toUpperCase();
    const wing = {
      id: String(w.id || `WNG-${Date.now()}-${Math.floor(10 + Math.random() * 90)}`).trim(),
      tenantId: tid,
      branchId,
      code,
      name,
      type,
      gradeRange: String(w.gradeRange || '').trim(),
      headName: String(w.headName || '').trim(),
      status: String(w.status || 'ACTIVE').toUpperCase()
    };
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_wings
        (id, tenant_id, branch_id, code, name, wing_type, grade_range, head_name, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(wing.id, tid, wing.branchId, wing.code, wing.name, wing.type, wing.gradeRange, wing.headName, wing.status);
    }
    res.status(201).json({ ok: true, wing });
  });

  router.put('/wings/:id', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    const id = req.params.id;
    const w = req.body || {};
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    ensureTenantBranchesAndWings(tid);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_wings WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!existing) return res.status(404).json({ ok: false, message: 'Wing not found for this tenant' });
    sqliteDb.prepare(`
      UPDATE local_school_wings SET
        branch_id = COALESCE(?, branch_id),
        code = COALESCE(?, code),
        name = COALESCE(?, name),
        wing_type = COALESCE(?, wing_type),
        grade_range = COALESCE(?, grade_range),
        head_name = COALESCE(?, head_name),
        status = COALESCE(?, status)
      WHERE id = ? AND tenant_id = ?
    `).run(
      w.branchId ?? null,
      w.code ? String(w.code).trim().toUpperCase() : null,
      w.name !== undefined ? String(w.name).trim() : null,
      w.type ?? w.wingType ?? null,
      w.gradeRange ?? null,
      w.headName ?? null,
      w.status ? String(w.status).toUpperCase() : null,
      id, tid
    );
    const updated = sqliteDb.prepare('SELECT * FROM local_school_wings WHERE id = ? AND tenant_id = ?').get(id, tid);
    res.json({ ok: true, wing: mapWingRow(updated, tid) });
  });

  router.delete('/wings/:id', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    const id = req.params.id;
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    ensureTenantBranchesAndWings(tid);
    const info = sqliteDb.prepare('DELETE FROM local_school_wings WHERE id = ? AND tenant_id = ?').run(id, tid);
    if (!info.changes) return res.status(404).json({ ok: false, message: 'Wing not found for this tenant' });
    res.json({ ok: true, id });
  });
}
