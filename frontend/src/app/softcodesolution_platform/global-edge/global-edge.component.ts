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
  isLoading = false;
  errorMessage = '';

  async ngOnInit(): Promise<void> {
    await this.loadTelemetry();
  }

  async loadTelemetry(): Promise<void> {
    this.isLoading = true;
    this.errorMessage = '';
    try {
      this.telemetry = await firstValueFrom(
        this.http.get<EdgeTelemetrySnapshot>('/api/superadmin/edge-telemetry')
      );
    } catch (err: unknown) {
      const e = err as { error?: { message?: string }; message?: string };
      this.errorMessage = e?.error?.message || e?.message || 'Failed to load live runtime telemetry.';
    } finally {
      this.isLoading = false;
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
