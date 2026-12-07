import { doc, getDoc, setDoc, updateDoc } from '../../auth_security/firebase_admin_db.js';
import {
  ROOT_TENANT_ID,
  DEFAULT_BRANCH_ID,
  DEFAULT_WING_ID,
  SCHOOL_AUDIT_LOGS,
  SCHOOL_COMPLIANCE_ITEMS
} from '../models/school.seed.js';
import {
  syncNormalizedCollectionsFromWorkspace,
  hydrateWorkspaceWithNormalizedCollections
} from '../services/workspace-normalizer.js';

export function registerTableWorkspaceRoutes(router, ctx) {
  const {
    sqliteDb, db, getCollectionDocs, memorySeedData, vault,
    resolveTenantId, OWNER_ROLES, resolveUserRole, requireOwnerRole, rejectRestrictedRole,
    defaultStudentsSeed, defaultFeesSeed, defaultTeachersSeed, dec, enc,
    normalizeScopeVal, isWingLockedHeader, resolveBranchWingScope, sendScopeError, assertRecordScopeAllowed, buildScopeSql,
    mapBranchRow, mapWingRow, ensureTenantBranchesAndWings, getBranchWingNameMaps, recordAudit,
    mapStudentRow, mapFeeRow, mapTeacherRow, mapStaffRow, mapPrincipalRow, mapPaymentTransactionRow,
    resolveRowIsolation,
    sanitizeTurnUrlsString, getDefaultLiveClassPolicy, mergeLiveClassPolicy, resolveLiveMediaConfig,
    sanitizeLivePolicyForClient, readLiveClassPolicy, saveLiveClassPolicy
  } = ctx;

  router.get('/audit-logs', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    let logs = [];
    let totalTenantRows = 0;
    if (sqliteDb) {
      try {
        const cntRow = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_audit_logs WHERE tenant_id = ?').get(tid);
        totalTenantRows = Number(cntRow?.cnt || 0);
        const scopeSql = buildScopeSql(scope);
        const rows = sqliteDb.prepare(`SELECT * FROM local_school_audit_logs WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC LIMIT 200`).all(tid, ...scopeSql.params);
        logs = rows.map((r) => ({
          id: r.id,
          branchId: r.branch_id || DEFAULT_BRANCH_ID,
          wingId: r.wing_id || DEFAULT_WING_ID,
          timestamp: r.timestamp, operatorName: r.operator_name, operatorRole: r.operator_role,
          actionType: r.action_type, category: r.category, entityId: r.entity_id,
          entityDescription: r.entity_description, details: r.details, severity: r.severity,
          verifiedBy: r.verified_by, ipAddress: r.ip_address
        }));
      } catch {}
    }
    if (totalTenantRows === 0 && tid === ROOT_TENANT_ID) {
      logs = SCHOOL_AUDIT_LOGS.map((l) => ({
        ...l,
        branchId: l.branchId || DEFAULT_BRANCH_ID,
        wingId: l.wingId || DEFAULT_WING_ID
      })).filter((l) => {
        if (scope.branchFilter && l.branchId !== scope.branchFilter) return false;
        if (scope.wingFilter && l.wingId !== scope.wingFilter) return false;
        return true;
      });
    }
    res.json({ ok: true, tenantId: tid, logs });
  });

  router.post('/audit-logs', rejectRestrictedRole(['student', 'parent']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const newEntry = recordAudit(tid, {
      ...(req.body || {}),
      branchId: scope.writeBranchId,
      wingId: scope.writeWingId
    });
    res.status(201).json({ ok: true, log: newEntry });
  });

  router.get('/compliance-scan', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    res.json({
      ok: true,
      tenantId: tid,
      complianceScore: 98.4,
      totalAuditItems: SCHOOL_COMPLIANCE_ITEMS.length,
      compliantCount: SCHOOL_COMPLIANCE_ITEMS.filter((c) => c.status === 'Compliant & Verified').length,
      actionRequiredCount: SCHOOL_COMPLIANCE_ITEMS.filter((c) => c.status !== 'Compliant & Verified').length,
      complianceItems: SCHOOL_COMPLIANCE_ITEMS
    });
  });

  const TABLE_FAMILY_MAP = {
    // Students master
    owner_students_roster: 'students_master',
    owner_overview_students: 'students_master',
    owner_stage_wise: 'students_master',
    principal_master_students: 'students_master',
    principal_stage_wise: 'students_master',
    // Teachers master
    owner_teachers_faculty: 'teachers_master',
    owner_overview_teachers: 'teachers_master',
    principal_master_teachers: 'teachers_master',
    // Parents directory
    owner_overview_parents: 'parents_master',
    owner_parents_directory: 'parents_master',
    principal_master_parents: 'parents_master',
    // Fee receipts & cashiering
    owner_overview_fee_cashiering: 'fee_receipts_cashiering',
    owner_overview_recent_payments: 'fee_receipts_cashiering',
    owner_payment_gateway: 'fee_receipts_cashiering',
    principal_master_cashiering: 'fee_receipts_cashiering',
    accountant_recent_receipts: 'fee_receipts_cashiering',
    accountant_posted_receipts: 'fee_receipts_cashiering',
    // Online payment verification & student/parent payment history
    owner_gateway_pending_slips: 'online_payment_slips',
    accountant_pending_slips: 'online_payment_slips',
    parent_payment_history: 'student_payment_history',
    // Fee defaulters
    owner_fee_defaulters: 'fee_defaulters',
    owner_overview_defaulters: 'fee_defaulters',
    accountant_defaulters: 'fee_defaulters',
    // Challans & invoices
    owner_invoices: 'fee_challans_invoices',
    accountant_challans: 'fee_challans_invoices',
    // Petty cash vouchers
    owner_petty_vouchers: 'petty_vouchers',
    accountant_petty_vouchers: 'petty_vouchers',
    // Daily closing & reconciliation
    owner_daily_closing: 'daily_closing_reconciliation',
    owner_audit_reconciliation: 'daily_closing_reconciliation',
    accountant_closings: 'daily_closing_reconciliation',
    // Campus notices & feed
    owner_feed_table: 'campus_notices_feed',
    teacher_feed_table: 'campus_notices_feed',
    student_feed_table: 'campus_notices_feed',
    parent_feed_table: 'campus_notices_feed',
    // Events calendar
    owner_events: 'events_calendar',
    teacher_events: 'events_calendar',
    student_events: 'events_calendar',
    parent_events: 'events_calendar',
    // Homework
    teacher_homework: 'owner_homework_log',
    student_homework: 'owner_homework_log',
    parent_homework: 'owner_homework_log',
    // SLC
    owner_audit_slc: 'slc_certificates',
    principal_slc: 'slc_certificates',
    // Library circulation
    owner_library_circulation: 'library_circulation',
    principal_library_circulation: 'library_circulation',
    student_library_loans: 'library_circulation',
    parent_library_loans: 'library_circulation',
    // Academics & gradebook
    owner_marks_entry: 'academics_gradebook_results',
    owner_class_results: 'academics_gradebook_results',
    teacher_gradebook: 'academics_gradebook_results',
    student_academics: 'academics_gradebook_results',
    parent_academics: 'academics_gradebook_results',
    // Attendance & gate logs
    student_attendance_log: 'attendance_gate_logs',
    parent_gate_logs: 'attendance_gate_logs',
    attendance_history_daily_log: 'attendance_gate_logs',
    attendance_history_monthly: 'attendance_period_summary',
    attendance_history_yearly: 'attendance_yearly_summary',
    attendance_history_members: 'attendance_member_matrix'
  };

  const resolveCanonicalTableId = (tableId) => {
    const clean = String(tableId || '').trim();
    return TABLE_FAMILY_MAP[clean] || clean;
  };

  const safeJsonParse = (raw, fallback) => {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };

  const loadTenantTableSchemas = (tid) => {
    const result = {};
    if (!sqliteDb) return result;
    try {
      const schemaRows = sqliteDb
        .prepare('SELECT * FROM local_school_table_schemas WHERE tenant_id = ?')
        .all(tid);
      for (const r of schemaRows) {
        const canonical = resolveCanonicalTableId(r.table_id);
        result[canonical] = {
          tableId: canonical,
          customTitle: r.custom_title || '',
          hiddenColumns: safeJsonParse(r.hidden_columns_json, []),
          hiddenColumnLabels: safeJsonParse(r.hidden_column_labels_json, []),
          hiddenFormFields: safeJsonParse(r.hidden_form_fields_json, []),
          renamedHeaders: safeJsonParse(r.renamed_headers_json, {}),
          renamedHeadersByLabel: safeJsonParse(r.renamed_headers_by_label_json, {}),
          customColumns: safeJsonParse(r.custom_columns_json, []),
          customRows: [],
          customCells: {},
          cellMeta: {}
        };
      }

      const customRowRecords = sqliteDb
        .prepare('SELECT * FROM local_school_table_rows WHERE tenant_id = ? ORDER BY created_at DESC')
        .all(tid);
      for (const rr of customRowRecords) {
        const canonical = resolveCanonicalTableId(rr.table_id);
        if (!result[canonical]) {
          result[canonical] = {
            tableId: canonical,
            customTitle: '',
            hiddenColumns: [],
            hiddenColumnLabels: [],
            hiddenFormFields: [],
            renamedHeaders: {},
            renamedHeadersByLabel: {},
            customColumns: [],
            customRows: [],
            customCells: {},
            cellMeta: {}
          };
        }
        const rawValues = safeJsonParse(rr.values_json, {});
        const insertAfterRowKey = typeof rawValues?.__insertAfterRowKey === 'string' ? rawValues.__insertAfterRowKey.trim() : '';
        const values = { ...(rawValues && typeof rawValues === 'object' ? rawValues : {}) };
        delete values.__insertAfterRowKey;
        result[canonical].customRows.push({
          rowKey: rr.row_key,
          rowLabel: rr.row_label || '',
          ...(insertAfterRowKey ? { insertAfterRowKey } : {}),
          values,
          submittedByName: rr.submitted_by_name || '',
          submittedByRole: rr.submitted_by_role || 'owner',
          createdAt: rr.created_at || new Date().toISOString()
        });
      }

      const cellRows = sqliteDb
        .prepare('SELECT * FROM local_school_table_cells WHERE tenant_id = ?')
        .all(tid);
      for (const cr of cellRows) {
        const canonical = resolveCanonicalTableId(cr.table_id);
        if (!result[canonical]) {
          result[canonical] = {
            tableId: canonical,
            customTitle: '',
            hiddenColumns: [],
            hiddenColumnLabels: [],
            hiddenFormFields: [],
            renamedHeaders: {},
            renamedHeadersByLabel: {},
            customColumns: [],
            customRows: [],
            customCells: {},
            cellMeta: {}
          };
        }
        if (!result[canonical].customCells[cr.row_key]) {
          result[canonical].customCells[cr.row_key] = {};
        }
        result[canonical].customCells[cr.row_key][cr.col_id] = cr.cell_value ?? '';
        if (!result[canonical].cellMeta[cr.row_key]) {
          result[canonical].cellMeta[cr.row_key] = {};
        }
        result[canonical].cellMeta[cr.row_key][cr.col_id] = {
          submittedByName: cr.submitted_by_name || '',
          submittedByRole: cr.submitted_by_role || 'owner',
          updatedAt: cr.updated_at || ''
        };
      }
    } catch {}
    return result;
  };

  const syncTableSchemasToFirestore = async (tid, schemasMap) => {
    if (!db) return;
    const ref = doc(db, 'school_workspaces', tid);
    const now = new Date().toISOString();
    try {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        await updateDoc(ref, {
          tableSchemas: schemasMap,
          tenant_id: tid,
          updatedAt: now
        });
      } else {
        await setDoc(ref, {
          tableSchemas: schemasMap,
          tenant_id: tid,
          updatedAt: now
        }, { merge: true });
      }
    } catch {}
  };

  const ensureSchemaRowExists = (tid, canonicalTableId, actorName = 'School Owner') => {
    if (!sqliteDb) return;
    const existing = sqliteDb
      .prepare('SELECT table_id FROM local_school_table_schemas WHERE tenant_id = ? AND table_id = ?')
      .get(tid, canonicalTableId);
    if (!existing) {
      sqliteDb.prepare(`
        INSERT INTO local_school_table_schemas
        (tenant_id, table_id, custom_title, hidden_columns_json, hidden_column_labels_json, hidden_form_fields_json, renamed_headers_json, renamed_headers_by_label_json, custom_columns_json, updated_by, updated_at)
        VALUES (?, ?, '', '[]', '[]', '[]', '{}', '{}', '[]', ?, ?)
      `).run(tid, canonicalTableId, actorName, new Date().toISOString());
    }
  };

  const hydrateTenantTableSchemasFromCloud = async (tid) => {
    if (!db) return {};
    try {
      const snap = await getDoc(doc(db, 'school_workspaces', tid));
      if (!snap.exists()) return {};
      const data = snap.data() || {};
      const cloudSchemas = data.tableSchemas;
      if (!cloudSchemas || typeof cloudSchemas !== 'object') return {};

      if (sqliteDb) {
        const now = new Date().toISOString();
        for (const [rawKey, rawSchema] of Object.entries(cloudSchemas)) {
          if (!rawSchema || typeof rawSchema !== 'object') continue;
          const canonical = resolveCanonicalTableId(rawSchema.tableId || rawKey);
          sqliteDb.prepare(`
            INSERT OR REPLACE INTO local_school_table_schemas
            (tenant_id, table_id, custom_title, hidden_columns_json, hidden_column_labels_json, hidden_form_fields_json, renamed_headers_json, renamed_headers_by_label_json, custom_columns_json, updated_by, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            tid,
            canonical,
            String(rawSchema.customTitle || ''),
            JSON.stringify(Array.isArray(rawSchema.hiddenColumns) ? rawSchema.hiddenColumns : []),
            JSON.stringify(Array.isArray(rawSchema.hiddenColumnLabels) ? rawSchema.hiddenColumnLabels : []),
            JSON.stringify(Array.isArray(rawSchema.hiddenFormFields) ? rawSchema.hiddenFormFields : []),
            JSON.stringify(rawSchema.renamedHeaders && typeof rawSchema.renamedHeaders === 'object' ? rawSchema.renamedHeaders : {}),
            JSON.stringify(rawSchema.renamedHeadersByLabel && typeof rawSchema.renamedHeadersByLabel === 'object' ? rawSchema.renamedHeadersByLabel : {}),
            JSON.stringify(Array.isArray(rawSchema.customColumns) ? rawSchema.customColumns : []),
            'Firestore Sync',
            now
          );

          if (Array.isArray(rawSchema.customRows)) {
            for (const cr of rawSchema.customRows) {
              if (!cr || !cr.rowKey) continue;
              const vals = { ...(cr.values && typeof cr.values === 'object' ? cr.values : {}) };
              if (cr.insertAfterRowKey) vals.__insertAfterRowKey = cr.insertAfterRowKey;
              sqliteDb.prepare(`
                INSERT OR REPLACE INTO local_school_table_rows
                (tenant_id, table_id, row_key, row_label, values_json, submitted_by_name, submitted_by_role, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
              `).run(
                tid,
                canonical,
                String(cr.rowKey),
                String(cr.rowLabel || ''),
                JSON.stringify(vals),
                String(cr.submittedByName || ''),
                String(cr.submittedByRole || 'owner'),
                String(cr.createdAt || now),
                now
              );
            }
          }

          if (rawSchema.customCells && typeof rawSchema.customCells === 'object') {
            for (const [rKey, colsMap] of Object.entries(rawSchema.customCells)) {
              if (!colsMap || typeof colsMap !== 'object') continue;
              for (const [cId, val] of Object.entries(colsMap)) {
                const meta = rawSchema.cellMeta?.[rKey]?.[cId] || {};
                sqliteDb.prepare(`
                  INSERT OR REPLACE INTO local_school_table_cells
                  (tenant_id, table_id, row_key, col_id, cell_value, submitted_by_name, submitted_by_role, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                `).run(
                  tid,
                  canonical,
                  String(rKey),
                  String(cId),
                  String(val ?? ''),
                  String(meta.submittedByName || ''),
                  String(meta.submittedByRole || 'owner'),
                  String(meta.updatedAt || now)
                );
              }
            }
          }
        }
        return loadTenantTableSchemas(tid);
      }
      return cloudSchemas;
    } catch {
      return {};
    }
  };

  router.get('/table-schemas', async (req, res) => {
    const tid = resolveTenantId(req);
    let schemas = loadTenantTableSchemas(tid);
    if (Object.keys(schemas).length === 0) {
      const hydrated = await hydrateTenantTableSchemasFromCloud(tid);
      if (Object.keys(hydrated).length > 0) {
        schemas = hydrated;
      }
    }
    res.json({ ok: true, tenantId: tid, schemas });
  });

  router.put('/table-schemas/:tableId', requireOwnerRole, async (req, res) => {
    const tid = resolveTenantId(req);
    const canonical = resolveCanonicalTableId(req.params.tableId);
    const body = req.body || {};
    const actorName = String(req.headers['x-user-name'] || body.updatedBy || 'School Business Owner');
    const now = new Date().toISOString();

    const customTitle = String(body.customTitle || '').trim();
    const hiddenColumns = Array.isArray(body.hiddenColumns)
      ? body.hiddenColumns.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0)
      : [];
    const hiddenColumnLabels = Array.isArray(body.hiddenColumnLabels)
      ? body.hiddenColumnLabels.map((s) => String(s)).filter(Boolean)
      : [];
    const hiddenFormFields = Array.isArray(body.hiddenFormFields)
      ? body.hiddenFormFields.map((s) => String(s).trim()).filter(Boolean)
      : [];
    const renamedHeaders = body.renamedHeaders && typeof body.renamedHeaders === 'object' ? body.renamedHeaders : {};
    const renamedHeadersByLabel = body.renamedHeadersByLabel && typeof body.renamedHeadersByLabel === 'object' ? body.renamedHeadersByLabel : {};
    const customColumns = Array.isArray(body.customColumns)
      ? body.customColumns
          .filter((c) => c && c.id && c.label)
          .map((c) => ({
            id: String(c.id),
            label: String(c.label).trim(),
            type: ['text', 'number', 'date', 'badge', 'select'].includes(c.type) ? c.type : 'text',
            defaultValue: String(c.defaultValue ?? ''),
            options: Array.isArray(c.options) ? c.options.map((o) => String(o)).filter(Boolean) : undefined,
            required: Boolean(c.required),
            ...(c.insertAfterColumn ? { insertAfterColumn: String(c.insertAfterColumn).trim() } : {}),
            ...(c.insertAfterFormField ? { insertAfterFormField: String(c.insertAfterFormField).trim() } : {}),
            ...(c.scope && ['table', 'form', 'both'].includes(c.scope) ? { scope: c.scope } : {})
          }))
      : [];

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_table_schemas
        (tenant_id, table_id, custom_title, hidden_columns_json, hidden_column_labels_json, hidden_form_fields_json, renamed_headers_json, renamed_headers_by_label_json, custom_columns_json, updated_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        tid,
        canonical,
        customTitle,
        JSON.stringify(hiddenColumns),
        JSON.stringify(hiddenColumnLabels),
        JSON.stringify(hiddenFormFields),
        JSON.stringify(renamedHeaders),
        JSON.stringify(renamedHeadersByLabel),
        JSON.stringify(customColumns),
        actorName,
        now
      );

      // Remove any orphan cell entries for columns that are no longer in customColumns
      const validColIds = new Set(customColumns.map((c) => c.id));
      const existingCells = sqliteDb
        .prepare('SELECT row_key, col_id FROM local_school_table_cells WHERE tenant_id = ? AND table_id = ?')
        .all(tid, canonical);
      const delCellStmt = sqliteDb.prepare(
        'DELETE FROM local_school_table_cells WHERE tenant_id = ? AND table_id = ? AND row_key = ? AND col_id = ?'
      );
      for (const ec of existingCells) {
        if (!validColIds.has(ec.col_id)) {
          delCellStmt.run(tid, canonical, ec.row_key, ec.col_id);
        }
      }

      // Sync customCells if passed in payload
      if (body.customCells && typeof body.customCells === 'object') {
        const upsertCell = sqliteDb.prepare(`
          INSERT OR REPLACE INTO local_school_table_cells
          (tenant_id, table_id, row_key, col_id, cell_value, submitted_by_name, submitted_by_role, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const [rk, rowMap] of Object.entries(body.customCells)) {
          if (!rowMap || typeof rowMap !== 'object') continue;
          for (const [cid, val] of Object.entries(rowMap)) {
            if (validColIds.has(cid)) {
              upsertCell.run(tid, canonical, rk, cid, String(val ?? ''), actorName, 'owner', now);
            }
          }
        }
      }

      // Sync customRows if passed in payload
      if (Array.isArray(body.customRows)) {
        const existingRows = sqliteDb
          .prepare('SELECT row_key FROM local_school_table_rows WHERE tenant_id = ? AND table_id = ?')
          .all(tid, canonical);
        const keepRowKeys = new Set(body.customRows.map((r) => String(r?.rowKey || '')).filter(Boolean));
        const delRow = sqliteDb.prepare('DELETE FROM local_school_table_rows WHERE tenant_id = ? AND table_id = ? AND row_key = ?');
        for (const er of existingRows) {
          if (!keepRowKeys.has(er.row_key)) delRow.run(tid, canonical, er.row_key);
        }
        const upsertRow = sqliteDb.prepare(`
          INSERT OR REPLACE INTO local_school_table_rows
          (tenant_id, table_id, row_key, row_label, values_json, submitted_by_name, submitted_by_role, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const r of body.customRows) {
          if (!r?.rowKey) continue;
          const storedValues = { ...(r.values && typeof r.values === 'object' ? r.values : {}) };
          if (r.insertAfterRowKey) {
            storedValues.__insertAfterRowKey = String(r.insertAfterRowKey).trim();
          }
          upsertRow.run(
            tid,
            canonical,
            String(r.rowKey),
            String(r.rowLabel || ''),
            JSON.stringify(storedValues),
            String(r.submittedByName || actorName),
            String(r.submittedByRole || 'owner'),
            String(r.createdAt || now),
            now
          );
        }
      }
    }

    const allSchemas = loadTenantTableSchemas(tid);
    await syncTableSchemasToFirestore(tid, allSchemas);
    res.json({ ok: true, tenantId: tid, tableId: canonical, schema: allSchemas[canonical] || null, schemas: allSchemas });
  });

  router.delete('/table-schemas/:tableId/columns/:colId', requireOwnerRole, async (req, res) => {
    const tid = resolveTenantId(req);
    const canonical = resolveCanonicalTableId(req.params.tableId);
    const colId = String(req.params.colId || '').trim();
    const now = new Date().toISOString();

    if (sqliteDb && colId) {
      const schemaRow = sqliteDb
        .prepare('SELECT * FROM local_school_table_schemas WHERE tenant_id = ? AND table_id = ?')
        .get(tid, canonical);
      if (schemaRow) {
        const cols = safeJsonParse(schemaRow.custom_columns_json, []).filter((c) => c.id !== colId);
        sqliteDb.prepare(`
          UPDATE local_school_table_schemas
          SET custom_columns_json = ?, updated_at = ?
          WHERE tenant_id = ? AND table_id = ?
        `).run(JSON.stringify(cols), now, tid, canonical);
      }

      sqliteDb.prepare(
        'DELETE FROM local_school_table_cells WHERE tenant_id = ? AND table_id = ? AND col_id = ?'
      ).run(tid, canonical, colId);

      // Strip deleted column key from any stored custom rows
      const rowRecords = sqliteDb
        .prepare('SELECT row_key, values_json FROM local_school_table_rows WHERE tenant_id = ? AND table_id = ?')
        .all(tid, canonical);
      const updRow = sqliteDb.prepare(
        'UPDATE local_school_table_rows SET values_json = ?, updated_at = ? WHERE tenant_id = ? AND table_id = ? AND row_key = ?'
      );
      for (const rr of rowRecords) {
        const vals = safeJsonParse(rr.values_json, {});
        if (colId in vals) {
          delete vals[colId];
          updRow.run(JSON.stringify(vals), now, tid, canonical, rr.row_key);
        }
      }
    }

    const allSchemas = loadTenantTableSchemas(tid);
    await syncTableSchemasToFirestore(tid, allSchemas);
    res.json({ ok: true, tenantId: tid, tableId: canonical, deletedColId: colId, schema: allSchemas[canonical] || null, schemas: allSchemas });
  });

  router.delete('/table-schemas/:tableId', requireOwnerRole, async (req, res) => {
    const tid = resolveTenantId(req);
    const canonical = resolveCanonicalTableId(req.params.tableId);

    if (sqliteDb) {
      sqliteDb.prepare('DELETE FROM local_school_table_schemas WHERE tenant_id = ? AND table_id = ?').run(tid, canonical);
      sqliteDb.prepare('DELETE FROM local_school_table_rows WHERE tenant_id = ? AND table_id = ?').run(tid, canonical);
      sqliteDb.prepare('DELETE FROM local_school_table_cells WHERE tenant_id = ? AND table_id = ?').run(tid, canonical);
    }

    const allSchemas = loadTenantTableSchemas(tid);
    await syncTableSchemasToFirestore(tid, allSchemas);
    res.json({ ok: true, tenantId: tid, resetTableId: canonical, schemas: allSchemas });
  });

  const SELF_SERVICE_FORM_TABLES = new Set([
    'owner_student_leaves',
    'fee_receipts_cashiering',
    'online_payment_slips',
    'student_payment_history'
  ]);

  router.post('/table-schemas/:tableId/rows', async (req, res) => {
    const tid = resolveTenantId(req);
    const canonical = resolveCanonicalTableId(req.params.tableId);
    const body = req.body || {};
    const callerRole = resolveUserRole(req) || String(body.submittedByRole || 'owner').toLowerCase();
    if (
      (callerRole === 'student' || callerRole === 'parent') &&
      (!body.cellsOnly || !SELF_SERVICE_FORM_TABLES.has(canonical))
    ) {
      return res.status(403).json({
        ok: false,
        error: 'ROLE_RESTRICTED',
        message: 'Role is restricted from adding custom rows to this table.'
      });
    }
    const callerName = String(req.headers['x-user-name'] || body.submittedByName || callerRole || 'Portal User').trim();
    const now = new Date().toISOString();

    const cellsList = Array.isArray(body.cells) ? body.cells : [];
    const hasExplicitRows = Array.isArray(body.rows);
    const hasSingleRowPayload = Boolean(body.rowKey) || (body.values && typeof body.values === 'object' && Object.keys(body.values).length > 0);
    const rowsToSave = hasExplicitRows
      ? body.rows
      : hasSingleRowPayload
        ? [{
            rowKey: body.rowKey || (`row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
            rowLabel: body.rowLabel || '',
            insertAfterRowKey: body.insertAfterRowKey || '',
            values: body.values || {},
            isStandaloneRow: body.isStandaloneRow !== false && !body.cellsOnly
          }]
        : [];

    if (sqliteDb) {
      ensureSchemaRowExists(tid, canonical, callerName);
      const upsertRow = sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_table_rows
        (tenant_id, table_id, row_key, row_label, values_json, submitted_by_name, submitted_by_role, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const upsertCell = sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_table_cells
        (tenant_id, table_id, row_key, col_id, cell_value, submitted_by_name, submitted_by_role, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const r of rowsToSave) {
        const rk = String(r.rowKey || (`row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`)).trim();
        const vals = r.values && typeof r.values === 'object' ? r.values : {};
        if (r.isStandaloneRow !== false && !body.cellsOnly) {
          const storedVals = { ...vals };
          const rowPos = String(r.insertAfterRowKey || body.insertAfterRowKey || '').trim();
          if (rowPos) storedVals.__insertAfterRowKey = rowPos;
          upsertRow.run(tid, canonical, rk, String(r.rowLabel || ''), JSON.stringify(storedVals), callerName, callerRole, now, now);
        }
        for (const [key, val] of Object.entries(vals)) {
          if (String(key).startsWith('col_') && val !== undefined && val !== null) {
            upsertCell.run(tid, canonical, rk, key, String(val), callerName, callerRole, now);
          }
        }
      }

      for (const c of cellsList) {
        if (!c || typeof c !== 'object') continue;
        const rk = String(c.rowKey || '').trim();
        const colId = String(c.colId || '').trim();
        if (rk && colId.startsWith('col_') && c.value !== undefined && c.value !== null) {
          upsertCell.run(tid, canonical, rk, colId, String(c.value), callerName, callerRole, now);
        }
      }
    }

    const allSchemas = loadTenantTableSchemas(tid);
    await syncTableSchemasToFirestore(tid, allSchemas);
    res.status(201).json({ ok: true, tenantId: tid, tableId: canonical, schema: allSchemas[canonical] || null, schemas: allSchemas });
  });

  router.put('/table-schemas/:tableId/rows/:rowKey', requireOwnerRole, async (req, res) => {
    const tid = resolveTenantId(req);
    const canonical = resolveCanonicalTableId(req.params.tableId);
    const rowKey = String(req.params.rowKey || '').trim();
    const body = req.body || {};
    const callerName = String(req.headers['x-user-name'] || body.updatedBy || 'School Business Owner');
    const now = new Date().toISOString();

    if (sqliteDb && rowKey) {
      ensureSchemaRowExists(tid, canonical, callerName);
      const existing = sqliteDb
        .prepare('SELECT * FROM local_school_table_rows WHERE tenant_id = ? AND table_id = ? AND row_key = ?')
        .get(tid, canonical, rowKey);
      const existingRawValues = safeJsonParse(existing?.values_json, {});
      const nextValues = body.values && typeof body.values === 'object' ? body.values : existingRawValues;
      if (existing || body.upsertRow) {
        const storedValues = { ...nextValues };
        const pos = body.insertAfterRowKey !== undefined
          ? String(body.insertAfterRowKey || '').trim()
          : String(existingRawValues?.__insertAfterRowKey || '').trim();
        if (pos) storedValues.__insertAfterRowKey = pos;
        sqliteDb.prepare(`
          INSERT OR REPLACE INTO local_school_table_rows
          (tenant_id, table_id, row_key, row_label, values_json, submitted_by_name, submitted_by_role, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          tid,
          canonical,
          rowKey,
          String(body.rowLabel ?? existing?.row_label ?? ''),
          JSON.stringify(storedValues),
          String(existing?.submitted_by_name || callerName),
          String(existing?.submitted_by_role || 'owner'),
          String(existing?.created_at || now),
          now
        );
      }
      const upsertCell = sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_table_cells
        (tenant_id, table_id, row_key, col_id, cell_value, submitted_by_name, submitted_by_role, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const [cid, val] of Object.entries(nextValues)) {
        if (String(cid).startsWith('col_')) {
          upsertCell.run(tid, canonical, rowKey, cid, String(val ?? ''), callerName, 'owner', now);
        }
      }
    }

    const allSchemas = loadTenantTableSchemas(tid);
    await syncTableSchemasToFirestore(tid, allSchemas);
    res.json({ ok: true, tenantId: tid, tableId: canonical, rowKey, schema: allSchemas[canonical] || null, schemas: allSchemas });
  });

  router.delete('/table-schemas/:tableId/rows/:rowKey', requireOwnerRole, async (req, res) => {
    const tid = resolveTenantId(req);
    const canonical = resolveCanonicalTableId(req.params.tableId);
    const rowKey = String(req.params.rowKey || '').trim();

    if (sqliteDb && rowKey) {
      sqliteDb.prepare('DELETE FROM local_school_table_rows WHERE tenant_id = ? AND table_id = ? AND row_key = ?').run(tid, canonical, rowKey);
      sqliteDb.prepare('DELETE FROM local_school_table_cells WHERE tenant_id = ? AND table_id = ? AND row_key = ?').run(tid, canonical, rowKey);
    }

    const allSchemas = loadTenantTableSchemas(tid);
    await syncTableSchemasToFirestore(tid, allSchemas);
    res.json({ ok: true, tenantId: tid, tableId: canonical, deletedRowKey: rowKey, schema: allSchemas[canonical] || null, schemas: allSchemas });
  });

  router.delete('/table-schemas/:tableId/cells/:rowKey/:colId', requireOwnerRole, async (req, res) => {
    const tid = resolveTenantId(req);
    const canonical = resolveCanonicalTableId(req.params.tableId);
    const rowKey = String(req.params.rowKey || '').trim();
    const colId = String(req.params.colId || '').trim();
    const now = new Date().toISOString();

    if (sqliteDb && rowKey && colId) {
      sqliteDb.prepare(
        'DELETE FROM local_school_table_cells WHERE tenant_id = ? AND table_id = ? AND row_key = ? AND col_id = ?'
      ).run(tid, canonical, rowKey, colId);

      const rr = sqliteDb
        .prepare('SELECT values_json FROM local_school_table_rows WHERE tenant_id = ? AND table_id = ? AND row_key = ?')
        .get(tid, canonical, rowKey);
      if (rr) {
        const vals = safeJsonParse(rr.values_json, {});
        if (colId in vals) {
          delete vals[colId];
          sqliteDb.prepare(
            'UPDATE local_school_table_rows SET values_json = ?, updated_at = ? WHERE tenant_id = ? AND table_id = ? AND row_key = ?'
          ).run(JSON.stringify(vals), now, tid, canonical, rowKey);
        }
      }
    }

    const allSchemas = loadTenantTableSchemas(tid);
    await syncTableSchemasToFirestore(tid, allSchemas);
    res.json({ ok: true, tenantId: tid, tableId: canonical, rowKey, deletedColId: colId, schema: allSchemas[canonical] || null, schemas: allSchemas });
  });

  const normalizeServerPrintBranding = (raw, fallbackSchoolName = '') => {
    const src = raw && typeof raw === 'object' ? raw : {};
    const validSections = ['header', 'meta', 'person', 'amounts', 'verification', 'footer'];
    const lockedSections = new Set(['header', 'amounts']);
    const sectionOrder = [];
    if (Array.isArray(src.sectionOrder)) {
      for (const s of src.sectionOrder) {
        if (validSections.includes(s) && !sectionOrder.includes(s)) sectionOrder.push(s);
      }
    }
    for (const s of validSections) {
      if (!sectionOrder.includes(s)) sectionOrder.push(s);
    }
    const hiddenSections = Array.isArray(src.hiddenSections)
      ? src.hiddenSections.filter((s) => validSections.includes(s) && !lockedSections.has(s))
      : [];
    const logoRaw = String(src.logoDataUrl || '').trim();
    const logoDataUrl =
      logoRaw.length <= 750000 && /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(logoRaw)
        ? logoRaw
        : '';
    const accent = /^#[0-9a-fA-F]{6}$/.test(String(src.headerAccentColor || '').trim())
      ? String(src.headerAccentColor).trim()
      : '#0f172a';
    const stampAllowed = new Set(['PAID', 'VERIFIED', 'ORIGINAL', 'NONE']);
    const currencyAllowed = new Set(['PKR', 'USD', 'AED', 'SAR', 'GBP']);
    const normalizeTableOverridesServer = (rawMap) => {
      if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return {};
      const out = {};
      for (const [k, v] of Object.entries(rawMap)) {
        const cleanKey = String(k || '').trim().slice(0, 80);
        if (!cleanKey || !v || typeof v !== 'object') continue;
        const ov = {};
        if (typeof v.customHeading === 'string' && v.customHeading.trim()) {
          ov.customHeading = v.customHeading.trim().slice(0, 140);
        }
        if (v.defaultFormat === 'a4' || v.defaultFormat === '80mm' || v.defaultFormat === '58mm') {
          ov.defaultFormat = v.defaultFormat;
        }
        if (v.a4Orientation === 'landscape' || v.a4Orientation === 'portrait') {
          ov.a4Orientation = v.a4Orientation;
        }
        if (v.slipLayout === 'voucher_grid' || v.slipLayout === 'ledger_row') {
          ov.slipLayout = v.slipLayout;
        }
        if (typeof v.showFieldLogos === 'boolean') {
          ov.showFieldLogos = v.showFieldLogos;
        }
        if (typeof v.showWatermark === 'boolean') {
          ov.showWatermark = v.showWatermark;
        }
        if (v.logoPlacement === 'left' || v.logoPlacement === 'top' || v.logoPlacement === 'right') {
          ov.logoPlacement = v.logoPlacement;
        }
        if (v.headerAlign === 'left' || v.headerAlign === 'center' || v.headerAlign === 'right') {
          ov.headerAlign = v.headerAlign;
        }
        if (stampAllowed.has(v.stampLabel)) {
          ov.stampLabel = v.stampLabel;
        }
        if (Object.keys(ov).length > 0) {
          out[cleanKey] = ov;
        }
      }
      return out;
    };
    return {
      schoolName: String(src.schoolName || fallbackSchoolName || 'SoftCode Premier Academy').trim().slice(0, 140),
      campusTagline: String(src.campusTagline || '').trim().slice(0, 180),
      registrationNo: String(src.registrationNo || '').trim().slice(0, 120),
      address: String(src.address || '').trim().slice(0, 220),
      phone: String(src.phone || '').trim().slice(0, 60),
      website: String(src.website || '').trim().slice(0, 120),
      signatoryTitle: String(src.signatoryTitle || 'Principal & Controller of Examinations').trim().slice(0, 120),
      monogramInitials: String(src.monogramInitials || 'SPA').trim().toUpperCase().slice(0, 4),
      headerAccentColor: accent,
      defaultPaperWidth: src.defaultPaperWidth === '58mm' ? '58mm' : '80mm',
      stampLabel: stampAllowed.has(src.stampLabel) ? src.stampLabel : 'VERIFIED',
      currencySymbol: currencyAllowed.has(src.currencySymbol) ? src.currencySymbol : 'PKR',
      thermalDualCopy: Boolean(src.thermalDualCopy),
      autoKickCashDrawer: Boolean(src.autoKickCashDrawer),
      autoCutThermal: src.autoCutThermal !== false,
      footerNote: String(src.footerNote || '').trim().slice(0, 300),
      showLogoCrest: src.showLogoCrest !== false,
      showQrVerification: src.showQrVerification !== false,
      showBarcodeVerification: src.showBarcodeVerification !== false,
      logoDataUrl,
      logoPlacement: src.logoPlacement === 'top' || src.logoPlacement === 'right' ? src.logoPlacement : 'left',
      logoSizePx: Math.min(84, Math.max(24, Number(src.logoSizePx) || 44)),
      headerAlign: src.headerAlign === 'left' || src.headerAlign === 'right' ? src.headerAlign : 'center',
      sectionOrder,
      hiddenSections,
      verificationOrder:
        src.verificationOrder === 'qr_first' || src.verificationOrder === 'side_by_side'
          ? src.verificationOrder
          : 'barcode_first',
      tableDefaultFormat: src.tableDefaultFormat === 'a4' || src.tableDefaultFormat === '58mm' ? src.tableDefaultFormat : '80mm',
      tableA4Orientation: src.tableA4Orientation === 'portrait' ? 'portrait' : 'landscape',
      tableSlipLayout: src.tableSlipLayout === 'ledger_row' ? 'ledger_row' : 'voucher_grid',
      tableShowFieldLogos: Boolean(src.tableShowFieldLogos),
      tableShowWatermark: src.tableShowWatermark !== false,
      tableOverrides: normalizeTableOverridesServer(src.tableOverrides)
    };
  };

  const readWorkspaceSnapshot = async (tid) => {
    let payload = null;
    let schoolName = '';
    if (sqliteDb) {
      try {
        const row = sqliteDb.prepare('SELECT school_name, payload_json FROM local_school_workspaces WHERE tenant_id = ?').get(tid);
        if (row?.payload_json) {
          payload = JSON.parse(row.payload_json);
          schoolName = String(row.school_name || payload?.schoolName || '');
        }
      } catch {}
    }
    if (!payload && db) {
      try {
        const snap = await getDoc(doc(db, 'school_workspaces', tid));
        if (snap.exists()) {
          payload = snap.data() || {};
          schoolName = String(payload.schoolName || '');
        }
      } catch {}
    }
    return { payload: payload && typeof payload === 'object' ? payload : {}, schoolName };
  };

  router.get('/print-branding', async (req, res) => {
    const tid = resolveTenantId(req);
    const { payload, schoolName } = await readWorkspaceSnapshot(tid);
    const printBranding = payload.printBranding
      ? normalizeServerPrintBranding(payload.printBranding, schoolName)
      : null;
    res.json({ ok: true, tenantId: tid, schoolName, printBranding });
  });

  router.put('/print-branding', requireOwnerRole, async (req, res) => {
    const tid = resolveTenantId(req);
    const { payload, schoolName } = await readWorkspaceSnapshot(tid);
    const incoming = req.body?.printBranding || req.body || {};
    const normalized = normalizeServerPrintBranding(incoming, schoolName || payload.schoolName);
    const nextSchoolName = normalized.schoolName || schoolName || String(payload.schoolName || '');
    const nextSettingsForm = payload.settingsForm && typeof payload.settingsForm === 'object'
      ? {
          ...payload.settingsForm,
          schoolName: nextSchoolName || payload.settingsForm.schoolName,
          phone: normalized.phone || payload.settingsForm.phone
        }
      : payload.settingsForm;

    const nextPayload = {
      ...payload,
      schoolName: nextSchoolName,
      ...(nextSettingsForm ? { settingsForm: nextSettingsForm } : {}),
      printBranding: normalized
    };

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_workspaces (tenant_id, school_name, payload_json, updated_at)
        VALUES (?, ?, ?, ?)
      `).run(tid, nextSchoolName, JSON.stringify(nextPayload), new Date().toISOString());
    }
    if (db) {
      try {
        await setDoc(doc(db, 'school_workspaces', tid), {
          schoolName: nextSchoolName,
          ...(nextSettingsForm ? { settingsForm: nextSettingsForm } : {}),
          printBranding: normalized,
          tenant_id: tid,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch {}
    }
    res.json({ ok: true, tenantId: tid, printBranding: normalized });
  });

  router.delete('/print-branding', requireOwnerRole, async (req, res) => {
    const tid = resolveTenantId(req);
    const { payload, schoolName } = await readWorkspaceSnapshot(tid);
    const { printBranding: _removed, ...restPayload } = payload;
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_workspaces (tenant_id, school_name, payload_json, updated_at)
        VALUES (?, ?, ?, ?)
      `).run(tid, schoolName, JSON.stringify(restPayload), new Date().toISOString());
    }
    if (db) {
      try {
        await setDoc(doc(db, 'school_workspaces', tid), {
          printBranding: null,
          tenant_id: tid,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch {}
    }
    res.json({ ok: true, tenantId: tid, reset: true });
  });

  router.get('/workspace', async (req, res) => {
    const tid = resolveTenantId(req);
    let workspace = null;
    if (sqliteDb) {
      try {
        const row = sqliteDb.prepare('SELECT * FROM local_school_workspaces WHERE tenant_id = ?').get(tid);
        if (row && row.payload_json) {
          workspace = {
            tenantId: tid,
            schoolName: row.school_name || '',
            updatedAt: row.updated_at,
            ...JSON.parse(row.payload_json)
          };
        }
      } catch {}
    }
    let tableSchemas = loadTenantTableSchemas(tid);
    if ((!workspace || Object.keys(tableSchemas).length === 0) && db) {
      try {
        const snap = await getDoc(doc(db, 'school_workspaces', tid));
        if (snap.exists()) {
          const cloudData = snap.data() || {};
          if (!workspace && Object.keys(cloudData).length > 0) {
            const { tableSchemas: _ts, tenant_id: _tid, ...restCloud } = cloudData;
            workspace = { tenantId: tid, ...restCloud };
            if (sqliteDb) {
              try {
                sqliteDb.prepare(`
                  INSERT OR REPLACE INTO local_school_workspaces (tenant_id, school_name, payload_json, updated_at)
                  VALUES (?, ?, ?, ?)
                `).run(tid, String(workspace.schoolName || ''), JSON.stringify(restCloud), String(workspace.updatedAt || new Date().toISOString()));
              } catch {}
            }
          }
          if (Object.keys(tableSchemas).length === 0 && cloudData.tableSchemas) {
            const hydrated = await hydrateTenantTableSchemasFromCloud(tid);
            if (Object.keys(hydrated).length > 0) {
              tableSchemas = hydrated;
            }
          }
        }
      } catch {}
    }
    const role = resolveUserRole(req);
    const isOwner = !role || OWNER_ROLES.has(role);
    const scope = resolveBranchWingScope(req);
    const scopeSql = scope.errorStatus ? { sql: '', params: [] } : buildScopeSql(scope);
    const rowIso = resolveRowIsolation ? resolveRowIsolation(req, tid) : null;

    workspace = hydrateWorkspaceWithNormalizedCollections(sqliteDb, tid, workspace, {
      role,
      isOwner,
      scopeSql,
      rowIso
    });

    if (workspace) {
      workspace.tableSchemas = tableSchemas;
    } else if (Object.keys(tableSchemas).length > 0) {
      workspace = { tenantId: tid, tableSchemas };
    }
    res.json({ ok: true, tenantId: tid, workspace });
  });

  router.put('/workspace', rejectRestrictedRole(['student', 'parent']), async (req, res) => {
    const tid = resolveTenantId(req);
    const body = req.body || {};
    const role = resolveUserRole(req);
    const isOwner = Boolean(role && OWNER_ROLES.has(role));
    const {
      tableSchemas: incomingSchemas,
      printBranding: incomingPrintBranding,
      schoolName: incomingSchoolName,
      settingsForm: incomingSettingsForm,
      ...restBody
    } = body;

    let workspacePayload;
    if (isOwner) {
      workspacePayload = {
        ...restBody,
        ...(incomingSchoolName !== undefined ? { schoolName: incomingSchoolName } : {}),
        ...(incomingSettingsForm !== undefined ? { settingsForm: incomingSettingsForm } : {}),
        ...(incomingPrintBranding !== undefined
          ? { printBranding: normalizeServerPrintBranding(incomingPrintBranding, incomingSchoolName) }
          : {}),
        ...(incomingSchemas !== undefined ? { tableSchemas: incomingSchemas } : {})
      };
    } else {
      // Preserve Owner-controlled branding, identity, governance, payroll & tableSchemas when non-owner portals sync workspace state
      const existing = await readWorkspaceSnapshot(tid);
      const preservedSchoolName = existing.payload.schoolName || (typeof incomingSchoolName === 'string' ? incomingSchoolName.trim() : '');
      const sanitizedRest = { ...restBody };
      delete sanitizedRest.schoolBranchRecords;
      delete sanitizedRest.schoolWingRecords;
      delete sanitizedRest.ownerAttendancePolicy;
      delete sanitizedRest.staffPayrolls;
      const isTeacherOrAccountant = role === 'teacher' || role === 'accountant';
      if (isTeacherOrAccountant) {
        delete sanitizedRest.timetables;
        delete sanitizedRest.feeStructureCatalog;
        delete sanitizedRest.schoolEventsList;
      }
      if (role === 'teacher') {
        delete sanitizedRest.schoolExpenses;
      }
      workspacePayload = {
        ...sanitizedRest,
        ...(preservedSchoolName ? { schoolName: preservedSchoolName } : {}),
        ...(existing.payload.settingsForm ? { settingsForm: existing.payload.settingsForm } : {}),
        ...(existing.payload.printBranding ? { printBranding: existing.payload.printBranding } : {}),
        ...(existing.payload.schoolBranchRecords !== undefined ? { schoolBranchRecords: existing.payload.schoolBranchRecords } : {}),
        ...(existing.payload.schoolWingRecords !== undefined ? { schoolWingRecords: existing.payload.schoolWingRecords } : {}),
        ...(existing.payload.ownerAttendancePolicy !== undefined ? { ownerAttendancePolicy: existing.payload.ownerAttendancePolicy } : {}),
        ...(existing.payload.staffPayrolls !== undefined ? { staffPayrolls: existing.payload.staffPayrolls } : {}),
        ...(isTeacherOrAccountant && existing.payload.timetables !== undefined ? { timetables: existing.payload.timetables } : {}),
        ...(isTeacherOrAccountant && existing.payload.feeStructureCatalog !== undefined ? { feeStructureCatalog: existing.payload.feeStructureCatalog } : {}),
        ...(isTeacherOrAccountant && existing.payload.schoolEventsList !== undefined ? { schoolEventsList: existing.payload.schoolEventsList } : {})
      };
    }

    const schoolName = String(workspacePayload.schoolName || '');
    const isTeacherOrAccountant = role === 'teacher' || role === 'accountant';
    const scope = resolveBranchWingScope(req);
    const { leanPayload, synced } = syncNormalizedCollectionsFromWorkspace(sqliteDb, tid, workspacePayload, {
      allowTimetables: isOwner || role === 'principal',
      allowPayroll: isOwner,
      allowGeneral: isOwner || role === 'principal' || !isTeacherOrAccountant,
      allowExpenses: isOwner || role === 'principal' || role === 'accountant',
      defaultBranchId: scope?.writeBranchId || DEFAULT_BRANCH_ID,
      defaultWingId: scope?.writeWingId || DEFAULT_WING_ID
    });

    const serialized = JSON.stringify(leanPayload);
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_workspaces (tenant_id, school_name, payload_json, updated_at)
        VALUES (?, ?, ?, ?)
      `).run(tid, schoolName, serialized, new Date().toISOString());
    }
    if (db) {
      try {
        const ref = doc(db, 'school_workspaces', tid);
        const now = new Date().toISOString();
        if (isOwner && incomingSchemas && typeof incomingSchemas === 'object') {
          const existingSnap = await getDoc(ref);
          if (existingSnap.exists()) {
            await updateDoc(ref, {
              ...leanPayload,
              tableSchemas: incomingSchemas,
              tenant_id: tid,
              updatedAt: now
            });
          } else {
            await setDoc(ref, {
              ...leanPayload,
              tenant_id: tid,
              updatedAt: now
            }, { merge: true });
          }
        } else {
          await setDoc(ref, {
            ...leanPayload,
            tenant_id: tid,
            updatedAt: now
          }, { merge: true });
        }
      } catch {}
    }
    res.json({ ok: true, tenantId: tid, ownerProtected: !isOwner, normalizedSynced: synced });
  });
}
