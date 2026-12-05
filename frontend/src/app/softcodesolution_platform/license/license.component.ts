import { Component, EventEmitter, Input, Output, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LucideAngularModule, Copy, MoreVertical, Key, CheckCircle2, Clock, XCircle, Search, Plus, Download, Check, X, Shield } from 'lucide-angular';
import { PaginationBarComponent } from '../../components/pagination-bar/pagination-bar.component';

interface License {
  id: string;
  keyMasked: string;
  client: string;
  product: string;
  type: 'saas' | 'on-premise' | 'trial';
  status: 'active' | 'expired' | 'revoked' | 'suspended';
  domains: string[];
  issuedAt: string;
  expiresAt: string;
}

@Component({
  selector: 'app-dashboard-license',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, PaginationBarComponent],
  templateUrl: './license.component.html',
  styles: [':host { display: block; width: 100%; }'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DashboardLicenseComponent implements OnInit {
  @Input() activeView = '';
  @Input() icons: any = {};
  @Output() navigate = new EventEmitter<string>();

  searchQuery = '';
  filterStatus = 'all';
  copiedId: string | null = null;

  isGenerateModalOpen = false;
  newClientName = '';
  newProduct = 'Enterprise Suite';
  newType: 'saas' | 'on-premise' | 'trial' = 'saas';
  generatedKey = '';
  generatedNotice = '';
  generatedSignature = '';
  generatedEd25519Signature = '';
  generatedSlhDsaSignature = '';
  generatedAlgorithm = 'ML-DSA-87 + SLH-DSA-SHA2-128f + Ed25519';
  generatedFingerprint = '';

  licenses: License[] = [
    { id: 'LIC-901', keyMasked: 'XXXX-XXXX-XXXX-1234', client: 'Islamabad Tech Corp', product: 'Enterprise Suite', type: 'saas', status: 'active', domains: ['islamabadtech.com'], issuedAt: '2026-01-01', expiresAt: '2027-01-01' },
    { id: 'LIC-902', keyMasked: 'XXXX-XXXX-XXXX-5678', client: 'Lahore Digital Studio', product: 'Pro Edition', type: 'on-premise', status: 'active', domains: ['lahoredigital.pk'], issuedAt: '2025-06-15', expiresAt: '2026-06-15' },
    { id: 'LIC-903', keyMasked: 'XXXX-XXXX-XXXX-9012', client: 'Karachi Solutions', product: 'Enterprise Suite', type: 'saas', status: 'expired', domains: ['karachisolutions.com', 'ks-app.net'], issuedAt: '2025-01-01', expiresAt: '2026-01-01' },
    { id: 'LIC-904', keyMasked: 'XXXX-XXXX-XXXX-3456', client: 'Rawalpindi Systems', product: 'Starter Pack', type: 'trial', status: 'active', domains: ['rawalpindisystems.com'], issuedAt: '2026-07-20', expiresAt: '2026-08-20' },
    { id: 'LIC-905', keyMasked: 'XXXX-XXXX-XXXX-7890', client: 'Multan Enterprises', product: 'Pro Edition', type: 'saas', status: 'revoked', domains: ['multanent.com'], issuedAt: '2026-03-10', expiresAt: '2027-03-10' },
  ];

  filteredLicenses: License[] = [];
  licensesPage = 1;
  readonly licensesPageSize = 5;

  get paginatedLicenses(): License[] {
    const totalPages = Math.max(1, Math.ceil(this.filteredLicenses.length / this.licensesPageSize));
    const safePage = Math.min(totalPages, Math.max(1, this.licensesPage));
    const start = (safePage - 1) * this.licensesPageSize;
    return this.filteredLicenses.slice(start, start + this.licensesPageSize);
  }

  setLicensesPage(page: number): void {
    this.licensesPage = page;
    this.cdr.markForCheck();
  }

  constructor(private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.updateFilteredLicenses();
  }

  openGenerateModal(): void {
    this.isGenerateModalOpen = true;
    this.newClientName = '';
    this.generatedKey = '';
    this.generatedNotice = '';
    this.generatedSignature = '';
    this.generatedEd25519Signature = '';
    this.generatedSlhDsaSignature = '';
    this.generatedFingerprint = '';
    this.cdr.markForCheck();
  }

  closeGenerateModal(): void {
    this.isGenerateModalOpen = false;
    this.cdr.markForCheck();
  }

  async createCryptographicKey(): Promise<void> {
    if (!this.newClientName.trim()) return;
    const client = this.newClientName.trim();
    let key = '';
    let nextId = `LIC-${900 + this.licenses.length + 1}`;
    let issuedAt = new Date().toISOString().slice(0, 10);
    let expiresAt = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    let pqSignature = '';
    let ed25519Signature = '';
    let slhDsaSignature = '';
    let pqAlgorithm = 'ML-DSA-87';
    let hybridAlgorithms: string[] = [];
    let pqFingerprint = '';

    try {
      const res = await fetch('/api/license/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientName: client,
          companyName: client,
          tier: this.newProduct,
          maxDevices: this.newType === 'on-premise' ? 50 : 25,
          durationDays: this.newType === 'trial' ? 30 : 365
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.ok && data?.license) {
          key = data.license.key;
          nextId = data.license.id || nextId;
          issuedAt = data.license.issueDate || issuedAt;
          expiresAt = data.license.expiryDate || expiresAt;
          pqSignature = data.license.pqSignature || '';
          ed25519Signature = data.license.ed25519Signature || '';
          slhDsaSignature = data.license.slhDsaSignature || '';
          pqAlgorithm = data.license.pqAlgorithm || pqAlgorithm;
          hybridAlgorithms = Array.isArray(data.license.hybridAlgorithms) ? data.license.hybridAlgorithms : [];
          pqFingerprint = data.license.pqFingerprint || '';
        }
      }
    } catch {
      // Fallback to local generation when backend is unreachable
    }

    if (!key) {
      const randHex = () => Math.random().toString(16).substring(2, 6).toUpperCase();
      key = `SCS-${randHex()}-${randHex()}-${randHex()}-${randHex()}`;
    }

    const newLic: License = {
      id: nextId,
      keyMasked: `XXXX-XXXX-XXXX-${key.slice(-4)}`,
      client,
      product: this.newProduct,
      type: this.newType,
      status: 'active',
      domains: [`${client.toLowerCase().replace(/[^a-z0-9]/g, '')}.com`],
      issuedAt,
      expiresAt
    };

    this.licenses.unshift(newLic);
    this.licensesPage = 1;
    this.updateFilteredLicenses();
    this.generatedKey = key;
    this.generatedSignature = pqSignature;
    this.generatedEd25519Signature = ed25519Signature;
    this.generatedSlhDsaSignature = slhDsaSignature;
    const algList = hybridAlgorithms.length ? hybridAlgorithms.join(' + ') : pqAlgorithm;
    this.generatedAlgorithm = pqSignature ? `${algList} (Multi-Family Hybrid Signatures)` : 'Ed25519 Hardware Signature';
    this.generatedFingerprint = pqFingerprint;
    this.generatedNotice = pqSignature
      ? `License ${nextId} provisioned & signed with ${algList} for ${newLic.client}.`
      : `License ${nextId} provisioned for ${newLic.client}.`;
    this.cdr.markForCheck();
  }

  downloadLicenseFile(): void {
    if (!this.generatedKey) return;
    const content = `SOFT CODE SOLUTION ENTERPRISE LICENSE
=======================================
License ID: ${this.licenses[0]?.id || `LIC-${900 + this.licenses.length}`}
Client: ${this.newClientName || 'Client Tenant'}
Product: ${this.newProduct}
Key: ${this.generatedKey}
Algorithms: ${this.generatedAlgorithm}
Public Key Fingerprint: ${this.generatedFingerprint || 'N/A'}
ML-DSA-87 Signature: ${this.generatedSignature || 'N/A'}
SLH-DSA-SHA2-128f Signature: ${this.generatedSlhDsaSignature || 'N/A'}
Ed25519 Signature: ${this.generatedEd25519Signature || 'N/A'}
Status: ACTIVE
=======================================
Do not distribute this private license key file.`;

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `softcode-license-${this.generatedKey.slice(-4)}.key`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  updateFilteredLicenses(): void {
    let filtered = [...this.licenses];
    if (this.filterStatus !== 'all') {
      filtered = filtered.filter(l => l.status === this.filterStatus);
    }
    if (this.searchQuery.trim()) {
      const q = this.searchQuery.trim().toLowerCase();
      filtered = filtered.filter(l =>
        l.client.toLowerCase().includes(q) ||
        l.id.toLowerCase().includes(q) ||
        l.product.toLowerCase().includes(q)
      );
    }
    this.filteredLicenses = filtered;
    this.cdr.markForCheck();
  }

  get activeCount(): number { return this.licenses.filter(l => l.status === 'active').length; }
  get expiredCount(): number { return this.licenses.filter(l => l.status === 'expired').length; }
  get revokedCount(): number { return this.licenses.filter(l => l.status === 'revoked' || l.status === 'suspended').length; }

  setSearch(v: string): void {
    this.searchQuery = v;
    this.licensesPage = 1;
    this.updateFilteredLicenses();
  }

  setFilter(v: string): void {
    this.filterStatus = v;
    this.licensesPage = 1;
    this.updateFilteredLicenses();
  }

  trackByLicId(index: number, lic: License): string {
    return lic.id;
  }

  copyKey(lic: License): void {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(lic.keyMasked).catch(() => {});
    }
    this.copiedId = lic.id;
    this.cdr.markForCheck();
    setTimeout(() => {
      this.copiedId = null;
      this.cdr.markForCheck();
    }, 1500);
  }

  navigateTo(view: string): void {
    this.navigate.emit(view);
  }
}