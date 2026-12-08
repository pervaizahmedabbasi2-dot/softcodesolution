import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { BackendService } from '../../../../services/backend.service';
import { RegionProfileService } from '../../../../services/region-profile.service';
import { LocalizationService } from '../../../../services/localization.service';
import { SchoolTableDirective } from '../../directives/school-table.directive';

export interface ComplianceStudentSummary {
  id: string;
  name: string;
  rollNo: string;
  grade: string;
  guardian?: string;
}

export interface StudentConsentEntry {
  biometricGranted: boolean;
  directoryOptOut: boolean;
  guardianSignedBy: string;
  updatedAt: string;
}

export interface SchoolComplianceProfileState {
  requireBiometricConsentInIntl: boolean;
  allowFaceBiometrics: boolean;
  allowFingerprintBiometrics: boolean;
  ferpaDirectoryOptOutEnabled: boolean;
  gdprRetentionDays: number;
  academicScale: string;
  ssoProviders: {
    googleWorkspace: { enabled: boolean; domain: string; clientId: string };
    microsoftEntra: { enabled: boolean; tenantDomain: string; clientId: string };
    samlClever: { enabled: boolean; entityId: string; ssoUrl: string };
  };
  studentConsents: Record<string, StudentConsentEntry>;
}

@Component({
  selector: 'app-school-international-compliance',
  styleUrl: '../../school-dashboard/school-dashboard-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, MatIconModule, SchoolTableDirective],
  template: `
    <div class="apple-card scs-surface-3d rounded-2xl border border-slate-200/80 overflow-hidden">
      <!-- Top Regional Standard Switcher & Status -->
      <div class="p-6 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white/70">
        <div class="space-y-1">
          <div class="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <mat-icon class="!text-[16px] !w-4 !h-4 text-emerald-600">public</mat-icon>
            <span>{{ region.terms().complianceLabel }}</span>
            <span aria-hidden="true">·</span>
            <span>{{ region.terms().academicScaleLabel }}</span>
          </div>
          <h3 class="text-base font-bold text-slate-900 tracking-tight">
            Global Region Standards, Privacy &amp; Enterprise SSO
          </h3>
          <p class="text-xs text-slate-600 max-w-2xl">
            Switching country automatically adapts currency, payment gateways, statutory terminology, academic grading scales, and GDPR/FERPA biometric safeguards without affecting Pakistan defaults.
          </p>
        </div>

        <!-- Quick Country Standard Switcher -->
        <div class="flex flex-wrap items-center gap-1.5">
          @for (preset of quickCountries; track preset.code) {
            <button type="button" (click)="switchCountry(preset.code)"
              class="px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5"
              [class]="region.country().code === preset.code
                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'">
              <span>{{ preset.flag }}</span>
              <span>{{ preset.label }}</span>
            </button>
          }
        </div>
      </div>

      @if (toastMsg()) {
        <div class="mx-6 mt-4 px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between"
          [class]="toastErr() ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'">
          <span>{{ toastMsg() }}</span>
          <button type="button" (click)="toastMsg.set('')" class="underline text-[11px] ml-4 cursor-pointer">Dismiss</button>
        </div>
      }

      <div class="p-6 space-y-6">
        <!-- Active Auto-Adapt Summary Strip -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
          <div class="scs-tile-3d p-4 rounded-xl border border-slate-200/80 bg-white space-y-1">
            <span class="text-[11px] font-medium text-slate-500">Business Jurisdiction Standard</span>
            <p class="text-sm font-bold text-slate-900 tabular-nums">{{ region.country().name }} ({{ region.businessCurrencyCode() }})</p>
            <p class="text-[11px] text-slate-500">{{ region.standardLabel() }}</p>
          </div>
          <div class="scs-tile-3d p-4 rounded-xl border border-slate-200/80 bg-white space-y-1">
            <span class="text-[11px] font-medium text-slate-500">Billing &amp; ID Terminology</span>
            <p class="text-sm font-bold text-slate-900">{{ region.terms().voucherLabel }}</p>
            <p class="text-[11px] text-slate-500">{{ region.terms().studentIdLabel }} · {{ region.terms().balanceDueLabel }}</p>
          </div>
          <div class="scs-tile-3d p-4 rounded-xl border border-slate-200/80 bg-white space-y-1">
            <span class="text-[11px] font-medium text-slate-500">Biometric Consent Policy</span>
            <p class="text-sm font-bold text-slate-900">
              {{ region.requiresBiometricConsent() && profile().requireBiometricConsentInIntl ? 'Guardian Consent Required' : 'Campus Policy Active' }}
            </p>
            <p class="text-[11px] text-slate-500 tabular-nums">
              {{ consentedCount() }} / {{ students().length }} students documented
            </p>
          </div>
          <div class="scs-tile-3d p-4 rounded-xl border border-slate-200/80 bg-white space-y-1">
            <span class="text-[11px] font-medium text-slate-500">Interoperability Export</span>
            <p class="text-sm font-bold text-slate-900">OneRoster v1.1 &amp; DSAR</p>
            <button type="button" (click)="exportOneRosterCsv()"
              class="mt-1 inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline cursor-pointer">
              <mat-icon class="!text-[14px] !w-3.5 !h-3.5">download</mat-icon>
              <span>Download OneRoster CSV</span>
            </button>
          </div>
        </div>

        <!-- Privacy & Biometric Governance Controls -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div class="p-5 rounded-xl border border-slate-200/80 space-y-4">
            <div class="flex items-center justify-between gap-3">
              <div>
                <h4 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <mat-icon class="!text-[18px] !w-[18px] !h-[18px] text-emerald-600">verified_user</mat-icon>
                  <span>GDPR / FERPA Privacy &amp; Biometric Guardrails</span>
                </h4>
                <p class="text-xs text-slate-500 mt-0.5">Auto-enforced when USA, UK, or European countries are active.</p>
              </div>
              <button type="button" (click)="saveProfile()" [disabled]="saving()"
                class="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0">
                {{ saving() ? 'Saving...' : 'Save Policy' }}
              </button>
            </div>

            <div class="space-y-2.5 text-xs">
              <label class="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200/80 hover:bg-slate-50 cursor-pointer">
                <input type="checkbox" class="mt-0.5 accent-emerald-600"
                  [checked]="profile().requireBiometricConsentInIntl"
                  (change)="togglePolicyBool('requireBiometricConsentInIntl', $any($event.target).checked)" />
                <span>
                  <strong class="block text-slate-900">Require Guardian Consent for Face &amp; Fingerprint (US / EU / UK)</strong>
                  <span class="text-slate-500">Blocks biometric capture unless guardian consent is recorded for COPPA/BIPA/GDPR compliance.</span>
                </span>
              </label>

              <label class="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200/80 hover:bg-slate-50 cursor-pointer">
                <input type="checkbox" class="mt-0.5 accent-emerald-600"
                  [checked]="profile().allowFaceBiometrics"
                  (change)="togglePolicyBool('allowFaceBiometrics', $any($event.target).checked)" />
                <span>
                  <strong class="block text-slate-900">Enable Optical Face Attendance Kiosk</strong>
                  <span class="text-slate-500">Disable to run RFID / QR / Passkey-only attendance in strict EU privacy zones.</span>
                </span>
              </label>

              <label class="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200/80 hover:bg-slate-50 cursor-pointer">
                <input type="checkbox" class="mt-0.5 accent-emerald-600"
                  [checked]="profile().ferpaDirectoryOptOutEnabled"
                  (change)="togglePolicyBool('ferpaDirectoryOptOutEnabled', $any($event.target).checked)" />
                <span>
                  <strong class="block text-slate-900">FERPA Directory Information Opt-Out Support</strong>
                  <span class="text-slate-500">Respects parent privacy flags on public honor rolls, portals, and student exports.</span>
                </span>
              </label>

              <div class="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Academic Grading Standard</label>
                  <select [value]="profile().academicScale"
                    (change)="setAcademicScale($any($event.target).value)"
                    class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800">
                    <option value="AUTO">Auto by Country ({{ region.terms().academicScaleLabel }})</option>
                    <option value="PERCENT_PK">Pakistan Matric / FSc (%)</option>
                    <option value="GPA_4">USA 4.0 GPA &amp; Credits</option>
                    <option value="IB_ECTS">UK / Europe IB &amp; ECTS</option>
                  </select>
                </div>
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">GDPR Data Retention (Days)</label>
                  <input type="number" [value]="profile().gdprRetentionDays"
                    (input)="setRetentionDays(+$any($event.target).value)"
                    class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono font-semibold tabular-nums" />
                </div>
              </div>
            </div>
          </div>

          <!-- Enterprise SSO Integration Matrix -->
          <div class="p-5 rounded-xl border border-slate-200/80 space-y-4">
            <div>
              <h4 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <mat-icon class="!text-[18px] !w-[18px] !h-[18px] text-indigo-600">badge</mat-icon>
                <span>District &amp; Enterprise SSO Readiness</span>
              </h4>
              <p class="text-xs text-slate-500 mt-0.5">Configure Google Workspace for Education, Microsoft Entra ID, or Clever SAML 2.0 alongside Passkeys.</p>
            </div>

            <div class="space-y-3 text-xs">
              <!-- Google Workspace -->
              <div class="p-3 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-2">
                <label class="flex items-center justify-between font-semibold text-slate-900 cursor-pointer">
                  <span>Google Workspace for Education</span>
                  <input type="checkbox" class="accent-indigo-600"
                    [checked]="profile().ssoProviders.googleWorkspace.enabled"
                    (change)="patchSso('googleWorkspace', 'enabled', $any($event.target).checked)" />
                </label>
                <div class="grid grid-cols-2 gap-2">
                  <input type="text" placeholder="School Domain (e.g. academy.edu)"
                    [value]="profile().ssoProviders.googleWorkspace.domain"
                    (input)="patchSso('googleWorkspace', 'domain', $any($event.target).value)"
                    class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs" />
                  <input type="text" placeholder="OAuth Client ID"
                    [value]="profile().ssoProviders.googleWorkspace.clientId"
                    (input)="patchSso('googleWorkspace', 'clientId', $any($event.target).value)"
                    class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                </div>
              </div>

              <!-- Microsoft Entra ID -->
              <div class="p-3 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-2">
                <label class="flex items-center justify-between font-semibold text-slate-900 cursor-pointer">
                  <span>Microsoft Entra ID (Azure AD)</span>
                  <input type="checkbox" class="accent-indigo-600"
                    [checked]="profile().ssoProviders.microsoftEntra.enabled"
                    (change)="patchSso('microsoftEntra', 'enabled', $any($event.target).checked)" />
                </label>
                <div class="grid grid-cols-2 gap-2">
                  <input type="text" placeholder="Tenant Domain (.onmicrosoft.com)"
                    [value]="profile().ssoProviders.microsoftEntra.tenantDomain"
                    (input)="patchSso('microsoftEntra', 'tenantDomain', $any($event.target).value)"
                    class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs" />
                  <input type="text" placeholder="Application Client ID"
                    [value]="profile().ssoProviders.microsoftEntra.clientId"
                    (input)="patchSso('microsoftEntra', 'clientId', $any($event.target).value)"
                    class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                </div>
              </div>

              <!-- SAML 2.0 / Clever -->
              <div class="p-3 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-2">
                <label class="flex items-center justify-between font-semibold text-slate-900 cursor-pointer">
                  <span>SAML 2.0 / Clever / ClassLink</span>
                  <input type="checkbox" class="accent-indigo-600"
                    [checked]="profile().ssoProviders.samlClever.enabled"
                    (change)="patchSso('samlClever', 'enabled', $any($event.target).checked)" />
                </label>
                <div class="grid grid-cols-2 gap-2">
                  <input type="text" placeholder="IdP Entity ID"
                    [value]="profile().ssoProviders.samlClever.entityId"
                    (input)="patchSso('samlClever', 'entityId', $any($event.target).value)"
                    class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                  <input type="text" placeholder="SSO Login URL (https://...)"
                    [value]="profile().ssoProviders.samlClever.ssoUrl"
                    (input)="patchSso('samlClever', 'ssoUrl', $any($event.target).value)"
                    class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Student Consent Ledger & 1-Click DSAR Export -->
        <div class="border border-slate-200/90 rounded-xl overflow-hidden">
          <div class="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 class="text-xs font-bold text-slate-900">Guardian Biometric Consent &amp; GDPR DSAR Export Ledger</h4>
              <p class="text-[11px] text-slate-500">Manage parent consent and export portable JSON data packages per student.</p>
            </div>
            <input type="text" [value]="studentQuery()" (input)="studentQuery.set($any($event.target).value)"
              placeholder="Search student name or roll #..."
              class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs w-full sm:w-64" />
          </div>

          <div data-scs-table-scroll="1" class="w-full overflow-x-auto custom-scrollbar">
            <table appSchoolTable="compliance_dsar_ledger" tableTitle="Guardian Biometric Consent & GDPR DSAR Ledger" class="w-full text-left text-xs border-collapse tabular-nums">
              <thead>
                <tr class="bg-white border-b border-slate-200 text-slate-500 font-semibold text-[11px]">
                  <th class="py-2.5 px-4">Student</th>
                  <th class="py-2.5 px-4">Class / Grade</th>
                  <th class="py-2.5 px-4">Guardian</th>
                  <th class="py-2.5 px-4">Biometric Consent</th>
                  <th class="py-2.5 px-4 text-right">DSAR / FERPA Export</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                @for (st of filteredStudents(); track st.id) {
                  @let c = getConsentFor(st.id);
                  <tr [attr.data-row-key]="st.id" class="hover:bg-slate-50/70">
                    <td class="py-2.5 px-4 font-semibold text-slate-900">
                      {{ st.name }}
                      <span class="text-[11px] text-slate-400 font-mono ml-1">#{{ st.rollNo }}</span>
                    </td>
                    <td class="py-2.5 px-4 text-slate-600">{{ st.grade }}</td>
                    <td class="py-2.5 px-4 text-slate-600">{{ st.guardian || 'Guardian on File' }}</td>
                    <td class="py-2.5 px-4">
                      <button type="button" (click)="toggleStudentConsent(st)"
                        class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors"
                        [class]="c?.biometricGranted
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-amber-50 border-amber-200 text-amber-800'">
                        {{ c?.biometricGranted ? 'Consent Granted' : 'Consent Pending' }}
                      </button>
                    </td>
                    <td class="py-2.5 px-4 text-right whitespace-nowrap">
                      <button type="button" (click)="downloadDsar(st)"
                        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer">
                        <mat-icon class="!text-[14px] !w-3.5 !h-3.5">file_download</mat-icon>
                        <span>DSAR JSON</span>
                      </button>
                    </td>
                  </tr>
                }
                @if (filteredStudents().length === 0) {
                  <tr>
                    <td colspan="5" class="py-8 text-center text-slate-400 text-xs">No matching student records found.</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `
})
export class SchoolInternationalComplianceComponent implements OnInit {
  private backend = inject(BackendService);
  readonly region = inject(RegionProfileService);
  readonly loc = inject(LocalizationService);

  readonly students = input<ComplianceStudentSummary[]>([]);
  readonly profileUpdated = output<SchoolComplianceProfileState>();

  readonly quickCountries = [
    { code: 'PK', label: 'Pakistan', flag: '🇵🇰' },
    { code: 'US', label: 'USA', flag: '🇺🇸' },
    { code: 'GB', label: 'UK', flag: '🇬🇧' },
    { code: 'EU', label: 'Europe', flag: '🇪🇺' },
    { code: 'AE', label: 'UAE', flag: '🇦🇪' },
    { code: 'SA', label: 'Saudi', flag: '🇸🇦' }
  ];

  readonly profile = signal<SchoolComplianceProfileState>({
    requireBiometricConsentInIntl: true,
    allowFaceBiometrics: true,
    allowFingerprintBiometrics: true,
    ferpaDirectoryOptOutEnabled: true,
    gdprRetentionDays: 1825,
    academicScale: 'AUTO',
    ssoProviders: {
      googleWorkspace: { enabled: false, domain: '', clientId: '' },
      microsoftEntra: { enabled: false, tenantDomain: '', clientId: '' },
      samlClever: { enabled: false, entityId: '', ssoUrl: '' }
    },
    studentConsents: {}
  });

  readonly studentQuery = signal<string>('');
  readonly saving = signal<boolean>(false);
  readonly toastMsg = signal<string>('');
  readonly toastErr = signal<boolean>(false);

  readonly filteredStudents = computed(() => {
    const q = this.studentQuery().trim().toLowerCase();
    const list = this.students() || [];
    if (!q) return list.slice(0, 10);
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        String(s.rollNo || '').toLowerCase().includes(q) ||
        String(s.grade || '').toLowerCase().includes(q)
    ).slice(0, 20);
  });

  readonly consentedCount = computed(() => {
    const map = this.profile().studentConsents || {};
    return Object.values(map).filter((v) => v?.biometricGranted).length;
  });

  async ngOnInit(): Promise<void> {
    const res = await this.backend.getSchoolComplianceProfile();
    if (res?.ok && res.profile) {
      this.profile.set(res.profile);
      this.profileUpdated.emit(res.profile);
    }
  }

  switchCountry(code: string): void {
    this.region.setBusinessCountry(code, undefined, { syncDisplayCurrency: true });
    this.flash(`Business jurisdiction standard set to ${this.region.country().name} (${this.region.businessCurrencyCode()}).`);
  }

  togglePolicyBool(
    field: 'requireBiometricConsentInIntl' | 'allowFaceBiometrics' | 'allowFingerprintBiometrics' | 'ferpaDirectoryOptOutEnabled',
    val: boolean
  ): void {
    this.profile.update((p) => ({ ...p, [field]: val }));
  }

  setAcademicScale(val: string): void {
    this.profile.update((p) => ({ ...p, academicScale: val }));
  }

  setRetentionDays(days: number): void {
    this.profile.update((p) => ({ ...p, gdprRetentionDays: Math.max(30, Number(days) || 1825) }));
  }

  patchSso(provider: 'googleWorkspace' | 'microsoftEntra' | 'samlClever', key: string, value: any): void {
    this.profile.update((p) => ({
      ...p,
      ssoProviders: {
        ...p.ssoProviders,
        [provider]: {
          ...p.ssoProviders[provider],
          [key]: value
        }
      }
    }));
  }

  async saveProfile(): Promise<void> {
    this.saving.set(true);
    try {
      const res = await this.backend.saveSchoolComplianceProfile(this.profile());
      if (res?.ok && res.profile) {
        this.profile.set(res.profile);
        this.profileUpdated.emit(res.profile);
        this.flash('International privacy, biometric & SSO policy saved.');
      } else {
        this.flash(res?.message || 'Unable to save compliance profile.', true);
      }
    } finally {
      this.saving.set(false);
    }
  }

  getConsentFor(studentId: string): StudentConsentEntry | null {
    return this.profile().studentConsents?.[studentId] || null;
  }

  async toggleStudentConsent(st: ComplianceStudentSummary): Promise<void> {
    const current = this.getConsentFor(st.id);
    const nextGranted = !current?.biometricGranted;
    const res = await this.backend.updateSchoolStudentConsent({
      studentId: st.id,
      biometricGranted: nextGranted,
      guardianSignedBy: st.guardian || 'Parent / Guardian'
    });
    if (res?.ok && res.profile) {
      this.profile.set(res.profile);
      this.profileUpdated.emit(res.profile);
      this.flash(`${st.name}: Biometric consent ${nextGranted ? 'granted' : 'revoked'}.`);
    } else {
      this.flash(res?.message || 'Failed to update student consent.', true);
    }
  }

  async downloadDsar(st: ComplianceStudentSummary): Promise<void> {
    const res = await this.backend.getSchoolDsarExport(st.id);
    if (!res?.ok) {
      this.flash('Could not generate DSAR export.', true);
      return;
    }
    const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dsar-${st.rollNo || st.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.flash(`DSAR compliance package downloaded for ${st.name}.`);
  }

  exportOneRosterCsv(): void {
    const rows = [
      ['sourcedId', 'status', 'role', 'givenName', 'familyName', 'grades', 'identifier'].join(',')
    ];
    for (const s of this.students()) {
      const parts = String(s.name || '').trim().split(/\s+/);
      const given = (parts[0] || '').replace(/"/g, '""');
      const family = (parts.slice(1).join(' ') || given).replace(/"/g, '""');
      rows.push([
        `"${s.id}"`,
        'active',
        'student',
        `"${given}"`,
        `"${family}"`,
        `"${String(s.grade || '').replace(/"/g, '""')}"`,
        `"${String(s.rollNo || '').replace(/"/g, '""')}"`
      ].join(','));
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `oneroster-students-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    this.flash(`Exported ${this.students().length} students in OneRoster v1.1 CSV format.`);
  }

  private flash(msg: string, err = false): void {
    this.toastErr.set(err);
    this.toastMsg.set(msg);
    setTimeout(() => {
      if (this.toastMsg() === msg) this.toastMsg.set('');
    }, 4500);
  }
}
