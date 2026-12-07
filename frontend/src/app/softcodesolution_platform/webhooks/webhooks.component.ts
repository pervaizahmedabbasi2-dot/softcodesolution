import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ReactiveFormsModule, FormControl, FormGroup, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import {
  LucideAngularModule,
  Plus,
  Network,
  Send,
  CheckCircle2,
  XCircle,
  RefreshCcw,
  Copy,
  X,
  Clock,
  ShieldCheck,
  AlertTriangle,
  KeyRound,
  Trash2,
  Pause,
  Play
} from 'lucide-angular';
import { PaginationBarComponent } from '../../components/pagination-bar/pagination-bar.component';

export interface WebhookEndpoint {
  id: string;
  name: string;
  url: string;
  method: 'POST' | 'PUT';
  status: 'active' | 'paused';
  topics: string[];
  secretKey: string;
  secretConfigured: boolean;
  totalDeliveries: number;
  successfulDeliveries: number;
  successRate: number;
  lastStatusCode: number | null;
  lastDeliveredAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookDeliveryLog {
  id: string;
  endpointId: string;
  endpointName: string;
  topic: string;
  targetUrl: string;
  statusCode: number;
  ok: boolean;
  durationMs: number;
  requestPayload: unknown;
  responseBody: string;
  signatureHeader: string;
  attemptNumber: number;
  errorMessage: string | null;
  createdAt: string;
}

interface WebhooksSummary {
  total: number;
  active: number;
  paused: number;
  totalDeliveries: number;
  successfulDeliveries: number;
  successRatePct: number;
}

@Component({
  selector: 'app-dashboard-webhooks',
  imports: [CommonModule, ReactiveFormsModule, LucideAngularModule, PaginationBarComponent],
  templateUrl: './webhooks.component.html'
})
export class WebhooksComponent implements OnInit {
  private readonly http = inject(HttpClient);

  readonly icons = {
    Plus,
    Network,
    Send,
    CheckCircle2,
    XCircle,
    RefreshCcw,
    Copy,
    X,
    Clock,
    ShieldCheck,
    AlertTriangle,
    KeyRound,
    Trash2,
    Pause,
    Play
  };

  endpoints: WebhookEndpoint[] = [];
  deliveryLogs: WebhookDeliveryLog[] = [];
  summary: WebhooksSummary = {
    total: 0,
    active: 0,
    paused: 0,
    totalDeliveries: 0,
    successfulDeliveries: 0,
    successRatePct: 0
  };

  isLoading = false;
  isSaving = false;
  isSendingTest = false;
  retryingDeliveryId: string | null = null;
  rotatingSecretId: string | null = null;
  togglingStatusId: string | null = null;
  confirmDeleteId: string | null = null;
  deletingId: string | null = null;

  errorMessage = '';
  successMessage = '';
  revealedSecret: { endpointName: string; secret: string; action: 'created' | 'rotated' } | null = null;
  copiedRevealed = false;

  deliveriesPage = 1;
  readonly deliveriesPageSize = 5;

  get paginatedDeliveryLogs(): WebhookDeliveryLog[] {
    const totalPages = Math.max(1, Math.ceil(this.deliveryLogs.length / this.deliveriesPageSize));
    const safePage = Math.min(totalPages, Math.max(1, this.deliveriesPage));
    const start = (safePage - 1) * this.deliveriesPageSize;
    return this.deliveryLogs.slice(start, start + this.deliveriesPageSize);
  }

  isCreateModalOpen = false;
  isTestModalOpen = false;
  isLogModalOpen = false;

  selectedTopics: string[] = ['tenant.created'];
  createForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(160)] }),
    url: new FormControl('https://', { nonNullable: true, validators: [Validators.required] }),
    method: new FormControl<'POST' | 'PUT'>('POST', { nonNullable: true })
  });

  testForm = new FormGroup({
    endpointId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    topic: new FormControl('tenant.created', { nonNullable: true, validators: [Validators.required] })
  });

  testResult: { ok: boolean; statusCode: number; durationMs: number; message: string; signatureHeader?: string } | null = null;
  selectedLog: WebhookDeliveryLog | null = null;

  readonly availableTopics = [
    'tenant.created',
    'subscription.updated',
    'payment.failed',
    'invoice.paid',
    'user.invited',
    'license.assigned',
    'security.threat_alert'
  ];

  async ngOnInit(): Promise<void> {
    await this.loadAll();
  }

  async loadAll(): Promise<void> {
    this.isLoading = true;
    this.errorMessage = '';
    try {
      const [whRes, delivRes] = await Promise.all([
        firstValueFrom(this.http.get<{ ok: boolean; webhooks: WebhookEndpoint[]; summary: WebhooksSummary }>('/api/superadmin/webhooks')),
        firstValueFrom(this.http.get<{ ok: boolean; deliveries: WebhookDeliveryLog[] }>('/api/superadmin/webhooks/deliveries?limit=100'))
      ]);
      this.endpoints = whRes?.webhooks || [];
      this.summary = whRes?.summary || this.summary;
      this.deliveryLogs = delivRes?.deliveries || [];
    } catch (err: unknown) {
      this.errorMessage = this.extractError(err, 'Failed to load webhooks from backend.');
    } finally {
      this.isLoading = false;
    }
  }

  openCreateModal(): void {
    this.createForm.reset({ name: '', url: 'https://', method: 'POST' });
    this.selectedTopics = ['tenant.created'];
    this.errorMessage = '';
    this.isCreateModalOpen = true;
  }

  closeCreateModal(): void {
    this.isCreateModalOpen = false;
  }

  toggleTopic(topic: string): void {
    if (this.selectedTopics.includes(topic)) {
      this.selectedTopics = this.selectedTopics.filter((t) => t !== topic);
    } else {
      this.selectedTopics = [...this.selectedTopics, topic];
    }
  }

  async saveEndpoint(): Promise<void> {
    if (this.createForm.invalid || this.selectedTopics.length === 0 || this.isSaving) {
      this.errorMessage = 'Please provide a name, valid public https:// URL, and at least one event topic.';
      return;
    }
    this.isSaving = true;
    this.errorMessage = '';
    this.successMessage = '';
    try {
      const val = this.createForm.getRawValue();
      const res = await firstValueFrom(
        this.http.post<{ ok: boolean; webhook: WebhookEndpoint; signingSecret: string }>('/api/superadmin/webhooks', {
          name: val.name.trim(),
          url: val.url.trim(),
          method: val.method,
          topics: this.selectedTopics
        })
      );
      this.revealedSecret = {
        endpointName: res.webhook.name,
        secret: res.signingSecret,
        action: 'created'
      };
      this.copiedRevealed = false;
      this.successMessage = `Webhook "${res.webhook.name}" created. Copy the signing secret now — it will only be shown once.`;
      this.closeCreateModal();
      await this.loadAll();
    } catch (err: unknown) {
      this.errorMessage = this.extractError(err, 'Failed to create webhook endpoint.');
    } finally {
      this.isSaving = false;
    }
  }

  async toggleEndpointStatus(ep: WebhookEndpoint): Promise<void> {
    if (this.togglingStatusId) return;
    this.togglingStatusId = ep.id;
    this.errorMessage = '';
    this.successMessage = '';
    const nextStatus: 'active' | 'paused' = ep.status === 'active' ? 'paused' : 'active';
    try {
      await firstValueFrom(this.http.put(`/api/superadmin/webhooks/${encodeURIComponent(ep.id)}`, { status: nextStatus }));
      this.successMessage = `Webhook "${ep.name}" set to ${nextStatus}.`;
      await this.loadAll();
    } catch (err: unknown) {
      this.errorMessage = this.extractError(err, 'Failed to update webhook status.');
    } finally {
      this.togglingStatusId = null;
    }
  }

  async rotateSecret(ep: WebhookEndpoint): Promise<void> {
    if (this.rotatingSecretId) return;
    this.rotatingSecretId = ep.id;
    this.errorMessage = '';
    this.successMessage = '';
    try {
      const res = await firstValueFrom(
        this.http.post<{ ok: boolean; webhook: WebhookEndpoint; signingSecret: string }>(
          `/api/superadmin/webhooks/${encodeURIComponent(ep.id)}/rotate-secret`,
          {}
        )
      );
      this.revealedSecret = {
        endpointName: ep.name,
        secret: res.signingSecret,
        action: 'rotated'
      };
      this.copiedRevealed = false;
      this.successMessage = `Signing secret rotated for "${ep.name}". Copy and update your receiver immediately.`;
      await this.loadAll();
    } catch (err: unknown) {
      this.errorMessage = this.extractError(err, 'Failed to rotate webhook secret.');
    } finally {
      this.rotatingSecretId = null;
    }
  }

  async deleteEndpoint(ep: WebhookEndpoint): Promise<void> {
    if (this.deletingId) return;
    this.deletingId = ep.id;
    this.errorMessage = '';
    this.successMessage = '';
    try {
      await firstValueFrom(this.http.delete(`/api/superadmin/webhooks/${encodeURIComponent(ep.id)}`));
      this.confirmDeleteId = null;
      this.successMessage = `Webhook "${ep.name}" deleted.`;
      await this.loadAll();
    } catch (err: unknown) {
      this.errorMessage = this.extractError(err, 'Failed to delete webhook endpoint.');
    } finally {
      this.deletingId = null;
    }
  }

  openTestModal(endpointId?: string): void {
    const targetId = endpointId || this.endpoints[0]?.id || '';
    const target = this.endpoints.find((e) => e.id === targetId);
    this.testForm.reset({
      endpointId: targetId,
      topic: target?.topics?.[0] || 'tenant.created'
    });
    this.testResult = null;
    this.isTestModalOpen = true;
  }

  closeTestModal(): void {
    this.isTestModalOpen = false;
    this.testResult = null;
  }

  async sendTestEvent(): Promise<void> {
    const { endpointId, topic } = this.testForm.getRawValue();
    if (!endpointId || this.isSendingTest) return;
    this.isSendingTest = true;
    this.testResult = null;
    this.errorMessage = '';
    try {
      const res = await firstValueFrom(
        this.http.post<{ ok: boolean; delivery: WebhookDeliveryLog }>(
          `/api/superadmin/webhooks/${encodeURIComponent(endpointId)}/test`,
          { topic }
        )
      );
      const d = res.delivery;
      this.testResult = {
        ok: d.ok,
        statusCode: d.statusCode,
        durationMs: d.durationMs,
        signatureHeader: d.signatureHeader,
        message: d.ok
          ? `HTTP ${d.statusCode} OK — signed delivery acknowledged in ${d.durationMs}ms.`
          : d.errorMessage || `Delivery failed with HTTP ${d.statusCode} in ${d.durationMs}ms.`
      };
      this.deliveriesPage = 1;
      await this.loadAll();
    } catch (err: unknown) {
      this.testResult = {
        ok: false,
        statusCode: 0,
        durationMs: 0,
        message: this.extractError(err, 'Test dispatch failed.')
      };
    } finally {
      this.isSendingTest = false;
    }
  }

  async retryDelivery(log: WebhookDeliveryLog): Promise<void> {
    if (this.retryingDeliveryId) return;
    this.retryingDeliveryId = log.id;
    this.errorMessage = '';
    this.successMessage = '';
    try {
      const res = await firstValueFrom(
        this.http.post<{ ok: boolean; delivery: WebhookDeliveryLog }>(
          `/api/superadmin/webhooks/deliveries/${encodeURIComponent(log.id)}/retry`,
          {}
        )
      );
      const d = res.delivery;
      this.successMessage = d.ok
        ? `Retry attempt #${d.attemptNumber} succeeded (HTTP ${d.statusCode} in ${d.durationMs}ms).`
        : `Retry attempt #${d.attemptNumber} recorded failure: ${d.errorMessage || 'HTTP ' + d.statusCode}.`;
      this.deliveriesPage = 1;
      await this.loadAll();
    } catch (err: unknown) {
      this.errorMessage = this.extractError(err, 'Failed to retry webhook delivery.');
    } finally {
      this.retryingDeliveryId = null;
    }
  }

  viewLog(log: WebhookDeliveryLog): void {
    this.selectedLog = log;
    this.isLogModalOpen = true;
  }

  closeLogModal(): void {
    this.isLogModalOpen = false;
    this.selectedLog = null;
  }

  formatPayload(payload: unknown): string {
    if (payload === null || payload === undefined) return '{}';
    if (typeof payload === 'string') return payload;
    try {
      return JSON.stringify(payload, null, 2);
    } catch {
      return String(payload);
    }
  }

  copyRevealedSecret(): void {
    if (!this.revealedSecret) return;
    navigator.clipboard?.writeText(this.revealedSecret.secret);
    this.copiedRevealed = true;
    setTimeout(() => {
      this.copiedRevealed = false;
    }, 2500);
  }

  dismissRevealedSecret(): void {
    this.revealedSecret = null;
  }

  private extractError(err: unknown, fallback: string): string {
    const e = err as { error?: { message?: string }; message?: string };
    return e?.error?.message || e?.message || fallback;
  }
}
