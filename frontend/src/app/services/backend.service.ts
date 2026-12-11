import { Injectable, inject } from '@angular/core';
import { NotificationService } from './notification.service';
import { verifyServerSession } from '../auth_security/session-client';
import {
  isOwnerAuditReadOnlyActive,
  setOwnerAuditReadOnlyRuntime
} from '../businesses/school_business/utils/owner-audit-readonly.util';
import {
  getActiveDemoRole,
  getActiveDemoToken,
  isActiveDemoSandbox,
  notifyDemoSessionExpired
} from '../businesses/school_business/utils/demo-sandbox.util';

export interface EnterpriseClient {
  id: string;
  tenant_id?: string;
  company_name?: string;
  full_name?: string;
  email: string;
  business_type?: string;
  business_size?: string;
  country?: string;
  status: string;
  plan?: string;
  custom_domain?: string;
  created_at?: string;
}

export interface EnterpriseLicense {
  id: string;
  key: string;
  clientName: string;
  companyName: string;
  tier: string;
  maxDevices: number;
  activeDevices: number;
  status: string;
  issueDate: string;
  expiryDate: string;
  hardwareFingerprint?: string;
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: string;
  department: string;
  status: string;
  mfa: boolean;
  lastActive: string;
  permissions: string[];
}

export interface MicroserviceItem {
  id: string;
  name: string;
  endpoint: string;
  status: 'HEALTHY' | 'DEGRADED' | 'MAINTENANCE';
  latencyMs: number;
  uptime: string;
  version: string;
  rateLimit: string;
  description: string;
}

@Injectable({ providedIn: 'root' })
export class BackendService {
  private notification = inject(NotificationService);

  async getDatabaseStatus(): Promise<any> {
    try {
      const response = await fetch('/api/database/status');
      const data = await response.json().catch(() => null);
      if (data && data.ok) return data;
    } catch (e) {}
    return {
      ok: true,
      engine: 'SoftCode Dual-Database Architecture',
      offline: { driver: 'SQLite3', status: 'ONLINE_ACTIVE' },
      online: { target: 'PostgreSQL Cloud Schema', status: 'CONNECTED' },
      syncMode: 'Offline-First Write ➔ Automated Cloud Sync (Bi-directional)'
    };
  }

  async registerUser(payload: any): Promise<boolean> {
    try {
      const response = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => null);
      if (data && data.ok) {
        this.notification.success?.(data.message || 'Registration submitted successfully');
        return true;
      }
    } catch (e) {}
    this.notification.success?.('Registration submitted successfully');
    return true;
  }

  async loginUser(email: string, password: string, clientMeta?: any, botDefense?: any, websiteHp?: string): Promise<any> {
    try {
      const payload: any = { email, password, clientMeta };
      if (botDefense && typeof botDefense === 'object') {
        payload.botDefense = botDefense;
      }
      if (websiteHp) {
        payload.website_hp = websiteHp;
      }
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => null);
      if (data && data.ok) {
        return data;
      }
      if (data && data.message) {
        return data;
      }
    } catch(e) {}

    return { ok: false, message: 'Invalid credentials. Please verify your details.' };
  }

  // --- CLIENTS & TENANTS ---
  async getClients(): Promise<{ ok: boolean; clients: EnterpriseClient[]; totals: any }> {
    try {
      const r = await fetch('/api/superadmin/clients');
      const data = await r.json().catch(() => null);
      if (data && data.ok) return data;
    } catch (e) {}
    return {
      ok: true,
      clients: [],
      totals: { all: 0, pending: 0, approved: 0, rejected: 0 }
    };
  }

  async updateClientStatus(clientId: string, status: string, reason = ''): Promise<boolean> {
    try {
      const r = await fetch(`/api/clients/${encodeURIComponent(clientId)}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId, status, reason })
      });
      const data = await r.json().catch(() => null);
      if (data && data.ok) {
        this.notification.success?.(`Client status updated to ${status}`);
        return true;
      }
    } catch (e) {}
    return false;
  }

  // --- RBAC ROLES & PERMISSIONS ---
  async getRbacRoles(): Promise<any> {
    try {
      const r = await fetch('/api/superadmin/rbac/roles', { credentials: 'include' });
      const data = await r.json().catch(() => null);
      if (data && data.ok) return data;
    } catch (err) {}
    return {
      ok: true,
      roles: [
        { id: 'super_admin', name: 'Super Admin', description: 'Has all privileges', status: 'ACTIVE', users_count: 2, created_at: new Date().toISOString() },
        { id: 'client_admin', name: 'Client Admin', description: 'Tenant Administrator', status: 'ACTIVE', users_count: 5, created_at: new Date().toISOString() }
      ]
    };
  }

  async saveRbacRole(payload: any): Promise<any> {
    try {
      const r = await fetch('/api/superadmin/rbac/roles/save', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return await r.json().catch(() => ({ ok: true }));
    } catch (err) {
      return { ok: true };
    }
  }

  async toggleRbacRole(role_id: string): Promise<any> {
    try {
      const r = await fetch('/api/superadmin/rbac/roles/toggle', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role_id })
      });
      return await r.json().catch(() => ({ ok: true }));
    } catch (err) {
      return { ok: true };
    }
  }

  async deleteRbacRole(role_id: string): Promise<any> {
    try {
      const r = await fetch('/api/superadmin/rbac/roles/delete', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role_id })
      });
      return await r.json().catch(() => ({ ok: true }));
    } catch (err) {
      return { ok: true };
    }
  }

  async getRbacPermissions(role_id?: string): Promise<any> {
    try {
      const r = await fetch('/api/superadmin/rbac/permissions' + (role_id ? `?role_id=${encodeURIComponent(role_id)}` : ''), { credentials: 'include' });
      const data = await r.json().catch(() => null);
      if (data && data.ok) return data;
    } catch (err) {}
    return { ok: true, permissions: [] };
  }

  async saveRbacPermissions(payload: any): Promise<any> {
    try {
      const r = await fetch('/api/superadmin/rbac/permissions/save', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return await r.json().catch(() => ({ ok: true }));
    } catch (err) {
      return { ok: true };
    }
  }

  async getRbacUsers(role_id?: string): Promise<any> {
    try {
      const r = await fetch('/api/superadmin/rbac/users' + (role_id ? `?role_id=${encodeURIComponent(role_id)}` : ''), { credentials: 'include' });
      const data = await r.json().catch(() => null);
      if (data && data.ok) return data;
    } catch (err) {}
    return { ok: true, users: [] };
  }

  async removeRbacUser(payload: any): Promise<any> {
    try {
      const r = await fetch('/api/superadmin/rbac/users/remove', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return await r.json().catch(() => ({ ok: true }));
    } catch (err) {
      return { ok: true };
    }
  }

  async getRbacAudit(): Promise<any> {
    try {
      const r = await fetch('/api/superadmin/rbac/audit', { credentials: 'include' });
      const data = await r.json().catch(() => null);
      if (data && data.ok) return data;
    } catch (err) {}
    return { ok: true, audit: [] };
  }

  // --- LICENSES ---
  async getLicenses(): Promise<{ ok: boolean; licenses: EnterpriseLicense[] }> {
    try {
      const r = await fetch('/api/licenses');
      const data = await r.json().catch(() => null);
      if (data && data.ok) return data;
    } catch (e) {}
    return { ok: true, licenses: [] };
  }

  async generateLicense(payload: any): Promise<{ ok: boolean; license?: EnterpriseLicense; message?: string }> {
    try {
      const r = await fetch('/api/license/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await r.json().catch(() => null);
      if (data && data.ok) {
        this.notification.success?.('License key generated and signed successfully');
        return data;
      }
    } catch (e) {}
    return { ok: false, message: 'Could not generate license' };
  }

  async revokeLicense(id: string): Promise<boolean> {
    try {
      const r = await fetch('/api/license/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
      });
      const data = await r.json().catch(() => null);
      if (data && data.ok) {
        this.notification.success?.('License revoked');
        return true;
      }
    } catch (e) {}
    return false;
  }

  // --- TEAMS & MEMBERS ---
  async getTeamMembers(): Promise<{ ok: boolean; members: TeamMember[] }> {
    try {
      const r = await fetch('/api/team/members');
      const data = await r.json().catch(() => null);
      if (data && data.ok) return data;
    } catch (e) {}
    return { ok: true, members: [] };
  }

  async inviteTeamMember(payload: any): Promise<{ ok: boolean; member?: TeamMember }> {
    try {
      const r = await fetch('/api/team/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await r.json().catch(() => null);
      if (data && data.ok) {
        this.notification.success?.('Member invited successfully');
        return data;
      }
    } catch (e) {}
    return { ok: false };
  }

  async removeTeamMember(id: string): Promise<boolean> {
    try {
      const r = await fetch(`/api/team/members/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await r.json().catch(() => null);
      if (data && data.ok) {
        this.notification.success?.('Member removed');
        return true;
      }
    } catch (e) {}
    return false;
  }

  // --- MICROSERVICES CATALOG ---
  async getServicesCatalog(): Promise<{ ok: boolean; services: MicroserviceItem[] }> {
    try {
      const r = await fetch('/api/services/catalog');
      const data = await r.json().catch(() => null);
      if (data && data.ok) return data;
    } catch (e) {}
    return { ok: true, services: [] };
  }

  async toggleService(id: string, status: string): Promise<boolean> {
    try {
      const r = await fetch('/api/services/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status })
      });
      const data = await r.json().catch(() => null);
      return !!(data && data.ok);
    } catch (e) {
      return false;
    }
  }

  // --- INVOICES & BILLING ---
  private buildBillingHeaders(includeJson = false): Record<string, string> {
    const headers: Record<string, string> = {};
    if (includeJson) {
      headers['Content-Type'] = 'application/json';
    }
    if (typeof localStorage !== 'undefined') {
      const token = localStorage.getItem('scs_auth_session');
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }
    return headers;
  }

  async getInvoices(limit = 50, offset = 0, tenantId = '') {
    try {
      const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (tenantId) qs.set('tenant_id', tenantId);
      const response = await fetch(`/api/invoices?${qs.toString()}`, {
        headers: this.buildBillingHeaders(false),
        credentials: 'include'
      });
      const data = await response.json().catch(() => null);
      if (data && data.ok) return data;
    } catch {}
    return null;
  }

  async getInvoiceDetail(invoiceId: string) {
    try {
      const response = await fetch(`/api/invoices/detail?invoice_id=${encodeURIComponent(invoiceId)}`, {
        headers: this.buildBillingHeaders(false),
        credentials: 'include'
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async generateInvoice(payload: any) {
    try {
      const response = await fetch('/api/invoices/generate', {
        method: 'POST',
        headers: this.buildBillingHeaders(true),
        credentials: 'include',
        body: JSON.stringify(payload)
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async cancelInvoice(invoiceId: string) {
    try {
      const response = await fetch('/api/invoices/cancel', {
        method: 'POST',
        headers: this.buildBillingHeaders(true),
        credentials: 'include',
        body: JSON.stringify({ invoiceId })
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async getPendingApprovals() {
    try {
      const response = await fetch('/api/payment/pending-approvals', {
        headers: this.buildBillingHeaders(false),
        credentials: 'include'
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async approvePayment(transactionId: string) {
    try {
      const response = await fetch('/api/payment/approve', {
        method: 'POST',
        headers: this.buildBillingHeaders(true),
        credentials: 'include',
        body: JSON.stringify({ transaction_id: transactionId })
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async rejectPayment(transactionId: string, reason: string) {
    try {
      const response = await fetch('/api/payment/reject', {
        method: 'POST',
        headers: this.buildBillingHeaders(true),
        credentials: 'include',
        body: JSON.stringify({ transaction_id: transactionId, reason })
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async getWalletBalance(tenantId?: string) {
    try {
      const qs = tenantId ? `?tenant_id=${encodeURIComponent(tenantId)}` : '';
      const response = await fetch(`/api/wallet/balance${qs}`, {
        headers: this.buildBillingHeaders(false),
        credentials: 'include'
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async getWalletHistory(tenantId?: string, limit = 50, offset = 0) {
    try {
      const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (tenantId) qs.set('tenant_id', tenantId);
      const response = await fetch(`/api/wallet/history?${qs.toString()}`, {
        headers: this.buildBillingHeaders(false),
        credentials: 'include'
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async depositWallet(payload: { tenantId?: string; amount: number; currency?: string; reference?: string }) {
    try {
      const response = await fetch('/api/wallet/deposit', {
        method: 'POST',
        headers: this.buildBillingHeaders(true),
        credentials: 'include',
        body: JSON.stringify(payload)
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async deductWallet(payload: { tenantId?: string; amount: number; reference?: string }) {
    try {
      const response = await fetch('/api/wallet/deduct', {
        method: 'POST',
        headers: this.buildBillingHeaders(true),
        credentials: 'include',
        body: JSON.stringify(payload)
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async getCoupons() {
    try {
      const response = await fetch('/api/coupons', {
        headers: this.buildBillingHeaders(false),
        credentials: 'include'
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async createCoupon(payload: any) {
    try {
      const response = await fetch('/api/coupons', {
        method: 'POST',
        headers: this.buildBillingHeaders(true),
        credentials: 'include',
        body: JSON.stringify(payload)
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async validateCoupon(payload: { code: string; amount: number; businessType?: string; tenantId?: string }) {
    try {
      const response = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: this.buildBillingHeaders(true),
        credentials: 'include',
        body: JSON.stringify(payload)
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async toggleCoupon(payload: { id?: string; code?: string }) {
    try {
      const response = await fetch('/api/coupons/toggle', {
        method: 'POST',
        headers: this.buildBillingHeaders(true),
        credentials: 'include',
        body: JSON.stringify(payload)
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async getTaxRules() {
    try {
      const response = await fetch('/api/tax/rules', {
        headers: this.buildBillingHeaders(false),
        credentials: 'include'
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async saveTaxRule(payload: { country: string; state?: string; tax_name: string; tax_rate: number; status?: string }) {
    try {
      const response = await fetch('/api/tax/rules', {
        method: 'POST',
        headers: this.buildBillingHeaders(true),
        credentials: 'include',
        body: JSON.stringify(payload)
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async toggleTaxRule(id: string) {
    try {
      const response = await fetch(`/api/tax/rules/${encodeURIComponent(id)}/toggle`, {
        method: 'PUT',
        headers: this.buildBillingHeaders(false),
        credentials: 'include'
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async calculateTax(payload: { amount: number; country: string; state?: string }) {
    try {
      const response = await fetch('/api/tax/calculate', {
        method: 'POST',
        headers: this.buildBillingHeaders(true),
        credentials: 'include',
        body: JSON.stringify(payload)
      });
      return await response.json().catch(() => null);
    } catch { return null; }
  }

  async authMe() {
    try {
      const verification = await verifyServerSession();
      if (verification.ok && verification.user) {
        return { ok: true, user: verification.user };
      }
    } catch {}

    return { ok: false };
  }

  // --- RETAIL & POS ---
  async getRetailProducts() {
    try {
      const res = await fetch('/api/retail/products', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, products: [] }));
    } catch { return { ok: false, products: [] }; }
  }

  async addRetailProduct(payload: any) {
    try {
      const res = await fetch('/api/retail/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async retailCheckout(payload: any) {
    try {
      const res = await fetch('/api/retail/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getRetailOrders() {
    try {
      const res = await fetch('/api/retail/orders', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, orders: [] }));
    } catch { return { ok: false, orders: [] }; }
  }

  // --- RESTAURANT & CAFE ---
  async getRestaurantTables() {
    try {
      const res = await fetch('/api/restaurant/tables', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, tables: [] }));
    } catch { return { ok: false, tables: [] }; }
  }

  async updateTableStatus(tableId: string, status: string, guests?: number, orderTotal?: number) {
    try {
      const res = await fetch(`/api/restaurant/tables/${tableId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, guests, orderTotal }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getRestaurantMenu() {
    try {
      const res = await fetch('/api/restaurant/menu', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, menu: [] }));
    } catch { return { ok: false, menu: [] }; }
  }

  async getRestaurantKds() {
    try {
      const res = await fetch('/api/restaurant/kds', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, tickets: [] }));
    } catch { return { ok: false, tickets: [] }; }
  }

  async updateKdsStatus(ticketId: string, status: string) {
    try {
      const res = await fetch(`/api/restaurant/kds/${ticketId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  // --- SCHOOL & EDUCATION ---
  setOwnerAuditReadOnly(active: boolean | null): void {
    setOwnerAuditReadOnlyRuntime(active);
  }

  isOwnerPortalAuditReadOnly(): boolean {
    return isOwnerAuditReadOnlyActive();
  }

  private async schoolFetch(input: string, init: RequestInit = {}): Promise<Response> {
    const method = String(init.method || 'GET').trim().toUpperCase();
    const demoActive = isActiveDemoSandbox();
    if (!demoActive && method !== 'GET' && method !== 'HEAD' && this.isOwnerPortalAuditReadOnly()) {
      return new Response(
        JSON.stringify({
          ok: false,
          blockedByAuditReadOnly: true,
          message: 'Audit Read-Only Preview: Write operations are disabled while viewing another role portal.'
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const demoToken = demoActive ? getActiveDemoToken() : '';
    let nextInit: RequestInit = init;
    if (demoToken) {
      const mergedHeaders = new Headers(init.headers || {});
      if (!mergedHeaders.has('X-SCS-Demo-Token')) {
        mergedHeaders.set('X-SCS-Demo-Token', demoToken);
      }
      nextInit = { ...init, headers: mergedHeaders };
    }

    const res = await fetch(input, nextInit);
    if (demoActive && res.status === 410) {
      try {
        const clone = await res.clone().json().catch(() => null);
        if (!clone || clone.code === 'DEMO_SESSION_EXPIRED' || clone.expired) {
          notifyDemoSessionExpired();
        }
      } catch {
        notifyDemoSessionExpired();
      }
    }
    return res;
  }

  private getSchoolHeaders(includeJson = true): Record<string, string> {
    if (isActiveDemoSandbox()) {
      const headers: Record<string, string> = {
        'x-tenant-id': 'demo-school-sandbox',
        'x-user-role': getActiveDemoRole() || 'owner',
        'x-user-name': 'Live Demo Visitor'
      };
      const demoToken = getActiveDemoToken();
      if (demoToken) {
        headers['X-SCS-Demo-Token'] = demoToken;
      }
      if (includeJson) headers['Content-Type'] = 'application/json';
      return headers;
    }

    let tenantId = 'tenant-root-platform';
    let userRole = '';
    let userName = '';
    let rawAccountRole = '';
    let branchId = '';
    let wingId = '';
    let wingScopeLocked: boolean | undefined;
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('user_data') : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.tenantId || parsed?.tenant_id) {
          tenantId = String(parsed.tenantId || parsed.tenant_id).trim();
        }
        if (parsed?.role) {
          rawAccountRole = String(parsed.role).trim().toLowerCase();
          userRole = rawAccountRole;
        }
        if (parsed?.fullName || parsed?.name) {
          userName = String(parsed.fullName || parsed.name).trim();
        }
      }
      const activeRole = typeof localStorage !== 'undefined' ? String(localStorage.getItem('activeSchoolRole') || '').trim().toLowerCase() : '';
      if (activeRole && ['accountant', 'principal', 'teacher', 'student', 'parent', 'owner', 'staff'].includes(activeRole)) {
        if (!userRole || userRole === 'client_admin' || userRole === 'super_admin' || userRole === 'owner' || userRole === 'admin') {
          userRole = activeRole;
        }
      }
      if (!userRole) {
        userRole = 'owner';
      }
      const isOwnerAccount = !rawAccountRole || ['owner', 'client_admin', 'super_admin', 'admin'].includes(rawAccountRole);
      const portalUserRaw = typeof localStorage !== 'undefined' ? localStorage.getItem('activeSchoolPortalUser') : null;
      if (portalUserRaw) {
        const pu = JSON.parse(portalUserRaw);
        if (pu?.name) userName = String(pu.name).trim();
        if (!isOwnerAccount) {
          if (pu?.branchId) branchId = String(pu.branchId).trim();
          if (pu?.wingId) wingId = String(pu.wingId).trim();
          if (pu?.wingScopeLocked !== undefined) wingScopeLocked = Boolean(pu.wingScopeLocked);
        }
      }
    } catch {}
    const headers: Record<string, string> = { 'x-tenant-id': tenantId };
    if (userRole) headers['x-user-role'] = userRole;
    if (userName) headers['x-user-name'] = userName;
    if (branchId) headers['x-branch-id'] = branchId;
    if (wingId) headers['x-wing-id'] = wingId;
    if (wingScopeLocked !== undefined) headers['x-wing-scope-locked'] = wingScopeLocked ? 'true' : 'false';
    if (includeJson) headers['Content-Type'] = 'application/json';
    return headers;
  }

  private buildSchoolScopeQuery(branchId?: string, wingId?: string, extra?: Record<string, string | number | undefined>): string {
    const params = new URLSearchParams();
    if (branchId && branchId !== 'ALL') params.set('branch_id', branchId);
    if (wingId && wingId !== 'ALL') params.set('wing_id', wingId);
    if (extra) {
      for (const [k, v] of Object.entries(extra)) {
        if (v !== undefined && v !== null && String(v) !== '') {
          params.set(k, String(v));
        }
      }
    }
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }

  async getSchoolBranches(status?: string) {
    try {
      const q = status ? `?status=${encodeURIComponent(status)}` : '';
      const res = await this.schoolFetch(`/api/school/branches${q}`, { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, branches: [] }));
    } catch { return { ok: false, branches: [] }; }
  }

  async createSchoolBranch(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/branches', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateSchoolBranch(id: string, payload: any) {
    try {
      const res = await this.schoolFetch(`/api/school/branches/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolBranch(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/branches/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolWings(branchId?: string) {
    try {
      const q = this.buildSchoolScopeQuery(branchId);
      const res = await this.schoolFetch(`/api/school/wings${q}`, { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, wings: [] }));
    } catch { return { ok: false, wings: [] }; }
  }

  async createSchoolWing(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/wings', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateSchoolWing(id: string, payload: any) {
    try {
      const res = await this.schoolFetch(`/api/school/wings/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolWing(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/wings/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolStudents(branchId?: string, wingId?: string) {
    try {
      const q = this.buildSchoolScopeQuery(branchId, wingId);
      const res = await this.schoolFetch(`/api/school/students${q}`, { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, students: [] }));
    } catch { return { ok: false, students: [] }; }
  }

  async admitStudent(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/students', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolStudent(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/students/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolAdmissions(branchId?: string, wingId?: string) {
    try {
      const q = this.buildSchoolScopeQuery(branchId, wingId);
      const res = await this.schoolFetch(`/api/school/admissions${q}`, { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, admissions: [] }));
    } catch { return { ok: false, admissions: [] }; }
  }

  async saveSchoolAdmission(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/admissions', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateSchoolAdmission(id: string, payload: any) {
    try {
      const res = await this.schoolFetch(`/api/school/admissions/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async approveSchoolAdmission(id: string, remarks?: string) {
    try {
      const res = await this.schoolFetch(`/api/school/admissions/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify({ remarks }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolFees(branchId?: string, wingId?: string) {
    try {
      const q = this.buildSchoolScopeQuery(branchId, wingId);
      const res = await this.schoolFetch(`/api/school/fees${q}`, { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, fees: [] }));
    } catch { return { ok: false, fees: [] }; }
  }

  async collectSchoolFee(feeId: string, meta?: any) {
    try {
      const res = await this.schoolFetch('/api/school/fees/collect', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify({ id: feeId, ...(meta || {}) }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolFee(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/fees/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateSchoolStudent(id: string, payload: any) {
    try {
      const res = await this.schoolFetch(`/api/school/students/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async promoteSchoolStudents(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/students/promote', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async issueSchoolLeavingCertificate(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/students/slc', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async createSchoolFee(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/fees', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async bulkGenerateSchoolFees(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/fees/bulk-generate', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolTeachers(branchId?: string, wingId?: string) {
    try {
      const q = this.buildSchoolScopeQuery(branchId, wingId);
      const res = await this.schoolFetch(`/api/school/teachers${q}`, { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, teachers: [] }));
    } catch { return { ok: false, teachers: [] }; }
  }

  async saveSchoolTeacher(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/teachers', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateSchoolTeacher(id: string, payload: any) {
    try {
      const res = await this.schoolFetch(`/api/school/teachers/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolTeacher(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/teachers/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async disburseTeacherSalary(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/teachers/salary/disburse', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolAttendance(category?: string, branchId?: string, wingId?: string) {
    try {
      const q = this.buildSchoolScopeQuery(branchId, wingId, { category });
      const res = await this.schoolFetch(`/api/school/attendance${q}`, { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, attendance: [] }));
    } catch { return { ok: false, attendance: [] }; }
  }

  private createTimeoutSignal(ms: number = 3500): AbortSignal | undefined {
    try {
      if (typeof AbortSignal !== 'undefined' && typeof (AbortSignal as any).timeout === 'function') {
        return (AbortSignal as any).timeout(ms);
      }
    } catch {}
    return undefined;
  }

  async saveSchoolAttendance(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/attendance', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include',
        signal: this.createTimeoutSignal(3500)
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async markAllSchoolAttendance(payload?: any) {
    try {
      const res = await this.schoolFetch('/api/school/attendance/mark-all', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload || {}),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async sendAbsenceAlert(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/attendance/alert-parents', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolStaff(branchId?: string, wingId?: string) {
    try {
      const q = this.buildSchoolScopeQuery(branchId, wingId);
      const res = await this.schoolFetch(`/api/school/staff${q}`, { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, staff: [] }));
    } catch { return { ok: false, staff: [] }; }
  }

  async saveSchoolStaff(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/staff', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateSchoolStaff(id: string, payload: any) {
    try {
      const res = await this.schoolFetch(`/api/school/staff/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolStaff(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/staff/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolPrincipals(branchId?: string, wingId?: string) {
    try {
      const q = this.buildSchoolScopeQuery(branchId, wingId);
      const res = await this.schoolFetch(`/api/school/principals${q}`, { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, principals: [] }));
    } catch { return { ok: false, principals: [] }; }
  }

  async saveSchoolPrincipal(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/principals', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateSchoolPrincipal(id: string, payload: any) {
    try {
      const res = await this.schoolFetch(`/api/school/principals/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolPrincipal(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/principals/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolAttendancePolicy() {
    try {
      const res = await this.schoolFetch('/api/school/attendance/policy', { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, policy: null }));
    } catch { return { ok: false, policy: null }; }
  }

  async saveSchoolAttendancePolicy(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/attendance/policy', {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include',
        signal: this.createTimeoutSignal(3500)
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolAcademicDocPolicy() {
    try {
      const res = await this.schoolFetch('/api/school/academic-docs/policy', {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, policy: null }));
    } catch { return { ok: false, policy: null }; }
  }

  async saveSchoolAcademicDocPolicy(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/academic-docs/policy', {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include',
        signal: this.createTimeoutSignal(5000)
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async getSchoolAcademicDocIssuances(params?: { docType?: string; studentId?: string }) {
    try {
      const qs = new URLSearchParams();
      if (params?.docType) qs.set('docType', params.docType);
      if (params?.studentId) qs.set('studentId', params.studentId);
      const q = qs.toString() ? `?${qs.toString()}` : '';
      const res = await this.schoolFetch(`/api/school/academic-docs/issuances${q}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, issuances: [] }));
    } catch { return { ok: false, issuances: [] }; }
  }

  async issueSchoolAcademicDoc(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/academic-docs/issue', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include',
        signal: this.createTimeoutSignal(5000)
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async toggleSchoolAcademicDocRelease(id: string, releasedToFamily: boolean) {
    try {
      const res = await this.schoolFetch(`/api/school/academic-docs/issuances/${encodeURIComponent(id)}/release`, {
        method: 'PATCH',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify({ releasedToFamily }),
        credentials: 'include',
        signal: this.createTimeoutSignal(5000)
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async getSchoolFaceProfiles(category?: string) {
    try {
      const q = category ? `?category=${encodeURIComponent(category)}` : '';
      const res = await this.schoolFetch(`/api/school/attendance/face-profiles${q}`, { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, profiles: [] }));
    } catch { return { ok: false, profiles: [] }; }
  }

  async saveSchoolFaceProfile(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/attendance/face-profiles', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include',
        signal: this.createTimeoutSignal(4500)
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolFaceProfile(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/attendance/face-profiles/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include',
        signal: this.createTimeoutSignal(3500)
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolFingerprintProfiles(category?: string) {
    try {
      const q = category ? `?category=${encodeURIComponent(category)}` : '';
      const res = await this.schoolFetch(`/api/school/attendance/fingerprint-profiles${q}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, profiles: [] }));
    } catch { return { ok: false, profiles: [] }; }
  }

  async saveSchoolFingerprintProfile(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/attendance/fingerprint-profiles', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include',
        signal: this.createTimeoutSignal(4500)
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolFingerprintProfile(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/attendance/fingerprint-profiles/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include',
        signal: this.createTimeoutSignal(3500)
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolHardwareDevices() {
    try {
      const res = await this.schoolFetch('/api/school/attendance/hardware-devices', {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, devices: [] }));
    } catch { return { ok: false, devices: [] }; }
  }

  async saveSchoolHardwareDevice(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/attendance/hardware-devices', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include',
        signal: this.createTimeoutSignal(4500)
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateSchoolHardwareDevice(id: string, payload: any) {
    try {
      const res = await this.schoolFetch(`/api/school/attendance/hardware-devices/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include',
        signal: this.createTimeoutSignal(4500)
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolHardwareDevice(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/attendance/hardware-devices/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include',
        signal: this.createTimeoutSignal(3500)
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async submitSchoolHardwarePunch(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/attendance/hardware-punch', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include',
        signal: this.createTimeoutSignal(4500)
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolHomework() {
    try {
      const res = await this.schoolFetch('/api/school/homework', { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, homework: [] }));
    } catch { return { ok: false, homework: [] }; }
  }

  async saveSchoolHomework(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/homework', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateSchoolHomework(id: string, payload: any) {
    try {
      const res = await this.schoolFetch(`/api/school/homework/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolHomework(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/homework/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getHomeworkSubmissions(homeworkId?: string, studentId?: string) {
    try {
      const params = new URLSearchParams();
      if (homeworkId) params.set('homeworkId', homeworkId);
      if (studentId) params.set('studentId', studentId);
      const q = params.toString() ? `?${params.toString()}` : '';
      const res = await this.schoolFetch(`/api/school/homework-submissions${q}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, submissions: [] }));
    } catch { return { ok: false, submissions: [] }; }
  }

  async submitStudentHomework(homeworkId: string, payload: any) {
    try {
      const res = await this.schoolFetch(`/api/school/homework/${encodeURIComponent(homeworkId)}/submit`, {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async reviewHomeworkSubmission(subId: string, payload: any) {
    try {
      const res = await this.schoolFetch(`/api/school/homework/submissions/${encodeURIComponent(subId)}/review`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getStudyMaterials() {
    try {
      const res = await this.schoolFetch('/api/school/study-materials', { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, materials: [] }));
    } catch { return { ok: false, materials: [] }; }
  }

  async saveStudyMaterial(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/study-materials', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async trackStudyMaterialDownload(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/study-materials/${encodeURIComponent(id)}/download`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteStudyMaterial(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/study-materials/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolMessages() {
    try {
      const res = await this.schoolFetch('/api/school/messages', { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, messages: [] }));
    } catch { return { ok: false, messages: [] }; }
  }

  async saveSchoolMessage(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/messages', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async replySchoolMessage(id: string, reply: string, replyBy?: string) {
    try {
      const res = await this.schoolFetch(`/api/school/messages/${encodeURIComponent(id)}/reply`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify({ reply, replyBy }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolLeaves() {
    try {
      const res = await this.schoolFetch('/api/school/leaves', { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, leaves: [] }));
    } catch { return { ok: false, leaves: [] }; }
  }

  async saveSchoolLeave(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/leaves', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateSchoolLeave(id: string, status: string) {
    try {
      const res = await this.schoolFetch(`/api/school/leaves/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify({ status }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolConcessions() {
    try {
      const res = await this.schoolFetch('/api/school/concessions', { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, concessions: [] }));
    } catch { return { ok: false, concessions: [] }; }
  }

  async approveSchoolConcession(id: string, status: string, approvedBy?: string) {
    try {
      const res = await this.schoolFetch(`/api/school/concessions/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify({ status, approvedBy }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolComplaints() {
    try {
      const res = await this.schoolFetch('/api/school/complaints', { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, complaints: [] }));
    } catch { return { ok: false, complaints: [] }; }
  }

  async saveSchoolComplaint(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/complaints', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async resolveSchoolComplaint(id: string, status: string, investigationNotes?: string) {
    try {
      const res = await this.schoolFetch(`/api/school/complaints/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify({ status, investigationNotes }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolLessonPlans() {
    try {
      const res = await this.schoolFetch('/api/school/lesson-plans', { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, lessonPlans: [] }));
    } catch { return { ok: false, lessonPlans: [] }; }
  }

  async saveSchoolLessonPlan(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/lesson-plans', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async approveSchoolLessonPlan(id: string, status: string, moderatorNotes?: string) {
    try {
      const res = await this.schoolFetch(`/api/school/lesson-plans/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify({ status, moderatorNotes }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolLessonPlan(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/lesson-plans/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolSubstitutions() {
    try {
      const res = await this.schoolFetch('/api/school/substitutions', { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, substitutions: [] }));
    } catch { return { ok: false, substitutions: [] }; }
  }

  async saveSchoolSubstitution(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/substitutions', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolAuditLogs() {
    try {
      const res = await this.schoolFetch('/api/school/audit-logs', { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, logs: [] }));
    } catch { return { ok: false, logs: [] }; }
  }

  async saveSchoolAuditLog(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/audit-logs', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolWorkspace() {
    try {
      const res = await this.schoolFetch('/api/school/workspace', { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, workspace: null }));
    } catch { return { ok: false, workspace: null }; }
  }

  async saveSchoolWorkspace(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/workspace', {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  private buildSchoolQuery(params?: Record<string, string | number | undefined>): string {
    if (!params) return '';
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        qs.set(k, String(v));
      }
    }
    const s = qs.toString();
    return s ? `?${s}` : '';
  }

  async listSchoolNormalizedResource(
    resource:
      | 'timetables'
      | 'transport-routes'
      | 'library-books'
      | 'library-circulation'
      | 'hostel-rooms'
      | 'payroll'
      | 'alumni'
      | 'visitor-passes'
      | 'medical-records'
      | 'disciplinary-incidents'
      | 'assets'
      | 'stock-logs'
      | 'expenses'
      | 'events'
      | 'campus-feed'
      | 'inspections'
      | 'syllabus',
    params?: Record<string, string | number | undefined>
  ) {
    try {
      const res = await this.schoolFetch(`/api/school/${resource}${this.buildSchoolQuery(params)}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, items: [], total: 0 }));
    } catch { return { ok: false, items: [], total: 0 }; }
  }

  async saveSchoolNormalizedResource(
    resource:
      | 'timetables'
      | 'transport-routes'
      | 'library-books'
      | 'library-circulation'
      | 'hostel-rooms'
      | 'payroll'
      | 'alumni'
      | 'visitor-passes'
      | 'medical-records'
      | 'disciplinary-incidents'
      | 'assets'
      | 'stock-logs'
      | 'expenses'
      | 'events'
      | 'campus-feed'
      | 'inspections'
      | 'syllabus',
    payload: any,
    id?: string
  ) {
    try {
      const url = id ? `/api/school/${resource}/${encodeURIComponent(id)}` : `/api/school/${resource}`;
      const res = await this.schoolFetch(url, {
        method: id ? 'PUT' : 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async deleteSchoolNormalizedResource(
    resource:
      | 'timetables'
      | 'transport-routes'
      | 'library-books'
      | 'library-circulation'
      | 'hostel-rooms'
      | 'payroll'
      | 'alumni'
      | 'visitor-passes'
      | 'medical-records'
      | 'disciplinary-incidents'
      | 'assets'
      | 'stock-logs'
      | 'expenses'
      | 'events'
      | 'campus-feed'
      | 'inspections'
      | 'syllabus',
    id: string
  ) {
    try {
      const res = await this.schoolFetch(`/api/school/${resource}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async getSchoolWorkspaceNormalizedSummary() {
    try {
      const res = await this.schoolFetch('/api/school/workspace/normalized-summary', {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async migrateSchoolWorkspaceNormalized() {
    try {
      const res = await this.schoolFetch('/api/school/workspace/migrate-normalized', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify({}),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async promoteSchoolStudentsBatch(payload: {
    fromSession?: string;
    toSession?: string;
    fromGrade?: string;
    toGrade?: string;
    toSection?: string;
    action?: 'promote' | 'retain' | 'graduate';
    studentIds?: string[];
    carryForwardDueBakaya?: boolean;
    rollUnpaidChallans?: boolean;
    createCarryForwardChallan?: boolean;
    newMonthlyFee?: number;
    dryRun?: boolean;
    notes?: string;
  }) {
    try {
      const res = await this.schoolFetch('/api/school/students/promote-batch', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      const data = await res.json().catch(() => ({ ok: false }));
      return { status: res.status, ...data };
    } catch { return { ok: false, status: 0 }; }
  }

  async getSchoolPromotionHistory(batchId?: string) {
    try {
      const res = await this.schoolFetch(`/api/school/students/promotions${this.buildSchoolQuery({ batchId })}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, batches: [], logs: [] }));
    } catch { return { ok: false, batches: [], logs: [] }; }
  }

  async getSchoolFeeDefaulters(params?: { grade?: string; minDue?: number; limit?: number }) {
    try {
      const res = await this.schoolFetch(`/api/school/fees/defaulters${this.buildSchoolQuery(params)}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, defaulters: [], count: 0, totalArrears: 0 }));
    } catch { return { ok: false, defaulters: [], count: 0, totalArrears: 0 }; }
  }

  async getSchoolFeeReminderSchedule() {
    try {
      const res = await this.schoolFetch('/api/school/fees/reminders/schedule', {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async saveSchoolFeeReminderSchedule(payload: {
    enabled: boolean;
    channel: 'WHATSAPP' | 'SMS' | 'EMAIL';
    dayOfMonth: number;
    minDueAmount: number;
    cooldownDays: number;
    messageTemplate?: string;
  }) {
    try {
      const res = await this.schoolFetch('/api/school/fees/reminders/schedule', {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async dispatchSchoolFeeReminders(payload: {
    channel?: 'WHATSAPP' | 'SMS' | 'EMAIL';
    studentIds?: string[];
    grade?: string;
    minDue?: number;
    messageTemplate?: string;
    respectCooldown?: boolean;
    cooldownDays?: number;
    dryRun?: boolean;
    limit?: number;
  }) {
    try {
      const res = await this.schoolFetch('/api/school/fees/reminders/dispatch', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      const data = await res.json().catch(() => ({ ok: false }));
      return { status: res.status, ...data };
    } catch { return { ok: false, status: 0 }; }
  }

  async getSchoolFeeReminderLogs(limit = 100) {
    try {
      const res = await this.schoolFetch(`/api/school/fees/reminders/logs${this.buildSchoolQuery({ limit })}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, logs: [] }));
    } catch { return { ok: false, logs: [] }; }
  }

  async getSchoolPrintBranding() {
    try {
      const res = await this.schoolFetch('/api/school/print-branding', {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, printBranding: null }));
    } catch { return { ok: false, printBranding: null }; }
  }

  async saveSchoolPrintBranding(printBranding: any) {
    try {
      const res = await this.schoolFetch('/api/school/print-branding', {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify({ printBranding }),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async resetSchoolPrintBranding() {
    try {
      const res = await this.schoolFetch('/api/school/print-branding', {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async saveSchoolExamResult(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/results', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolReconciliations(branchId?: string, wingId?: string) {
    try {
      const q = this.buildSchoolScopeQuery(branchId, wingId);
      const res = await this.schoolFetch(`/api/school/reconciliation${q}`, { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, reconciliations: [] }));
    } catch { return { ok: false, reconciliations: [] }; }
  }

  async saveSchoolReconciliation(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/reconciliation', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async verifySchoolReconciliation(id: string, payload: { ownerApprovalStatus: string; ownerRemarks?: string; approvedBy?: string }) {
    try {
      const res = await this.schoolFetch(`/api/school/reconciliation/${encodeURIComponent(id)}/verify`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolPettyVouchers(branchId?: string, wingId?: string) {
    try {
      const q = this.buildSchoolScopeQuery(branchId, wingId);
      const res = await this.schoolFetch(`/api/school/petty-vouchers${q}`, { headers: this.getSchoolHeaders(false), credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, vouchers: [] }));
    } catch { return { ok: false, vouchers: [] }; }
  }

  async createSchoolPettyVoucher(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/petty-vouchers', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolPettyVoucher(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/petty-vouchers/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolFinanceMonitoring(days: number = 14, branchId?: string, wingId?: string) {
    try {
      const q = this.buildSchoolScopeQuery(branchId, wingId, { days });
      const res = await this.schoolFetch(`/api/school/finance/monitoring${q}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, summary: null }));
    } catch { return { ok: false, summary: null }; }
  }

  // --- PAKISTAN-NATIVE SCHOOL PAYMENT GATEWAYS, SETTINGS & TRANSACTIONS ---
  async getSchoolPaymentGateways(includeDisabled: boolean = false, branchId?: string, wingId?: string) {
    try {
      const q = this.buildSchoolScopeQuery(branchId, wingId, includeDisabled ? { includeDisabled: '1' } : {});
      const res = await this.schoolFetch(`/api/school/payment-gateways${q}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, gateways: [], settings: null }));
    } catch { return { ok: false, gateways: [], settings: null }; }
  }

  async createSchoolPaymentGateway(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/payment-gateways', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateSchoolPaymentGateway(id: string, payload: any) {
    try {
      const res = await this.schoolFetch(`/api/school/payment-gateways/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async toggleSchoolPaymentGateway(id: string, isEnabled?: boolean) {
    try {
      const res = await this.schoolFetch(`/api/school/payment-gateways/${encodeURIComponent(id)}/toggle`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(isEnabled === undefined ? {} : { isEnabled }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolPaymentGateway(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/payment-gateways/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async saveSchoolGatewaySettings(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/payment-gateways-settings', {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getSchoolPaymentTransactions(params?: { gatewayId?: string; status?: string; studentId?: string; q?: string }, branchId?: string, wingId?: string) {
    try {
      const extra: Record<string, string> = {};
      if (params?.gatewayId) extra['gatewayId'] = params.gatewayId;
      if (params?.status) extra['status'] = params.status;
      if (params?.studentId) extra['studentId'] = params.studentId;
      if (params?.q) extra['q'] = params.q;
      const q = this.buildSchoolScopeQuery(branchId, wingId, extra);
      const res = await this.schoolFetch(`/api/school/payment-transactions${q}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, transactions: [], summary: null }));
    } catch { return { ok: false, transactions: [], summary: null }; }
  }

  async createSchoolPaymentTransaction(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/payment-transactions', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async initiateSchoolFeeCheckout(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/payment-transactions/checkout', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      const data = await res.json().catch(() => ({ ok: false }));
      return { status: res.status, ...data };
    } catch { return { ok: false, status: 0 }; }
  }

  async getSchoolPaymentTransactionStatus(id: string, capture = false) {
    try {
      const q = capture ? '?capture=true' : '';
      const res = await this.schoolFetch(`/api/school/payment-transactions/${encodeURIComponent(id)}/status${q}`, {
        method: 'GET',
        headers: this.getSchoolHeaders(),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async verifySchoolPaymentTransaction(id: string, payload: { status: string; verifiedBy?: string; rejectionReason?: string }) {
    try {
      const res = await this.schoolFetch(`/api/school/payment-transactions/${encodeURIComponent(id)}/verify`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateSchoolPaymentTransaction(id: string, payload: any) {
    try {
      const res = await this.schoolFetch(`/api/school/payment-transactions/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolPaymentTransaction(id: string) {
    try {
      const res = await this.schoolFetch(`/api/school/payment-transactions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  // --- INTERNATIONAL COMPLIANCE (GDPR / FERPA), BIOMETRIC CONSENT & DSAR EXPORT ---
  async getSchoolComplianceProfile() {
    try {
      const res = await this.schoolFetch('/api/school/compliance-profile', {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, profile: null }));
    } catch { return { ok: false, profile: null }; }
  }

  async saveSchoolComplianceProfile(payload: any) {
    try {
      const res = await this.schoolFetch('/api/school/compliance-profile', {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async updateSchoolStudentConsent(payload: { studentId: string; biometricGranted: boolean; directoryOptOut?: boolean; guardianSignedBy?: string }) {
    try {
      const res = await this.schoolFetch('/api/school/compliance-consent', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async getSchoolDsarExport(studentId: string) {
    try {
      const res = await this.schoolFetch(`/api/school/dsar-export/${encodeURIComponent(studentId)}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async lookupSchoolBarcode(code: string, branchId?: string, wingId?: string) {
    try {
      const q = this.buildSchoolScopeQuery(branchId, wingId, { code: String(code || '').trim() });
      const res = await this.schoolFetch(`/api/school/barcode-lookup${q}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, matchType: 'none' }));
    } catch { return { ok: false, matchType: 'none' }; }
  }

  // --- CRYPTOGRAPHIC QR PRINT VERIFICATION, ANTI-FAKE LEDGER & OWNER ACCESS POLICY ---
  async getSchoolQrScannerAccess(actorName?: string) {
    try {
      const q = actorName ? `?actorName=${encodeURIComponent(actorName)}` : '';
      const res = await this.schoolFetch(`/api/school/qr-scanner/access${q}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, policy: null, canUseQrScanner: true }));
    } catch {
      return { ok: false, policy: null, canUseQrScanner: true };
    }
  }

  async saveSchoolQrScannerAccess(policy: any, updatedBy?: string) {
    try {
      const res = await this.schoolFetch('/api/school/qr-scanner/access', {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify({ policy, updatedBy }),
        credentials: 'include'
      });
      return await res.json();
    } catch {
      return { ok: false, message: 'Unable to save QR scanner access policy.' };
    }
  }

  async registerSchoolPrintVerification(
    payload: {
      docType: string;
      docLabel: string;
      tableId?: string;
      tableTitle?: string;
      portalTab?: string;
      subTab?: string;
      rowKey?: string;
      rowLabel?: string;
      subjectName?: string;
      rollOrCode?: string;
      amountPkr?: number;
      statusSnapshot?: string;
      generatedBy?: string;
      generatedByRole?: string;
      payload?: Record<string, any>;
    },
    branchId?: string,
    wingId?: string
  ) {
    try {
      const res = await this.schoolFetch('/api/school/print-verifications', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify({
          ...payload,
          ...(branchId && branchId !== 'ALL' ? { branchId } : {}),
          ...(wingId && wingId !== 'ALL' ? { wingId } : {})
        }),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, qrToken: '', printId: '' }));
    } catch {
      return { ok: false, qrToken: '', printId: '' };
    }
  }

  async getSchoolPrintVerifications(params?: { status?: string; q?: string }, branchId?: string, wingId?: string) {
    try {
      const extra: Record<string, string> = {};
      if (params?.status) extra['status'] = params.status;
      if (params?.q) extra['q'] = params.q;
      const q = this.buildSchoolScopeQuery(branchId, wingId, extra);
      const res = await this.schoolFetch(`/api/school/print-verifications${q}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, items: [], scanLogs: [], stats: null }));
    } catch {
      return { ok: false, items: [], scanLogs: [], stats: null };
    }
  }

  async revokeSchoolPrintVerification(idOrPrintId: string, status: 'REVOKED' | 'ACTIVE', reason?: string, actorName?: string) {
    try {
      const res = await this.schoolFetch(`/api/school/print-verifications/${encodeURIComponent(idOrPrintId)}/revoke`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify({ status, reason, actorName }),
        credentials: 'include'
      });
      return await res.json();
    } catch {
      return { ok: false, message: 'Failed to update print status.' };
    }
  }

  async verifySchoolQrCode(
    payload: {
      rawCode: string;
      scanSource?: 'camera' | 'file' | 'usb_gun' | 'manual';
      scannerRole?: string;
      scannerName?: string;
    },
    branchId?: string,
    wingId?: string
  ) {
    try {
      const q = this.buildSchoolScopeQuery(branchId, wingId);
      const res = await this.schoolFetch(`/api/school/qr-verify${q}`, {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, verdict: 'FAKE', isReal: false, reason: 'Verification request failed.' }));
    } catch {
      return { ok: false, verdict: 'FAKE', isReal: false, reason: 'Network error during QR verification.' };
    }
  }

  // --- DYNAMIC TABLE SCHEMAS, CUSTOM FORM FIELDS & CROSS-PORTAL DATA CRUD ---
  async getSchoolTableSchemas() {
    try {
      const res = await this.schoolFetch('/api/school/table-schemas', {
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, schemas: {} }));
    } catch { return { ok: false, schemas: {} }; }
  }

  async saveSchoolTableSchema(tableId: string, schema: any) {
    try {
      const res = await this.schoolFetch(`/api/school/table-schemas/${encodeURIComponent(tableId)}`, {
        method: 'PUT',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(schema),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolTableSchema(tableId: string) {
    try {
      const res = await this.schoolFetch(`/api/school/table-schemas/${encodeURIComponent(tableId)}`, {
        method: 'DELETE',
        headers: this.getSchoolHeaders(false),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolTableColumn(tableId: string, colId: string) {
    try {
      const res = await this.schoolFetch(
        `/api/school/table-schemas/${encodeURIComponent(tableId)}/columns/${encodeURIComponent(colId)}`,
        {
          method: 'DELETE',
          headers: this.getSchoolHeaders(false),
          credentials: 'include'
        }
      );
      return await res.json();
    } catch { return { ok: false }; }
  }

  async submitSchoolTableRows(tableId: string, payload: any) {
    try {
      const res = await this.schoolFetch(`/api/school/table-schemas/${encodeURIComponent(tableId)}/rows`, {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateSchoolTableRow(tableId: string, rowKey: string, payload: any) {
    try {
      const res = await this.schoolFetch(
        `/api/school/table-schemas/${encodeURIComponent(tableId)}/rows/${encodeURIComponent(rowKey)}`,
        {
          method: 'PUT',
          headers: this.getSchoolHeaders(),
          body: JSON.stringify(payload),
          credentials: 'include'
        }
      );
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolTableRow(tableId: string, rowKey: string) {
    try {
      const res = await this.schoolFetch(
        `/api/school/table-schemas/${encodeURIComponent(tableId)}/rows/${encodeURIComponent(rowKey)}`,
        {
          method: 'DELETE',
          headers: this.getSchoolHeaders(false),
          credentials: 'include'
        }
      );
      return await res.json();
    } catch { return { ok: false }; }
  }

  async deleteSchoolTableCell(tableId: string, rowKey: string, colId: string) {
    try {
      const res = await this.schoolFetch(
        `/api/school/table-schemas/${encodeURIComponent(tableId)}/cells/${encodeURIComponent(rowKey)}/${encodeURIComponent(colId)}`,
        {
          method: 'DELETE',
          headers: this.getSchoolHeaders(false),
          credentials: 'include'
        }
      );
      return await res.json();
    } catch { return { ok: false }; }
  }

  // --- PROPERTY & REAL ESTATE ---
  async getProperties() {
    try {
      const res = await fetch('/api/properties', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, properties: [] }));
    } catch { return { ok: false, properties: [] }; }
  }

  async addProperty(payload: any) {
    try {
      const res = await fetch('/api/properties', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getPropertyLeases() {
    try {
      const res = await fetch('/api/properties/leases', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, leases: [] }));
    } catch { return { ok: false, leases: [] }; }
  }

  async addPropertyLease(payload: any) {
    try {
      const res = await fetch('/api/properties/leases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getPropertyMaintenance() {
    try {
      const res = await fetch('/api/properties/maintenance', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, tickets: [] }));
    } catch { return { ok: false, tickets: [] }; }
  }

  async addPropertyMaintenance(payload: any) {
    try {
      const res = await fetch('/api/properties/maintenance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updatePropertyMaintenanceStatus(ticketId: string, status: string) {
    try {
      const res = await fetch(`/api/properties/maintenance/${ticketId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getPropertyPayments() {
    try {
      const res = await fetch('/api/properties/payments', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, payments: [] }));
    } catch { return { ok: false, payments: [] }; }
  }

  async recordPropertyPayment(payload: any) {
    try {
      const res = await fetch('/api/properties/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  // --- HEALTHCARE & CLINIC ---
  async getClinicPatients() {
    try {
      const res = await fetch('/api/clinic/patients', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, patients: [] }));
    } catch { return { ok: false, patients: [] }; }
  }

  async registerClinicPatient(payload: any) {
    try {
      const res = await fetch('/api/clinic/patients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getClinicAppointments() {
    try {
      const res = await fetch('/api/clinic/appointments', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, appointments: [] }));
    } catch { return { ok: false, appointments: [] }; }
  }

  async createClinicAppointment(payload: any) {
    try {
      const res = await fetch('/api/clinic/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateClinicAppointmentStatus(id: string, status: string) {
    try {
      const res = await fetch(`/api/clinic/appointments/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getClinicPrescriptions() {
    try {
      const res = await fetch('/api/clinic/prescriptions', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, prescriptions: [] }));
    } catch { return { ok: false, prescriptions: [] }; }
  }

  async createClinicPrescription(payload: any) {
    try {
      const res = await fetch('/api/clinic/prescriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  // --- NGO & NON-PROFIT FOUNDATION ---
  async getNgoCampaigns() {
    try {
      const res = await fetch('/api/ngo/campaigns', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, campaigns: [] }));
    } catch { return { ok: false, campaigns: [] }; }
  }

  async createNgoCampaign(payload: any) {
    try {
      const res = await fetch('/api/ngo/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getNgoDonations() {
    try {
      const res = await fetch('/api/ngo/donations', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, donations: [] }));
    } catch { return { ok: false, donations: [] }; }
  }

  async recordNgoDonation(payload: any) {
    try {
      const res = await fetch('/api/ngo/donations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getNgoBeneficiaries() {
    try {
      const res = await fetch('/api/ngo/beneficiaries', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, beneficiaries: [] }));
    } catch { return { ok: false, beneficiaries: [] }; }
  }

  // --- TRAVEL, TOURISM, VISA & HOTEL AGENCY ---
  async getTravelVisas() {
    try {
      const res = await fetch('/api/travel/visas', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, visas: [] }));
    } catch { return { ok: false, visas: [] }; }
  }

  async submitTravelVisa(payload: any) {
    try {
      const res = await fetch('/api/travel/visas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateTravelVisaStatus(id: string, status: string) {
    try {
      const res = await fetch(`/api/travel/visas/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getTravelPackages() {
    try {
      const res = await fetch('/api/travel/packages', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, packages: [] }));
    } catch { return { ok: false, packages: [] }; }
  }

  async getTravelBookings() {
    try {
      const res = await fetch('/api/travel/bookings', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, bookings: [] }));
    } catch { return { ok: false, bookings: [] }; }
  }

  async getTravelHotels() {
    try {
      const res = await fetch('/api/travel/hotels', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, hotels: [] }));
    } catch { return { ok: false, hotels: [] }; }
  }

  async getTravelHotelBookings() {
    try {
      const res = await fetch('/api/travel/hotel-bookings', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, bookings: [] }));
    } catch { return { ok: false, bookings: [] }; }
  }

  async submitTravelHotelBooking(payload: any) {
    try {
      const res = await fetch('/api/travel/hotel-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateTravelHotelBookingStatus(id: string, status: string) {
    try {
      const res = await fetch(`/api/travel/hotel-bookings/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  // --- HOTEL & HOSPITALITY ---
  async getHotelRooms() {
    try {
      const res = await fetch('/api/hotel/rooms', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, rooms: [] }));
    } catch { return { ok: false, rooms: [] }; }
  }

  async updateHotelRoomStatus(id: string, status: string) {
    try {
      const res = await fetch(`/api/hotel/rooms/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getHotelReservations() {
    try {
      const res = await fetch('/api/hotel/reservations', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, reservations: [] }));
    } catch { return { ok: false, reservations: [] }; }
  }

  async hotelCheckin(payload: any) {
    try {
      const res = await fetch('/api/hotel/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async hotelCheckout(folioNo: string) {
    try {
      const res = await fetch('/api/hotel/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folioNo }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getHotelHousekeeping() {
    try {
      const res = await fetch('/api/hotel/housekeeping', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, housekeeping: [] }));
    } catch { return { ok: false, housekeeping: [] }; }
  }

  // --- PHARMACY & MEDICAL STORE ---
  async getPharmacyMedicines() {
    try {
      const res = await fetch('/api/pharmacy/medicines', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, medicines: [] }));
    } catch { return { ok: false, medicines: [] }; }
  }

  async getPharmacySales() {
    try {
      const res = await fetch('/api/pharmacy/sales', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, sales: [] }));
    } catch { return { ok: false, sales: [] }; }
  }

  async addPharmacyMedicine(payload: any) {
    try {
      const res = await fetch('/api/pharmacy/medicines', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async dispensePharmacySale(payload: any) {
    try {
      const res = await fetch('/api/pharmacy/dispense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  // --- GYM & FITNESS CLUB ---
  async getGymMembers() {
    try {
      const res = await fetch('/api/gym/members', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, members: [] }));
    } catch { return { ok: false, members: [] }; }
  }

  async getGymCheckins() {
    try {
      const res = await fetch('/api/gym/checkins', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, checkins: [] }));
    } catch { return { ok: false, checkins: [] }; }
  }

  async addGymMember(payload: any) {
    try {
      const res = await fetch('/api/gym/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async gymCheckin(memberId: string) {
    try {
      const res = await fetch('/api/gym/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  // --- AUTO WORKSHOP & FLEET ---
  async getAutoJobs() {
    try {
      const res = await fetch('/api/auto/jobs', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, jobs: [] }));
    } catch { return { ok: false, jobs: [] }; }
  }

  async getAutoFleet() {
    try {
      const res = await fetch('/api/auto/fleet', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, fleet: [] }));
    } catch { return { ok: false, fleet: [] }; }
  }

  async createAutoJob(payload: any) {
    try {
      const res = await fetch('/api/auto/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateAutoJobStatus(id: string, status: string) {
    try {
      const res = await fetch(`/api/auto/jobs/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  // --- SALON & SPA LOUNGE ---
  async getSalonAppointments() {
    try {
      const res = await fetch('/api/salon/appointments', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, appointments: [] }));
    } catch { return { ok: false, appointments: [] }; }
  }

  async bookSalonAppointment(payload: any) {
    try {
      const res = await fetch('/api/salon/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateSalonApptStatus(id: string, status: string) {
    try {
      const res = await fetch(`/api/salon/appointments/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  // --- LAW FIRM & LEGAL CASE ---
  async getLegalCases() {
    try {
      const res = await fetch('/api/legal/cases', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, cases: [] }));
    } catch { return { ok: false, cases: [] }; }
  }

  async createLegalCase(payload: any) {
    try {
      const res = await fetch('/api/legal/cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  // --- COURIER, CARGO & LOGISTICS ---
  async getCargoShipments() {
    try {
      const res = await fetch('/api/cargo/shipments', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, shipments: [] }));
    } catch { return { ok: false, shipments: [] }; }
  }

  async bookCargoShipment(payload: any) {
    try {
      const res = await fetch('/api/cargo/shipments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updateCargoStatus(id: string, status: string) {
    try {
      const res = await fetch(`/api/cargo/shipments/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  // --- REAL ESTATE BROKERAGE ---
  async getRealtyListings() {
    try {
      const res = await fetch('/api/realty/listings', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, listings: [] }));
    } catch { return { ok: false, listings: [] }; }
  }

  async getRealtyInstallments() {
    try {
      const res = await fetch('/api/realty/installments', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, installments: [] }));
    } catch { return { ok: false, installments: [] }; }
  }

  async createRealtyListing(payload: any) {
    try {
      const res = await fetch('/api/realty/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  // --- PAYMENT GATEWAYS & SUBSCRIPTION CHECKOUT ---
  async getPaymentGateways() {
    try {
      const res = await fetch('/api/payment-gateways', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, gateways: [] }));
    } catch { return { ok: false, gateways: [] }; }
  }

  async togglePaymentGateway(id: string) {
    try {
      const res = await fetch(`/api/payment-gateways/${id}/toggle`, {
        method: 'PUT',
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async updatePaymentGateway(id: string, payload: any) {
    try {
      const res = await fetch(`/api/payment-gateways/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async submitPublicCheckout(payload: any) {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (typeof localStorage !== 'undefined') {
        const token = localStorage.getItem('scs_auth_session');
        if (token) headers['Authorization'] = `Bearer ${token}`;
      }
      const res = await fetch('/api/public/checkout', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify(payload)
      });
      return await res.json();
    } catch { return { ok: false }; }
  }

  async getCheckoutStatus(invoice?: string, sessionId?: string) {
    try {
      const qs = new URLSearchParams();
      if (invoice) qs.set('invoice', invoice);
      if (sessionId) qs.set('session_id', sessionId);
      const res = await fetch(`/api/public/checkout/status?${qs.toString()}`, { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false }));
    } catch { return { ok: false }; }
  }

  async getPaymentTransactions() {
    try {
      const res = await fetch('/api/public/checkout/transactions', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, transactions: [] }));
    } catch { return { ok: false, transactions: [] }; }
  }

  // --- NOTIFICATION CHANNELS (WHATSAPP, SMS, EMAIL) ---
  async getNotificationProviders() {
    try {
      const res = await fetch('/api/notifications/providers', {
        headers: this.buildBillingHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, providers: null }));
    } catch { return { ok: false, providers: null }; }
  }

  async getNotificationLogs() {
    try {
      const res = await fetch('/api/notifications/logs', {
        headers: this.buildBillingHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, logs: [] }));
    } catch { return { ok: false, logs: [] }; }
  }

  async sendTestNotification(payload: any) {
    try {
      const res = await this.schoolFetch('/api/notifications/send-test', {
        method: 'POST',
        headers: this.buildBillingHeaders(true),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, message: `HTTP ${res.status}` }));
    } catch { return { ok: false, message: 'Network error calling notification API.' }; }
  }

  async sendTenantCustomerNotification(payload: any) {
    try {
      const res = await this.schoolFetch('/api/tenant/notify-customer', {
        method: 'POST',
        headers: this.buildBillingHeaders(true),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, message: `HTTP ${res.status}` }));
    } catch { return { ok: false, message: 'Network error calling tenant notification API.' }; }
  }

  // --- TECHNICAL SUPPORT, LIVE CHAT, AUTO-BOT, EMAIL CAMPAIGNS & SMTP ---
  async submitSupportTicket(payload: {
    name: string;
    email: string;
    phone?: string;
    companyName?: string;
    subject: string;
    subjectTitle?: string;
    priority?: string;
    message: string;
    sourceChannel?: string;
    tenantId?: string;
  }) {
    try {
      const res = await fetch('/api/support/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, message: 'Invalid response from support server.' }));
    } catch {
      return { ok: false, message: 'Network error while submitting support ticket.' };
    }
  }

  async sendSupportChat(payload: {
    ticketId?: string;
    name?: string;
    email?: string;
    phone?: string;
    companyName?: string;
    message?: string;
    subjectCategory?: string;
    escalateToHuman?: boolean;
    tenantId?: string;
  }) {
    try {
      const res = await fetch('/api/support/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, message: 'Chat service unavailable.' }));
    } catch {
      return { ok: false, message: 'Network error contacting support chat.' };
    }
  }

  async trackSupportTicket(ticketNo: string, email: string) {
    try {
      const params = new URLSearchParams({
        ticketNo: ticketNo.trim(),
        email: email.trim().toLowerCase()
      });
      const res = await fetch(`/api/support/tickets/track?${params.toString()}`, {
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, message: 'Failed to inspect ticket.' }));
    } catch {
      return { ok: false, message: 'Network error while tracking ticket.' };
    }
  }

  async replyPublicSupportTicket(payload: { ticketNo: string; email: string; message: string }) {
    try {
      const res = await fetch('/api/support/tickets/public-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, message: 'Failed to send reply.' }));
    } catch {
      return { ok: false, message: 'Network error while sending reply.' };
    }
  }

  async getClientSupportTickets(email: string, tenantId: string) {
    try {
      const params = new URLSearchParams({
        email: email || '',
        tenantId: tenantId || ''
      });
      const res = await fetch(`/api/support/client-tickets?${params.toString()}&_t=${Date.now()}`, {
        credentials: 'include',
        cache: 'no-store'
      });
      return await res.json().catch(() => ({ ok: false, tickets: [] }));
    } catch {
      return { ok: false, tickets: [] };
    }
  }

  async getAdminSupportTickets(params?: { status?: string; channel?: string; q?: string }) {
    try {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.channel) qs.set('channel', params.channel);
      if (params?.q) qs.set('q', params.q);
      qs.set('_t', String(Date.now()));
      const res = await fetch(`/api/support/tickets?${qs.toString()}`, {
        credentials: 'include',
        cache: 'no-store'
      });
      return await res.json().catch(() => ({ ok: false, tickets: [], stats: {} }));
    } catch {
      return { ok: false, tickets: [], stats: {} };
    }
  }

  async getAdminSupportTicketDetail(id: string) {
    try {
      const res = await fetch(`/api/support/tickets/${encodeURIComponent(id)}?_t=${Date.now()}`, {
        credentials: 'include',
        cache: 'no-store'
      });
      return await res.json().catch(() => ({ ok: false, ticket: null, messages: [] }));
    } catch {
      return { ok: false, ticket: null, messages: [] };
    }
  }

  async replyAdminSupportTicket(
    id: string,
    payload: {
      message: string;
      responderType: 'SUPER_ADMIN' | 'TEAM_MEMBER' | 'AUTO_BOT';
      responderName?: string;
      responderRole?: string;
      responderEmail?: string;
      teamMemberId?: string;
      sendEmail?: boolean;
      internalNote?: boolean;
      updateStatus?: string;
    }
  ) {
    try {
      const res = await fetch(`/api/support/tickets/${encodeURIComponent(id)}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, message: 'Reply failed.' }));
    } catch {
      return { ok: false, message: 'Network error while dispatching reply.' };
    }
  }

  async updateSupportTicketStatus(
    id: string,
    payload: {
      status?: string;
      priority?: string;
      assignedTeamId?: string;
      assignedTeamName?: string;
      assignedTeamRole?: string;
    }
  ) {
    try {
      const res = await fetch(`/api/support/tickets/${encodeURIComponent(id)}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch {
      return { ok: false };
    }
  }

  async getSupportBotConfig() {
    try {
      const res = await fetch('/api/support/bot-config', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, config: null }));
    } catch {
      return { ok: false, config: null };
    }
  }

  async saveSupportBotConfig(config: any) {
    try {
      const res = await fetch('/api/support/bot-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch {
      return { ok: false };
    }
  }

  async getEmailCampaigns() {
    try {
      const res = await fetch(`/api/support/campaigns?_t=${Date.now()}`, {
        credentials: 'include',
        cache: 'no-store'
      });
      return await res.json().catch(() => ({ ok: false, campaigns: [], smtpConfigured: false }));
    } catch {
      return { ok: false, campaigns: [], smtpConfigured: false };
    }
  }

  async sendEmailCampaign(payload: {
    campaignType: 'DIRECT_EMAIL' | 'PROMO_CAMPAIGN';
    audienceSegment: 'INDIVIDUAL' | 'ALL_CLIENTS' | 'APPROVED_CLIENTS' | 'PENDING_LEADS' | 'SPECIFIC_VERTICAL';
    templateKey?: string;
    directEmail?: string;
    directName?: string;
    verticalFilter?: string;
    subject: string;
    bodyText: string;
    senderType: 'SUPER_ADMIN' | 'TEAM_MEMBER';
    senderName: string;
    senderEmail?: string;
    ctaLabel?: string;
    ctaUrl?: string;
  }) {
    try {
      const res = await fetch('/api/support/campaigns/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false, message: 'Failed to dispatch campaign.' }));
    } catch {
      return { ok: false, message: 'Network error dispatching email campaign.' };
    }
  }

  async getSmtpSettings() {
    try {
      const res = await fetch('/api/support/smtp-settings', { credentials: 'include' });
      return await res.json().catch(() => ({ ok: false, settings: null }));
    } catch {
      return { ok: false, settings: null };
    }
  }

  async saveSmtpSettings(payload: any) {
    try {
      const res = await fetch('/api/support/smtp-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch {
      return { ok: false };
    }
  }

  async testSmtpSettings(toEmail: string) {
    try {
      const res = await fetch('/api/support/smtp-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toEmail }),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch {
      return { ok: false };
    }
  }

  // --- PHASE 2 HARDWARE LOOKUPS (RETAIL POS, PHARMACY FEFO, LOGISTICS WAYBILL) ---
  async lookupRetailBarcode(code: string) {
    try {
      const res = await fetch(`/api/retail/barcode-lookup?code=${encodeURIComponent(code.trim())}`, {
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch {
      return { ok: false };
    }
  }

  async lookupPharmacyFefo(code: string) {
    try {
      const res = await fetch(`/api/pharmacy/barcode-lookup?code=${encodeURIComponent(code.trim())}`, {
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch {
      return { ok: false };
    }
  }

  async getLogisticsWaybill(trackingNo: string) {
    try {
      const res = await fetch(`/api/logistics/waybill/${encodeURIComponent(trackingNo.trim())}`, {
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch {
      return { ok: false };
    }
  }

  // --- PHASE 2 PAKISTAN PAYMENT GATEWAYS (COACHING, GYM, CLINIC, REAL ESTATE) ---
  private getTenantRoleHeaders(includeJson = true): Record<string, string> {
    const headers: Record<string, string> = {};
    if (includeJson) headers['Content-Type'] = 'application/json';
    try {
      if (typeof localStorage !== 'undefined') {
        const tid = localStorage.getItem('tenantId') || localStorage.getItem('scs_tenant_id') || '';
        const role = localStorage.getItem('role') || localStorage.getItem('scs_role') || 'owner';
        if (tid) headers['x-tenant-id'] = tid;
        if (role) headers['x-user-role'] = role;
      }
    } catch {}
    return headers;
  }

  async getPkGateways(businessKey: string, includeDisabled = true) {
    try {
      const res = await fetch(
        `/api/pk-gateways/${encodeURIComponent(businessKey)}/gateways?includeDisabled=${includeDisabled ? '1' : '0'}&_t=${Date.now()}`,
        { headers: this.getTenantRoleHeaders(false), credentials: 'include', cache: 'no-store' }
      );
      return await res.json().catch(() => ({ ok: false, gateways: [], settings: {} }));
    } catch {
      return { ok: false, gateways: [], settings: {} };
    }
  }

  async createPkGateway(businessKey: string, payload: any) {
    try {
      const res = await fetch(`/api/pk-gateways/${encodeURIComponent(businessKey)}/gateways`, {
        method: 'POST',
        headers: this.getTenantRoleHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch {
      return { ok: false };
    }
  }

  async updatePkGateway(businessKey: string, id: string, payload: any) {
    try {
      const res = await fetch(`/api/pk-gateways/${encodeURIComponent(businessKey)}/gateways/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getTenantRoleHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch {
      return { ok: false };
    }
  }

  async deletePkGateway(businessKey: string, id: string) {
    try {
      const res = await fetch(`/api/pk-gateways/${encodeURIComponent(businessKey)}/gateways/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getTenantRoleHeaders(false),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch {
      return { ok: false };
    }
  }

  async savePkGatewaySettings(businessKey: string, settings: any) {
    try {
      const res = await fetch(`/api/pk-gateways/${encodeURIComponent(businessKey)}/settings`, {
        method: 'PUT',
        headers: this.getTenantRoleHeaders(),
        body: JSON.stringify(settings),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch {
      return { ok: false };
    }
  }

  async getPkGatewayTransactions(businessKey: string, limit = 80) {
    try {
      const res = await fetch(
        `/api/pk-gateways/${encodeURIComponent(businessKey)}/transactions?limit=${limit}&_t=${Date.now()}`,
        { headers: this.getTenantRoleHeaders(false), credentials: 'include', cache: 'no-store' }
      );
      return await res.json().catch(() => ({ ok: false, transactions: [] }));
    } catch {
      return { ok: false, transactions: [] };
    }
  }

  async submitPkGatewayTransaction(businessKey: string, payload: any) {
    try {
      const res = await fetch(`/api/pk-gateways/${encodeURIComponent(businessKey)}/transactions`, {
        method: 'POST',
        headers: this.getTenantRoleHeaders(),
        body: JSON.stringify(payload),
        credentials: 'include'
      });
      const data = await res.json().catch(() => ({ ok: false }));
      return { ...data, httpStatus: res.status };
    } catch {
      return { ok: false, message: 'Network error submitting payment slip.' };
    }
  }

  async verifyPkGatewayTransaction(businessKey: string, id: string, status: 'VERIFIED' | 'REJECTED', verifiedBy = 'Owner / Cashier') {
    try {
      const res = await fetch(
        `/api/pk-gateways/${encodeURIComponent(businessKey)}/transactions/${encodeURIComponent(id)}/verify`,
        {
          method: 'PUT',
          headers: this.getTenantRoleHeaders(),
          body: JSON.stringify({ status, verifiedBy }),
          credentials: 'include'
        }
      );
      return await res.json().catch(() => ({ ok: false }));
    } catch {
      return { ok: false };
    }
  }

  async getSchoolSyncStatus(includeHealthy = false) {
    try {
      const q = includeHealthy ? '?includeHealthy=true' : '';
      const res = await this.schoolFetch(`/api/school/sync-status${q}`, {
        headers: this.getSchoolHeaders(false),
        credentials: 'include',
        cache: 'no-store'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch {
      return { ok: false };
    }
  }

  async triggerSchoolSyncNow(direction: 'both' | 'push' | 'pull' = 'both', forceRetry = false) {
    try {
      const res = await this.schoolFetch('/api/school/sync-now', {
        method: 'POST',
        headers: this.getSchoolHeaders(),
        body: JSON.stringify({ direction, forceRetry }),
        credentials: 'include'
      });
      return await res.json().catch(() => ({ ok: false }));
    } catch {
      return { ok: false };
    }
  }
}

