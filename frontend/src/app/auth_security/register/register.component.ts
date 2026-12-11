import { Component, OnInit, ChangeDetectorRef, HostListener, inject } from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule, AbstractControl, ValidationErrors } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';
import { LegalComponent } from '../../softcodesolution_platform/landing-page/legal/legal.component';
import { NotificationService } from '../../services/notification.service';
import { PwaInstallComponent } from '../../shared/pwa-install/pwa-install.component';
import { CurrencyLanguageSelectorComponent } from '../../components/currency-language-selector/currency-language-selector.component';
import { RegionProfileService } from '../../services/region-profile.service';
import { LocalizationService } from '../../services/localization.service';
import { invalidateSessionCache } from '../session-client';
import {
  base64UrlToArrayBuffer,
  bufferToBase64Url,
  buildRpEntity,
  createBiometricPasskey,
  detectPasskeyDeviceLabel,
  isPasskeyWebAuthnSupported
} from '../passkey-webauthn.util';

// ============ SECURITY UTILS (Minimal & Safe) ============

function sanitizeInput(value: string): string {
  if (!value) return '';
  return value
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/on\w+="[^"]*"/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/vbscript:/gi, '')
    .trim();
}

async function signRequest(payload: any): Promise<string> {
  const data = JSON.stringify(payload);
  const encoder = new TextEncoder();
  const dataBuffer = encoder.encode(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function getTenantContext(): { tenantId: string } {
  const tenantId = localStorage.getItem('scs_tenant_id') || `tenant_${Date.now()}`;
  return { tenantId };
}

function generateIdempotencyKey(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'idemp_' + Date.now().toString(36) + Math.random().toString(36).substring(2);
}

// ============ VALIDATORS ============

function passwordStrengthValidator(control: AbstractControl): ValidationErrors | null {
  const value: string = control.value || '';
  const valid =
    /[A-Z]/.test(value) &&
    /[a-z]/.test(value) &&
    /[0-9]/.test(value) &&
    /[^A-Za-z0-9]/.test(value) && // FIX: Changed to accept any special character
    value.length >= 8;
  return valid ? null : { passwordStrength: true };
}

function passwordMatchValidator(form: AbstractControl): ValidationErrors | null {
  const pw = form.get('password')?.value;
  const cpw = form.get('confirmPassword')?.value;
  return pw && cpw && pw !== cpw ? { passwordMismatch: true } : null;
}

// ============ TYPES ============

interface Currency {
  code: string;
  symbol: string;
  label: string;
}

interface BusinessTypeOption {
  id: string;
  name: string;
  module_category?: string;
  pricing_weight?: number;
  sort_order?: number;
}

// ============ COMPONENT ============

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, LegalComponent, RouterModule, PwaInstallComponent, CurrencyLanguageSelectorComponent],
  templateUrl: './register.component.html'
})
export class RegisterComponent implements OnInit {
  isMenuOpen: boolean = false;

  toggleMenu() {
    this.isMenuOpen = !this.isMenuOpen;
    if (typeof document !== 'undefined') {
      if (this.isMenuOpen) {
        document.body.style.overflow = 'hidden';
      } else {
        document.body.style.overflow = '';
      }
    }
    this.cdr.detectChanges();
  }

  closeMenu() {
    if (this.isMenuOpen) {
      this.isMenuOpen = false;
      if (typeof document !== 'undefined') {
        document.body.style.overflow = '';
      }
      this.cdr.detectChanges();
    }
  }

  registerForm!: FormGroup;
  isLoading = false;
  showSuccessAlert = false;
  
  
  showLegalModal = false;
  legalActiveTab = 'terms';
  
  // FIX: Added isOnline variable to solve HTML error
  isOnline: boolean = navigator.onLine;

  // SCS_OFFICIAL_BUSINESS_TYPES_REGISTER_STATE_V1
  businessTypes: BusinessTypeOption[] = [];
  businessTypesLoading = false;
  businessTypesError = '';

  passwordStrength = 0;
  passwordStrengthLabel = 'Enter Password';
  showPassword = false;
  showConfirmPassword = false;
  autoCorrectedFields: Record<string, string> = {};

  // Unified Passkey Enrollment State
  passkeyEnrolling = false;
  passkeyEnrolled = false;
  passkeyError = '';
  private passkeyRegisteredEmail = '';
  private prefetchedRegisterOptions: {
    email: string;
    data: any;
    fetchedAt: number;
  } | null = null;
  private registerPrefetchTimer: any = null;
  private passkeyCredentialData: {
    credentialId: string;
    challengeToken: string;
    clientDataJSON: string;
    attestationObject: string;
    publicKeySpki: string;
    deviceLabel: string;
  } | null = null;

  // Anti-Bot & Anti-Hacker Shield State (Interactive Puzzle)
  private formLoadedAt = Date.now();
  humanVerified = false;
  humanVerifying = false;
  humanShieldError = false;
  puzzleLoading = false;
  puzzleTargetPos = 68;
  puzzleSliderPos = 12;
  puzzleMoveCount = 0;
  puzzleHint = '';
  private puzzleChallengeToken = '';
  private puzzleChallengeSeed = '';
  private puzzleDifficulty = 3;
  private botChallengeToken = '';
  private botPowNonce = 0;
  private botPuzzleAnswer = 0;
  private botPuzzleMoves = 0;

  pwCheckList = [
    { label: '8+ Chars', valid: false },
    { label: 'Uppercase (A-Z)', valid: false },
    { label: 'Lowercase (a-z)', valid: false },
    { label: 'Number (0-9)', valid: false },
    { label: 'Symbol (!@#$%^&*)', valid: false }
  ];

  selectedCurrency: Currency | null = null;

  private readonly currencyMap: { [key: string]: Currency } = {
    PK: { code: 'PKR', symbol: 'Rs.', label: 'Pakistani Rupee' },
    AE: { code: 'AED', symbol: 'د.إ', label: 'UAE Dirham' },
    SA: { code: 'SAR', symbol: '﷼', label: 'Saudi Riyal' },
    QA: { code: 'QAR', symbol: '﷼', label: 'Qatari Riyal' },
    KW: { code: 'KWD', symbol: 'د.ك', label: 'Kuwaiti Dinar' },
    BH: { code: 'BHD', symbol: '.د.ب', label: 'Bahraini Dinar' },
    OM: { code: 'OMR', symbol: '﷼', label: 'Omani Rial' },
    GB: { code: 'GBP', symbol: '£', label: 'British Pound' },
    US: { code: 'USD', symbol: '$', label: 'US Dollar' },
    CA: { code: 'CAD', symbol: 'CA$', label: 'Canadian Dollar' },
    AU: { code: 'AUD', symbol: 'A$', label: 'Australian Dollar' },
    IN: { code: 'INR', symbol: '₹', label: 'Indian Rupee' },
    DE: { code: 'EUR', symbol: '€', label: 'Euro' },
    FR: { code: 'EUR', symbol: '€', label: 'Euro' },
    IT: { code: 'EUR', symbol: '€', label: 'Euro' },
    ES: { code: 'EUR', symbol: '€', label: 'Euro' },
    NL: { code: 'EUR', symbol: '€', label: 'Euro' },
    CN: { code: 'CNY', symbol: '¥', label: 'Chinese Yuan' },
    JP: { code: 'JPY', symbol: '¥', label: 'Japanese Yen' },
    SG: { code: 'SGD', symbol: 'S$', label: 'Singapore Dollar' },
    MY: { code: 'MYR', symbol: 'RM', label: 'Malaysian Ringgit' },
    NG: { code: 'NGN', symbol: '₦', label: 'Nigerian Naira' },
    ZA: { code: 'ZAR', symbol: 'R', label: 'South African Rand' },
    EG: { code: 'EGP', symbol: 'E£', label: 'Egyptian Pound' },
    TR: { code: 'TRY', symbol: '₺', label: 'Turkish Lira' },
    BD: { code: 'BDT', symbol: '৳', label: 'Bangladeshi Taka' },
    LK: { code: 'LKR', symbol: 'Rs', label: 'Sri Lankan Rupee' },
    NP: { code: 'NPR', symbol: 'Rs', label: 'Nepali Rupee' },
    AF: { code: 'AFN', symbol: '؋', label: 'Afghan Afghani' }
  };

  private readonly tenantId = getTenantContext().tenantId;

  private pendingSuite = '';
  private pendingPlan = '';
  private pendingPlanId = '';
  private pendingBillingCycle: 'monthly' | 'yearly' = 'monthly';
  private pendingRedirect = '';

  readonly regionProfile = inject(RegionProfileService);
  readonly loc = inject(LocalizationService);

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private route: ActivatedRoute,
    private cdr: ChangeDetectorRef,
    private notification: NotificationService
  ) { }

  // FIX: Added Listeners for Online/Offline status
  @HostListener('window:online') setOnline() { this.isOnline = true; }
  @HostListener('window:offline') setOffline() { this.isOnline = false; }

  ngOnInit(): void {
    this.formLoadedAt = Date.now();
    const qp = this.route.snapshot.queryParams || {};
    let storedPending: any = null;
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem('scs_pending_checkout');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && (!parsed.timestamp || Date.now() - Number(parsed.timestamp) < 30 * 60 * 1000)) {
            storedPending = parsed;
          }
        }
      } catch {}
    }

    this.pendingSuite = String(qp['suite'] || storedPending?.businessType || '').trim();
    this.pendingPlan = String(qp['plan'] || storedPending?.title || '').trim();
    const rawPlanId = String(qp['planId'] || storedPending?.planId || '').trim().toLowerCase();
    this.pendingPlanId = ['starter', 'pro', 'enterprise'].includes(rawPlanId) ? rawPlanId : '';
    const rawCycle = String(qp['billingCycle'] || storedPending?.billingCycle || '').trim().toLowerCase();
    this.pendingBillingCycle = rawCycle === 'yearly' ? 'yearly' : 'monthly';
    this.pendingRedirect = String(qp['redirect'] || (storedPending ? 'checkout' : '')).trim();

    this.registerForm = this.fb.group(
      {
        fullName: ['', [Validators.required, Validators.minLength(3)]],
        email: ['', [Validators.required, Validators.email]],
        countryCode: ['+92'],
        phone: ['', [Validators.required, Validators.pattern(/^[0-9]{7,15}$/)]],
        companyName: ['', Validators.required],
        businessRegNo: [''],
        businessType: [this.pendingSuite || '', Validators.required],
        businessSize: ['', Validators.required],
        country: ['', Validators.required],
        city: ['', Validators.required],
        state: ['', Validators.required],
        postalCode: [''],
        address: ['', Validators.required],
        customDomain: [''],
        hearAboutUs: [''],
        password: ['', [Validators.required, passwordStrengthValidator]],
        confirmPassword: ['', Validators.required],
        enablePasskey: [false],
        termsAccepted: [false, Validators.requiredTrue],
        hpWebsite: ['']
      },
      { validators: passwordMatchValidator }
    );

    this.registerForm.get('password')?.valueChanges.subscribe(val => {
      this.evaluatePassword(val || '');
    });

    void this.loadBusinessTypes();
    void this.loadRegisterPuzzle();
  }

  // SCS_OFFICIAL_BUSINESS_TYPES_REGISTER_LOAD_V1
  async loadBusinessTypes(): Promise<void> {
    this.businessTypesLoading = true;
    this.businessTypesError = '';

    try {
      const response = await fetch('/api/public/business-types?_live=' + Date.now(), {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json' }
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || data?.ok !== true) {
        throw new Error(data?.message || 'Business types could not load');
      }

      const rows = Array.isArray(data?.business_types) ? data.business_types : [];
      this.businessTypes = rows
        .map((item: any) => ({
          id: String(item?.id || '').trim(),
          name: String(item?.name || '').trim(),
          module_category: String(item?.module_category || '').trim(),
          pricing_weight: Number(item?.pricing_weight || 1),
          sort_order: Number(item?.sort_order || 0)
        }))
        .filter((item: BusinessTypeOption) => {
          if (!item.id || !item.name) return false;
          const lowerId = item.id.toLowerCase();
          const lowerName = item.name.toLowerCase();
          if (lowerId.includes('telecom') || lowerName.includes('telecom')) return false;
          if (lowerId === 'other_business' || lowerId === 'other' || lowerName === 'other' || lowerName.includes('other business')) return false;
          if (lowerId.includes('software') || lowerId.includes('it_') || lowerName.includes('software') || lowerName.includes('it services') || lowerName.includes('software & it')) return false;
          if (lowerId.includes('recruitment') || lowerName.includes('recruitment')) return false;
          if (lowerId.includes('professional_services') || lowerName.includes('professional services')) return false;
          if (lowerId.includes('security_services') || lowerName.includes('security services') || lowerName.includes('security guard')) return false;
          return true;
        })
        .sort((a: BusinessTypeOption, b: BusinessTypeOption) =>
          Number(a.sort_order || 0) - Number(b.sort_order || 0)
        );

      if (this.businessTypes.length === 0) {
        throw new Error('No active business types found');
      }

    } catch (error: any) {
      // Offline fallback keeps School-Only Launch Mode consistent when backend is unreachable
      this.businessTypes = [
        { id: 'school_college', name: 'School & College Management', module_category: 'EDUCATION', pricing_weight: 1.5, sort_order: 5 }
      ];
      this.businessTypesError = '';
    } finally {
      this.applyPreselectedBusinessType();
      this.businessTypesLoading = false;
      try { this.cdr.detectChanges(); } catch {}
    }
  }

  private applyPreselectedBusinessType(): void {
    const targetSlug = this.pendingSuite.toLowerCase();
    const targetName = this.pendingPlan.toLowerCase();
    if (!targetSlug && !targetName) {
      if (this.businessTypes.length === 1) {
        this.registerForm?.patchValue({ businessType: this.businessTypes[0].id });
      }
      return;
    }

    let match = this.businessTypes.find(b => b.id.toLowerCase() === targetSlug);
    if (!match && targetName) {
      match = this.businessTypes.find(b => b.name.toLowerCase() === targetName);
    }
    if (!match && this.pendingSuite) {
      match = {
        id: this.pendingSuite,
        name: this.pendingPlan || this.pendingSuite,
        module_category: 'ENTERPRISE',
        pricing_weight: 1.2,
        sort_order: 99
      };
      this.businessTypes = [...this.businessTypes, match];
    }
    if (match) {
      this.registerForm?.patchValue({ businessType: match.id });
    }
  }

  get f() {
    return this.registerForm.controls;
  }

  evaluatePassword(value: string): void {
    const checks = [
      value.length >= 8,
      /[A-Z]/.test(value),
      /[a-z]/.test(value),
      /[0-9]/.test(value),
      /[^A-Za-z0-9]/.test(value)
    ];

    this.pwCheckList = this.pwCheckList.map((c, i) => ({ ...c, valid: checks[i] }));
    this.passwordStrength = checks.filter(Boolean).length;

    const labels = ['Enter Password', 'Weak (1/5)', 'Fair (2/5)', 'Good (3/5)', 'Strong (4/5)', 'Enterprise Vault (5/5)'];
    this.passwordStrengthLabel = labels[this.passwordStrength] || 'Enter Password';
  }

  isFieldValid(name: string): boolean {
    const ctrl = this.registerForm?.get(name);
    if (!ctrl) return false;
    const val = ctrl.value;
    return ctrl.valid && val !== null && val !== undefined && String(val).trim().length > 0;
  }

  get isConfirmPasswordMatched(): boolean {
    const pw = this.registerForm?.get('password')?.value || '';
    const cpw = this.registerForm?.get('confirmPassword')?.value || '';
    return pw.length >= 8 && cpw.length > 0 && pw === cpw && !this.registerForm.hasError('passwordMismatch');
  }

  onEmailInput(): void {
    const ctrl = this.registerForm.get('email');
    if (!ctrl) return;
    const raw: string = ctrl.value || '';
    const cleaned = raw.replace(/[<>"';\s]/g, '');
    if (cleaned !== raw) {
      ctrl.setValue(cleaned, { emitEvent: false });
      this.autoCorrectedFields['email'] = 'Auto-Corrected';
    }
    const cleanLower = sanitizeInput(cleaned).toLowerCase();
    if (this.passkeyEnrolled && this.passkeyRegisteredEmail && cleanLower !== this.passkeyRegisteredEmail) {
      this.resetPasskeyEnrollmentState();
    }
    this.scheduleRegisterPrefetch(cleanLower);
  }

  onEmailBlur(): void {
    const ctrl = this.registerForm.get('email');
    if (!ctrl) return;
    const raw: string = ctrl.value || '';
    const normalized = sanitizeInput(raw).toLowerCase();
    if (normalized && normalized !== raw) {
      ctrl.setValue(normalized);
      this.autoCorrectedFields['email'] = 'Normalized';
    }
    if (this.passkeyEnrolled && this.passkeyRegisteredEmail && normalized !== this.passkeyRegisteredEmail) {
      this.resetPasskeyEnrollmentState();
    }
    void this.prefetchRegisterOptions(normalized);
  }

  onPhoneInput(): void {
    const ctrl = this.registerForm.get('phone');
    if (!ctrl) return;
    const raw: string = ctrl.value || '';
    const digitsOnly = raw.replace(/\D/g, '').slice(0, 15);
    if (digitsOnly !== raw) {
      ctrl.setValue(digitsOnly, { emitEvent: false });
      this.autoCorrectedFields['phone'] = 'Digits Cleaned';
    }
  }

  onTextBlur(fieldName: string): void {
    const ctrl = this.registerForm.get(fieldName);
    if (!ctrl) return;
    const raw: string = ctrl.value || '';
    const cleaned = sanitizeInput(raw).replace(/\s{2,}/g, ' ');
    if (cleaned && cleaned !== raw) {
      ctrl.setValue(cleaned);
      this.autoCorrectedFields[fieldName] = 'Auto-Trimmed';
    }
  }

  onPasswordBlur(): void {
    const ctrl = this.registerForm.get('password');
    if (!ctrl) return;
    const raw: string = ctrl.value || '';
    const trimmed = raw.trim();
    if (trimmed && trimmed !== raw) {
      ctrl.setValue(trimmed);
      this.autoCorrectedFields['password'] = 'Trimmed';
    }
  }

  onCountryChange(): void {
    const code = String(this.registerForm.get('country')?.value || '').trim().toUpperCase();
    const locCountry = this.loc.countries.find((c) => c.code.toUpperCase() === code);
    if (locCountry) {
      this.selectedCurrency = {
        code: locCountry.currencyCode,
        symbol: locCountry.currencySymbol,
        label: `${locCountry.name} (${locCountry.currencyCode})`
      };
    } else {
      this.selectedCurrency = this.currencyMap[code] || { code: 'USD', symbol: '$', label: 'US Dollar' };
    }
    const dial = this.regionProfile.getDialCodeForIso(code);
    if (dial && this.registerForm.get('countryCode')?.value !== dial) {
      this.registerForm.get('countryCode')?.setValue(dial, { emitEvent: false });
    }
  }

  onDialCodeChange(): void {
    const dial = String(this.registerForm.get('countryCode')?.value || '').trim();
    const matchedIso = this.regionProfile.resolveCountryIso(undefined, dial);
    const currentCountry = String(this.registerForm.get('country')?.value || '').trim();
    if (matchedIso && currentCountry !== matchedIso) {
      this.registerForm.get('country')?.setValue(matchedIso, { emitEvent: false });
      const locCountry = this.loc.countries.find((c) => c.code.toUpperCase() === matchedIso);
      if (locCountry) {
        this.selectedCurrency = {
          code: locCountry.currencyCode,
          symbol: locCountry.currencySymbol,
          label: `${locCountry.name} (${locCountry.currencyCode})`
        };
      }
    }
  }

  get selectedJurisdictionPreview(): string {
    const rawCountry = String(this.registerForm?.get('country')?.value || '').trim();
    const rawDial = String(this.registerForm?.get('countryCode')?.value || '').trim();
    const iso = rawCountry
      ? this.regionProfile.resolveCountryIso(rawCountry, rawDial)
      : this.regionProfile.resolveCountryIso(undefined, rawDial);
    if (iso === 'US' || iso === 'CA') return 'USA / North America · FERPA, COPPA, 4.0 GPA & Stripe/ACH/PayPal';
    if (['GB', 'DE', 'FR', 'IT', 'ES', 'NL', 'BE', 'AT', 'CH', 'SE', 'NO', 'DK', 'FI', 'IE', 'PL', 'PT'].includes(iso)) {
      return 'UK & Europe · GDPR, UPN, GCSE/ECTS, Faster Payments / SEPA / Stripe';
    }
    if (['SA', 'AE', 'QA', 'KW', 'BH', 'OM'].includes(iso)) {
      return 'GCC Enterprise · MOE/KHDA, ZATCA VAT, Mada / Tabby / STC Pay / IBAN';
    }
    if (iso === 'PK') return 'Pakistan Standard · NADRA B-Form, 3-Copy Challan, Raast / JazzCash / Easypaisa';
    const c = this.loc.countries.find((x) => x.code === iso);
    return `${c ? c.name : iso} Enterprise · Local Currency (${c?.currencyCode || 'USD'}), ISO Privacy & Local + Global Rails`;
  }

  toggleTermsCheckbox(): void {
    const current = this.registerForm.get('termsAccepted')?.value;
    this.registerForm.get('termsAccepted')?.setValue(!current);
  }

  openLegalModal(tab: string): void {
    this.legalActiveTab = tab;
    this.showLegalModal = true;
  }

  closeLegalModal(): void {
    this.showLegalModal = false;
  }

  async loadRegisterPuzzle(): Promise<void> {
    this.puzzleLoading = true;
    this.humanVerified = false;
    this.humanShieldError = false;
    this.puzzleHint = '';
    this.puzzleMoveCount = 0;
    this.botChallengeToken = '';
    this.botPowNonce = 0;
    this.botPuzzleAnswer = 0;
    this.botPuzzleMoves = 0;
    try { this.cdr.detectChanges(); } catch {}

    try {
      const resp = await fetch('/api/auth/challenge?mode=register_puzzle', { cache: 'no-store' });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.challengeToken || !data?.challengeSeed) {
        throw new Error('Puzzle challenge unavailable');
      }
      this.puzzleChallengeToken = data.challengeToken;
      this.puzzleChallengeSeed = data.challengeSeed;
      this.puzzleDifficulty = Number(data.difficulty) || 3;
      this.puzzleTargetPos = Number(data?.puzzle?.targetPos) || 65;
      this.puzzleSliderPos = this.puzzleTargetPos > 50 ? 12 : 88;
    } catch {
      this.puzzleChallengeToken = '';
      this.puzzleChallengeSeed = '';
      this.puzzleHint = 'Unable to load security puzzle. Click refresh to retry.';
    } finally {
      this.puzzleLoading = false;
      try { this.cdr.detectChanges(); } catch {}
    }
  }

  onPuzzleSliderInput(valStr: string): void {
    if (this.humanVerified || this.humanVerifying || this.puzzleLoading) return;
    const nextVal = Math.max(8, Math.min(92, Number(valStr) || 8));
    this.puzzleSliderPos = nextVal;
    this.puzzleMoveCount += 1;
    this.humanShieldError = false;
    if (Math.abs(nextVal - this.puzzleTargetPos) <= 5) {
      this.puzzleHint = 'Slot matched — release slider to verify!';
    } else {
      this.puzzleHint = '';
    }
    this.cdr.detectChanges();
  }

  async onPuzzleSliderRelease(): Promise<void> {
    if (this.humanVerified || this.humanVerifying || this.puzzleLoading) return;

    if (!this.puzzleChallengeToken || !this.puzzleChallengeSeed) {
      await this.loadRegisterPuzzle();
      return;
    }

    const diff = Math.abs(this.puzzleSliderPos - this.puzzleTargetPos);
    if (diff > 5) {
      this.puzzleHint = 'Align the slider handle directly inside the highlighted slot.';
      this.cdr.detectChanges();
      return;
    }

    if (this.puzzleMoveCount < 2) {
      this.puzzleSliderPos = this.puzzleTargetPos > 50 ? 12 : 88;
      this.puzzleMoveCount = 0;
      this.puzzleHint = 'Please drag the slider smoothly into the target slot.';
      this.cdr.detectChanges();
      return;
    }

    this.humanVerifying = true;
    this.humanShieldError = false;
    this.puzzleHint = '';
    this.cdr.detectChanges();

    try {
      const prefix = '0'.repeat(Math.max(1, Math.min(this.puzzleDifficulty, 5)));
      const encoder = new TextEncoder();
      let nonce = 0;

      while (nonce < 250000) {
        const buf = await crypto.subtle.digest('SHA-256', encoder.encode(`${this.puzzleChallengeSeed}:${nonce}`));
        const hex = Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
        if (hex.startsWith(prefix)) {
          this.botChallengeToken = this.puzzleChallengeToken;
          this.botPowNonce = nonce;
          this.botPuzzleAnswer = this.puzzleSliderPos;
          this.botPuzzleMoves = this.puzzleMoveCount;
          this.humanVerified = true;
          break;
        }
        nonce++;
      }
    } catch {
      this.humanShieldError = true;
      this.puzzleHint = 'Verification failed. Please click New Puzzle.';
    } finally {
      this.humanVerifying = false;
      this.cdr.detectChanges();
    }
  }

  get isPuzzleInSlot(): boolean {
    return Math.abs(this.puzzleSliderPos - this.puzzleTargetPos) <= 5;
  }

  private resetPasskeyEnrollmentState(): void {
    this.passkeyEnrolled = false;
    this.passkeyCredentialData = null;
    this.passkeyRegisteredEmail = '';
    this.registerForm?.get('enablePasskey')?.setValue(false, { emitEvent: false });
  }

  private scheduleRegisterPrefetch(emailVal: string): void {
    if (this.registerPrefetchTimer) {
      clearTimeout(this.registerPrefetchTimer);
    }
    if (!emailVal || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailVal)) return;
    this.registerPrefetchTimer = setTimeout(() => {
      void this.prefetchRegisterOptions(emailVal);
    }, 280);
  }

  private async fetchRegisterOptionsPayload(emailVal: string, fullNameVal: string): Promise<any> {
    const optResp = await fetch('/api/auth/passkey/register-options', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailVal, fullName: fullNameVal })
    });
    const optData = await optResp.json().catch(() => null);
    if (!optResp.ok || !optData?.ok || !optData?.challenge) {
      throw new Error('Could not start Passkey enrollment.');
    }
    return optData;
  }

  private async prefetchRegisterOptions(emailVal: string): Promise<void> {
    if (!isPasskeyWebAuthnSupported()) return;
    if (!emailVal || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailVal)) return;
    if (
      this.prefetchedRegisterOptions &&
      this.prefetchedRegisterOptions.email === emailVal &&
      Date.now() - this.prefetchedRegisterOptions.fetchedAt < 10 * 60 * 1000
    ) {
      return;
    }
    try {
      const fullNameVal = sanitizeInput(this.registerForm?.value?.fullName || '');
      const data = await this.fetchRegisterOptionsPayload(emailVal, fullNameVal);
      this.prefetchedRegisterOptions = {
        email: emailVal,
        data,
        fetchedAt: Date.now()
      };
    } catch {
      // Silent prefetch retry on toggle
    }
  }

  async onPasskeyToggle(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const checked = !!input?.checked;
    this.passkeyError = '';

    if (!checked) {
      this.passkeyEnrolled = false;
      this.passkeyCredentialData = null;
      this.passkeyRegisteredEmail = '';
      this.cdr.detectChanges();
      return;
    }

    if (!isPasskeyWebAuthnSupported() || !navigator.credentials?.create) {
      this.registerForm.get('enablePasskey')?.setValue(false, { emitEvent: false });
      this.passkeyError = 'Passkey is not supported in this browser.';
      this.cdr.detectChanges();
      return;
    }

    const emailVal = sanitizeInput(this.registerForm.value.email || '').toLowerCase();
    if (!emailVal || !emailVal.includes('@')) {
      this.registerForm.get('enablePasskey')?.setValue(false, { emitEvent: false });
      this.passkeyError = 'Please enter your business email address above before creating a Passkey.';
      this.notification.warning(this.passkeyError, 'Notice');
      this.cdr.detectChanges();
      return;
    }

    let optData: any = null;
    if (
      this.prefetchedRegisterOptions &&
      this.prefetchedRegisterOptions.email === emailVal &&
      Date.now() - this.prefetchedRegisterOptions.fetchedAt < 10 * 60 * 1000
    ) {
      optData = this.prefetchedRegisterOptions.data;
      this.prefetchedRegisterOptions = null;
    }

    this.passkeyEnrolling = true;
    this.cdr.detectChanges();

    try {
      const fullNameVal = sanitizeInput(this.registerForm.value.fullName || '');
      if (!optData) {
        optData = await this.fetchRegisterOptionsPayload(emailVal, fullNameVal);
      }

      const publicKeyOptions: PublicKeyCredentialCreationOptions = {
        challenge: base64UrlToArrayBuffer(optData.challenge),
        rp: buildRpEntity(optData.rp?.name || 'SoftCodeSolution'),
        user: {
          id: base64UrlToArrayBuffer(optData.user.id),
          name: optData.user.name,
          displayName: optData.user.displayName
        },
        pubKeyCredParams: Array.isArray(optData.pubKeyCredParams) && optData.pubKeyCredParams.length
          ? optData.pubKeyCredParams
          : [
              { type: 'public-key', alg: -7 },
              { type: 'public-key', alg: -257 },
              { type: 'public-key', alg: -8 }
            ],
        timeout: 60000,
        attestation: 'none'
      };

      const cred = await createBiometricPasskey(publicKeyOptions);
      if (!cred) {
        throw new Error('Passkey creation cancelled.');
      }

      const response = cred.response as AuthenticatorAttestationResponse & { getPublicKey?: () => ArrayBuffer | null };
      const spkiBuf = typeof response.getPublicKey === 'function' ? response.getPublicKey() : null;
      const attestationObject = response.attestationObject ? bufferToBase64Url(response.attestationObject) : '';
      const credentialId = bufferToBase64Url(cred.rawId) || cred.id;

      this.passkeyCredentialData = {
        credentialId,
        challengeToken: optData.challengeToken,
        clientDataJSON: bufferToBase64Url(response.clientDataJSON),
        attestationObject,
        publicKeySpki: spkiBuf ? bufferToBase64Url(spkiBuf) : '',
        deviceLabel: detectPasskeyDeviceLabel()
      };
      this.passkeyRegisteredEmail = emailVal;
      this.passkeyEnrolled = true;
      this.notification.success('Passkey ready! Complete registration to link it to your account.', 'Passkey Ready');
    } catch (err: any) {
      this.registerForm.get('enablePasskey')?.setValue(false, { emitEvent: false });
      this.passkeyEnrolled = false;
      this.passkeyCredentialData = null;
      this.passkeyRegisteredEmail = '';
      const errName = String(err?.name || '');
      if (errName === 'NotAllowedError' || errName === 'SecurityError' || errName === 'AbortError') {
        this.passkeyError = 'Biometric Passkey setup was cancelled or timed out. Make sure device lock / fingerprint is enabled.';
      } else {
        this.passkeyError = err?.message || 'Unable to set up Passkey on this device.';
      }
      void this.prefetchRegisterOptions(emailVal);
    } finally {
      this.passkeyEnrolling = false;
      this.cdr.detectChanges();
    }
  }

  // ✅ SECURE SUBMIT (V16.0 Enhanced: Wails Desktop + IDX/Web API)
  async onSubmit(): Promise<void> {
    this.humanShieldError = false;
    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      this.notification.error('Please fix validation errors before submitting.');
      return;
    }

    if (!this.humanVerified || !this.botChallengeToken) {
      this.humanShieldError = true;
      this.notification.error('Please complete the Anti-Bot Slider Puzzle verification before registering.');
      this.cdr.detectChanges();
      return;
    }

    this.isLoading = true;
    this.cdr.detectChanges();

    try {
      const idempotencyKey = generateIdempotencyKey();

      const formValue = this.registerForm.value;
      const timestamp = Date.now();

      // 1. Sanitize inputs + keep both camelCase and snake_case keys.
      // Snake_case is for /api/register. CamelCase stays for Wails/Desktop compatibility.
      const sanitizedPayload = {
        idempotency_key: idempotencyKey,
        idempotencyKey,

        email: sanitizeInput(formValue.email),
        password: formValue.password,

        full_name: sanitizeInput(formValue.fullName),
        fullName: sanitizeInput(formValue.fullName),

        company_name: sanitizeInput(formValue.companyName),
        companyName: sanitizeInput(formValue.companyName),

        country_code: sanitizeInput(formValue.countryCode),
        countryCode: sanitizeInput(formValue.countryCode),

        phone: sanitizeInput(formValue.phone),

        business_reg_no: sanitizeInput(formValue.businessRegNo),
        businessRegNo: sanitizeInput(formValue.businessRegNo),

        business_type: sanitizeInput(formValue.businessType),
        businessType: sanitizeInput(formValue.businessType),

        business_size: sanitizeInput(formValue.businessSize),
        businessSize: sanitizeInput(formValue.businessSize),

        country: sanitizeInput(formValue.country),
        city: sanitizeInput(formValue.city),
        state: sanitizeInput(formValue.state),

        postal_code: sanitizeInput(formValue.postalCode),
        postalCode: sanitizeInput(formValue.postalCode),

        address: sanitizeInput(formValue.address),

        custom_domain: sanitizeInput(formValue.customDomain),
        customDomain: sanitizeInput(formValue.customDomain),

        hear_about_us: sanitizeInput(formValue.hearAboutUs),
        hearAboutUs: sanitizeInput(formValue.hearAboutUs),

        enable_passkey: !!formValue.enablePasskey || !!this.passkeyCredentialData,
        enablePasskey: !!formValue.enablePasskey || !!this.passkeyCredentialData,
        passkeyCredential: this.passkeyCredentialData,

        terms_accepted: !!formValue.termsAccepted,
        termsAccepted: !!formValue.termsAccepted,

        tenant_id: this.tenantId,
        tenantId: this.tenantId,

        botDefense: {
          honeypot: formValue.hpWebsite || '',
          challengeToken: this.botChallengeToken,
          powNonce: this.botPowNonce,
          puzzleAnswer: this.botPuzzleAnswer,
          puzzleMoves: this.botPuzzleMoves,
          formTimingMs: Date.now() - this.formLoadedAt
        },

        timestamp
      };

      // 2. Sign request for integrity.
      const signature = await signRequest(sanitizedPayload);

      // 3. Desktop/Wails bridge only if the actual method exists.
      // Your Go bridge method is ProcessRegistration, not RegisterUser.
      const wailsApp = (window as any).go?.main?.App;

      if (wailsApp?.ProcessRegistration) {
        const result = await wailsApp.ProcessRegistration(sanitizedPayload, signature);

        if (result?.ok === false) {
          this.handleError(result.message || result.code || 'Registration failed');
          return;
        }

        this.handleSuccess(result);
        return;
      }

      // 4. IDX / Browser / Firebase Studio HTTP API.
      const response = await fetch('/api/register', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(sanitizedPayload),
      });

      const result = await response.json().catch(() => null);

      // Single-use nonce consumed: reset puzzle so replay is impossible
      this.humanVerified = false;
      this.botChallengeToken = '';
      this.botPowNonce = 0;

      if (response.ok && result?.ok) {
        this.handleSuccess(result);
        return;
      }

      if (String(result?.code || '').startsWith('PASSKEY_')) {
        this.resetPasskeyEnrollmentState();
        const emailVal = sanitizeInput(this.registerForm.value.email || '').toLowerCase();
        void this.prefetchRegisterOptions(emailVal);
      }

      void this.loadRegisterPuzzle();
      this.handleError(result?.code || result?.message || 'REGISTRATION_ERROR');
    } catch (error) {
      this.humanVerified = false;
      this.botChallengeToken = '';
      this.botPowNonce = 0;
      void this.loadRegisterPuzzle();
      console.error('Registration error:', error);
      this.handleError('NETWORK_ERROR');
    } finally {
      this.isLoading = false;

      // Clear password from memory
      this.registerForm.get('password')?.setValue('');
      this.registerForm.get('confirmPassword')?.setValue('');

      this.cdr.detectChanges();
    }
  }

  private handleSuccess(result?: any): void {
    const submittedCountry = String(this.registerForm?.value?.country || result?.data?.user?.country || '').trim();
    const submittedDialCode = String(this.registerForm?.value?.countryCode || result?.data?.user?.country_code || '').trim();

    this.showSuccessAlert = true;
    localStorage.removeItem('scs_auth_mock');
    invalidateSessionCache();
    if (result?.token) {
      localStorage.setItem('scs_auth_session', result.token);
    } else {
      localStorage.removeItem('scs_auth_session');
    }
    if (result?.data?.user?.tenant_id) {
      localStorage.setItem('scs_tenant_id', result.data.user.tenant_id);
    }
    if (result?.data?.user) {
      const userObj = {
        ...result.data.user,
        country: result.data.user.country || submittedCountry,
        country_code: result.data.user.country_code || submittedDialCode,
        role: result.data.user.role || 'client_admin'
      };
      localStorage.setItem('user_data', JSON.stringify(userObj));
      this.regionProfile.setBusinessCountry(userObj.country, userObj.country_code, {
        tenantId: userObj.tenant_id,
        syncDisplayCurrency: true
      });
    } else if (submittedCountry || submittedDialCode) {
      this.regionProfile.setBusinessCountry(submittedCountry, submittedDialCode, {
        syncDisplayCurrency: true
      });
    }
    this.notification.success(result?.message || 'Account created. Proceeding to your selected plan.');
    this.registerForm.reset({ countryCode: '+92', termsAccepted: false, enablePasskey: false, hpWebsite: '' });
    this.autoCorrectedFields = {};
    this.passkeyEnrolled = false;
    this.passkeyCredentialData = null;
    this.passkeyRegisteredEmail = '';
    this.passkeyError = '';
    this.humanVerified = false;
    this.botChallengeToken = '';
    this.botPowNonce = 0;
    this.evaluatePassword('');
    void this.loadRegisterPuzzle();
    this.cdr.detectChanges();

    const suiteParam = this.pendingSuite || this.pendingPlan;
    if (this.pendingRedirect === 'checkout' && suiteParam) {
      const checkoutQuery: Record<string, string> = {
        checkoutSuite: suiteParam,
        billingCycle: this.pendingBillingCycle || 'monthly'
      };
      if (this.pendingPlanId) checkoutQuery['planId'] = this.pendingPlanId;
      setTimeout(() => {
        void this.router.navigate(['/'], {
          queryParams: checkoutQuery,
          fragment: 'store'
        });
      }, 600);
    }
  }

  private handleError(error: string): void {
    const errorMap: Record<string, string> = {
      'EMAIL_EXISTS': 'Email already registered. Please login.',
      'duplicate_email': 'Email already registered. Please login.',
      'duplicate_record': 'Email already registered. Please login.',
      'duplicate_request': 'This registration request was already processed.',
      'INVALID_EMAIL': 'Please enter a valid business email address.',
      'WEAK_PASSWORD': 'Password must contain 8+ chars, uppercase (A-Z), lowercase (a-z), number (0-9), and symbol.',
      'INVALID_INPUT': 'Please check your input and try again.',
      'validation_failed': 'Please check your input and try again.',
      'BOT_DETECTED': 'Bot activity blocked by SoftCode Security Shield.',
      'BOT_CHALLENGE_REQUIRED': 'Please solve the Anti-Bot Slider Puzzle first.',
      'BOT_PUZZLE_FAILED': 'Puzzle alignment failed. Please drag the slider smoothly into the target slot.',
      'BOT_REPLAY_DETECTED': 'Security challenge expired or replayed. Please solve the new puzzle.',
      'BOT_TOKEN_EXPIRED': 'Security verification expired. Please solve the new puzzle.',
      'BOT_TOO_FAST': 'Submission too fast. Please solve the puzzle and retry.',
      'PASSKEY_CHALLENGE_INVALID': 'Passkey verification expired. Please toggle Create Passkey again.',
      'PASSKEY_KEY_INVALID': 'Passkey could not be verified. Please toggle Create Passkey again.',
      'PASSKEY_CREDENTIAL_IN_USE': 'This Passkey credential is already linked to another account.',
      'RATE_LIMIT': 'Too many attempts detected. Please wait 60 seconds.',
      'NETWORK_ERROR': 'Connection issue. Check internet and retry.'
    };

    this.notification.error(errorMap[error] || error || 'Registration failed. Try again.');
    console.error('[Register]', { error, timestamp: Date.now() });
  }

  goToLogin(): void {
    if (this.pendingRedirect === 'checkout') {
      const loginQuery: Record<string, string> = {
        redirect: 'checkout',
        suite: this.pendingSuite,
        plan: this.pendingPlan,
        billingCycle: this.pendingBillingCycle || 'monthly'
      };
      if (this.pendingPlanId) loginQuery['planId'] = this.pendingPlanId;
      void this.router.navigate(['/login'], { queryParams: loginQuery });
      return;
    }
    void this.router.navigate(['/login']);
  }
}