import { Injectable, computed, inject, signal } from '@angular/core';
import { LocalizationService } from './localization.service';

export type RegionStandard = 'PK' | 'US' | 'EU_UK' | 'GCC' | 'GLOBAL';

export interface RegionTerms {
  studentIdLabel: string;
  studentIdShort: string;
  guardianIdLabel: string;
  balanceDueLabel: string;
  shortDueLabel: string;
  receiptLabel: string;
  voucherLabel: string;
  challanShortLabel: string;
  bankRailHint: string;
  primaryIdExample: string;
  taxLabel: string;
  academicScaleLabel: string;
  gradeUnitLabel: string;
  complianceLabel: string;
  authorityBadge: string;
}

const US_COUNTRIES = new Set(['US', 'CA']);
const EU_UK_COUNTRIES = new Set([
  'GB', 'EU', 'DE', 'FR', 'IT', 'ES', 'NL', 'BE', 'AT', 'CH',
  'SE', 'NO', 'DK', 'FI', 'IE', 'PL', 'PT', 'GR', 'CZ', 'HU', 'RO'
]);
const GCC_COUNTRIES = new Set(['SA', 'AE', 'QA', 'KW', 'BH', 'OM']);

const PK_ONLY_PROVIDERS = new Set([
  'raast',
  'jazzcash',
  'easypaisa',
  'onebill',
  'meezan_bank',
  'hbl_bank',
  'hbl_konnect',
  'sadapay_nayapay',
  'payfast'
]);

const INTL_ONLY_PROVIDERS = new Set([
  'stripe',
  'paypal',
  'ach_sepa',
  'ach_direct',
  'sepa_direct',
  'swift_wire',
  'apple_google_pay',
  'mada_gcc'
]);

const DIAL_TO_ISO: Record<string, string> = {
  '+92': 'PK', '92': 'PK',
  '+1': 'US', '1': 'US',
  '+44': 'GB', '44': 'GB',
  '+971': 'AE', '971': 'AE',
  '+966': 'SA', '966': 'SA',
  '+974': 'QA', '974': 'QA',
  '+965': 'KW', '965': 'KW',
  '+968': 'OM', '968': 'OM',
  '+973': 'BH', '973': 'BH',
  '+91': 'IN', '91': 'IN',
  '+90': 'TR', '90': 'TR',
  '+49': 'DE', '49': 'DE',
  '+33': 'FR', '33': 'FR',
  '+39': 'IT', '39': 'IT',
  '+34': 'ES', '34': 'ES',
  '+31': 'NL', '31': 'NL',
  '+41': 'CH', '41': 'CH',
  '+61': 'AU', '61': 'AU',
  '+64': 'NZ', '64': 'NZ',
  '+65': 'SG', '65': 'SG',
  '+60': 'MY', '60': 'MY',
  '+81': 'JP', '81': 'JP',
  '+86': 'CN', '86': 'CN',
  '+20': 'EG', '20': 'EG',
  '+234': 'NG', '234': 'NG',
  '+27': 'ZA', '27': 'ZA',
  '+880': 'BD', '880': 'BD',
  '+94': 'LK', '94': 'LK',
  '+977': 'NP', '977': 'NP',
  '+93': 'AF', '93': 'AF'
};

@Injectable({
  providedIn: 'root'
})
export class RegionProfileService {
  readonly loc = inject(LocalizationService);

  /** Optional tenant/admin override for showing gateways from all regions */
  readonly showAllRegionGateways = signal<boolean>(false);

  /**
   * Registered Business Legal Jurisdiction (ISO country code, e.g. 'PK', 'US', 'GB', 'SA').
   * Bound to the tenant's registered account country / Compliance profile — NEVER overwritten
   * by switching header UI Language or Display Currency.
   */
  readonly businessCountryCode = signal<string>(this.loadInitialBusinessCountryCode());

  readonly country = computed(() => {
    const code = this.businessCountryCode();
    return this.loc.countries.find((c) => c.code.toUpperCase() === code) || this.loc.countries[0];
  });

  /** Base currency belonging to the registered business jurisdiction */
  readonly businessCurrencyCode = computed(() => this.country().currencyCode);

  /** Display currency & language stay controlled by the top header LocalizationService */
  readonly currencyCode = this.loc.currentCurrencyCode;
  readonly currencySymbol = this.loc.currentCurrencySymbol;

  private loadInitialBusinessCountryCode(): string {
    if (typeof window === 'undefined' || !window.localStorage) return 'PK';
    try {
      const tenantId = (localStorage.getItem('scs_tenant_id') || '').trim();
      const rawUser = localStorage.getItem('user_data');
      if (rawUser) {
        const u = JSON.parse(rawUser);
        if (u && (u.country || u.country_code) && u.role !== 'super_admin') {
          return this.resolveCountryIso(u.country, u.country_code);
        }
      }
      if (tenantId) {
        const perTenant = localStorage.getItem(`scs_business_country_${tenantId}`);
        if (perTenant) return this.resolveCountryIso(perTenant);
      }
      const saved = localStorage.getItem('scs_business_country');
      if (saved) return this.resolveCountryIso(saved);
    } catch {}
    return 'PK';
  }

  resolveCountryIso(countryInput?: string | null, dialCode?: string | null): string {
    const raw = String(countryInput || '').trim();
    if (raw) {
      const upper = raw.toUpperCase();
      const byCode = this.loc.countries.find((c) => c.code.toUpperCase() === upper);
      if (byCode) return byCode.code;

      const lower = raw.toLowerCase();
      const byName = this.loc.countries.find(
        (c) => c.name.toLowerCase() === lower || (c.nativeName && c.nativeName.toLowerCase() === lower)
      );
      if (byName) return byName.code;

      const byPartial = this.loc.countries.find(
        (c) => c.name.toLowerCase().includes(lower) || lower.includes(c.name.toLowerCase())
      );
      if (byPartial) return byPartial.code;
    }

    const cleanDial = String(dialCode || '').trim().replace(/\s+/g, '');
    if (cleanDial && DIAL_TO_ISO[cleanDial]) {
      return DIAL_TO_ISO[cleanDial];
    }
    return 'PK';
  }

  getDialCodeForIso(isoCode?: string | null): string {
    const code = String(isoCode || 'PK').toUpperCase();
    const matched = Object.entries(DIAL_TO_ISO).find(([dial, iso]) => dial.startsWith('+') && iso === code);
    return matched ? matched[0] : '+92';
  }

  setBusinessCountry(
    countryOrNameOrCode?: string | null,
    dialCode?: string | null,
    options?: { tenantId?: string; syncDisplayCurrency?: boolean }
  ): string {
    const iso = this.resolveCountryIso(countryOrNameOrCode, dialCode);
    this.businessCountryCode.set(iso);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        localStorage.setItem('scs_business_country', iso);
        const tid = (options?.tenantId || localStorage.getItem('scs_tenant_id') || '').trim();
        if (tid) {
          localStorage.setItem(`scs_business_country_${tid}`, iso);
        }
      } catch {}
    }
    if (options?.syncDisplayCurrency) {
      this.loc.setCountry(iso);
    }
    return iso;
  }

  syncBusinessCountryFromUser(
    user: { country?: string; country_code?: string; tenant_id?: string; role?: string } | null | undefined,
    syncDisplayCurrency = false
  ): void {
    if (!user) return;
    if (user.role === 'super_admin' && !user.country && !user.country_code) {
      // Root SuperAdmin keeps explicitly selected or default business country without locking to demo fallback
      return;
    }
    if (user.country || user.country_code) {
      this.setBusinessCountry(user.country, user.country_code, {
        tenantId: user.tenant_id,
        syncDisplayCurrency
      });
    } else if (user.tenant_id && typeof window !== 'undefined' && window.localStorage) {
      const savedTenantCountry = localStorage.getItem(`scs_business_country_${user.tenant_id}`);
      if (savedTenantCountry) {
        this.setBusinessCountry(savedTenantCountry, undefined, {
          tenantId: user.tenant_id,
          syncDisplayCurrency
        });
      }
    }
  }

  readonly activeRegionStandard = computed<RegionStandard>(() => {
    const code = String(this.country()?.code || 'PK').toUpperCase();
    if (code === 'PK') return 'PK';
    if (US_COUNTRIES.has(code)) return 'US';
    if (EU_UK_COUNTRIES.has(code)) return 'EU_UK';
    if (GCC_COUNTRIES.has(code)) return 'GCC';
    return 'GLOBAL';
  });

  readonly isPakistan = computed(() => this.activeRegionStandard() === 'PK');
  readonly isUS = computed(() => this.activeRegionStandard() === 'US');
  readonly isEuUk = computed(() => this.activeRegionStandard() === 'EU_UK');
  readonly isGcc = computed(() => this.activeRegionStandard() === 'GCC');
  readonly isInternational = computed(() => !this.isPakistan());

  /** Auto-hide / auto-switch flags */
  readonly showPkOnlyRails = computed(() => this.isPakistan() || this.showAllRegionGateways());
  readonly showChallanThreeCopy = computed(() => this.isPakistan());
  readonly requiresBiometricConsent = computed(() => this.isUS() || this.isEuUk());
  readonly enforceGdprControls = computed(() => this.isEuUk());
  readonly enforceFerpaControls = computed(() => this.isUS());

  readonly standardLabel = computed<string>(() => {
    switch (this.activeRegionStandard()) {
      case 'PK':
        return 'Pakistan Standard · NADRA & SBP Raast';
      case 'US':
        return 'USA / North America · FERPA, COPPA & 4.0 GPA';
      case 'EU_UK':
        return 'UK & Europe · GDPR, DfE & IB / ECTS';
      case 'GCC':
        return 'GCC Enterprise · KHDA / MOE & VAT Ready';
      default:
        return 'International Enterprise · ISO & Multi-Currency';
    }
  });

  readonly regionShortTag = computed<string>(() => {
    switch (this.activeRegionStandard()) {
      case 'PK':
        return 'Pakistan Native FinTech';
      case 'US':
        return 'US FinTech · Stripe, ACH & PayPal';
      case 'EU_UK':
        return 'Europe & UK · Stripe, SEPA & PayPal';
      case 'GCC':
        return 'GCC FinTech · Mada, Stripe & IBAN';
      default:
        return 'Global FinTech · Stripe, PayPal & Wire';
    }
  });

  readonly terms = computed<RegionTerms>(() => {
    switch (this.activeRegionStandard()) {
      case 'PK':
        return {
          studentIdLabel: 'B-Form / CNIC',
          studentIdShort: 'B-Form',
          guardianIdLabel: 'Guardian CNIC',
          balanceDueLabel: 'Due Bakaya',
          shortDueLabel: 'Bakaya',
          receiptLabel: 'Rasheed / Slip',
          voucherLabel: '3-Copy Bank Challan',
          challanShortLabel: 'Challan #',
          bankRailHint: 'Raast · JazzCash · Easypaisa · 1Bill · Banks',
          primaryIdExample: '35202-1234567-1',
          taxLabel: 'Withholding / GST',
          academicScaleLabel: 'Matric / FSc / O-Level (%)',
          gradeUnitLabel: 'Marks / %',
          complianceLabel: 'NADRA · PEC · FBR Standard',
          authorityBadge: 'Pakistan Campus Standard'
        };
      case 'US':
        return {
          studentIdLabel: 'State Student ID / SSN-4',
          studentIdShort: 'Student ID',
          guardianIdLabel: 'Guardian ID / Driver License',
          balanceDueLabel: 'Balance Due',
          shortDueLabel: 'Balance',
          receiptLabel: 'Official Receipt',
          voucherLabel: 'Tuition Invoice',
          challanShortLabel: 'Invoice #',
          bankRailHint: 'Stripe Cards · Apple Pay · ACH Direct Debit · PayPal',
          primaryIdExample: 'STU-US-88412',
          taxLabel: 'Sales Tax / Tax-Exempt',
          academicScaleLabel: 'K-12 · 4.0 GPA & Credit Hours',
          gradeUnitLabel: 'GPA / Credits',
          complianceLabel: 'FERPA · COPPA · OneRoster',
          authorityBadge: 'USA FERPA / COPPA Standard'
        };
      case 'EU_UK':
        return {
          studentIdLabel: 'UPN / National Student ID',
          studentIdShort: 'UPN / ID',
          guardianIdLabel: 'Guardian National ID / Passport',
          balanceDueLabel: 'Balance Due',
          shortDueLabel: 'Due',
          receiptLabel: 'Official Receipt',
          voucherLabel: 'VAT Tuition Invoice',
          challanShortLabel: 'Invoice #',
          bankRailHint: 'Stripe · SEPA Direct Debit · PayPal · SWIFT IBAN',
          primaryIdExample: 'UPN-UK-99104',
          taxLabel: 'VAT / Exempt Ed.',
          academicScaleLabel: 'GCSE / A-Level / IB / ECTS',
          gradeUnitLabel: 'Grade / ECTS',
          complianceLabel: 'GDPR · UK-GDPR · DSAR Ready',
          authorityBadge: 'UK & Europe GDPR Standard'
        };
      case 'GCC':
        return {
          studentIdLabel: 'Emirates ID / Iqama / National ID',
          studentIdShort: 'National ID',
          guardianIdLabel: 'Sponsor / Guardian ID',
          balanceDueLabel: 'Outstanding Dues',
          shortDueLabel: 'Due',
          receiptLabel: 'Tax Receipt',
          voucherLabel: 'VAT Tuition Invoice',
          challanShortLabel: 'Invoice #',
          bankRailHint: 'Mada · Apple Pay · Stripe · GCC IBAN',
          primaryIdExample: '784-1990-1234567-1',
          taxLabel: 'VAT (ZATCA / FTA)',
          academicScaleLabel: 'MOE / British / IB Curriculum',
          gradeUnitLabel: 'Grade / GPA',
          complianceLabel: 'KHDA · MOE · ZATCA Ready',
          authorityBadge: 'GCC MOE / VAT Standard'
        };
      default:
        return {
          studentIdLabel: 'National / Student ID',
          studentIdShort: 'Student ID',
          guardianIdLabel: 'Guardian ID / Passport',
          balanceDueLabel: 'Balance Due',
          shortDueLabel: 'Due',
          receiptLabel: 'Official Receipt',
          voucherLabel: 'Tuition Invoice',
          challanShortLabel: 'Invoice #',
          bankRailHint: 'Stripe · PayPal · SWIFT Wire · Custom Merchants',
          primaryIdExample: 'ID-INTL-1001',
          taxLabel: 'Tax / VAT',
          academicScaleLabel: 'International GPA / IB Scale',
          gradeUnitLabel: 'GPA / %',
          complianceLabel: 'ISO 27001 · Global Privacy',
          authorityBadge: 'International Standard'
        };
    }
  });

  /**
   * Converts a PKR-denominated base figure into the active country's currency.
   * Preserves exact numbers when Pakistan (PKR) is selected.
   */
  convertFromPKR(amountPKR: number | string | undefined | null): number {
    const raw = Number(amountPKR);
    if (!Number.isFinite(raw)) return 0;
    if (this.isPakistan()) return raw;
    const converted = this.loc.convertFromPKR(raw);
    if (!Number.isFinite(converted)) return 0;
    const abs = Math.abs(converted);
    if (abs >= 1000) return Math.round(converted);
    return Math.round(converted * 100) / 100;
  }

  /**
   * Formats just the converted number (no currency prefix) so templates like
   * `{{ activeCurrencyCode }} {{ formatCurrency(val) }}` remain clean and accurate.
   */
  formatNumericFromPKR(amountPKR: number | string | undefined | null): string {
    const val = this.convertFromPKR(amountPKR);
    if (this.isPakistan()) {
      return Math.round(val).toLocaleString('en-US');
    }
    const isWhole = Math.abs(val - Math.round(val)) < 0.005;
    return val.toLocaleString('en-US', {
      minimumFractionDigits: isWhole ? 0 : 2,
      maximumFractionDigits: 2
    });
  }

  formatMoney(amountPKR: number | string | undefined | null): string {
    return `${this.currencyCode()} ${this.formatNumericFromPKR(amountPKR)}`;
  }

  /**
   * Determines whether a payment gateway should be visible in the current country mode.
   * Custom merchants (`providerKey` starting with `custom` or `regionScope === 'GLOBAL'`)
   * stay visible or match their assigned `regionScope`.
   */
  gatewayMatchesRegion(
    gw: { providerKey?: string; regionScope?: string; currency?: string } | null | undefined,
    includeAll = this.showAllRegionGateways()
  ): boolean {
    if (!gw) return false;
    if (includeAll) return true;

    const rawScope = String(gw.regionScope || '').trim().toUpperCase();
    const scope = rawScope.startsWith('COUNTRY:') ? rawScope.slice(8).trim() : rawScope;
    const pKey = String(gw.providerKey || '').trim().toLowerCase();
    const active = this.activeRegionStandard();
    const activeCountry = String(this.country()?.code || 'PK').toUpperCase();

    if (scope === 'GLOBAL' || scope === 'ALL') return true;
    if (scope === 'INTL' || scope === 'US_EU' || scope === 'US_EU_GCC') return activeCountry !== 'PK';
    if (scope === 'EU_UK' || scope === 'EU') return active === 'EU_UK';
    if (scope === 'GCC') return active === 'GCC';
    if (scope === 'NORTH_AMERICA' || scope === 'US_CA' || scope === 'NA') return active === 'US';
    if (scope === 'PK') return activeCountry === 'PK';

    // Support comma-separated country/region lists e.g. "US,CA" or "GB,IE,DE"
    if (scope.includes(',')) {
      const tokens = scope.split(',').map((t) => t.trim()).filter(Boolean);
      return tokens.some((tok) => {
        if (tok === 'GLOBAL' || tok === 'ALL') return true;
        if (tok === 'INTL') return activeCountry !== 'PK';
        if (tok === 'EU_UK') return active === 'EU_UK';
        if (tok === 'GCC') return active === 'GCC';
        if (tok === 'NORTH_AMERICA' || tok === 'NA') return active === 'US';
        return tok === activeCountry;
      });
    }

    // Exact 2-letter ISO country code match (e.g. US, GB, DE, CA, AU, AE, SA, IN, TR, SG, MY, JP, etc.)
    if (scope.length === 2 && /^[A-Z]{2}$/.test(scope)) {
      return activeCountry === scope;
    }

    // Legacy / heuristic fallback when regionScope isn't set
    if (pKey === 'cash_counter' || pKey.startsWith('custom')) return true;
    if (PK_ONLY_PROVIDERS.has(pKey)) return activeCountry === 'PK';
    if (INTL_ONLY_PROVIDERS.has(pKey)) return activeCountry !== 'PK';
    return true;
  }

  formatGatewayScopeLabel(scope?: string | null): string {
    const raw = String(scope || 'PK').trim().toUpperCase();
    const clean = raw.startsWith('COUNTRY:') ? raw.slice(8).trim() : raw;
    if (clean === 'GLOBAL' || clean === 'ALL') return '🌍 Global';
    if (clean === 'INTL' || clean === 'US_EU' || clean === 'US_EU_GCC') return '🌐 International';
    if (clean === 'EU_UK') return '🇬🇧🇪🇺 UK & Europe';
    if (clean === 'GCC') return '🇦🇪🇸🇦 GCC';
    if (clean === 'NORTH_AMERICA' || clean === 'US_CA' || clean === 'NA') return '🇺🇸🇨🇦 N. America';
    const matched = this.loc.countries.find((c) => c.code.toUpperCase() === clean);
    if (matched) return `${matched.flag} ${matched.code} Local`;
    return clean || 'PK';
  }

  getRecommendedLocalPresetForCountry(
    countryCode?: string | null,
    countryName?: string | null,
    currencyCode?: string | null
  ): { providerKey: string; label: string; scope: string } {
    const code = String(countryCode || this.country()?.code || 'PK').toUpperCase();
    const name = String(countryName || this.country()?.name || 'Local Country');
    const cur = String(currencyCode || this.currencyCode() || 'USD');
    const map: Record<string, { providerKey: string; label: string; scope: string }> = {
      PK: { providerKey: 'raast', label: 'Raast / JazzCash / Easypaisa (PK)', scope: 'PK' },
      US: { providerKey: 'zelle_venmo_us', label: 'Zelle / Venmo & US Bank ACH (USD)', scope: 'US' },
      CA: { providerKey: 'interac_ca', label: 'Interac e-Transfer (CAD)', scope: 'CA' },
      GB: { providerKey: 'faster_payments_uk', label: 'UK Faster Payments / BACS (GBP)', scope: 'GB' },
      AU: { providerKey: 'payid_bpay_au', label: 'PayID / NPP / BPAY (AUD)', scope: 'AU' },
      SA: { providerKey: 'stcpay_sa', label: 'STC Pay / SADAD & Mada (SAR)', scope: 'SA' },
      AE: { providerKey: 'tabby_uae', label: 'Tabby / Emirates NBD / UAE Banks (AED)', scope: 'AE' },
      IN: { providerKey: 'upi_razorpay_in', label: 'UPI / Razorpay / PhonePe (INR)', scope: 'IN' },
      TR: { providerKey: 'iyzico_tr', label: 'Iyzico / Papara / FAST (TRY)', scope: 'TR' },
      SG: { providerKey: 'paynow_sg', label: 'PayNow / GrabPay (SGD)', scope: 'SG' },
      MY: { providerKey: 'duitnow_my', label: 'DuitNow QR / FPX (MYR)', scope: 'MY' }
    };
    if (map[code]) return map[code];
    if (EU_UK_COUNTRIES.has(code)) {
      return { providerKey: 'sepa_klarna_eu', label: `${name} SEPA Instant / Klarna (${cur})`, scope: 'EU_UK' };
    }
    if (GCC_COUNTRIES.has(code)) {
      return { providerKey: 'mada_gcc', label: `${name} GCC Local Bank / Mada (${cur})`, scope: 'GCC' };
    }
    return { providerKey: 'custom_local_country', label: `${name} Local Bank / Wallet (${cur})`, scope: code };
  }

  /**
   * Converts percentage/numeric score (0-100) into US 4.0 GPA or UK/EU ECTS grade label
   */
  formatAcademicGrade(percentage: number | string | undefined | null): string {
    const pct = Math.max(0, Math.min(100, Number(percentage) || 0));
    if (this.isUS()) {
      const gpa = pct >= 93 ? 4.0
        : pct >= 90 ? 3.7
        : pct >= 87 ? 3.3
        : pct >= 83 ? 3.0
        : pct >= 80 ? 2.7
        : pct >= 77 ? 2.3
        : pct >= 73 ? 2.0
        : pct >= 70 ? 1.7
        : pct >= 65 ? 1.0 : 0.0;
      const letter = pct >= 93 ? 'A'
        : pct >= 90 ? 'A-'
        : pct >= 87 ? 'B+'
        : pct >= 83 ? 'B'
        : pct >= 80 ? 'B-'
        : pct >= 77 ? 'C+'
        : pct >= 73 ? 'C'
        : pct >= 70 ? 'C-'
        : pct >= 65 ? 'D' : 'F';
      return `${gpa.toFixed(1)} GPA (${letter})`;
    }
    if (this.isEuUk()) {
      const ects = pct >= 90 ? 'A (ECTS)'
        : pct >= 80 ? 'B (ECTS)'
        : pct >= 70 ? 'C (ECTS)'
        : pct >= 60 ? 'D (ECTS)'
        : pct >= 50 ? 'E (Pass)' : 'F';
      return `${Math.round(pct)}% · ${ects}`;
    }
    return `${Math.round(pct)}%`;
  }
}
