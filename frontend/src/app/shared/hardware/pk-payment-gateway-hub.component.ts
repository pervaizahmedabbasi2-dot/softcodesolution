import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { BackendService } from '../../services/backend.service';
import { HardwareDeviceService } from './hardware-device.service';
import { SharedBarcodeComponent, SharedQrCodeComponent } from './barcode.component';

import { RegionProfileService } from '../../services/region-profile.service';
import { LocalizationService } from '../../services/localization.service';

export interface PkGatewayRecord {
  id: string;
  providerKey: string;
  displayName: string;
  category: string;
  regionScope?: string;
  currency?: string;
  accountTitle: string;
  accountNumber: string;
  iban: string;
  raastId: string;
  bankName: string;
  branchCode: string;
  tillId: string;
  billerCode: string;
  merchantId: string;
  hasMerchantSecret?: boolean;
  hasIntegritySalt?: boolean;
  feeType: string;
  feeValue: number;
  verificationMode: string;
  instructions: string;
  isEnabled: boolean;
  isDefault: boolean;
}

export interface PkTransactionRecord {
  id: string;
  txnRef: string;
  invoiceNo: string;
  gatewayId: string;
  gatewayName: string;
  providerKey: string;
  payerName: string;
  payerPhone: string;
  baseAmount: number;
  gatewayFee: number;
  totalAmount: number;
  currency: string;
  status: string;
  proofReference: string;
  proofNotes: string;
  proofScreenshot: string;
  hasProofScreenshot: boolean;
  verifiedBy: string;
  createdAt: string;
}

@Component({
  selector: 'app-pk-payment-gateway-hub',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, MatIconModule, SharedBarcodeComponent, SharedQrCodeComponent],
  template: `
    <div class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
      <!-- Top Bar -->
      <div class="p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-emerald-50/70 via-white to-slate-50/70">
        <div>
          <div class="flex items-center gap-2 flex-wrap text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            <mat-icon class="!text-[16px] !w-4 !h-4">account_balance</mat-icon>
            <span>{{ region.regionShortTag() }}</span>
            <span class="px-2 py-0.5 rounded bg-white border border-emerald-200 text-slate-700 font-mono text-[10px]">{{ region.currencyCode() }}</span>
          </div>
          <h3 class="text-base font-extrabold text-slate-900 mt-0.5">{{ businessLabel() }} — Payment Gateways &amp; Slip Ledger</h3>
          <p class="text-xs text-slate-500">{{ region.terms().bankRailHint }} · Deposit slip proof &amp; 80mm thermal receipts.</p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button type="button" (click)="showAllRegions.set(!showAllRegions())"
            class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            [class.bg-indigo-50]="showAllRegions()" [class.border-indigo-200]="showAllRegions()" [class.text-indigo-700]="showAllRegions()"
            [class.bg-white]="!showAllRegions()" [class.border-slate-200]="!showAllRegions()" [class.text-slate-600]="!showAllRegions()">
            <mat-icon class="!text-[15px] !w-4 !h-4">public</mat-icon>
            <span>{{ showAllRegions() ? 'Showing All Regions' : 'Region Match Only' }}</span>
          </button>

          <button type="button" (click)="openCollectModal()"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap">
            <mat-icon class="!text-[16px] !w-4 !h-4">qr_code_scanner</mat-icon>
            <span>Collect / Submit Slip</span>
          </button>

          <button type="button" (click)="activeSubTab.set(activeSubTab() === 'settings' ? 'ledger' : 'settings')"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap">
            <mat-icon class="!text-[16px] !w-4 !h-4">tune</mat-icon>
            <span>{{ activeSubTab() === 'settings' ? 'Back to Ledger' : 'Gateway Setting (' + enabledCount() + ')' }}</span>
          </button>

          <button type="button" (click)="kickDrawer()"
            class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap">
            <mat-icon class="!text-[16px] !w-4 !h-4">point_of_sale</mat-icon>
            <span>Open Drawer</span>
          </button>
        </div>
      </div>

      @if (feedbackMessage()) {
        <div class="mx-5 mt-4 p-3 rounded-xl text-xs font-bold flex items-center justify-between border"
          [class.bg-emerald-50]="!feedbackIsError()" [class.text-emerald-800]="!feedbackIsError()" [class.border-emerald-200]="!feedbackIsError()"
          [class.bg-rose-50]="feedbackIsError()" [class.text-rose-800]="feedbackIsError()" [class.border-rose-200]="feedbackIsError()">
          <span>{{ feedbackMessage() }}</span>
          <button type="button" (click)="feedbackMessage.set('')" class="underline text-[11px] ml-3">Dismiss</button>
        </div>
      }

      <!-- LEDGER TAB -->
      @if (activeSubTab() === 'ledger') {
        <div class="p-5 space-y-5">
          <!-- Enabled Channels Quick Strip -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            @for (gw of enabledGateways(); track gw.id) {
              <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-2">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="flex items-center gap-1.5">
                      <span class="text-xs font-extrabold text-slate-900">{{ gw.displayName }}</span>
                      @if (gw.isDefault) {
                        <span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-black uppercase">Default</span>
                      }
                    </div>
                    <p class="text-[11px] text-slate-500 mt-0.5">{{ gw.bankName || gw.category }}</p>
                  </div>
                  <span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                    {{ gw.feeType === 'none' ? '0 Fee' : (gw.feeType === 'percent' ? gw.feeValue + '%' : (gw.currency || region.currencyCode()) + ' ' + gw.feeValue) }}
                  </span>
                </div>
                <div class="text-[11px] font-mono text-slate-700 bg-white rounded-lg p-2 border border-slate-200/80 space-y-0.5">
                  @if (gw.raastId) { <div>{{ region.isPakistan() ? 'Raast' : 'Wire / Handle' }}: <strong>{{ gw.raastId }}</strong></div> }
                  @if (gw.iban) { <div class="truncate">{{ region.isUS() ? 'Routing / IBAN' : 'IBAN' }}: <strong>{{ gw.iban }}</strong></div> }
                  @if (gw.accountNumber) { <div>A/C: <strong>{{ gw.accountNumber }}</strong></div> }
                  @if (gw.tillId) { <div>Till / Terminal: <strong>{{ gw.tillId }}</strong></div> }
                  @if (gw.billerCode) { <div>Biller Code: <strong>{{ gw.billerCode }}</strong></div> }
                  @if (gw.merchantId) { <div>Merchant ID: <strong>{{ gw.merchantId }}</strong></div> }
                </div>
                <button type="button" (click)="openCollectModal(gw)"
                  class="w-full py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition-colors cursor-pointer">
                  Receive / Submit Proof via {{ gw.providerKey | uppercase }}
                </button>
              </div>
            }
          </div>

          <!-- Transactions Table -->
          <div class="border border-slate-200 rounded-xl overflow-hidden">
            <div class="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
              <span class="font-extrabold text-slate-800">Deposit Slip &amp; Digital Collection Ledger ({{ transactions().length }})</span>
              <button type="button" (click)="loadAll()" class="text-indigo-600 font-bold hover:underline cursor-pointer">Refresh</button>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs border-collapse">
                <thead>
                  <tr class="bg-white border-b border-slate-200 text-slate-500 font-semibold text-[11px]">
                    <th class="py-2.5 px-4">TXN Ref</th>
                    <th class="py-2.5 px-4">Invoice #</th>
                    <th class="py-2.5 px-4">{{ defaultEntityLabel() }}</th>
                    <th class="py-2.5 px-4">Channel</th>
                    <th class="py-2.5 px-4">TID / Ref</th>
                    <th class="py-2.5 px-4 text-right">Total</th>
                    <th class="py-2.5 px-4">Status</th>
                    <th class="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  @for (tx of transactions(); track tx.id) {
                    <tr class="hover:bg-slate-50/70">
                      <td class="py-2.5 px-4 font-mono font-bold text-indigo-700">{{ tx.txnRef }}</td>
                      <td class="py-2.5 px-4 font-mono text-slate-700">{{ tx.invoiceNo }}</td>
                      <td class="py-2.5 px-4 font-bold text-slate-900">{{ tx.payerName }}</td>
                      <td class="py-2.5 px-4 text-slate-700">{{ tx.gatewayName }}</td>
                      <td class="py-2.5 px-4 font-mono text-slate-500">{{ tx.proofReference || '—' }}</td>
                      <td class="py-2.5 px-4 text-right font-mono font-extrabold text-slate-900">{{ tx.currency }} {{ tx.totalAmount | number:'1.0-0' }}</td>
                      <td class="py-2.5 px-4">
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase"
                          [class.bg-emerald-100]="tx.status === 'VERIFIED' || tx.status === 'SETTLED'"
                          [class.text-emerald-700]="tx.status === 'VERIFIED' || tx.status === 'SETTLED'"
                          [class.bg-amber-100]="tx.status === 'PENDING_VERIFICATION'"
                          [class.text-amber-700]="tx.status === 'PENDING_VERIFICATION'"
                          [class.bg-rose-100]="tx.status === 'REJECTED'"
                          [class.text-rose-700]="tx.status === 'REJECTED'">
                          {{ tx.status }}
                        </span>
                      </td>
                      <td class="py-2.5 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button type="button" (click)="openSlipModal(tx)"
                          class="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer">
                          {{ tx.hasProofScreenshot ? 'View Slip' : 'Inspect' }}
                        </button>
                        @if (tx.status === 'PENDING_VERIFICATION') {
                          <button type="button" (click)="verifyTxn(tx, 'VERIFIED')"
                            class="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer">
                            Verify
                          </button>
                        }
                        <button type="button" (click)="printThermalTxn(tx)"
                          class="px-2 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold cursor-pointer">
                          80mm Slip
                        </button>
                      </td>
                    </tr>
                  }
                  @if (transactions().length === 0) {
                    <tr>
                      <td colspan="8" class="py-10 text-center text-slate-400 text-xs">
                        No digital slip submissions yet. Click "Collect / Submit Slip" above to test Raast, JazzCash, Easypaisa, or 1Bill.
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      }

      <!-- GATEWAY SETTINGS TAB (Redesigned for Instant Clarity) -->
      @if (activeSubTab() === 'settings') {
        <div class="p-5 space-y-6 bg-slate-50/40">
          <!-- Section 1: Quick Collection Rules -->
          <div class="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 space-y-3 shadow-2xs">
            <div class="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h4 class="text-sm font-black text-slate-900 flex items-center gap-2">
                  <mat-icon class="!text-[18px] !w-[18px] !h-[18px] text-emerald-600">verified_user</mat-icon>
                  <span>1. Payment Collection Rules ({{ region.country().flag }} {{ region.country().name }})</span>
                </h4>
                <p class="text-xs text-slate-500 mt-0.5">Choose how customers pay online and how receipts get verified.</p>
              </div>
              <div class="flex items-center gap-2 flex-wrap">
                <button type="button" (click)="openNewGatewayModal('custom_intl')"
                  class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm cursor-pointer transition-colors">
                  <mat-icon class="!text-[16px] !w-4 !h-4">public</mat-icon>
                  <span>+ Add International Gateway</span>
                </button>
                <button type="button" (click)="openNewGatewayModal()"
                  class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm cursor-pointer transition-colors">
                  <mat-icon class="!text-[16px] !w-4 !h-4">add</mat-icon>
                  <span>+ Add Local / Custom Channel</span>
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-1">
              <label class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white transition-colors flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <div class="font-bold text-slate-900">Require Reference / TID #</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">Payers must enter a transaction ID or slip code.</div>
                </div>
                <input type="checkbox" class="w-4 h-4 mt-0.5 accent-emerald-600 shrink-0"
                  [checked]="policySettings().requireProofReference"
                  (change)="updatePolicyField('requireProofReference', $any($event.target).checked)" />
              </label>

              <label class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white transition-colors flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <div class="font-bold text-slate-900">Auto-Verify Digital Slips</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">Automatically approve instant API or QR settlements.</div>
                </div>
                <input type="checkbox" class="w-4 h-4 mt-0.5 accent-emerald-600 shrink-0"
                  [checked]="policySettings().autoVerifyDigitalSlips"
                  (change)="updatePolicyField('autoVerifyDigitalSlips', $any($event.target).checked)" />
              </label>

              <label class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white transition-colors flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <div class="font-bold text-slate-900">Allow Customer Self-Pay</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">Let clients submit payment proofs online anytime.</div>
                </div>
                <input type="checkbox" class="w-4 h-4 mt-0.5 accent-emerald-600 shrink-0"
                  [checked]="policySettings().allowClientSelfPay"
                  (change)="updatePolicyField('allowClientSelfPay', $any($event.target).checked)" />
              </label>
            </div>
          </div>

          @if (region.isInternational() && !hasCountryLocalChannel()) {
            <div class="rounded-2xl bg-indigo-50/80 border border-indigo-200 p-4 flex items-center justify-between flex-wrap gap-3">
              <div class="text-xs">
                <div class="font-black text-indigo-950">
                  {{ region.country().flag }} Add {{ region.country().name }}'s Local Default Payment Rail
                </div>
                <div class="text-indigo-700 mt-0.5">
                  International channels (Stripe, PayPal, ACH/SEPA) are active. Activate <strong>{{ recommendedLocalPreset().label }}</strong> as your local default too.
                </div>
              </div>
              <button type="button" (click)="activateRecommendedLocalGateway()" [disabled]="isSaving()"
                class="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shrink-0 disabled:opacity-60">
                + Activate {{ region.country().code }} Local Default
              </button>
            </div>
          }

          <!-- Section 2: Connected Payment Channels -->
          <div class="space-y-3">
            <div class="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h4 class="text-sm font-black text-slate-900">2. Active &amp; Configured Payment Channels</h4>
                <p class="text-xs text-slate-500">
                  Showing {{ filteredSettingsGateways().length }} channels
                  {{ showAllRegions() ? 'across all countries' : 'for ' + region.country().name + ' (' + region.currencyCode() + ')' }}.
                </p>
              </div>
              <div class="inline-flex items-center p-1 rounded-xl bg-white border border-slate-200 text-xs font-bold">
                <button type="button" (click)="settingsFilter.set('all')"
                  class="px-3 py-1 rounded-lg cursor-pointer transition-colors"
                  [class.bg-slate-900]="settingsFilter() === 'all'" [class.text-white]="settingsFilter() === 'all'"
                  [class.text-slate-600]="settingsFilter() !== 'all'">
                  All ({{ visibleGateways().length }})
                </button>
                <button type="button" (click)="settingsFilter.set('enabled')"
                  class="px-3 py-1 rounded-lg cursor-pointer transition-colors"
                  [class.bg-emerald-600]="settingsFilter() === 'enabled'" [class.text-white]="settingsFilter() === 'enabled'"
                  [class.text-slate-600]="settingsFilter() !== 'enabled'">
                  Enabled ({{ enabledCount() }})
                </button>
                <button type="button" (click)="settingsFilter.set('disabled')"
                  class="px-3 py-1 rounded-lg cursor-pointer transition-colors"
                  [class.bg-slate-700]="settingsFilter() === 'disabled'" [class.text-white]="settingsFilter() === 'disabled'"
                  [class.text-slate-600]="settingsFilter() !== 'disabled'">
                  Disabled ({{ visibleGateways().length - enabledCount() }})
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              @for (gw of filteredSettingsGateways(); track gw.id) {
                <div class="rounded-2xl border p-4 flex flex-col justify-between gap-3.5 transition-all"
                  [class.bg-white]="gw.isEnabled" [class.border-slate-200]="gw.isEnabled" [class.shadow-2xs]="gw.isEnabled"
                  [class.bg-slate-100/70]="!gw.isEnabled" [class.border-slate-200/70]="!gw.isEnabled" [class.opacity-75]="!gw.isEnabled">
                  <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <h5 class="text-sm font-black text-slate-900">{{ gw.displayName }}</h5>
                        @if (gw.isDefault) {
                          <span class="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase">Default</span>
                        }
                      </div>
                      <p class="text-[11px] text-slate-500 mt-0.5 truncate">
                        {{ gw.bankName || gatewayCategoryLabel(gw.category) }}
                        @if (gw.accountTitle) { · {{ gw.accountTitle }} }
                      </p>
                      <div class="flex items-center gap-1.5 flex-wrap mt-2">
                        <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                          {{ region.formatGatewayScopeLabel(gw.regionScope) }}
                        </span>
                        <span class="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-mono font-bold">
                          {{ gw.currency || region.currencyCode() }}
                        </span>
                        <span class="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 text-[10px] font-bold">
                          {{ gw.feeType === 'none' || !gw.feeValue ? '0 Fee' : (gw.feeType === 'percent' ? '+' + gw.feeValue + '% Fee' : '+' + (gw.currency || region.currencyCode()) + ' ' + gw.feeValue) }}
                        </span>
                        <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          {{ verificationModeLabel(gw.verificationMode) }}
                        </span>
                      </div>
                    </div>

                    <button type="button" (click)="toggleGatewayEnabled(gw)"
                      class="px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer shrink-0 transition-colors"
                      [class.bg-emerald-600]="gw.isEnabled" [class.text-white]="gw.isEnabled"
                      [class.bg-slate-200]="!gw.isEnabled" [class.text-slate-700]="!gw.isEnabled">
                      {{ gw.isEnabled ? 'Enabled' : 'Disabled' }}
                    </button>
                  </div>

                  <!-- Clean Populated-Only Details Box -->
                  <div class="rounded-xl bg-slate-50 border border-slate-200/70 p-3 text-[11px] space-y-1">
                    @if (gw.accountNumber || gw.iban || gw.raastId || gw.merchantId || gw.tillId || gw.billerCode) {
                      <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                        @if (gw.accountNumber) {
                          <div class="truncate"><span class="text-slate-500 font-semibold">Account / Wallet:</span> <span class="font-mono font-bold text-slate-800">{{ gw.accountNumber }}</span></div>
                        }
                        @if (gw.raastId) {
                          <div class="truncate"><span class="text-slate-500 font-semibold">{{ region.isPakistan() ? 'Raast ID:' : 'Pay Handle:' }}</span> <span class="font-mono font-bold text-slate-800">{{ gw.raastId }}</span></div>
                        }
                        @if (gw.iban) {
                          <div class="truncate sm:col-span-2"><span class="text-slate-500 font-semibold">IBAN / Routing:</span> <span class="font-mono font-bold text-slate-800">{{ gw.iban }}</span></div>
                        }
                        @if (gw.merchantId || gw.tillId || gw.billerCode) {
                          <div class="truncate sm:col-span-2"><span class="text-slate-500 font-semibold">Merchant / Code:</span> <span class="font-mono font-bold text-slate-800">{{ gw.merchantId || gw.tillId || gw.billerCode }}</span></div>
                        }
                      </div>
                    } @else {
                      <div class="text-slate-500 italic">
                        {{ gw.category === 'cash_counter' ? 'Direct cash collection at counter — no account number required.' : 'Account / API key not added yet — click Edit Setup to configure.' }}
                      </div>
                    }
                  </div>

                  <div class="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <button type="button" (click)="openEditGatewayModal(gw)"
                      class="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5">
                      <mat-icon class="!text-[14px] !w-3.5 !h-3.5">edit</mat-icon>
                      <span>Edit Setup</span>
                    </button>
                    <button type="button" (click)="deleteGateway(gw)"
                      class="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer">
                      Remove
                    </button>
                  </div>
                </div>
              }
            </div>
          </div>
        </div>
      }

      <!-- MODAL: COLLECT PAYMENT & SLIP SCREENSHOT UPLOAD -->
      @if (showCollectModal()) {
        <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm">
          <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div class="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 class="text-base font-extrabold text-slate-900">Receive Payment &amp; Upload Deposit Slip</h3>
                <p class="text-xs text-slate-500">{{ businessLabel() }} · Duplicate Invoice Guard Active</p>
              </div>
              <button type="button" (click)="showCollectModal.set(false)" class="text-slate-400 hover:text-slate-700">
                <mat-icon>close</mat-icon>
              </button>
            </div>

            <div class="space-y-3 text-xs">
              <div>
                <label class="block font-bold text-slate-700 mb-1">Payment Channel *</label>
                <select [value]="collectForm().gatewayId"
                  (change)="patchCollectForm('gatewayId', $any($event.target).value)"
                  class="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-semibold">
                  @for (gw of enabledGateways(); track gw.id) {
                    <option [value]="gw.id">{{ gw.displayName }} ({{ gw.raastId || gw.merchantId || gw.accountNumber || gw.billerCode || gw.regionScope }})</option>
                  }
                </select>
              </div>

              @if (selectedCollectGateway(); as sgw) {
                <div class="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[11px] text-emerald-950 space-y-1">
                  <div class="font-extrabold">Transfer Instructions ({{ sgw.displayName }}):</div>
                  <div>{{ sgw.instructions }}</div>
                  <div class="font-mono font-bold pt-1">
                    @if (sgw.raastId) { Handle: {{ sgw.raastId }} · }
                    @if (sgw.iban) { IBAN/Routing: {{ sgw.iban }} · }
                    @if (sgw.tillId) { Till ID: {{ sgw.tillId }} · }
                    @if (sgw.merchantId) { Merchant: {{ sgw.merchantId }} · }
                    @if (sgw.billerCode) { Biller: {{ sgw.billerCode }} }
                  </div>
                </div>
              }

              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block font-bold text-slate-700 mb-1">{{ defaultEntityLabel() }} Name *</label>
                  <input type="text" [value]="collectForm().payerName"
                    (input)="patchCollectForm('payerName', $any($event.target).value)"
                    placeholder="Full name"
                    class="w-full px-3 py-2 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label class="block font-bold text-slate-700 mb-1">Invoice / Slip #</label>
                  <input type="text" [value]="collectForm().invoiceNo"
                    (input)="patchCollectForm('invoiceNo', $any($event.target).value)"
                    placeholder="Auto if empty"
                    class="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono" />
                </div>
              </div>

              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block font-bold text-slate-700 mb-1">Amount ({{ region.currencyCode() }}) *</label>
                  <input type="number" [value]="collectForm().baseAmount"
                    (input)="patchCollectForm('baseAmount', +$any($event.target).value)"
                    class="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold" />
                </div>
                <div>
                  <label class="block font-bold text-slate-700 mb-1">Transaction / Proof Reference *</label>
                  <input type="text" [value]="collectForm().proofReference"
                    (input)="patchCollectForm('proofReference', $any($event.target).value)"
                    placeholder="e.g. TXN-998120"
                    class="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono" />
                </div>
              </div>

              <div>
                <label class="block font-bold text-slate-700 mb-1">Attach Deposit Slip Screenshot (PNG / JPG / WEBP)</label>
                <input type="file" accept="image/png,image/jpeg,image/webp" (change)="onSlipFileSelected($event)"
                  class="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-bold" />
                @if (collectForm().proofScreenshot) {
                  <div class="mt-2 p-2 border border-slate-200 rounded-xl bg-slate-50 flex items-center justify-between gap-3">
                    <img [src]="collectForm().proofScreenshot" alt="Deposit slip preview" referrerpolicy="no-referrer"
                      class="h-14 w-auto rounded border border-slate-200 object-contain" />
                    <button type="button" (click)="patchCollectForm('proofScreenshot', '')"
                      class="text-rose-600 font-bold text-[11px] hover:underline">Remove</button>
                  </div>
                }
              </div>

              <label class="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer pt-1">
                <input type="checkbox" [checked]="collectForm().markVerified"
                  (change)="patchCollectForm('markVerified', $any($event.target).checked)" />
                <span>Instant Counter Verification (Mark VERIFIED &amp; Ready for 80mm Receipt)</span>
              </label>
            </div>

            <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button type="button" (click)="showCollectModal.set(false)"
                class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600">Cancel</button>
              <button type="button" (click)="submitPaymentSlip()" [disabled]="isSaving()"
                class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer">
                {{ isSaving() ? 'Submitting...' : 'Submit Payment Slip' }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: SLIP LIGHTBOX & VERIFY -->
      @if (selectedTxnForModal(); as tx) {
        <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div class="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 class="text-base font-extrabold text-slate-900">Payment Slip Proof · {{ tx.txnRef }}</h3>
                <p class="text-xs text-slate-500">{{ tx.gatewayName }} · {{ tx.invoiceNo }}</p>
              </div>
              <button type="button" (click)="selectedTxnForModal.set(null)" class="text-slate-400 hover:text-slate-700">
                <mat-icon>close</mat-icon>
              </button>
            </div>

            <div class="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1 font-mono">
              <div class="flex justify-between"><span>Payer:</span><strong>{{ tx.payerName }}</strong></div>
              <div class="flex justify-between"><span>TID Ref:</span><strong>{{ tx.proofReference || '—' }}</strong></div>
              <div class="flex justify-between"><span>Total:</span><strong>{{ tx.currency }} {{ tx.totalAmount | number:'1.0-0' }}</strong></div>
              <div class="flex justify-between"><span>Status:</span><strong>{{ tx.status }}</strong></div>
            </div>

            @if (tx.proofScreenshot) {
              <div class="border border-slate-200 rounded-xl p-2 bg-slate-50 text-center">
                <img [src]="tx.proofScreenshot" alt="Deposit slip proof" referrerpolicy="no-referrer"
                  class="max-h-64 mx-auto rounded-lg object-contain" />
              </div>
            } @else {
              <div class="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-500">
                No image attached — verified via Reference / Counter ID.
              </div>
            }

            <div class="flex items-center justify-around pt-1">
              <app-shared-barcode [value]="tx.txnRef" [height]="30" />
              <app-shared-qr-code [value]="'TXN:' + tx.txnRef + '|INV:' + tx.invoiceNo + '|AMT:' + tx.totalAmount" [size]="56" />
            </div>

            <div class="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
              @if (tx.status === 'PENDING_VERIFICATION') {
                <button type="button" (click)="verifyTxn(tx, 'REJECTED')"
                  class="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer">
                  Reject
                </button>
                <button type="button" (click)="verifyTxn(tx, 'VERIFIED')"
                  class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
                  Approve &amp; Verify
                </button>
              }
              <button type="button" (click)="printThermalTxn(tx)"
                class="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer">
                Print 80mm Receipt
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: STEP-BY-STEP PAYMENT CHANNEL SETUP (Redesigned for Clarity) -->
      @if (editingGateway(); as egw) {
        <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm">
          <div class="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <!-- Header -->
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70 shrink-0">
              <div>
                <h3 class="text-base font-black text-slate-900">
                  {{ egw.id ? 'Edit Channel: ' + egw.displayName : 'Add Local or International Payment Channel' }}
                </h3>
                <p class="text-xs text-slate-500">Simple 3-step setup — only relevant payment fields are shown.</p>
              </div>
              <button type="button" (click)="editingGateway.set(null)" class="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer">
                <mat-icon>close</mat-icon>
              </button>
            </div>

            <!-- Body -->
            <div class="p-6 overflow-y-auto space-y-5 text-xs flex-1">
              <!-- STEP 1: TYPE, PRESET & COUNTRY -->
              <div class="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3.5">
                <div class="flex items-center gap-2">
                  <span class="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-black flex items-center justify-center">1</span>
                  <span class="font-black text-slate-900 uppercase tracking-wider text-[11px]">Channel Type &amp; Country</span>
                </div>

                @if (!egw.id) {
                  <div>
                    <label class="block font-bold text-slate-700 mb-1">Quick Start Template (Pick Country or Custom)</label>
                    <select [value]="egw.providerKey || 'custom'"
                      (change)="applyProviderPreset($any($event.target).value)"
                      class="w-full px-3 py-2.5 border border-slate-200 rounded-xl bg-white font-bold text-slate-900">
                      <optgroup label="Custom Local Country / Global">
                        <option value="custom">+ Custom Payment Gateway ({{ region.country().flag }} {{ region.country().name }})</option>
                        <option value="custom_local_country">Local Country Bank / Wallet ({{ region.country().flag }} {{ region.country().code }})</option>
                        <option value="custom_intl">🌐 Custom International Gateway (Visible in Any Country)</option>
                      </optgroup>
                      <optgroup label="Global International (Usable in Any Country)">
                        <option value="stripe">Stripe Cards &amp; Apple/Google Pay</option>
                        <option value="paypal">PayPal &amp; Venmo</option>
                        <option value="wise_payoneer">Wise Business / Payoneer Global</option>
                        <option value="adyen_checkout">Adyen / Checkout.com / 2Checkout</option>
                        <option value="ach_sepa">ACH Direct Debit / SEPA IBAN</option>
                        <option value="swift_wire">SWIFT / International Wire</option>
                      </optgroup>
                      <optgroup label="International Country-Specific Local Rails">
                        <option value="zelle_venmo_us">🇺🇸 Zelle / Venmo / Cash App (USA)</option>
                        <option value="ach_us">🇺🇸 US Bank ACH / FedNow (USA)</option>
                        <option value="faster_payments_uk">🇬🇧 Faster Payments / BACS (UK)</option>
                        <option value="revolut_monzo_uk">🇬🇧 Revolut / Monzo Business (UK)</option>
                        <option value="sepa_klarna_eu">🇪🇺 Klarna / iDEAL / SEPA Instant (EU)</option>
                        <option value="interac_ca">🇨🇦 Interac e-Transfer (Canada)</option>
                        <option value="payid_bpay_au">🇦🇺 PayID / NPP / BPAY (Australia)</option>
                        <option value="stcpay_sa">🇸🇦 STC Pay / SADAD (Saudi Arabia)</option>
                        <option value="tabby_uae">🇦🇪 Tabby / Telr / UAE Banks (UAE)</option>
                        <option value="upi_razorpay_in">🇮🇳 UPI / Razorpay / PhonePe (India)</option>
                        <option value="iyzico_tr">🇹🇷 Iyzico / Papara / FAST (Turkey)</option>
                        <option value="paynow_sg">🇸🇬 PayNow / GrabPay (Singapore)</option>
                        <option value="duitnow_my">🇲🇾 DuitNow QR / FPX (Malaysia)</option>
                      </optgroup>
                      <optgroup label="Pakistan Native">
                        <option value="raast">🇵🇰 Raast Instant IBFT</option>
                        <option value="jazzcash">🇵🇰 JazzCash Merchant</option>
                        <option value="easypaisa">🇵🇰 Easypaisa Direct / QR</option>
                        <option value="onebill">🇵🇰 1Link / 1Bill</option>
                      </optgroup>
                    </select>
                  </div>
                }

                <!-- Visual Category Pills -->
                <div>
                  <label class="block font-bold text-slate-700 mb-1.5">Payment Method Type</label>
                  <div class="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    @for (catOpt of [
                      { key: 'card_gateway', label: 'Card / API' },
                      { key: 'bank_transfer', label: 'Bank / IBAN' },
                      { key: 'mobile_wallet', label: 'Wallet / QR' },
                      { key: 'biller', label: 'Biller / Code' },
                      { key: 'cash_counter', label: 'Cash Desk' }
                    ]; track catOpt.key) {
                      <button type="button" (click)="patchEditingGateway('category', catOpt.key)"
                        class="px-2.5 py-2 rounded-xl border text-[11px] font-bold cursor-pointer transition-colors"
                        [class.bg-slate-900]="egw.category === catOpt.key"
                        [class.text-white]="egw.category === catOpt.key"
                        [class.border-slate-900]="egw.category === catOpt.key"
                        [class.bg-white]="egw.category !== catOpt.key"
                        [class.text-slate-700]="egw.category !== catOpt.key"
                        [class.border-slate-200]="egw.category !== catOpt.key">
                        {{ catOpt.label }}
                      </button>
                    }
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block font-bold text-slate-700 mb-1">Channel Name (Shown to Customers) *</label>
                    <input type="text" [value]="egw.displayName"
                      (input)="patchEditingGateway('displayName', $any($event.target).value)"
                      placeholder="e.g. Stripe Cards, Barclays UK, Meezan Bank"
                      class="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold" />
                  </div>
                  <div>
                    <label class="block font-bold text-slate-700 mb-1">Bank / Provider Name</label>
                    <input type="text" [value]="egw.bankName"
                      (input)="patchEditingGateway('bankName', $any($event.target).value)"
                      placeholder="e.g. Stripe Inc., Barclays, JazzCash"
                      class="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block font-bold text-slate-700 mb-1">Where Should This Appear? (Auto-Hide Elsewhere)</label>
                    <select [value]="egw.regionScope || 'GLOBAL'"
                      (change)="onModalRegionScopeChange($any($event.target).value)"
                      class="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold">
                      <optgroup label="Global &amp; Broad Regions">
                        <option value="GLOBAL">🌍 Global (Visible Everywhere)</option>
                        <option value="INTL">🌐 All International (Non-PK)</option>
                        <option value="NORTH_AMERICA">🇺🇸🇨🇦 USA &amp; Canada</option>
                        <option value="EU_UK">🇬🇧🇪🇺 Europe &amp; UK (GDPR/SEPA)</option>
                        <option value="GCC">🇦🇪🇸🇦 GCC Middle East</option>
                      </optgroup>
                      <optgroup label="Specific Country Local Only">
                        @for (c of loc.countries; track c.code) {
                          <option [value]="c.code">{{ c.flag }} {{ c.name }} ({{ c.code }} · {{ c.currencyCode }})</option>
                        }
                      </optgroup>
                    </select>
                  </div>
                  <div>
                    <label class="block font-bold text-slate-700 mb-1">Settlement Currency</label>
                    <select [value]="egw.currency || region.currencyCode()"
                      (change)="patchEditingGateway('currency', $any($event.target).value)"
                      class="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-mono font-semibold">
                      <option value="PKR">PKR (Pakistani Rupee)</option>
                      <option value="USD">USD (US Dollar)</option>
                      <option value="EUR">EUR (Euro)</option>
                      <option value="GBP">GBP (British Pound)</option>
                      <option value="AED">AED (UAE Dirham)</option>
                      <option value="SAR">SAR (Saudi Riyal)</option>
                      <option value="CAD">CAD (Canadian Dollar)</option>
                      <option value="AUD">AUD (Australian Dollar)</option>
                      <option value="INR">INR (Indian Rupee)</option>
                      <option value="TRY">TRY (Turkish Lira)</option>
                      <option value="SGD">SGD (Singapore Dollar)</option>
                      <option value="MYR">MYR (Malaysian Ringgit)</option>
                      <option value="QAR">QAR (Qatari Riyal)</option>
                      <option value="KWD">KWD (Kuwaiti Dinar)</option>
                      <option value="BHD">BHD (Bahraini Dinar)</option>
                      <option value="OMR">OMR (Omani Rial)</option>
                      <option value="CHF">CHF (Swiss Franc)</option>
                      <option value="JPY">JPY (Japanese Yen)</option>
                      <option value="CNY">CNY (Chinese Yuan)</option>
                    </select>
                  </div>
                </div>
              </div>

              <!-- STEP 2: ACCOUNT / API DETAILS (Context-Aware) -->
              <div class="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div class="flex items-center gap-2">
                  <span class="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-black flex items-center justify-center">2</span>
                  <span class="font-black text-slate-900 uppercase tracking-wider text-[11px]">
                    {{ egw.category === 'cash_counter' ? 'Counter Collection' : (egw.category === 'card_gateway' ? 'API & Merchant Details' : 'Account / Wallet Details') }}
                  </span>
                </div>

                @if (egw.category === 'cash_counter') {
                  <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-medium">
                    Customers pay cash directly at your front desk or billing counter. No bank account or API keys needed.
                  </div>
                } @else if (egw.category === 'card_gateway') {
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="block font-bold text-slate-700 mb-1">Merchant / Publishable Key</label>
                      <input type="text" [value]="egw.merchantId"
                        (input)="patchEditingGateway('merchantId', $any($event.target).value)"
                        placeholder="e.g. pk_live_... or PayPal Client ID"
                        class="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono" />
                    </div>
                    <div>
                      <label class="block font-bold text-slate-700 mb-1">Settlement Account / Email</label>
                      <input type="text" [value]="egw.accountNumber"
                        (input)="patchEditingGateway('accountNumber', $any($event.target).value)"
                        placeholder="e.g. billing@company.com"
                        class="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono" />
                    </div>
                  </div>
                } @else {
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="block font-bold text-slate-700 mb-1">Account / Beneficiary Title</label>
                      <input type="text" [value]="egw.accountTitle"
                        (input)="patchEditingGateway('accountTitle', $any($event.target).value)"
                        placeholder="e.g. SoftCode Enterprise Ltd"
                        class="w-full px-3 py-2 border border-slate-200 rounded-xl" />
                    </div>
                    <div>
                      <label class="block font-bold text-slate-700 mb-1">
                        {{ egw.category === 'mobile_wallet' ? 'Wallet Phone / Account #' : 'Account Number' }}
                      </label>
                      <input type="text" [value]="egw.accountNumber"
                        (input)="patchEditingGateway('accountNumber', $any($event.target).value)"
                        placeholder="Account or Mobile Wallet #"
                        class="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono" />
                    </div>
                    <div>
                      <label class="block font-bold text-slate-700 mb-1">
                        {{ egw.category === 'mobile_wallet' ? 'Payment Handle (Raast / Zelle / UPI / PayNow)' : 'IBAN / ABA Routing / Sort Code' }}
                      </label>
                      <input type="text"
                        [value]="egw.category === 'mobile_wallet' ? egw.raastId : egw.iban"
                        (input)="patchEditingGateway(egw.category === 'mobile_wallet' ? 'raastId' : 'iban', $any($event.target).value)"
                        [placeholder]="egw.category === 'mobile_wallet' ? 'e.g. pay@business.com or 0300...' : 'e.g. GB29... / PK36... / 021000021'"
                        class="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono" />
                    </div>
                    <div>
                      <label class="block font-bold text-slate-700 mb-1">
                        {{ egw.category === 'biller' ? 'Biller Prefix / PayCode' : (egw.category === 'mobile_wallet' ? 'Till / Merchant ID (Optional)' : 'SWIFT / BIC / Branch Code') }}
                      </label>
                      <input type="text"
                        [value]="egw.category === 'biller' ? egw.billerCode : (egw.category === 'mobile_wallet' ? (egw.merchantId || egw.tillId) : egw.branchCode)"
                        (input)="patchEditingGateway(egw.category === 'biller' ? 'billerCode' : (egw.category === 'mobile_wallet' ? 'merchantId' : 'branchCode'), $any($event.target).value)"
                        placeholder="Optional reference code"
                        class="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono" />
                    </div>
                  </div>
                }
              </div>

              <!-- STEP 3: FEES, VERIFICATION & INSTRUCTIONS -->
              <div class="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
                <div class="flex items-center gap-2">
                  <span class="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-black flex items-center justify-center">3</span>
                  <span class="font-black text-slate-900 uppercase tracking-wider text-[11px]">Charges, Verification &amp; Instructions</span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label class="block font-bold text-slate-700 mb-1">Verification Method</label>
                    <select [value]="egw.verificationMode"
                      (change)="patchEditingGateway('verificationMode', $any($event.target).value)"
                      class="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold">
                      <option value="slip_review">Manual Slip / Ref Review</option>
                      <option value="auto_instant">Instant API Settlement</option>
                      <option value="counter_cash">Counter Cash Receipt</option>
                    </select>
                  </div>
                  <div>
                    <label class="block font-bold text-slate-700 mb-1">Extra Fee / Surcharge</label>
                    <select [value]="egw.feeType"
                      (change)="patchEditingGateway('feeType', $any($event.target).value)"
                      class="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                      <option value="none">No Extra Fee (0)</option>
                      <option value="percent">Percentage (%)</option>
                      <option value="fixed">Flat ({{ egw.currency || region.currencyCode() }})</option>
                    </select>
                  </div>
                  <div>
                    <label class="block font-bold text-slate-700 mb-1">Fee Amount</label>
                    <input type="number" [value]="egw.feeValue"
                      (input)="patchEditingGateway('feeValue', +$any($event.target).value)"
                      class="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono bg-white" />
                  </div>
                </div>

                <div>
                  <label class="block font-bold text-slate-700 mb-1">Instructions Shown to Customers</label>
                  <textarea rows="2" [value]="egw.instructions"
                    (input)="patchEditingGateway('instructions', $any($event.target).value)"
                    placeholder="Simple steps for your customer to complete payment..."
                    class="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"></textarea>
                </div>

                <div class="flex items-center gap-6 pt-1">
                  <label class="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                    <input type="checkbox" class="w-4 h-4 accent-emerald-600"
                      [checked]="egw.isEnabled"
                      (change)="patchEditingGateway('isEnabled', $any($event.target).checked)" />
                    <span>Channel Active</span>
                  </label>
                  <label class="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                    <input type="checkbox" class="w-4 h-4 accent-indigo-600"
                      [checked]="egw.isDefault"
                      (change)="patchEditingGateway('isDefault', $any($event.target).checked)" />
                    <span>Set as Default</span>
                  </label>
                </div>
              </div>
            </div>

            <!-- Footer -->
            <div class="px-6 py-4 bg-white border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button type="button" (click)="editingGateway.set(null)"
                class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer">Cancel</button>
              <button type="button" (click)="saveEditingGateway()" [disabled]="isSaving()"
                class="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer">
                {{ isSaving() ? 'Saving...' : 'Save Payment Channel' }}
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `
})
export class PkPaymentGatewayHubComponent implements OnInit {
  private backend = inject(BackendService);
  private hardware = inject(HardwareDeviceService);
  readonly region = inject(RegionProfileService);
  readonly loc = inject(LocalizationService);

  readonly businessKey = input<string>('coaching_academy');
  readonly businessLabel = input<string>('Enterprise Business');
  readonly defaultEntityLabel = input<string>('Customer');
  readonly defaultAmount = input<number>(5000);

  readonly activeSubTab = signal<'ledger' | 'settings'>('ledger');
  readonly showAllRegions = signal<boolean>(false);
  readonly settingsFilter = signal<'all' | 'enabled' | 'disabled'>('all');
  readonly gateways = signal<PkGatewayRecord[]>([]);
  readonly transactions = signal<PkTransactionRecord[]>([]);
  readonly policySettings = signal<any>({
    requireProofReference: true,
    autoVerifyDigitalSlips: false,
    allowClientSelfPay: true,
    defaultCurrency: 'PKR'
  });

  readonly showCollectModal = signal<boolean>(false);
  readonly selectedTxnForModal = signal<PkTransactionRecord | null>(null);
  readonly editingGateway = signal<PkGatewayRecord | null>(null);
  readonly isSaving = signal<boolean>(false);
  readonly feedbackMessage = signal<string>('');
  readonly feedbackIsError = signal<boolean>(false);

  readonly collectForm = signal<{
    gatewayId: string;
    payerName: string;
    invoiceNo: string;
    baseAmount: number;
    proofReference: string;
    proofScreenshot: string;
    markVerified: boolean;
  }>({
    gatewayId: '',
    payerName: '',
    invoiceNo: '',
    baseAmount: 5000,
    proofReference: '',
    proofScreenshot: '',
    markVerified: true
  });

  readonly visibleGateways = computed(() =>
    this.gateways().filter((g) => this.region.gatewayMatchesRegion(g, this.showAllRegions()))
  );
  readonly filteredSettingsGateways = computed(() => {
    const f = this.settingsFilter();
    return this.visibleGateways().filter((g) => (f === 'all' ? true : f === 'enabled' ? g.isEnabled : !g.isEnabled));
  });
  readonly enabledGateways = computed(() => this.visibleGateways().filter((g) => g.isEnabled));
  readonly enabledCount = computed(() => this.enabledGateways().length);
  readonly selectedCollectGateway = computed(() => {
    const id = this.collectForm().gatewayId;
    return this.enabledGateways().find((g) => g.id === id) || this.enabledGateways()[0] || null;
  });
  readonly recommendedLocalPreset = computed(() =>
    this.region.getRecommendedLocalPresetForCountry(
      this.region.country()?.code,
      this.region.country()?.name,
      this.region.currencyCode()
    )
  );
  readonly hasCountryLocalChannel = computed(() => {
    const code = String(this.region.country()?.code || 'PK').toUpperCase();
    const recScope = this.recommendedLocalPreset().scope;
    return this.gateways().some((g) => {
      const s = String(g.regionScope || '').toUpperCase();
      return s === code || (recScope !== 'GLOBAL' && recScope !== 'INTL' && s === recScope);
    });
  });

  gatewayCategoryLabel(cat?: string): string {
    switch (cat) {
      case 'card_gateway': return 'Card / Online API';
      case 'bank_transfer':
      case 'bank_challan': return 'Bank Transfer / IBAN';
      case 'mobile_wallet': return 'Mobile Wallet / QR';
      case 'biller':
      case '1link_1bill': return 'Biller / PayCode';
      case 'cash_counter': return 'Cash Counter';
      default: return 'Custom Channel';
    }
  }

  verificationModeLabel(mode?: string): string {
    switch (mode) {
      case 'auto_instant': return 'Instant API';
      case 'counter_cash': return 'Cash Receipt';
      default: return 'Slip Review';
    }
  }

  async ngOnInit(): Promise<void> {
    await this.loadAll();
  }

  async loadAll(): Promise<void> {
    const key = this.businessKey();
    const [gwRes, txRes] = await Promise.all([
      this.backend.getPkGateways(key, true),
      this.backend.getPkGatewayTransactions(key)
    ]);
    if (gwRes.ok) {
      this.gateways.set(gwRes.gateways || []);
      if (gwRes.settings) this.policySettings.set(gwRes.settings);
    }
    if (txRes.ok) {
      this.transactions.set(txRes.transactions || []);
    }
  }

  private notify(msg: string, isError = false): void {
    this.feedbackIsError.set(isError);
    this.feedbackMessage.set(msg);
    setTimeout(() => {
      if (this.feedbackMessage() === msg) this.feedbackMessage.set('');
    }, 4500);
  }

  openCollectModal(gw?: PkGatewayRecord): void {
    const chosen = gw || this.enabledGateways()[0];
    this.collectForm.set({
      gatewayId: chosen ? chosen.id : '',
      payerName: '',
      invoiceNo: '',
      baseAmount: this.region.convertFromPKR(this.defaultAmount() || 5000),
      proofReference: '',
      proofScreenshot: '',
      markVerified: true
    });
    this.showCollectModal.set(true);
  }

  patchCollectForm<K extends keyof ReturnType<typeof this.collectForm>>(key: K, val: ReturnType<typeof this.collectForm>[K]): void {
    this.collectForm.update((f) => ({ ...f, [key]: val }));
  }

  async onSlipFileSelected(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const file = input?.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await this.compressImageFile(file);
      this.patchCollectForm('proofScreenshot', dataUrl);
    } catch {
      this.notify('Could not read selected image file.', true);
    }
  }

  private compressImageFile(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Read error'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(String(reader.result || ''));
        img.onload = () => {
          const maxW = 900;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.78));
          } else {
            resolve(String(reader.result || ''));
          }
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  async submitPaymentSlip(): Promise<void> {
    const f = this.collectForm();
    if (!f.payerName.trim() || f.baseAmount <= 0) {
      this.notify(`${this.defaultEntityLabel()} name and positive amount are required.`, true);
      return;
    }
    this.isSaving.set(true);
    try {
      const res = await this.backend.submitPkGatewayTransaction(this.businessKey(), {
        ...f,
        currency: this.region.currencyCode()
      });
      if (res.ok && res.transaction) {
        this.transactions.update((list) => [res.transaction, ...list]);
        this.showCollectModal.set(false);
        this.notify(`Payment slip ${res.transaction.txnRef} recorded (${res.transaction.status}).`);
        this.hardware.playBeep(1180, 65);
      } else {
        this.notify(res.message || 'Unable to submit payment slip.', true);
      }
    } finally {
      this.isSaving.set(false);
    }
  }

  openSlipModal(tx: PkTransactionRecord): void {
    this.selectedTxnForModal.set(tx);
  }

  async verifyTxn(tx: PkTransactionRecord, status: 'VERIFIED' | 'REJECTED'): Promise<void> {
    const res = await this.backend.verifyPkGatewayTransaction(this.businessKey(), tx.id, status);
    if (res.ok && res.transaction) {
      this.transactions.update((list) => list.map((t) => (t.id === tx.id ? res.transaction : t)));
      if (this.selectedTxnForModal()?.id === tx.id) {
        this.selectedTxnForModal.set(res.transaction);
      }
      this.notify(`Slip ${tx.txnRef} marked ${status}.`);
    } else {
      this.notify(res.message || 'Verification failed.', true);
    }
  }

  async printThermalTxn(tx: PkTransactionRecord): Promise<void> {
    await this.hardware.printPosReceipt({
      businessName: this.businessLabel(),
      receiptTitle: `PK GATEWAY RECEIPT (${tx.providerKey.toUpperCase()})`,
      receiptNo: tx.txnRef,
      customerName: tx.payerName,
      paymentMethod: `${tx.gatewayName}${tx.proofReference ? ' · ' + tx.proofReference : ''}`,
      currency: tx.currency || 'PKR',
      items: [
        {
          name: `Invoice ${tx.invoiceNo}`,
          qty: 1,
          unitPrice: tx.baseAmount
        }
      ],
      subtotal: tx.baseAmount,
      tax: tx.gatewayFee,
      total: tx.totalAmount,
      timestampLabel: tx.createdAt ? tx.createdAt.slice(0, 16).replace('T', ' ') : 'Just now',
      barcodeValue: tx.txnRef,
      footerNote: `Status: ${tx.status} · Verified via SoftCode PK Gateway`
    });
  }

  async kickDrawer(): Promise<void> {
    const r = await this.hardware.kickCashDrawer();
    this.notify(r.message);
  }

  async updatePolicyField(field: string, value: boolean): Promise<void> {
    const next = { ...this.policySettings(), [field]: value };
    this.policySettings.set(next);
    await this.backend.savePkGatewaySettings(this.businessKey(), next);
    this.notify('Gateway policy updated.');
  }

  async toggleGatewayEnabled(gw: PkGatewayRecord): Promise<void> {
    const res = await this.backend.updatePkGateway(this.businessKey(), gw.id, { isEnabled: !gw.isEnabled });
    if (res.ok && res.gateway) {
      this.gateways.update((list) => list.map((g) => (g.id === gw.id ? res.gateway : g)));
      this.notify(`${gw.displayName} ${res.gateway.isEnabled ? 'enabled' : 'disabled'}.`);
    }
  }

  openEditGatewayModal(gw: PkGatewayRecord): void {
    this.editingGateway.set({ ...gw });
  }

  openNewGatewayModal(presetKey?: string): void {
    const activeCountryCode = String(this.region.country()?.code || 'PK').toUpperCase();
    this.editingGateway.set({
      id: '',
      providerKey: 'custom',
      displayName: '',
      category: 'bank_transfer',
      regionScope: activeCountryCode,
      currency: this.region.currencyCode(),
      accountTitle: '',
      accountNumber: '',
      iban: '',
      raastId: '',
      bankName: '',
      branchCode: '',
      tillId: '',
      billerCode: '',
      merchantId: '',
      feeType: 'none',
      feeValue: 0,
      verificationMode: 'slip_review',
      instructions: 'Transfer and attach confirmation slip.',
      isEnabled: true,
      isDefault: false
    });
    if (presetKey) {
      this.applyProviderPreset(presetKey);
    }
  }

  async activateRecommendedLocalGateway(): Promise<void> {
    const rec = this.recommendedLocalPreset();
    this.openNewGatewayModal(rec.providerKey);
    const egw = this.editingGateway();
    if (!egw) return;
    if (!egw.displayName.trim()) {
      this.patchEditingGateway('displayName', rec.label);
    }
    await this.saveEditingGateway();
  }

  onModalRegionScopeChange(scope: string): void {
    const clean = String(scope || '').trim().toUpperCase();
    const matched = this.loc.countries.find((c) => c.code.toUpperCase() === clean);
    this.editingGateway.update((g) => {
      if (!g) return null;
      let nextCurrency = g.currency || this.region.currencyCode();
      if (matched) nextCurrency = matched.currencyCode;
      else if (clean === 'EU_UK') nextCurrency = 'EUR';
      else if (clean === 'GCC') nextCurrency = this.region.currencyCode() === 'SAR' ? 'SAR' : 'AED';
      else if (clean === 'NORTH_AMERICA' || clean === 'INTL') nextCurrency = this.region.currencyCode() === 'PKR' ? 'USD' : this.region.currencyCode();
      return { ...g, regionScope: clean, currency: nextCurrency };
    });
  }

  applyProviderPreset(providerKey: string): void {
    const activeCountryCode = String(this.region.country()?.code || 'PK').toUpperCase();
    const activeCountryName = String(this.region.country()?.name || 'Local Country');
    const cur = this.region.currencyCode();
    // When user is in PK and explicitly attaches an international gateway, keep it GLOBAL so it is usable immediately in PK + everywhere else.
    const intlAddScope = activeCountryCode === 'PK' ? 'GLOBAL' : 'INTL';
    const presets: Record<string, Partial<PkGatewayRecord>> = {
      stripe: { displayName: 'Stripe Cards, Apple Pay & Google Pay', bankName: 'Stripe Global Inc.', category: 'card_gateway', regionScope: intlAddScope, currency: cur === 'PKR' ? 'USD' : cur, verificationMode: 'auto_instant', feeType: 'percent', feeValue: 2.9, instructions: 'Pay securely via Visa, Mastercard, Apple Pay, or Google Pay.' },
      paypal: { displayName: 'PayPal Checkout & Venmo', bankName: 'PayPal Holdings', category: 'card_gateway', regionScope: intlAddScope, currency: cur === 'PKR' ? 'USD' : cur, verificationMode: 'auto_instant', feeType: 'percent', feeValue: 2.9, instructions: 'Pay via PayPal and enter Transaction ID.' },
      wise_payoneer: { displayName: 'Wise Business / Payoneer Global', bankName: 'Wise / Payoneer Multi-Currency', category: 'bank_transfer', regionScope: 'GLOBAL', currency: cur === 'PKR' ? 'USD' : cur, verificationMode: 'slip_review', instructions: 'Send USD/GBP/EUR via Wise or Payoneer receiving account and attach reference.' },
      adyen_checkout: { displayName: 'Adyen / Checkout.com / 2Checkout', bankName: 'Global Card Processor', category: 'card_gateway', regionScope: 'GLOBAL', currency: cur === 'PKR' ? 'USD' : cur, verificationMode: 'auto_instant', feeType: 'percent', feeValue: 2.9, instructions: 'Pay online via international Visa, Mastercard, or Apple Pay.' },
      ach_sepa: { displayName: 'ACH Direct Debit / SEPA Instant', bankName: 'Clearing House ACH / SEPA', category: 'bank_transfer', regionScope: intlAddScope, currency: this.region.isEuUk() ? 'EUR' : 'USD', verificationMode: 'slip_review', instructions: 'Send ACH or SEPA IBAN transfer and attach reference.' },
      swift_wire: { displayName: 'SWIFT / International Wire', bankName: 'SWIFT Wire Desk', category: 'bank_transfer', regionScope: 'GLOBAL', currency: cur === 'PKR' ? 'USD' : cur, verificationMode: 'slip_review', instructions: 'Send SWIFT wire transfer and upload receipt.' },
      custom_intl: { displayName: 'Custom International Payment Gateway', bankName: 'International Merchant', category: 'card_gateway', regionScope: 'GLOBAL', currency: cur === 'PKR' ? 'USD' : cur, verificationMode: 'auto_instant', instructions: 'Pay via international card or bank transfer and enter reference.' },
      zelle_venmo_us: { displayName: 'Zelle / Venmo / Cash App (USA)', bankName: 'Zelle / Venmo US', category: 'mobile_wallet', regionScope: 'US', currency: 'USD', verificationMode: 'slip_review', instructions: 'Send instant Zelle or Venmo transfer and enter confirmation ref.' },
      ach_us: { displayName: 'US Bank ACH / FedNow', bankName: 'US Clearing House', category: 'bank_transfer', regionScope: 'US', currency: 'USD', verificationMode: 'slip_review', instructions: 'Send ACH transfer using ABA Routing # & Account #.' },
      faster_payments_uk: { displayName: 'UK Faster Payments / BACS', bankName: 'UK Faster Payments', category: 'bank_transfer', regionScope: 'GB', currency: 'GBP', verificationMode: 'slip_review', instructions: 'Send GBP via Sort Code & Account Number and attach reference.' },
      revolut_monzo_uk: { displayName: 'Revolut / Monzo Business (UK)', bankName: 'Revolut / Monzo UK', category: 'mobile_wallet', regionScope: 'GB', currency: 'GBP', verificationMode: 'slip_review', instructions: 'Pay via Revolut Pay or Monzo link and submit reference.' },
      sepa_klarna_eu: { displayName: 'Klarna / iDEAL / SEPA Instant', bankName: 'SEPA / Klarna EU', category: 'card_gateway', regionScope: 'EU_UK', currency: 'EUR', verificationMode: 'auto_instant', instructions: 'Pay via SEPA IBAN, Klarna, or iDEAL and submit confirmation.' },
      interac_ca: { displayName: 'Interac e-Transfer (Canada)', bankName: 'Interac Corp', category: 'bank_transfer', regionScope: 'CA', currency: 'CAD', verificationMode: 'slip_review', instructions: 'Send Interac e-Transfer and enter reference number.' },
      payid_bpay_au: { displayName: 'PayID / NPP / BPAY (Australia)', bankName: 'NPP Australia / BPAY', category: 'bank_transfer', regionScope: 'AU', currency: 'AUD', verificationMode: 'slip_review', instructions: 'Pay via PayID or BPAY Biller Code and submit receipt ID.' },
      stcpay_sa: { displayName: 'STC Pay / SADAD (KSA)', bankName: 'STC Bank / SADAD', category: 'mobile_wallet', regionScope: 'SA', currency: 'SAR', verificationMode: 'slip_review', instructions: 'Pay via STC Pay or SADAD and attach reference.' },
      tabby_uae: { displayName: 'Tabby / Telr / UAE Banks', bankName: 'UAE Banking & Tabby', category: 'card_gateway', regionScope: 'AE', currency: 'AED', verificationMode: 'auto_instant', instructions: 'Pay via UAE local bank transfer or Tabby.' },
      upi_razorpay_in: { displayName: 'UPI / Razorpay / PhonePe (India)', bankName: 'NPCI UPI / Razorpay', category: 'mobile_wallet', regionScope: 'IN', currency: 'INR', verificationMode: 'auto_instant', instructions: 'Pay via UPI QR / Razorpay and enter UTR.' },
      iyzico_tr: { displayName: 'Iyzico / Papara / FAST (Turkey)', bankName: 'Iyzico / BKM FAST', category: 'card_gateway', regionScope: 'TR', currency: 'TRY', verificationMode: 'auto_instant', instructions: 'Pay via Turkish FAST IBAN, Iyzico, or Papara.' },
      paynow_sg: { displayName: 'PayNow / GrabPay (Singapore)', bankName: 'ABS PayNow SG', category: 'mobile_wallet', regionScope: 'SG', currency: 'SGD', verificationMode: 'slip_review', instructions: 'Scan UEN PayNow QR and enter reference.' },
      duitnow_my: { displayName: 'DuitNow QR / FPX (Malaysia)', bankName: 'PayNet DuitNow MY', category: 'mobile_wallet', regionScope: 'MY', currency: 'MYR', verificationMode: 'slip_review', instructions: 'Pay via DuitNow QR or FPX and enter reference.' },
      raast: { displayName: 'Raast Instant IBFT', bankName: 'State Bank Raast', category: 'bank_transfer', regionScope: 'PK', currency: 'PKR', verificationMode: 'slip_review', instructions: 'Send instant Raast transfer and attach TRX ID.' },
      jazzcash: { displayName: 'JazzCash Merchant', bankName: 'JazzCash PK', category: 'mobile_wallet', regionScope: 'PK', currency: 'PKR', verificationMode: 'slip_review', instructions: 'Send via JazzCash Till / Mobile Account and enter TID.' },
      easypaisa: { displayName: 'Easypaisa Direct / QR', bankName: 'Easypaisa PK', category: 'mobile_wallet', regionScope: 'PK', currency: 'PKR', verificationMode: 'slip_review', instructions: 'Send via Easypaisa App and enter TRX ID.' },
      onebill: { displayName: '1Link / 1Bill', bankName: '1Link / KuickPay', category: 'biller', regionScope: 'PK', currency: 'PKR', verificationMode: 'auto_instant', instructions: 'Pay via 1Bill Invoice from any banking app.' },
      custom_local_country: { displayName: `${activeCountryName} Local Bank / Wallet`, bankName: `${activeCountryName} Merchant`, category: 'custom', regionScope: activeCountryCode, currency: cur, verificationMode: 'slip_review', instructions: `Pay via ${activeCountryName} local gateway and attach receipt.` },
      custom: { displayName: '', bankName: '', category: 'custom', regionScope: activeCountryCode, currency: cur, verificationMode: 'slip_review', instructions: 'Transfer and attach confirmation slip.' }
    };
    const p = presets[providerKey];
    if (!p) return;
    this.editingGateway.update((g) => (g ? { ...g, ...p, providerKey } : null));
  }

  patchEditingGateway<K extends keyof PkGatewayRecord>(key: K, val: PkGatewayRecord[K]): void {
    this.editingGateway.update((g) => (g ? { ...g, [key]: val } : null));
  }

  async saveEditingGateway(): Promise<void> {
    const egw = this.editingGateway();
    if (!egw || !egw.displayName.trim()) {
      this.notify('Display name is required.', true);
      return;
    }
    this.isSaving.set(true);
    try {
      const res = egw.id
        ? await this.backend.updatePkGateway(this.businessKey(), egw.id, egw)
        : await this.backend.createPkGateway(this.businessKey(), egw);
      if (res.ok && res.gateway) {
        await this.loadAll();
        this.editingGateway.set(null);
        this.notify(`${res.gateway.displayName} saved.`);
      } else {
        this.notify(res.message || 'Save failed.', true);
      }
    } finally {
      this.isSaving.set(false);
    }
  }

  async deleteGateway(gw: PkGatewayRecord): Promise<void> {
    const res = await this.backend.deletePkGateway(this.businessKey(), gw.id);
    if (res.ok) {
      this.gateways.update((list) => list.filter((g) => g.id !== gw.id));
      this.notify(`${gw.displayName} removed.`);
    }
  }
}
