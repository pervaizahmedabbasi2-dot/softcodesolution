import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ReactiveFormsModule, FormControl, FormGroup, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import {
  LucideAngularModule,
  RefreshCcw,
  GitBranch,
  CheckCircle2,
  AlertTriangle,
  ArrowUpCircle,
  HardDrive,
  Shield,
  Plus,
  X,
  Clock
} from 'lucide-angular';

export interface ReleaseArtifact {
  id: string;
  version: string;
  channel: 'stable' | 'beta' | 'canary';
  releaseDate: string;
  sha256: string;
  sizeMb: number;
  rolloutPercentage: number;
  changelog: string[];
  status: 'STAGED' | 'CANARY' | 'DEPLOYED' | 'ARCHIVED';
  deployedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ReleasesResponse {
  ok: boolean;
  checkedAt: string;
  currentVersion: string;
  releases: ReleaseArtifact[];
  summary: {
    total: number;
    deployed: number;
    staged: number;
    archived: number;
  };
}

@Component({
  selector: 'app-dashboard-updater',
  imports: [CommonModule, ReactiveFormsModule, LucideAngularModule],
  templateUrl: './updater.component.html'
})
export class DashboardUpdaterComponent implements OnInit {
  private readonly http = inject(HttpClient);

  readonly icons = {
    RefreshCcw,
    GitBranch,
    CheckCircle2,
    AlertTriangle,
    ArrowUpCircle,
    HardDrive,
    Shield,
    Plus,
    X,
    Clock
  };

  currentVersion = '—';
  lastCheckedAt = '';
  isChecking = false;
  isSaving = false;
  promotingId: string | null = null;
  isRegisterModalOpen = false;
  errorMessage = '';
  successMessage = '';

  releases: ReleaseArtifact[] = [];
  summary = { total: 0, deployed: 0, staged: 0, archived: 0 };

  registerForm = new FormGroup({
    version: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(64)] }),
    channel: new FormControl<'stable' | 'beta' | 'canary'>('stable', { nonNullable: true }),
    sizeMb: new FormControl<number>(0, { nonNullable: true, validators: [Validators.min(0)] }),
    rolloutPercentage: new FormControl<number>(0, { nonNullable: true, validators: [Validators.min(0), Validators.max(100)] }),
    sha256: new FormControl('', { nonNullable: true }),
    changelogText: new FormControl('', { nonNullable: true })
  });

  async ngOnInit(): Promise<void> {
    await this.checkForUpdates(false);
  }

  async checkForUpdates(showToast = true): Promise<void> {
    if (this.isChecking) return;
    this.isChecking = true;
    this.errorMessage = '';
    if (showToast) this.successMessage = '';
    try {
      const res = await firstValueFrom(this.http.get<ReleasesResponse>('/api/superadmin/releases'));
      this.releases = res?.releases || [];
      this.currentVersion = res?.currentVersion || '—';
      this.lastCheckedAt = res?.checkedAt || new Date().toISOString();
      this.summary = res?.summary || this.summary;
      if (showToast) {
        this.successMessage = `Release registry synced (${this.releases.length} artifact${this.releases.length === 1 ? '' : 's'}).`;
      }
    } catch (err: unknown) {
      this.errorMessage = this.extractError(err, 'Failed to load release registry.');
    } finally {
      this.isChecking = false;
    }
  }

  openRegisterModal(): void {
    this.registerForm.reset({
      version: '',
      channel: 'stable',
      sizeMb: 0,
      rolloutPercentage: 0,
      sha256: '',
      changelogText: ''
    });
    this.errorMessage = '';
    this.isRegisterModalOpen = true;
  }

  closeRegisterModal(): void {
    this.isRegisterModalOpen = false;
  }

  async registerRelease(): Promise<void> {
    if (this.registerForm.invalid || this.isSaving) {
      this.errorMessage = 'Please enter a valid release version (e.g. v2.1.0).';
      return;
    }
    this.isSaving = true;
    this.errorMessage = '';
    this.successMessage = '';
    try {
      const v = this.registerForm.getRawValue();
      const changelog = v.changelogText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const res = await firstValueFrom(
        this.http.post<{ ok: boolean; release: ReleaseArtifact }>('/api/superadmin/releases', {
          version: v.version.trim(),
          channel: v.channel,
          sizeMb: Number(v.sizeMb || 0),
          rolloutPercentage: Number(v.rolloutPercentage || 0),
          sha256: v.sha256.trim() || undefined,
          changelog,
          status: v.rolloutPercentage === 100 ? 'DEPLOYED' : v.channel === 'canary' ? 'CANARY' : 'STAGED'
        })
      );
      this.successMessage = `Release ${res.release.version} registered in ${res.release.channel} channel.`;
      this.closeRegisterModal();
      await this.checkForUpdates(false);
    } catch (err: unknown) {
      this.errorMessage = this.extractError(err, 'Failed to register release.');
    } finally {
      this.isSaving = false;
    }
  }

  async promoteRelease(rel: ReleaseArtifact): Promise<void> {
    if (this.promotingId) return;
    this.promotingId = rel.id;
    this.errorMessage = '';
    this.successMessage = '';
    try {
      await firstValueFrom(
        this.http.post<{ ok: boolean; release: ReleaseArtifact }>(
          `/api/superadmin/releases/${encodeURIComponent(rel.id)}/promote`,
          {}
        )
      );
      this.successMessage = `Release ${rel.version} promoted to 100% DEPLOYED (${rel.channel}). Previous deployed release in this channel was archived.`;
      await this.checkForUpdates(false);
    } catch (err: unknown) {
      this.errorMessage = this.extractError(err, 'Failed to promote release.');
    } finally {
      this.promotingId = null;
    }
  }

  private extractError(err: unknown, fallback: string): string {
    const e = err as { error?: { message?: string }; message?: string };
    return e?.error?.message || e?.message || fallback;
  }
}
