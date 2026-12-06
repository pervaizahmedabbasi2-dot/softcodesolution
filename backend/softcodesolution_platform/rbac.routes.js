import express from 'express';
import crypto from 'crypto';
import { doc, setDoc, deleteDoc } from '../auth_security/firebase_admin_db.js';
import { createSessionAuth } from '../auth_security/session_auth.js';

export const DEFAULT_ROLES = [
  { id: 'super_admin', name: 'Super Admin', description: 'Unrestricted root platform controller', status: 'ACTIVE', users_count: 2, created_at: new Date('2026-01-01').toISOString() },
  { id: 'client_admin', name: 'Client Tenant Admin', description: 'Tenant enterprise account administrator', status: 'ACTIVE', users_count: 14, created_at: new Date('2026-01-05').toISOString() },
  { id: 'compliance_officer', name: 'Compliance & Legal Officer', description: 'Access to SOC2, GDPR, and data protection logs', status: 'ACTIVE', users_count: 3, created_at: new Date('2026-01-10').toISOString() },
  { id: 'devops_lead', name: 'DevOps & API Architect', description: 'API Gateway, Webhooks, Global Edge routing manager', status: 'ACTIVE', users_count: 5, created_at: new Date('2026-01-12').toISOString() },
  { id: 'billing_manager', name: 'Financial & Billing Controller', description: 'Invoicing, refund approvals, and quota billing', status: 'ACTIVE', users_count: 4, created_at: new Date('2026-01-15').toISOString() }
];

export const DEFAULT_PERMISSIONS = [
  { module: 'Core Dashboard & Analytics', read: true, write: true, delete: false, export: true },
  { module: 'Tenant & Multi-Company Console', read: true, write: true, delete: true, export: true },
  { module: 'License Key Generator & Binding', read: true, write: true, delete: false, export: true },
  { module: 'Security & NOC Telemetry', read: true, write: true, delete: false, export: true },
  { module: 'API Gateway & Global Edge', read: true, write: true, delete: false, export: false },
  { module: 'Compliance & SOC2 Vault', read: true, write: false, delete: false, export: true },
  { module: 'Billing & Invoicing Ledger', read: true, write: true, delete: false, export: true }
];

export const DEFAULT_RBAC_USERS = [
  { id: 'usr-1', name: 'Alexander Wright', email: 'alex.wright@enterprise.softcode.com', role_id: 'super_admin', status: 'ACTIVE', assigned_at: '2026-01-10' },
  { id: 'usr-2', name: 'Sophia Chen', email: 'sophia.chen@enterprise.softcode.com', role_id: 'compliance_officer', status: 'ACTIVE', assigned_at: '2026-01-12' },
  { id: 'usr-3', name: 'Marcus Vance', email: 'marcus.v@enterprise.softcode.com', role_id: 'devops_lead', status: 'ACTIVE', assigned_at: '2026-02-01' }
];

export const DEFAULT_AUDIT_LOGS = [
  { id: 'aud-991', time: '2026-04-01T10:00:00.000Z', user: 'admin@softcode.com', action: 'ROLE_POLICY_UPDATED', detail: 'Initialized platform RBAC permission matrix for enterprise roles' },
  { id: 'aud-992', time: '2026-04-01T09:00:00.000Z', user: 'compliance@softcode.com', action: 'KEY_ROTATION_SCHEDULED', detail: 'Verified ML-DSA-87 & Ed25519 digital signature keys for License Vault' },
  { id: 'aud-993', time: '2026-04-01T08:00:00.000Z', user: 'system_daemon', action: 'AUTO_BACKUP_COMPLETED', detail: 'Triple-redundant snapshot verified across local SQLite & cloud sync' }
];

export function createRbacRouter(sqliteDb, db, getCollectionDocs, existingSessionAuth = null) {
  const router = express.Router();
  const sessionAuth = existingSessionAuth || createSessionAuth(sqliteDb);

  // Fallback in-memory stores only used when sqliteDb is absent in unit tests
  let memoryRoles = [...DEFAULT_ROLES];
  let memoryPermissions = DEFAULT_PERMISSIONS.map((p) => ({ ...p }));
  let memoryUsers = DEFAULT_RBAC_USERS.map((u) => ({ ...u }));
  let memoryAudit = DEFAULT_AUDIT_LOGS.map((a) => ({ ...a }));

  function ensureTablesAndSeed() {
    if (!sqliteDb) return;
    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS platform_roles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        status TEXT DEFAULT 'ACTIVE',
        users_count INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS platform_rbac_permissions (
        module TEXT PRIMARY KEY,
        can_read INTEGER DEFAULT 1,
        can_write INTEGER DEFAULT 0,
        can_delete INTEGER DEFAULT 0,
        can_export INTEGER DEFAULT 0,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS platform_rbac_users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        role_id TEXT DEFAULT 'client_admin',
        status TEXT DEFAULT 'ACTIVE',
        assigned_at TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS platform_audit_logs (
        id TEXT PRIMARY KEY,
        event_time TEXT NOT NULL,
        actor_email TEXT NOT NULL,
        action TEXT NOT NULL,
        detail TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    const roleCount = sqliteDb.prepare('SELECT COUNT(*) as cnt FROM platform_roles').get()?.cnt || 0;
    if (roleCount === 0) {
      const insertRole = sqliteDb.prepare(`
        INSERT OR IGNORE INTO platform_roles (id, name, description, status, users_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const r of DEFAULT_ROLES) {
        insertRole.run(r.id, r.name, r.description, r.status, r.users_count, r.created_at);
      }
    }

    const permCount = sqliteDb.prepare('SELECT COUNT(*) as cnt FROM platform_rbac_permissions').get()?.cnt || 0;
    if (permCount === 0) {
      const insertPerm = sqliteDb.prepare(`
        INSERT OR IGNORE INTO platform_rbac_permissions (module, can_read, can_write, can_delete, can_export, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      const now = new Date().toISOString();
      for (const p of DEFAULT_PERMISSIONS) {
        insertPerm.run(p.module, p.read ? 1 : 0, p.write ? 1 : 0, p.delete ? 1 : 0, p.export ? 1 : 0, now);
      }
    }

    const userCount = sqliteDb.prepare('SELECT COUNT(*) as cnt FROM platform_rbac_users').get()?.cnt || 0;
    if (userCount === 0) {
      const insertUser = sqliteDb.prepare(`
        INSERT OR IGNORE INTO platform_rbac_users (id, name, email, role_id, status, assigned_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      const now = new Date().toISOString();
      for (const u of DEFAULT_RBAC_USERS) {
        insertUser.run(u.id, u.name, u.email, u.role_id, u.status, u.assigned_at, now);
      }
    }

    const auditCount = sqliteDb.prepare('SELECT COUNT(*) as cnt FROM platform_audit_logs').get()?.cnt || 0;
    if (auditCount === 0) {
      const insertAudit = sqliteDb.prepare(`
        INSERT OR IGNORE INTO platform_audit_logs (id, event_time, actor_email, action, detail, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const a of DEFAULT_AUDIT_LOGS) {
        insertAudit.run(a.id, a.time, a.user, a.action, a.detail, a.time);
      }
    }
  }

  try {
    ensureTablesAndSeed();
  } catch {}

  function recordAudit(req, action, detail) {
    const actor = String(req?.user?.email || 'superadmin@softcodesolution.com');
    const now = new Date().toISOString();
    const id = `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    if (sqliteDb) {
      try {
        sqliteDb
          .prepare('INSERT INTO platform_audit_logs (id, event_time, actor_email, action, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(id, now, actor, action, detail, now);
      } catch {}
    } else {
      memoryAudit.unshift({ id, time: now, user: actor, action, detail });
    }
  }

  function listRoles() {
    if (!sqliteDb) return memoryRoles;
    return sqliteDb.prepare('SELECT * FROM platform_roles ORDER BY created_at ASC').all().map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description || '',
      status: r.status || 'ACTIVE',
      users_count: Number(r.users_count || 0),
      created_at: r.created_at
    }));
  }

  function listPermissions() {
    if (!sqliteDb) return memoryPermissions;
    return sqliteDb.prepare('SELECT * FROM platform_rbac_permissions ORDER BY rowid ASC').all().map((p) => ({
      module: p.module,
      read: Boolean(p.can_read),
      write: Boolean(p.can_write),
      delete: Boolean(p.can_delete),
      export: Boolean(p.can_export)
    }));
  }

  function listUsers() {
    if (!sqliteDb) return memoryUsers;
    return sqliteDb.prepare('SELECT * FROM platform_rbac_users ORDER BY assigned_at DESC, updated_at DESC').all().map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role_id: u.role_id || 'client_admin',
      status: u.status || 'ACTIVE',
      assigned_at: u.assigned_at || ''
    }));
  }

  router.use(sessionAuth.requireSuperAdmin);

  router.get('/roles', async (req, res) => {
    const localRoles = listRoles();
    if (!sqliteDb && getCollectionDocs) {
      const remoteRoles = await getCollectionDocs('roles', DEFAULT_ROLES);
      return res.json({ ok: true, roles: remoteRoles });
    }
    res.json({ ok: true, roles: localRoles });
  });

  router.post('/roles/save', async (req, res) => {
    try {
      const payload = req.body || {};
      const roleId = String(payload.id || `role-${Date.now()}`).trim();
      const name = String(payload.name || 'Custom Role').trim();
      const description = String(payload.description || '').trim();
      const status = String(payload.status || 'ACTIVE').trim().toUpperCase();
      const usersCount = Number(payload.users_count || 0);
      const now = new Date().toISOString();

      if (sqliteDb) {
        sqliteDb.prepare(`
          INSERT INTO platform_roles (id, name, description, status, users_count, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            description = excluded.description,
            status = excluded.status,
            users_count = excluded.users_count
        `).run(roleId, name, description, status, usersCount, now);
      } else {
        const idx = memoryRoles.findIndex((r) => r.id === roleId);
        const rec = { id: roleId, name, description, status, users_count: usersCount, created_at: now };
        if (idx >= 0) memoryRoles[idx] = rec;
        else memoryRoles.push(rec);
      }

      if (db) {
        try {
          await setDoc(doc(db, 'roles', roleId), { id: roleId, name, description, status, users_count: usersCount, updated_at: now }, { merge: true });
        } catch (err) {
          console.warn('Firestore save role warn:', err.message);
        }
      }

      recordAudit(req, 'ROLE_SAVED', `Saved role policy "${name}" (${roleId}) with status ${status}`);
      res.json({ ok: true, message: 'Role persisted successfully', roleId, roles: listRoles() });
    } catch (e) {
      res.status(500).json({ ok: false, message: e.message });
    }
  });

  router.post('/roles/toggle', async (req, res) => {
    try {
      const roleId = String(req.body?.role_id || req.body?.id || '').trim();
      if (!roleId) {
        return res.status(400).json({ ok: false, message: 'role_id is required' });
      }
      if (roleId === 'super_admin') {
        return res.status(400).json({ ok: false, message: 'Root super_admin role cannot be disabled' });
      }

      let nextStatus = 'ACTIVE';
      if (sqliteDb) {
        const existing = sqliteDb.prepare('SELECT id, name, status FROM platform_roles WHERE id = ? LIMIT 1').get(roleId);
        if (!existing) {
          return res.status(404).json({ ok: false, message: `Role ${roleId} not found` });
        }
        nextStatus = String(existing.status || 'ACTIVE').toUpperCase() === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
        sqliteDb.prepare('UPDATE platform_roles SET status = ? WHERE id = ?').run(nextStatus, roleId);
      } else {
        const found = memoryRoles.find((r) => r.id === roleId);
        if (!found) return res.status(404).json({ ok: false, message: `Role ${roleId} not found` });
        nextStatus = found.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
        found.status = nextStatus;
      }

      if (db) {
        try {
          await setDoc(doc(db, 'roles', roleId), { id: roleId, status: nextStatus, updated_at: new Date().toISOString() }, { merge: true });
        } catch {}
      }

      recordAudit(req, 'ROLE_STATUS_TOGGLED', `Toggled role ${roleId} status to ${nextStatus}`);
      res.json({ ok: true, role_id: roleId, status: nextStatus, message: `Role ${roleId} is now ${nextStatus}`, roles: listRoles() });
    } catch (e) {
      res.status(500).json({ ok: false, message: e.message });
    }
  });

  router.post('/roles/delete', async (req, res) => {
    const roleId = String(req.body?.role_id || req.body?.id || '').trim();
    if (!roleId) return res.status(400).json({ ok: false, message: 'role_id is required' });
    if (roleId === 'super_admin') {
      return res.status(400).json({ ok: false, message: 'Root super_admin role cannot be deleted' });
    }
    if (sqliteDb) {
      sqliteDb.prepare('DELETE FROM platform_roles WHERE id = ?').run(roleId);
    } else {
      memoryRoles = memoryRoles.filter((r) => r.id !== roleId);
    }
    if (db) {
      try {
        await deleteDoc(doc(db, 'roles', roleId));
      } catch {}
    }
    recordAudit(req, 'ROLE_DELETED', `Deleted RBAC role ${roleId}`);
    res.json({ ok: true, message: `Role ${roleId} removed`, roles: listRoles() });
  });

  router.get('/permissions', (req, res) => {
    res.json({ ok: true, permissions: listPermissions() });
  });

  router.post('/permissions/save', (req, res) => {
    const incoming = req.body?.permissions;
    if (!Array.isArray(incoming)) {
      return res.status(400).json({ ok: false, message: 'permissions array is required' });
    }
    const now = new Date().toISOString();
    if (sqliteDb) {
      const upsert = sqliteDb.prepare(`
        INSERT INTO platform_rbac_permissions (module, can_read, can_write, can_delete, can_export, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(module) DO UPDATE SET
          can_read = excluded.can_read,
          can_write = excluded.can_write,
          can_delete = excluded.can_delete,
          can_export = excluded.can_export,
          updated_at = excluded.updated_at
      `);
      for (const item of incoming) {
        if (!item?.module) continue;
        upsert.run(
          String(item.module).trim(),
          item.read ? 1 : 0,
          item.write ? 1 : 0,
          item.delete ? 1 : 0,
          item.export ? 1 : 0,
          now
        );
      }
    } else {
      memoryPermissions = incoming.map((p) => ({
        module: String(p.module || ''),
        read: Boolean(p.read),
        write: Boolean(p.write),
        delete: Boolean(p.delete),
        export: Boolean(p.export)
      }));
    }
    recordAudit(req, 'PERMISSIONS_MATRIX_UPDATED', `Updated RBAC matrix across ${incoming.length} module entries`);
    res.json({ ok: true, message: 'Permissions saved', permissions: listPermissions() });
  });

  router.get('/users', (req, res) => {
    res.json({ ok: true, users: listUsers() });
  });

  router.post('/users/assign', (req, res) => {
    const { id, name, email, role_id = 'client_admin', status = 'ACTIVE' } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(name || cleanEmail.split('@')[0] || 'Platform User').trim();
    if (!cleanEmail) {
      return res.status(400).json({ ok: false, message: 'User email is required' });
    }
    const userId = String(id || `usr-${Date.now()}`).trim();
    const assignedAt = new Date().toISOString().split('T')[0];
    const now = new Date().toISOString();

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT INTO platform_rbac_users (id, name, email, role_id, status, assigned_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(email) DO UPDATE SET
          name = excluded.name,
          role_id = excluded.role_id,
          status = excluded.status,
          updated_at = excluded.updated_at
      `).run(userId, cleanName, cleanEmail, String(role_id), String(status).toUpperCase(), assignedAt, now);
    } else {
      const idx = memoryUsers.findIndex((u) => u.email === cleanEmail || u.id === userId);
      const rec = { id: userId, name: cleanName, email: cleanEmail, role_id, status: String(status).toUpperCase(), assigned_at: assignedAt };
      if (idx >= 0) memoryUsers[idx] = rec;
      else memoryUsers.unshift(rec);
    }

    recordAudit(req, 'USER_ROLE_ASSIGNED', `Assigned ${cleanEmail} to RBAC role ${role_id}`);
    res.json({ ok: true, message: 'User assigned to role', users: listUsers() });
  });

  router.post('/users/remove', (req, res) => {
    const targetId = String(req.body?.user_id || req.body?.id || '').trim();
    if (!targetId) {
      return res.status(400).json({ ok: false, message: 'user_id is required' });
    }
    if (sqliteDb) {
      sqliteDb.prepare('DELETE FROM platform_rbac_users WHERE id = ?').run(targetId);
    } else {
      memoryUsers = memoryUsers.filter((u) => u.id !== targetId);
    }
    recordAudit(req, 'USER_ROLE_REMOVED', `Removed user ${targetId} from RBAC directory`);
    res.json({ ok: true, message: 'User removed from role successfully', users: listUsers() });
  });

  router.get('/audit', (req, res) => {
    const auditLogs = sqliteDb
      ? sqliteDb.prepare('SELECT id, event_time AS time, actor_email AS user, action, detail FROM platform_audit_logs ORDER BY event_time DESC LIMIT 100').all()
      : memoryAudit;
    res.json({ ok: true, audit: auditLogs });
  });

  return router;
}
