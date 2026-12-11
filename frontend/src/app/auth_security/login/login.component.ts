import { Component, OnInit, ChangeDetectorRef, inject } from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';
import { NotificationService } from '../../services/notification.service';
import { BackendService } from '../../services/backend.service';
import { RegionProfileService } from '../../services/region-profile.service';
import { clearClientAuthState, invalidateSessionCache } from '../session-client';
import { PwaInstallComponent } from '../../shared/pwa-install/pwa-install.component';
import { LegalComponent } from '../../softcodesolution_platform/landing-page/legal/legal.component';
import { CurrencyLanguageSelectorComponent } from '../../components/currency-language-selector/currency-language-selector.component';
import {
  base64UrlToArrayBuffer,
  bufferToBase64Url,
  buildRpEntity,
  getBiometricPasskeyAssertion,
  isPasskeyWebAuthnSupported
} from '../passkey-webauthn.util';

function sanitizeInput(value: string): string {
  if (!value) return '';
  return value
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/on\w+="[^"]*"/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/vbscript:/gi, '')
    .trim();
}

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule, PwaInstallComponent, LegalComponent, CurrencyLanguageSelectorComponent],
  templateUrl: './login.component.html'
})
export class LoginComponent implements OnInit {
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

  private fb = inject(FormBuilder);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);
  private notification = inject(NotificationService);
  private backendService = inject(BackendService);
  private regionProfile = inject(RegionProfileService);

  loginForm!: FormGroup;
  isLoading = false;
  isPasskeyLoading = false;
  showSuccessPopup = false;
  showLoginError = false;
  loginErrorMessage = 'Invalid credentials. Please verify your details.';
  private prefetchedLoginOptions: {
    email: string;
    data: any;
    fetchedAt: number;
  } | null = null;
  private loginPrefetchTimer: any = null;
  remainingAttempts: number | null = null;
  isAccountLocked = false;
  
  rememberMe = true;
  showPassword = false;
  emailAutoCorrected = false;
  emailAutoCorrectNote = '';
  passwordAutoCorrected = false;

  // Anti-Bot & Anti-Hacker Shield State
  private formLoadedAt = Date.now();
  humanVerified = false;
  humanVerifying = false;
  humanShieldError = false;
  humanShieldErrorMsg = '';
  adaptiveShieldMode: 'normal' | 'surge' | 'extreme' = 'normal';
  private botChallengeToken = '';
  private botPowNonce = 0;
  private readonly CHALLENGE_FRESH_MS = 4 * 60 * 1000;
  private prefetchedChallenge: {
    token: string;
    nonce: number;
    difficulty: number;
    adaptiveMode: 'normal' | 'surge' | 'extreme';
    solvedAt: number;
  } | null = null;
  private botPrefetchPromise: Promise<void> | null = null;

  // Multi-Portal Gateway Selection
  portalType: 'owner' | 'principal' | 'teacher' | 'student' | 'parent' | 'staff' | 'accountant' = 'owner';

  showForgotPopup = false;
  showForgotSuccess = false;
  forgotEmail = '';
  forgotEmailError = false;
  forgotLoading = false;

  showLegalModal = false;
  legalActiveTab = 'privacy';

  openLegalModal(tab: string = 'privacy') {
    this.legalActiveTab = tab;
    this.showLegalModal = true;
  }

  closeLegalModal() {
    this.showLegalModal = false;
  }

  private redirectPath = '/dashboard';
  private isCheckoutRedirect = false;
  private checkoutSuiteParam = '';
  private checkoutPlanParam = '';
  private checkoutPlanIdParam = '';
  private checkoutBillingCycleParam: 'monthly' | 'yearly' = 'monthly';

  ngOnInit(): void {
    this.formLoadedAt = Date.now();
    const savedEmail = localStorage.getItem('scs_remembered_email');
    this.loginForm = this.fb.group({
      email: [savedEmail || '', [Validators.required]],
      password: ['', [Validators.required]],
      hpWebsite: ['']
    });

    // Smart Gateway: Check if redirected from a specific portal link or Store checkout
    this.route.queryParams.subscribe(params => {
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

      this.isCheckoutRedirect = params['redirect'] === 'checkout' || Boolean(storedPending);
      this.checkoutSuiteParam = String(params['suite'] || storedPending?.businessType || '').trim();
      this.checkoutPlanParam = String(params['plan'] || storedPending?.title || '').trim();
      const rawPlanId = String(params['planId'] || storedPending?.planId || '').trim().toLowerCase();
      this.checkoutPlanIdParam = ['starter', 'pro', 'enterprise'].includes(rawPlanId) ? rawPlanId : '';
      const rawCycle = String(params['billingCycle'] || storedPending?.billingCycle || '').trim().toLowerCase();
      this.checkoutBillingCycleParam = rawCycle === 'yearly' ? 'yearly' : 'monthly';

      const p = (params['portal'] || params['role'] || '').toLowerCase();
      if (p.includes('student')) {
        this.selectPortal('student');
      } else if (p.includes('parent') || p.includes('family')) {
        this.selectPortal('parent');
      } else if (p.includes('principal') || p.includes('headmaster') || p.includes('viceprincipal')) {
        this.selectPortal('principal');
      } else if (p.includes('teacher') || p.includes('faculty')) {
        this.selectPortal('teacher');
      } else if (p.includes('accountant') || p.includes('feeclerk') || p.includes('bursar') || p.includes('cashier')) {
        this.selectPortal('accountant');
      } else if (p.includes('staff') || p.includes('worker')) {
        this.selectPortal('staff');
      } else if (p.includes('owner') || p.includes('admin')) {
        this.selectPortal('owner');
      }
    });

    void this.prefetchLoginOptions();
    void this.prefetchBotChallenge();
  }

  selectPortal(type: 'owner' | 'principal' | 'teacher' | 'student' | 'parent' | 'staff' | 'accountant'): void {
    this.portalType = type;
    this.showLoginError = false;
    this.cdr.detectChanges();
  }

  quickFillDemo(type: 'owner' | 'principal' | 'teacher' | 'student' | 'parent' | 'accountant'): void {
    this.portalType = type;
    if (type === 'student') {
      this.loginForm.patchValue({
        email: 'SCH-2026-01',
        password: 'Daniyal#2026!'
      });
    } else if (type === 'parent') {
      this.loginForm.patchValue({
        email: '+92 300 1234567',
        password: 'Parent#2026!'
      });
    } else if (type === 'principal') {
      this.loginForm.patchValue({
        email: 'principal@campus.edu',
        password: 'Principal#2026!'
      });
    } else if (type === 'teacher') {
      this.loginForm.patchValue({
        email: 'farhan@school.edu',
        password: 'Teacher#2026!'
      });
    } else if (type === 'accountant') {
      this.loginForm.patchValue({
        email: 'accountant@campus.edu',
        password: 'Accountant#2026!'
      });
    } else {
      this.loginForm.patchValue({
        email: 'owner@school.edu',
        password: 'AdminPassword2026!'
      });
    }
    this.cdr.detectChanges();
  }

  toggleRememberMe(): void {
    this.rememberMe = !this.rememberMe;
  }

  onEmailInput(): void {
    const ctrl = this.loginForm.get('email');
    if (!ctrl) return;
    const raw: string = ctrl.value || '';
    const noDanger = raw.replace(/[<>"';]/g, '');
    if (noDanger !== raw) {
      ctrl.setValue(noDanger, { emitEvent: false });
      this.emailAutoCorrected = true;
      this.emailAutoCorrectNote = 'Unsafe characters removed';
    }
    this.scheduleLoginPrefetch();
  }

  onEmailBlur(): void {
    const ctrl = this.loginForm.get('email');
    if (!ctrl) return;
    const raw: string = ctrl.value || '';
    const trimmed = sanitizeInput(raw);
    const normalized = trimmed.includes('@') ? trimmed.toLowerCase() : trimmed;
    if (normalized && normalized !== raw) {
      ctrl.setValue(normalized);
      this.emailAutoCorrected = true;
      this.emailAutoCorrectNote = raw !== trimmed ? 'Spaces auto-trimmed' : 'Email normalized';
    }
    void this.prefetchLoginOptions();
  }

  onPasswordInput(): void {
    this.passwordAutoCorrected = false;
  }

  onPasswordBlur(): void {
    const ctrl = this.loginForm.get('password');
    if (!ctrl) return;
    const raw: string = ctrl.value || '';
    const trimmed = raw.trim();
    if (trimmed && trimmed !== raw) {
      ctrl.setValue(trimmed);
      this.passwordAutoCorrected = true;
    }
  }

  onForgotPassword(): void {
    this.forgotEmail = this.loginForm.value.email || '';
    this.forgotEmailError = false;
    this.showForgotPopup = true;
    this.cdr.detectChanges();
  }

  closeForgotPopup(): void {
    this.showForgotPopup = false;
    this.forgotEmailError = false;
  }

  async submitForgotPassword(): Promise<void> {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const cleanEmail = sanitizeInput(this.forgotEmail);

    if (!cleanEmail || !emailRegex.test(cleanEmail)) {
      this.forgotEmailError = true;
      return;
    }

    this.forgotLoading = true;
    this.cdr.detectChanges();

    setTimeout(() => {
      this.forgotLoading = false;
      this.showForgotPopup = false;
      this.showForgotSuccess = true;
      this.cdr.detectChanges();
    }, 1200);
  }

  finishForgot(): void {
    this.showForgotSuccess = false;
    this.forgotEmail = '';
  }

  private sha256HexSync(input: string): string {
    const bytes = new TextEncoder().encode(input);
    const bitLen = bytes.length * 8;
    const withOneLen = bytes.length + 1;
    const padLen = (64 - ((withOneLen + 8) % 64)) % 64;
    const totalLen = withOneLen + padLen + 8;
    const buf = new Uint8Array(totalLen);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(totalLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(totalLen - 4, bitLen >>> 0, false);

    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Int32Array(64);

    for (let offset = 0; offset < totalLen; offset += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getInt32(offset + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + K[i] + w[i]) | 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
  }

  private async fetchChallengeWithRetry(timeoutMs = 6000): Promise<any> {
    let lastError: any = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const resp = await fetch('/api/auth/challenge', {
          cache: 'no-store',
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        const data = await resp.json().catch(() => null);
        if (resp.status === 429) {
          throw new Error('Too many checks. Wait a moment and tap to retry.');
        }
        if ((resp.status === 502 || resp.status === 503 || resp.status === 504) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        if (!resp.ok || !data?.challengeToken || !data?.challengeSeed) {
          throw new Error(data?.message || 'Challenge server busy. Tap to retry.');
        }
        return data;
      } catch (err: any) {
        clearTimeout(timeoutId);
        lastError = err;
        const isTransient = err?.name === 'AbortError' || err?.name === 'TypeError';
        if (attempt === 0 && isTransient) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        throw err;
      }
    }
    throw lastError || new Error('Verification failed. Tap to retry.');
  }

  private async solveChallengeData(data: any, maxWallMs = 5000): Promise<{
    token: string;
    nonce: number;
    difficulty: number;
    adaptiveMode: 'normal' | 'surge' | 'extreme';
    solvedAt: number;
  }> {
    const difficulty = Math.max(1, Math.min(Number(data.difficulty) || 2, 5));
    const adaptiveMode: 'normal' | 'surge' | 'extreme' =
      data.adaptiveMode === 'extreme' ? 'extreme' : (data.adaptiveMode === 'surge' ? 'surge' : 'normal');
    const prefix = '0'.repeat(difficulty);
    const seed = String(data.challengeSeed);
    const maxNonces = difficulty >= 4 ? 600000 : 250000;
    const chunkSize = 512;
    const startedAt = Date.now();

    for (let start = 0; start < maxNonces; start += chunkSize) {
      const end = Math.min(maxNonces, start + chunkSize);
      for (let nonce = start; nonce < end; nonce++) {
        const hex = this.sha256HexSync(`${seed}:${nonce}`);
        if (hex.startsWith(prefix)) {
          return {
            token: String(data.challengeToken),
            nonce,
            difficulty,
            adaptiveMode,
            solvedAt: Date.now()
          };
        }
      }
      if (Date.now() - startedAt > maxWallMs) {
        throw new Error('Verification timed out. Tap to retry.');
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    throw new Error('Verification timed out. Tap to retry.');
  }

  private isPrefetchedFresh(): boolean {
    return !!(
      this.prefetchedChallenge &&
      Date.now() - this.prefetchedChallenge.solvedAt < this.CHALLENGE_FRESH_MS
    );
  }

  private prefetchBotChallenge(): Promise<void> {
    if (typeof window === 'undefined' || this.isPrefetchedFresh()) {
      return Promise.resolve();
    }
    if (this.botPrefetchPromise) {
      return this.botPrefetchPromise;
    }
    this.botPrefetchPromise = (async () => {
      try {
        const data = await this.fetchChallengeWithRetry(5000);
        const solved = await this.solveChallengeData(data, 4500);
        this.prefetchedChallenge = solved;
        this.adaptiveShieldMode = solved.adaptiveMode;
      } catch {
        // Silent background prefetch failure; interactive verifyHumanShield will fetch on demand
      } finally {
        this.botPrefetchPromise = null;
      }
    })();
    return this.botPrefetchPromise;
  }

  async verifyHumanShield(): Promise<void> {
    if (this.humanVerifying || this.humanVerified) return;

    // Instant 0ms path when background pre-solved challenge is fresh
    if (this.isPrefetchedFresh() && this.prefetchedChallenge) {
      const ready = this.prefetchedChallenge;
      this.prefetchedChallenge = null;
      this.botChallengeToken = ready.token;
      this.botPowNonce = ready.nonce;
      this.adaptiveShieldMode = ready.adaptiveMode;
      this.humanShieldError = false;
      this.humanShieldErrorMsg = '';
      this.humanVerified = true;
      this.cdr.detectChanges();
      return;
    }

    this.humanVerifying = true;
    this.humanShieldError = false;
    this.humanShieldErrorMsg = '';
    this.cdr.detectChanges();

    try {
      // Reuse in-flight background prefetch instead of starting a duplicate request
      if (this.botPrefetchPromise) {
        await this.botPrefetchPromise;
        if (this.isPrefetchedFresh() && this.prefetchedChallenge) {
          const ready = this.prefetchedChallenge;
          this.prefetchedChallenge = null;
          this.botChallengeToken = ready.token;
          this.botPowNonce = ready.nonce;
          this.adaptiveShieldMode = ready.adaptiveMode;
          this.humanVerified = true;
          return;
        }
      }

      const data = await this.fetchChallengeWithRetry(6000);
      const solved = await this.solveChallengeData(data, 5000);
      this.botChallengeToken = solved.token;
      this.botPowNonce = solved.nonce;
      this.adaptiveShieldMode = solved.adaptiveMode;
      this.humanVerified = true;
    } catch (err: any) {
      this.humanShieldError = true;
      this.humanShieldErrorMsg =
        err?.name === 'AbortError'
          ? 'Server response timed out. Tap to retry.'
          : (err?.message || 'Verification failed. Tap to retry.');
    } finally {
      this.humanVerifying = false;
      this.cdr.detectChanges();
    }
  }

  async onSubmit(): Promise<void> {
    this.showLoginError = false;
    this.isAccountLocked = false;
    this.remainingAttempts = null;
    this.humanShieldError = false;

    this.onEmailBlur();

    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    // If user clicked Sign In before tapping the anti-bot toggle, auto-complete verification once (instant if prefetched)
    if (!this.humanVerified || !this.botChallengeToken) {
      await this.verifyHumanShield();
    }

    if (!this.humanVerified || !this.botChallengeToken) {
      this.humanShieldError = true;
      this.showLoginError = true;
      this.loginErrorMessage = this.humanShieldErrorMsg || 'Please complete the Anti-Bot Human Verification check below before signing in.';
      this.notification.warning?.(this.loginErrorMessage, 'Notice');
      this.cdr.detectChanges();
      return;
    }

    const rawInput = (this.loginForm.value.email || '').trim();
    if (rawInput.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawInput)) {
      this.showLoginError = true;
      this.loginErrorMessage = 'Please enter a valid email format (e.g. name@company.com).';
      this.notification.warning?.(this.loginErrorMessage, 'Notice');
      this.cdr.detectChanges();
      return;
    }

    this.isLoading = true;
    this.cdr.detectChanges();

    const sanitizedEmail = sanitizeInput(rawInput).toLowerCase().trim();
    const password = this.loginForm.value.password || '';
    const botDefense = {
      honeypot: this.loginForm.value.hpWebsite || '',
      challengeToken: this.botChallengeToken,
      powNonce: this.botPowNonce,
      formTimingMs: Date.now() - this.formLoadedAt
    };

    // Smart Role Determination (Portal users registry lookup first — tenant-scoped + global fallback)
    let targetPortal: 'owner' | 'principal' | 'teacher' | 'student' | 'parent' | 'staff' | 'accountant' = this.portalType;
    let matchedPortalUser: any = null;
    const savedTenantId = (localStorage.getItem('scs_tenant_id') || '').trim();
    const portalUsersStorageKey = savedTenantId
      ? `scs_school_portal_users_v1_${savedTenantId}`
      : 'scs_school_portal_users_v1';

    try {
      let storedUsersRaw = localStorage.getItem(portalUsersStorageKey) || localStorage.getItem('scs_school_portal_users_v1');
      if (!storedUsersRaw) {
        const initialUsers = [
          { id: 'USR-601', staffIdOrRoll: 'PRI-101', name: 'Prof. Dr. Tahir Malik', role: 'principal', email: 'principal@campus.edu', linkedEntity: 'Academic Directorate & Examination Council', branchId: 'BR-LHR-01', branchName: 'Lahore Main Campus', wingId: 'WNG-LHR-SNR', wingName: 'Senior & O-Level Wing', status: 'Active', pin: '9900', lastLogin: 'Never' },
          { id: 'USR-602', staffIdOrRoll: 'PRI-102', name: 'Prof. Ayesha Siddiqua', role: 'principal', email: 'viceprincipal@campus.edu.pk', linkedEntity: 'Islamabad F-10 Campus Directorate', branchId: 'BR-ISB-02', branchName: 'Islamabad F-10 Campus', wingId: 'WNG-ISB-SNR', wingName: 'F-10 Senior Science Wing', status: 'Active', pin: '9902', lastLogin: 'Never' },
          { id: 'USR-501', staffIdOrRoll: 'ACC-001', name: 'Muhammad Rizwan (Accountant)', role: 'accountant', email: 'accountant@campus.edu', linkedEntity: 'Fee Counter & Daily Closing Desk', branchId: 'BR-LHR-01', branchName: 'Lahore Main Campus', wingId: 'WNG-LHR-SNR', wingName: 'Senior & O-Level Wing', status: 'Active', pin: '4455', lastLogin: 'Never' },
          { id: 'USR-502', staffIdOrRoll: 'STF-104', name: 'Kamran Qureshi', role: 'accountant', email: 'accounts@campus.edu.pk', linkedEntity: 'Islamabad Fee Counter & Ledger Desk', branchId: 'BR-ISB-02', branchName: 'Islamabad F-10 Campus', wingId: 'WNG-ISB-SNR', wingName: 'F-10 Senior Science Wing', status: 'Active', pin: '4460', lastLogin: 'Never' },
          { id: 'TCH-001', staffIdOrRoll: 'EMP-2021-01', name: 'Prof. Tariq Mehmood', role: 'teacher', email: 'tariq.math@school.edu', linkedEntity: 'Grade 10-A (Mathematics)', branchId: 'BR-LHR-01', branchName: 'Lahore Main Campus', wingId: 'WNG-LHR-SNR', wingName: 'Senior & O-Level Wing', status: 'Active', pin: '1001', lastLogin: 'Never' },
          { id: 'TCH-002', staffIdOrRoll: 'EMP-2020-02', name: 'Dr. Sarah Jenkins', role: 'teacher', email: 'sarah.eng@school.edu', linkedEntity: 'Grade 10-B (English)', branchId: 'BR-ISB-02', branchName: 'Islamabad F-10 Campus', wingId: 'WNG-ISB-GRL', wingName: 'F-10 Girls Wing', status: 'Active', pin: '1002', lastLogin: 'Never' },
          { id: 'ST-1001', staffIdOrRoll: '1001', name: 'Zayan Ahmed Khan', role: 'student', email: 'zayan.1001@student.edu', linkedEntity: 'Grade 10-A (Roll #1001)', branchId: 'BR-LHR-01', branchName: 'Lahore Main Campus', wingId: 'WNG-LHR-SNR', wingName: 'Senior & O-Level Wing', status: 'Active', pin: '8821', lastLogin: 'Never' },
          { id: 'ST-1002', staffIdOrRoll: '1102', name: 'Amna Salman', role: 'student', email: 'amna.1102@student.edu', linkedEntity: 'Grade 9-C (Roll #1102)', branchId: 'BR-ISB-02', branchName: 'Islamabad F-10 Campus', wingId: 'WNG-ISB-GRL', wingName: 'F-10 Girls Wing', status: 'Active', pin: '8824', lastLogin: 'Never' },
          { id: 'PAR-001', staffIdOrRoll: 'GRD-701', name: 'Tariq Ahmed Khan (Guardian)', role: 'parent', email: 'tariq.parent@guardian.com', linkedEntity: 'ST-1001', branchId: 'BR-LHR-01', branchName: 'Lahore Main Campus', wingId: 'WNG-LHR-SNR', wingName: 'Senior & O-Level Wing', status: 'Active', pin: '4041', lastLogin: 'Never' },
          { id: 'PAR-002', staffIdOrRoll: 'GRD-702', name: 'Dr. Salman Farooq (Guardian)', role: 'parent', email: 'salman.parent@guardian.com', linkedEntity: 'ST-1002', branchId: 'BR-ISB-02', branchName: 'Islamabad F-10 Campus', wingId: 'WNG-ISB-GRL', wingName: 'F-10 Girls Wing', status: 'Active', pin: '4042', lastLogin: 'Never' }
        ];
        localStorage.setItem('scs_school_portal_users_v1', JSON.stringify(initialUsers));
        if (savedTenantId) {
          localStorage.setItem(portalUsersStorageKey, JSON.stringify(initialUsers));
        }
        storedUsersRaw = JSON.stringify(initialUsers);
      }
      if (storedUsersRaw) {
        const storedUsers = JSON.parse(storedUsersRaw);
        if (Array.isArray(storedUsers)) {
          const inputLower = sanitizedEmail;
          matchedPortalUser = storedUsers.find((u: any) => {
            const uEmail = (u.email || '').toLowerCase().trim();
            const uId = (u.id || '').toLowerCase().trim();
            const uCode = (u.staffIdOrRoll || '').toLowerCase().trim();
            const uName = (u.name || '').toLowerCase().trim();
            const uPin = (u.pin || '').trim();
            return (
              (uEmail && uEmail === inputLower) ||
              (uId && uId === inputLower) ||
              (uCode && uCode === inputLower) ||
              (uName && uName === inputLower) ||
              (uPin && uPin === inputLower) ||
              (uId && inputLower.includes(uId)) ||
              (uEmail && inputLower.includes(uEmail)) ||
              (uPin && uPin === password && inputLower.includes(u.role))
            );
          });
        }
      }
    } catch {}

    if (matchedPortalUser) {
      if (matchedPortalUser.status === 'Suspended') {
        this.showLoginError = true;
        this.isLoading = false;
        this.notification.error?.('Portal Access Suspended: Please contact school administration.', 'Notice');
        this.cdr.detectChanges();
        return;
      }
      targetPortal = matchedPortalUser.role;
      try {
        const updateRegistryKey = (storageKey: string) => {
          const raw = localStorage.getItem(storageKey);
          if (!raw) return;
          const list = JSON.parse(raw);
          if (!Array.isArray(list)) return;
          const idx = list.findIndex((u: any) => u.id === matchedPortalUser.id);
          if (idx !== -1) {
            list[idx].lastLogin = 'Today at ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            localStorage.setItem(storageKey, JSON.stringify(list));
          }
        };
        updateRegistryKey('scs_school_portal_users_v1');
        if (savedTenantId) updateRegistryKey(portalUsersStorageKey);
      } catch {}
      localStorage.setItem('activeSchoolPortalUser', JSON.stringify({
        ...matchedPortalUser,
        tenantId: matchedPortalUser.tenantId || savedTenantId || undefined
      }));
    } else {
      if (sanitizedEmail.includes('principal') || sanitizedEmail.includes('viceprincipal') || sanitizedEmail.includes('headmaster')) {
        targetPortal = 'principal';
      } else if (sanitizedEmail.includes('owner') || sanitizedEmail.includes('admin@school')) {
        targetPortal = 'owner';
      } else if (sanitizedEmail.includes('accountant') || sanitizedEmail.includes('accounts@') || sanitizedEmail.includes('feeclerk') || sanitizedEmail.includes('bursar') || sanitizedEmail.includes('cashier')) {
        targetPortal = 'accountant';
      } else if (sanitizedEmail.startsWith('sch-') || sanitizedEmail.endsWith('.sch') || sanitizedEmail.includes('std-') || sanitizedEmail.includes('student') || sanitizedEmail.includes('zayan') || sanitizedEmail.includes('amna') || /^\d{4,6}$/.test(sanitizedEmail)) {
        targetPortal = 'student';
      } else if (sanitizedEmail.startsWith('+92') || sanitizedEmail.startsWith('03') || /^\d{10,12}$/.test(sanitizedEmail.replace(/\D/g, '')) || sanitizedEmail.includes('parent') || sanitizedEmail.includes('guardian')) {
        targetPortal = 'parent';
      } else if (sanitizedEmail.includes('farhan') || sanitizedEmail.includes('teacher') || sanitizedEmail.includes('saima') || sanitizedEmail.includes('faculty') || sanitizedEmail.includes('prof') || sanitizedEmail.includes('tariq.math') || sanitizedEmail.includes('sarah.eng')) {
        targetPortal = 'teacher';
      }
    }

    const applySchoolPortalRouting = (portalRole: string, personaObj: any, fallbackInput: string) => {
      if (portalRole === 'student') {
        localStorage.setItem('activeSchoolPortal', 'student-portal');
        localStorage.setItem('activeSchoolRole', 'student');
        localStorage.setItem('activeSchoolTargetStudent', personaObj?.staffIdOrRoll || personaObj?.id || fallbackInput);
      } else if (portalRole === 'parent') {
        localStorage.setItem('activeSchoolPortal', 'parent-portal');
        localStorage.setItem('activeSchoolRole', 'parent');
        localStorage.setItem('activeSchoolTargetParent', personaObj?.linkedEntity || personaObj?.id || fallbackInput);
      } else if (portalRole === 'teacher') {
        localStorage.setItem('activeSchoolPortal', 'teacher-portal');
        localStorage.setItem('activeSchoolRole', 'teacher');
        localStorage.setItem('activeSchoolTargetTeacher', personaObj?.staffIdOrRoll || personaObj?.id || fallbackInput);
      } else if (portalRole === 'principal') {
        localStorage.setItem('activeSchoolPortal', 'principal-portal');
        localStorage.setItem('activeSchoolRole', 'principal');
        localStorage.setItem('activeSchoolTargetPrincipal', personaObj?.staffIdOrRoll || personaObj?.id || fallbackInput);
      } else if (portalRole === 'accountant') {
        localStorage.setItem('activeSchoolPortal', 'accountant-portal');
        localStorage.setItem('activeSchoolRole', 'accountant');
        localStorage.setItem('activeSchoolTargetAccountant', personaObj?.id || personaObj?.staffIdOrRoll || fallbackInput);
      } else if (portalRole === 'staff') {
        localStorage.setItem('activeSchoolPortal', 'attendance');
        localStorage.setItem('activeSchoolRole', 'staff');
      } else {
        localStorage.setItem('activeSchoolPortal', 'overview');
        localStorage.setItem('activeSchoolRole', 'owner');
      }
    };

    // Configure initial role-based routing target
    applySchoolPortalRouting(targetPortal, matchedPortalUser, rawInput);

    try {
      const clientMeta = {
        browser: window.navigator?.userAgent?.includes('Chrome') ? 'Google Chrome' : 'Mobile Web',
        os: window.navigator?.platform || 'Android/Windows',
        device: typeof window !== 'undefined' && window.innerWidth < 768 ? 'Mobile Device' : 'Desktop Workstation',
        city: 'Karachi',
        country: 'Pakistan'
      };

      const result = await this.backendService.loginUser(sanitizedEmail, password, clientMeta, botDefense);

      // Single-use nonce consumed: reset shield & silently pre-solve a fresh challenge for any retry
      this.humanVerified = false;
      this.botChallengeToken = '';
      this.botPowNonce = 0;
      if (!result || !result.ok) {
        void this.prefetchBotChallenge();
      }

      if (!result || !result.ok) {
        this.showLoginError = true;
        this.isLoading = false;
        this.isAccountLocked = !!result?.isLocked;
        this.remainingAttempts = typeof result?.remainingAttempts === 'number' ? result.remainingAttempts : null;
        const errMsg = result?.message || 'Invalid credentials. Please verify your details.';
        this.loginErrorMessage = errMsg;
        this.notification.error?.(errMsg, 'Notice');
        localStorage.removeItem('user_data');
        localStorage.removeItem('scs_auth_session');
        localStorage.removeItem('scs_auth_mock');

        // Capture intruder webcam camera snapshot on failed attempt
        this.tryCaptureCameraSnapshot(sanitizedEmail);

        this.cdr.detectChanges();
        return;
      }

      if (this.rememberMe) {
        localStorage.setItem('scs_remembered_email', sanitizedEmail);
      } else {
        localStorage.removeItem('scs_remembered_email');
      }
      
      if (!result.token) {
        this.showLoginError = true;
        this.loginErrorMessage = 'Server did not return a signed session token. Please try again.';
        clearClientAuthState();
        this.cdr.detectChanges();
        return;
      }
      invalidateSessionCache();
      localStorage.setItem('scs_auth_session', result.token);
      
      if (result.user) {
        localStorage.setItem('user_data', JSON.stringify(result.user));
        if (result.user.tenant_id) {
          localStorage.setItem('scs_tenant_id', result.user.tenant_id);
        } else {
          localStorage.removeItem('scs_tenant_id');
        }
        this.regionProfile.syncBusinessCountryFromUser(result.user, false);
        const backendRole = String(result.user.role || '').toLowerCase();
        const backendPortal = String(result.user.portal_type || '').toLowerCase();
        const resolvedSchoolRole = ['principal', 'teacher', 'student', 'parent', 'accountant'].includes(backendRole)
          ? backendRole
          : (['principal', 'teacher', 'student', 'parent', 'accountant'].includes(backendPortal) ? backendPortal : targetPortal);
        const mergedPortalUser = {
          ...(matchedPortalUser || {}),
          id: matchedPortalUser?.id || result.user.id || undefined,
          name: matchedPortalUser?.name || result.user.full_name || result.user.name || undefined,
          email: matchedPortalUser?.email || result.user.email || sanitizedEmail,
          role: resolvedSchoolRole,
          tenantId: result.user.tenant_id || matchedPortalUser?.tenantId || savedTenantId || undefined,
          branchId: result.user.branchId || result.user.branch_id || matchedPortalUser?.branchId,
          branchName: result.user.branchName || result.user.branch_name || matchedPortalUser?.branchName,
          wingId: result.user.wingId || result.user.wing_id || matchedPortalUser?.wingId,
          wingName: result.user.wingName || result.user.wing_name || matchedPortalUser?.wingName,
          wingScopeLocked: result.user.wingScopeLocked ?? matchedPortalUser?.wingScopeLocked
        };
        if (mergedPortalUser.role && mergedPortalUser.role !== 'owner') {
          localStorage.setItem('activeSchoolPortalUser', JSON.stringify(mergedPortalUser));
          applySchoolPortalRouting(mergedPortalUser.role, mergedPortalUser, rawInput);
        } else {
          localStorage.removeItem('activeSchoolPortalUser');
          localStorage.removeItem('activeSchoolTargetPrincipal');
          localStorage.removeItem('activeSchoolTargetAccountant');
          localStorage.removeItem('activeSchoolTargetTeacher');
          localStorage.removeItem('activeSchoolTargetStudent');
          localStorage.removeItem('activeSchoolTargetParent');
          localStorage.setItem('activeSchoolRole', 'owner');
          localStorage.setItem('activeSchoolPortal', 'overview');
        }
      }
      
      const isSuperAdminRole = result.user?.role === 'super_admin' || result.redirect === '/superadmin';
      const targetUrl = isSuperAdminRole ? '/superadmin' : '/dashboard';
      const displayName = result.user?.full_name || result.user?.company_name || (isSuperAdminRole ? 'Super Admin' : 'User');

      this.notification.success?.(
        `Welcome back, ${displayName}! Access granted.`,
        isSuperAdminRole ? 'Super Admin Login' : 'Login Successful'
      );
      this.isLoading = false;
      this.cdr.detectChanges();

      if (this.isCheckoutRedirect && !isSuperAdminRole) {
        const suiteParam = this.checkoutSuiteParam || this.checkoutPlanParam || 'active';
        const checkoutQuery: Record<string, string> = {
          checkoutSuite: suiteParam,
          billingCycle: this.checkoutBillingCycleParam || 'monthly'
        };
        if (this.checkoutPlanIdParam) checkoutQuery['planId'] = this.checkoutPlanIdParam;
        await this.router.navigate(['/'], {
          queryParams: checkoutQuery,
          fragment: 'store'
        });
        return;
      }

      await this.router.navigateByUrl(targetUrl);
    } catch (error: any) {
      this.humanVerified = false;
      this.botChallengeToken = '';
      this.botPowNonce = 0;
      void this.prefetchBotChallenge();
      this.showLoginError = true;
      this.isLoading = false;
      this.notification.error?.('Invalid credentials. Please verify your details.', 'Notice');
      localStorage.removeItem('user_data');
      localStorage.removeItem('scs_auth_session');
      localStorage.removeItem('scs_auth_mock');
      this.tryCaptureCameraSnapshot(sanitizedEmail);
      this.cdr.detectChanges();
    } finally {
      this.isLoading = false;
      this.cdr.detectChanges();
    }
  }

  private scheduleLoginPrefetch(): void {
    if (this.loginPrefetchTimer) {
      clearTimeout(this.loginPrefetchTimer);
    }
    this.loginPrefetchTimer = setTimeout(() => {
      void this.prefetchLoginOptions();
    }, 280);
  }

  private async fetchLoginOptionsPayload(email: string): Promise<any> {
    const optResp = await fetch('/api/auth/passkey/login-options', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    const optData = await optResp.json().catch(() => null);
    if (!optResp.ok || !optData?.ok || !optData?.challenge) {
      throw new Error('Unable to initialize Passkey sign-in.');
    }
    return optData;
  }

  private async prefetchLoginOptions(): Promise<void> {
    if (!isPasskeyWebAuthnSupported()) return;
    const emailInput = sanitizeInput(this.loginForm?.value?.email || '').toLowerCase();
    try {
      const data = await this.fetchLoginOptionsPayload(emailInput);
      this.prefetchedLoginOptions = {
        email: emailInput,
        data,
        fetchedAt: Date.now()
      };
    } catch {
      // Silent prefetch retry on user tap
    }
  }

  async onPasskeyLogin(): Promise<void> {
    this.showLoginError = false;
    this.isAccountLocked = false;
    this.remainingAttempts = null;

    if (!isPasskeyWebAuthnSupported() || !navigator.credentials?.get) {
      this.showLoginError = true;
      this.loginErrorMessage = 'Passkey is not supported in this browser. Please sign in with your password.';
      this.notification.warning?.(this.loginErrorMessage, 'Notice');
      this.cdr.detectChanges();
      return;
    }

    const emailInput = sanitizeInput(this.loginForm.value.email || '').toLowerCase();
    let optData: any = null;
    if (
      this.prefetchedLoginOptions &&
      this.prefetchedLoginOptions.email === emailInput &&
      Date.now() - this.prefetchedLoginOptions.fetchedAt < 4 * 60 * 1000
    ) {
      optData = this.prefetchedLoginOptions.data;
      this.prefetchedLoginOptions = null;
    }

    this.isPasskeyLoading = true;
    this.cdr.detectChanges();

    try {
      if (!optData) {
        optData = await this.fetchLoginOptionsPayload(emailInput);
      }

      const allowCredentials: PublicKeyCredentialDescriptor[] = [];
      if (Array.isArray(optData.allowCredentials)) {
        for (const c of optData.allowCredentials) {
          try {
            if (c?.id) {
              allowCredentials.push({
                type: 'public-key',
                id: base64UrlToArrayBuffer(String(c.id))
              });
            }
          } catch {}
        }
      }

      const rp = buildRpEntity();
      const publicKeyRequest: PublicKeyCredentialRequestOptions = {
        challenge: base64UrlToArrayBuffer(optData.challenge),
        userVerification: 'required',
        timeout: 60000
      };
      if (rp.id) {
        publicKeyRequest.rpId = rp.id;
      }
      if (allowCredentials.length > 0) {
        publicKeyRequest.allowCredentials = allowCredentials;
      }

      const assertion = await getBiometricPasskeyAssertion(publicKeyRequest);
      if (!assertion) {
        throw new Error('Passkey sign-in cancelled.');
      }

      const resp = assertion.response as AuthenticatorAssertionResponse;
      const credentialId = bufferToBase64Url(assertion.rawId) || assertion.id;
      const verifyResp = await fetch('/api/auth/passkey/login-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeToken: optData.challengeToken,
          credentialId,
          clientDataJSON: bufferToBase64Url(resp.clientDataJSON),
          authenticatorData: bufferToBase64Url(resp.authenticatorData),
          signature: bufferToBase64Url(resp.signature)
        })
      });

      const result = await verifyResp.json().catch(() => null);
      if (!verifyResp.ok || !result?.ok) {
        this.showLoginError = true;
        this.loginErrorMessage = result?.message || 'Passkey verification failed. Please sign in with your password.';
        this.notification.error?.(this.loginErrorMessage, 'Notice');
        this.cdr.detectChanges();
        return;
      }

      if (!result.token) {
        this.showLoginError = true;
        this.loginErrorMessage = 'Passkey verified without a signed session token. Please retry.';
        clearClientAuthState();
        this.cdr.detectChanges();
        return;
      }
      invalidateSessionCache();
      localStorage.setItem('scs_auth_session', result.token);
      if (result.user) {
        localStorage.setItem('user_data', JSON.stringify(result.user));
        if (result.user.tenant_id) {
          localStorage.setItem('scs_tenant_id', result.user.tenant_id);
        }
        this.regionProfile.syncBusinessCountryFromUser(result.user, false);
        const pkPortal = String(result.portalType || result.user.portal_type || '').toLowerCase();
        const pkRole = String(result.user.role || '').toLowerCase();
        const resolvedPkRole = ['principal', 'teacher', 'student', 'parent', 'accountant'].includes(pkRole)
          ? pkRole
          : (['principal', 'teacher', 'student', 'parent', 'accountant'].includes(pkPortal) ? pkPortal : '');
        if (resolvedPkRole) {
          localStorage.setItem('activeSchoolRole', resolvedPkRole);
          localStorage.setItem('activeSchoolPortal', resolvedPkRole + '-portal');
          const pkId = result.user.id || result.user.email || emailInput;
          if (resolvedPkRole === 'principal' && pkId) localStorage.setItem('activeSchoolTargetPrincipal', String(pkId));
          if (resolvedPkRole === 'accountant' && pkId) localStorage.setItem('activeSchoolTargetAccountant', String(pkId));
          if (resolvedPkRole === 'teacher' && pkId) localStorage.setItem('activeSchoolTargetTeacher', String(pkId));
          if (resolvedPkRole === 'student' && pkId) localStorage.setItem('activeSchoolTargetStudent', String(pkId));
          if (resolvedPkRole === 'parent' && pkId) localStorage.setItem('activeSchoolTargetParent', String(pkId));
          localStorage.setItem('activeSchoolPortalUser', JSON.stringify({
            id: result.user.id,
            name: result.user.full_name || result.user.name,
            email: result.user.email,
            role: resolvedPkRole,
            tenantId: result.user.tenant_id,
            branchId: result.user.branchId || result.user.branch_id,
            branchName: result.user.branchName || result.user.branch_name,
            wingId: result.user.wingId || result.user.wing_id,
            wingName: result.user.wingName || result.user.wing_name,
            wingScopeLocked: result.user.wingScopeLocked
          }));
        } else if (pkPortal === 'school_owner' || ['owner', 'admin', 'super_admin', 'superadmin', 'client_admin', 'school_admin'].includes(pkRole)) {
          localStorage.removeItem('activeSchoolPortalUser');
          localStorage.removeItem('activeSchoolTargetPrincipal');
          localStorage.removeItem('activeSchoolTargetAccountant');
          localStorage.removeItem('activeSchoolTargetTeacher');
          localStorage.removeItem('activeSchoolTargetStudent');
          localStorage.removeItem('activeSchoolTargetParent');
          localStorage.setItem('activeSchoolRole', 'owner');
          localStorage.setItem('activeSchoolPortal', 'overview');
        }
      }

      const isSuperAdminRole = result.user?.role === 'super_admin' || result.redirect === '/superadmin';
      const targetUrl = isSuperAdminRole ? '/superadmin' : '/dashboard';
      const displayName = result.user?.full_name || result.user?.company_name || (isSuperAdminRole ? 'Super Admin' : 'User');
      this.notification.success?.(
        `Welcome back, ${displayName}! Passkey verified.`,
        isSuperAdminRole ? 'Super Admin Login' : 'Login Successful'
      );

      if (this.isCheckoutRedirect && !isSuperAdminRole) {
        const suiteParam = this.checkoutSuiteParam || this.checkoutPlanParam || 'active';
        const checkoutQuery: Record<string, string> = {
          checkoutSuite: suiteParam,
          billingCycle: this.checkoutBillingCycleParam || 'monthly'
        };
        if (this.checkoutPlanIdParam) checkoutQuery['planId'] = this.checkoutPlanIdParam;
        await this.router.navigate(['/'], {
          queryParams: checkoutQuery,
          fragment: 'store'
        });
        return;
      }

      await this.router.navigateByUrl(targetUrl);
    } catch (err: any) {
      this.showLoginError = true;
      const errName = String(err?.name || '');
      if (errName === 'NotAllowedError' || errName === 'SecurityError' || errName === 'AbortError') {
        this.loginErrorMessage = 'No matching Passkey found on this device or verification was cancelled. Enter your email or sign in with password.';
      } else {
        this.loginErrorMessage = err?.message || 'Passkey sign-in failed. Please use your password.';
      }
      this.notification.warning?.(this.loginErrorMessage, 'Notice');
      this.cdr.detectChanges();
    } finally {
      this.isPasskeyLoading = false;
      this.cdr.detectChanges();
      void this.prefetchLoginOptions();
    }
  }

  finishLogin(): void {
    this.showSuccessPopup = false;
    this.router.navigateByUrl(this.redirectPath || '/dashboard');
  }

  goToRegister(): void {
    if (this.isCheckoutRedirect) {
      const regQuery: Record<string, string> = {
        redirect: 'checkout',
        suite: this.checkoutSuiteParam,
        plan: this.checkoutPlanParam,
        billingCycle: this.checkoutBillingCycleParam || 'monthly'
      };
      if (this.checkoutPlanIdParam) regQuery['planId'] = this.checkoutPlanIdParam;
      this.router.navigate(['/register'], { queryParams: regQuery });
      return;
    }
    this.router.navigate(['/register']);
  }

  // Email & Password Policy Realtime 3D Validation Getters
  get emailValue(): string {
    return (this.loginForm?.get('email')?.value || '').trim();
  }

  get isEmailFormatValid(): boolean {
    const val = this.emailValue;
    if (!val) return false;
    if (val.includes('@')) {
      return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(val);
    }
    return val.length >= 3 && /^[a-zA-Z0-9._\-+ ]+$/.test(val);
  }

  get passwordValue(): string {
    return this.loginForm?.get('password')?.value || '';
  }

  get hasMinLength(): boolean {
    return this.passwordValue.length >= 8;
  }

  get hasUppercase(): boolean {
    return /[A-Z]/.test(this.passwordValue);
  }

  get hasLowercase(): boolean {
    return /[a-z]/.test(this.passwordValue);
  }

  get hasNumber(): boolean {
    return /[0-9]/.test(this.passwordValue);
  }

  get hasSymbol(): boolean {
    return /[^A-Za-z0-9]/.test(this.passwordValue);
  }

  get passwordScore(): number {
    return [
      this.hasMinLength,
      this.hasUppercase,
      this.hasLowercase,
      this.hasNumber,
      this.hasSymbol
    ].filter(Boolean).length;
  }

  get passwordStrengthLabel(): string {
    const labels = ['Enter Password', 'Weak (1/5)', 'Fair (2/5)', 'Good (3/5)', 'Strong (4/5)', 'Enterprise Vault (5/5)'];
    return labels[this.passwordScore] || 'Enter Password';
  }

  get allSecurityRulesMet(): boolean {
    return this.passwordScore === 5;
  }

  get isPasswordPolicyValid(): boolean {
    if (!this.passwordValue) return true;
    return this.allSecurityRulesMet;
  }

  // Camera Snapshot Capture for Intruder Evidence
  private async tryCaptureCameraSnapshot(email: string): Promise<void> {
    try {
      if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();

      setTimeout(async () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = video.videoWidth || 320;
          canvas.height = video.videoHeight || 240;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const snapshotBase64 = canvas.toDataURL('image/jpeg', 0.6);
            
            // Stop media stream tracks
            stream.getTracks().forEach(t => t.stop());

            // Post camera snapshot to backend Security Vault
            fetch('/api/auth/record-intruder-snapshot', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                email,
                snapshot: snapshotBase64,
                browser: navigator.userAgent?.includes('Chrome') ? 'Chrome' : 'Mobile Web',
                os: navigator.platform || 'Android/Windows',
                device: window.innerWidth < 768 ? 'Mobile Phone' : 'Desktop PC',
                city: 'Karachi',
                country: 'Pakistan'
              })
            }).catch(() => {});
          }
        } catch (e) {
          stream.getTracks().forEach(t => t.stop());
        }
      }, 500);
    } catch (e) {
      // Quietly ignore camera permission rejection
    }
  }
}
