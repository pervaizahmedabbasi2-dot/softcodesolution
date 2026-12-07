import { Component, Input, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import {
  LucideAngularModule,
  Activity,
  Globe,
  Server,
  Zap,
  Shield,
  Database,
  RefreshCcw,
  AlertTriangle,
  CheckCircle2,
  Clock
} from 'lucide-angular';

export interface EdgeTelemetrySnapshot {
  ok: boolean;
  mode: string;
  timestamp: string;
  service: string;
  node: {
    hostname: string;
    platform: string;
    nodeVersion: string;
    cpuCount: number;
    loadAvg1m: number;
    loadAvg5m: number;
    loadAvg15m: number;
    uptimeSeconds: number;
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
    systemTotalMemMb: number;
    systemFreeMemMb: number;
    status: 'HEALTHY' | 'DEGRADED';
  };
  traffic: {
    totalRequests: number;
    activeRequests: number;
    avgReqPerSec: number;
    statusCounts: { '2xx': number; '3xx': number; '4xx': number; '5xx': number };
    errorRate5xxPct: number;
  };
  latencyMs: {
    samples: number;
    avg: number;
    p50: number;
    p95: number;
    p99: number;
    max: number;
  };
  database: {
    engine: string;
    mode: string;
    sizeBytes: number;
    sizeMb: number;
    tableCount: number;
    tenantCount: number;
    userCount: number;
    activeWebhooks: number;
    pendingSyncCount: number;
  };
  alerting: {
    webhookConfigured: boolean;
    sentryConfigured: boolean;
  };
  topRoutes: Array<{
    route: string;
    count: number;
    errors5xx: number;
    avgMs: number;
  }>;
  recentErrors: Array<{
    timestamp?: string;
    method?: string;
    path?: string;
    status?: number;
    message?: string;
  }>;
}

export interface HybridSyncTableStat {
  tableName: string;
  pgTable: string;
  category: string;
  totalRows: number;
  pendingRows: number;
  syncedRows: number;
  retryQueueCount: number;
  deadLetterCount: number;
  nextRetryAt: string;
  pushedCount: number;
  pulledCount: number;
  conflictCount: number;
  lastPushedAt: string;
  lastPulledAt: string;
  lastStatus: string;
  lastError: string;
}

export interface HybridSyncConflictRecord {
  id: string;
  table_name: string;
  tenant_id: string;
  record_key: string;
  local_version: number;
  remote_version: number;
  local_updated_at: string;
  remote_updated_at: string;
  resolution: string;
  resolved_by: string;
  resolved_at: string;
}

export interface HybridSyncStatusSnapshot {
  ok: boolean;
  mode: string;
  tenantScope: string;
  catalogTableCount: number;
  targets: {
    sqlite: boolean;
    postgresConfigured: boolean;
    postgresConnected: boolean;
    firestoreConnected?: boolean;
  };
  summary: {
    totalRows: number;
    pendingTotal: number;
    retryQueueCount: number;
    deadLetterCount: number;
    conflictCount: number;
    isRunning?: boolean;
  };
  tables: HybridSyncTableStat[];
  recentConflicts: HybridSyncConflictRecord[];
}

@Component({
  selector: 'app-dashboard-global-edge',
  imports: [CommonModule, LucideAngularModule],
  templateUrl: './global-edge.component.html'
})
export class GlobalEdgeComponent implements OnInit {
  private readonly http = inject(HttpClient);

  @Input() activeView = '';

  readonly icons = {
    Globe,
    Server,
    Zap,
    Activity,
    Shield,
    Database,
    RefreshCcw,
    AlertTriangle,
    CheckCircle2,
    Clock
  };

  telemetry: EdgeTelemetrySnapshot | null = null;
  syncStatus: HybridSyncStatusSnapshot | null = null;
  isLoading = false;
  isSyncingNow = false;
  resolvingConflictId = '';
  syncFeedback = '';
  errorMessage = '';

  async ngOnInit(): Promise<void> {
    await this.loadTelemetry();
  }

  async loadTelemetry(): Promise<void> {
    this.isLoading = true;
    this.errorMessage = '';
    try {
      const [telemetryRes, syncRes] = await Promise.all([
        firstValueFrom(this.http.get<EdgeTelemetrySnapshot>('/api/superadmin/edge-telemetry')),
        firstValueFrom(this.http.get<HybridSyncStatusSnapshot>('/api/superadmin/sync-status')).catch(() => null)
      ]);
      this.telemetry = telemetryRes;
      if (syncRes?.ok) {
        this.syncStatus = syncRes;
      }
    } catch (err: unknown) {
      const e = err as { error?: { message?: string }; message?: string };
      this.errorMessage = e?.error?.message || e?.message || 'Failed to load live runtime telemetry.';
    } finally {
      this.isLoading = false;
    }
  }

  async triggerSyncNow(forceRetry = false): Promise<void> {
    this.isSyncingNow = true;
    this.syncFeedback = '';
    try {
      const res = await firstValueFrom(
        this.http.post<{
          ok: boolean;
          pushed?: number;
          pulled?: number;
          conflicts?: number;
          reason?: string;
          statusSnapshot?: HybridSyncStatusSnapshot;
        }>('/api/superadmin/sync-now', { direction: 'both', forceRetry })
      );
      if (res?.statusSnapshot?.ok) {
        this.syncStatus = res.statusSnapshot;
      } else {
        await this.loadTelemetry();
      }
      if (res?.reason === 'offline_standby_no_cloud_target') {
        this.syncFeedback = 'SQLite offline queue verified; no remote PostgreSQL/Firestore target active in this environment.';
      } else {
        this.syncFeedback = `Sync complete: ${res?.pushed || 0} pushed, ${res?.pulled || 0} pulled, ${res?.conflicts || 0} conflict(s).`;
      }
    } catch (err: unknown) {
      const e = err as { error?: { message?: string }; message?: string };
      this.syncFeedback = e?.error?.message || e?.message || 'Failed to run manual hybrid sync.';
    } finally {
      this.isSyncingNow = false;
    }
  }

  async resolveSyncConflict(conflictId: string, strategy: 'keep_local' | 'keep_remote'): Promise<void> {
    if (!conflictId) return;
    this.resolvingConflictId = conflictId;
    this.syncFeedback = '';
    try {
      const res = await firstValueFrom(
        this.http.post<{ ok: boolean; conflict?: HybridSyncConflictRecord }>(
          `/api/superadmin/sync-conflicts/${encodeURIComponent(conflictId)}/resolve`,
          { strategy }
        )
      );
      if (res?.ok) {
        this.syncFeedback = `Conflict ${conflictId} resolved (${strategy === 'keep_local' ? 'Local WAL kept & queued' : 'Remote PostgreSQL kept'}).`;
        const syncRes = await firstValueFrom(
          this.http.get<HybridSyncStatusSnapshot>('/api/superadmin/sync-status')
        ).catch(() => null);
        if (syncRes?.ok) {
          this.syncStatus = syncRes;
        }
      }
    } catch (err: unknown) {
      const e = err as { error?: { message?: string }; message?: string };
      this.syncFeedback = e?.error?.message || e?.message || 'Failed to resolve conflict.';
    } finally {
      this.resolvingConflictId = '';
    }
  }

  formatUptime(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds || 0));
    const days = Math.floor(s / 86400);
    const hrs = Math.floor((s % 86400) / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (days > 0) return `${days}d ${hrs}h ${mins}m`;
    if (hrs > 0) return `${hrs}h ${mins}m ${rem}s`;
    if (mins > 0) return `${mins}m ${rem}s`;
    return `${rem}s`;
  }
}
