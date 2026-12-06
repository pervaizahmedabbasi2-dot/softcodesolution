import { Component, Input, Output, EventEmitter, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { 
  LucideAngularModule, 
  Search, Plus, CheckCircle2, XCircle, Clock, WalletCards, 
  FileText, Activity, CreditCard, Users, Shield, Percent, Receipt, RefreshCcw, Printer, Download, X,
  Key, Settings, ToggleLeft, ToggleRight, Landmark, Smartphone, Globe,
  MessageSquare, Send, Mail, Bell
} from 'lucide-angular';
import { BackendService } from '../../services/backend.service';
import { PaginationBarComponent } from '../../components/pagination-bar/pagination-bar.component';

@Component({
  selector: 'app-dashboard-payments',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, PaginationBarComponent],
  templateUrl: './payments.component.html'
})
export class DashboardPaymentsComponent implements OnInit {
  @Input() activeView: string = '';
  @Input() userRole: string = '';
  @Input() icons: any = {};
  @Output() navigate = new EventEmitter<string>();

  private backend = inject(BackendService);
  private cdr = inject(ChangeDetectorRef);

  activeTab: 'invoices' | 'gateways' | 'subscriptions' | 'transactions' | 'approvals' | 'wallet' | 'coupons' | 'refunds' | 'tax' | 'notifications' = 'gateways';
  searchQuery: string = '';

  invoices: any[] = [];
  invoiceSummary: any = null;
  pendingApprovals: any[] = [];
  walletBalance: any = null;
  walletHistory: any[] = [];
  walletTenantId: string = '';
  coupons: any[] = [];
  taxRules: any[] = [];
  gateways: any[] = [];
  transactions: any[] = [];
  notificationLogs: any[] = [];
  notificationProviders: any = null;
  notificationSummary: any = null;
  readonly pageSize = 5;
  txPage = 1;
  notifPage = 1;
  invoicesPage = 1;
  approvalsPage = 1;
  couponsPage = 1;
  taxPage = 1;
  walletPage = 1;

  private paginateList<T>(items: T[], page: number): T[] {
    const totalPages = Math.max(1, Math.ceil(items.length / this.pageSize));
    const safePage = Math.min(totalPages, Math.max(1, page));
    const start = (safePage - 1) * this.pageSize;
    return items.slice(start, start + this.pageSize);
  }

  get filteredInvoices(): any[] {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return this.invoices;
    return this.invoices.filter((inv) =>
      String(inv.invoice_number || '').toLowerCase().includes(q) ||
      String(inv.tenant_id || '').toLowerCase().includes(q) ||
      String(inv.client_name || '').toLowerCase().includes(q) ||
      String(inv.status || '').toLowerCase().includes(q)
    );
  }

  get filteredApprovals(): any[] {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return this.pendingApprovals;
    return this.pendingApprovals.filter((t) =>
      String(t.invoice_id || '').toLowerCase().includes(q) ||
      String(t.tenant_id || '').toLowerCase().includes(q) ||
      String(t.company_name || '').toLowerCase().includes(q) ||
      String(t.proof_note || '').toLowerCase().includes(q)
    );
  }

  get filteredCoupons(): any[] {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return this.coupons;
    return this.coupons.filter((c) =>
      String(c.code || '').toLowerCase().includes(q) ||
      String(c.type || '').toLowerCase().includes(q) ||
      String(c.status || '').toLowerCase().includes(q)
    );
  }

  get filteredTaxRules(): any[] {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return this.taxRules;
    return this.taxRules.filter((t) =>
      String(t.country || '').toLowerCase().includes(q) ||
      String(t.state || '').toLowerCase().includes(q) ||
      String(t.tax_name || '').toLowerCase().includes(q)
    );
  }

  get paginatedTransactions(): any[] { return this.paginateList(this.transactions, this.txPage); }
  get paginatedNotificationLogs(): any[] { return this.paginateList(this.notificationLogs, this.notifPage); }
  get paginatedInvoices(): any[] { return this.paginateList(this.filteredInvoices, this.invoicesPage); }
  get paginatedApprovals(): any[] { return this.paginateList(this.filteredApprovals, this.approvalsPage); }
  get paginatedCoupons(): any[] { return this.paginateList(this.filteredCoupons, this.couponsPage); }
  get paginatedTaxRules(): any[] { return this.paginateList(this.filteredTaxRules, this.taxPage); }
  get paginatedWalletHistory(): any[] { return this.paginateList(this.walletHistory, this.walletPage); }

  isLoading = false;
  isSubmittingModal = false;
  selectedInvoiceForModal: any = null;
  editingGateway: any = null;
  gatewayActionMsg = '';
  actionErrorMsg = '';

  // Step 2.2 interactive modal states
  showInvoiceCreateModal = false;
  invoiceForm = {
    tenantId: '',
    clientName: '',
    customerEmail: '',
    planName: 'Enterprise Software Suite',
    billingCycle: 'monthly',
    amount: 15000,
    currency: 'PKR',
    couponCode: '',
    country: 'Pakistan',
    state: 'All',
    notes: ''
  };

  rejectingTxn: any = null;
  rejectReason = 'Bank slip / payment reference could not be verified.';

  walletModalMode: 'deposit' | 'deduct' | null = null;
  walletForm = {
    tenantId: '',
    amount: 5000,
    currency: 'PKR',
    reference: ''
  };

  showCouponModal = false;
  couponForm = {
    code: '',
    type: 'percentage',
    value: 15,
    currency: 'PKR',
    max_uses: 100,
    min_amount: 0,
    valid_until: ''
  };

  showTaxModal = false;
  taxForm = {
    country: '',
    state: 'All',
    tax_name: '',
    tax_rate: 16,
    status: 'active'
  };

  testNotif = {
    channel: 'WHATSAPP',
    target: 'CUSTOMER',
    recipient: '',
    recipientName: '',
    message: ''
  };
  isSendingNotif = false;

  myIcons = {
    Search, Plus, CheckCircle2, XCircle, Clock, WalletCards, 
    FileText, Activity, CreditCard, Users, Shield, Percent, Receipt, RefreshCcw, Printer, Download, X,
    Key, Settings, ToggleLeft, ToggleRight, Landmark, Smartphone, Globe,
    MessageSquare, Send, Mail, Bell
  };

  ngOnInit() {
    this.loadDataForTab(this.activeTab);
    void this.preloadApprovalsCount();
  }

  private async preloadApprovalsCount() {
    const res = await this.backend.getPendingApprovals();
    if (res && res.ok) {
      this.pendingApprovals = res.transactions || [];
      this.cdr.detectChanges();
    }
  }

  private showSuccess(msg: string) {
    this.actionErrorMsg = '';
    this.gatewayActionMsg = msg;
    this.cdr.detectChanges();
    setTimeout(() => {
      this.gatewayActionMsg = '';
      this.cdr.detectChanges();
    }, 4000);
  }

  private showError(msg: string) {
    this.gatewayActionMsg = '';
    this.actionErrorMsg = msg;
    this.cdr.detectChanges();
    setTimeout(() => {
      this.actionErrorMsg = '';
      this.cdr.detectChanges();
    }, 5000);
  }

  setTab(tab: any) {
    this.activeTab = tab;
    this.txPage = 1;
    this.notifPage = 1;
    this.invoicesPage = 1;
    this.approvalsPage = 1;
    this.couponsPage = 1;
    this.taxPage = 1;
    this.walletPage = 1;
    this.loadDataForTab(tab);
  }

  async openInvoiceModal(inv: any) {
    if (inv?.invoice_number || inv?.id) {
      const detail = await this.backend.getInvoiceDetail(inv.invoice_number || inv.id);
      if (detail?.ok && detail.invoice) {
        this.selectedInvoiceForModal = detail.invoice;
        this.cdr.detectChanges();
        return;
      }
    }
    this.selectedInvoiceForModal = inv;
    this.cdr.detectChanges();
  }

  closeInvoiceModal() {
    this.selectedInvoiceForModal = null;
    this.cdr.detectChanges();
  }

  getModalLineItems(): any[] {
    const inv = this.selectedInvoiceForModal;
    if (!inv) return [];
    if (Array.isArray(inv.line_items) && inv.line_items.length > 0) {
      return inv.line_items;
    }
    const subtotal = Number(inv.subtotal ?? inv.total_numeric ?? inv.total ?? 0);
    return [
      {
        description: `${inv.plan_name || inv.plan || 'Enterprise Cloud Subscription'} (${inv.billing_cycle || 'monthly'})`,
        quantity: 1,
        unitPrice: subtotal,
        total: subtotal
      }
    ];
  }

  printInvoice() {
    window.print();
  }

  openEditGateway(gw: any) {
    this.editingGateway = JSON.parse(JSON.stringify(gw));
  }

  closeEditGateway() {
    this.editingGateway = null;
  }

  async toggleGateway(gw: any) {
    const res = await this.backend.togglePaymentGateway(gw.id);
    if (res && res.ok) {
      gw.enabled = res.gateway.enabled;
      this.showSuccess(res.message);
    } else {
      this.showError(res?.message || 'Failed to toggle gateway');
    }
  }

  async saveGateway() {
    if (!this.editingGateway) return;
    const res = await this.backend.updatePaymentGateway(this.editingGateway.id, this.editingGateway);
    if (res && res.ok) {
      this.showSuccess(`${this.editingGateway.name} updated successfully!`);
      this.editingGateway = null;
      this.loadDataForTab('gateways');
    } else {
      this.showError(res?.message || 'Failed to update gateway');
    }
  }

  async loadDataForTab(tab: string) {
    this.isLoading = true;
    this.cdr.detectChanges();
    try {
      if (tab === 'gateways') {
        const res = await this.backend.getPaymentGateways();
        if (res && res.ok) this.gateways = res.gateways || [];
        const txRes = await this.backend.getPaymentTransactions();
        if (txRes && txRes.ok) this.transactions = txRes.transactions || [];
      } else if (tab === 'invoices') {
        const res = await this.backend.getInvoices(100, 0);
        if (res && res.ok) {
          this.invoices = res.invoices || [];
          this.invoiceSummary = res.summary || null;
        }
      } else if (tab === 'approvals') {
        const res = await this.backend.getPendingApprovals();
        if (res && res.ok) this.pendingApprovals = res.transactions || [];
      } else if (tab === 'wallet') {
        const tid = this.walletTenantId.trim();
        const res = await this.backend.getWalletBalance(tid);
        if (res && res.ok) {
          this.walletBalance = res;
          this.walletTenantId = res.tenantId || tid;
          this.walletHistory = res.ledger || res.transactions || [];
        } else {
          this.showError(res?.message || 'Unable to load wallet balance.');
        }
      } else if (tab === 'coupons') {
        const res = await this.backend.getCoupons();
        if (res && res.ok) this.coupons = res.coupons || [];
      } else if (tab === 'notifications') {
        const [provRes, logsRes] = await Promise.all([
          this.backend.getNotificationProviders(),
          this.backend.getNotificationLogs()
        ]);
        if (provRes && provRes.ok) this.notificationProviders = provRes.providers || null;
        if (logsRes && logsRes.ok) {
          this.notificationLogs = logsRes.logs || [];
          this.notificationSummary = logsRes.summary || null;
        }
      } else if (tab === 'tax') {
        const res = await this.backend.getTaxRules();
        if (res && res.ok) this.taxRules = res.rules || [];
      }
    } finally {
      this.isLoading = false;
      this.cdr.detectChanges();
    }
  }

  // --- INVOICE GENERATION & CANCELLATION ---
  openCreateInvoiceModal() {
    this.invoiceForm = {
      tenantId: '',
      clientName: '',
      customerEmail: '',
      planName: 'Enterprise Software Suite',
      billingCycle: 'monthly',
      amount: 15000,
      currency: 'PKR',
      couponCode: '',
      country: 'Pakistan',
      state: 'All',
      notes: ''
    };
    this.showInvoiceCreateModal = true;
  }

  async submitCreateInvoice() {
    if (this.isSubmittingModal) return;
    if (!this.invoiceForm.clientName.trim() && !this.invoiceForm.tenantId.trim()) {
      this.showError('Client Name or Tenant ID is required to generate an invoice.');
      return;
    }
    this.isSubmittingModal = true;
    try {
      const res = await this.backend.generateInvoice(this.invoiceForm);
      if (res && res.ok) {
        this.showInvoiceCreateModal = false;
        this.showSuccess(res.message || 'Invoice generated successfully.');
        await this.loadDataForTab('invoices');
      } else {
        this.showError(res?.message || 'Failed to generate invoice.');
      }
    } finally {
      this.isSubmittingModal = false;
      this.cdr.detectChanges();
    }
  }

  async cancelInvoiceRecord(inv: any) {
    const ref = inv?.invoice_number || inv?.id;
    if (!ref) return;
    const res = await this.backend.cancelInvoice(ref);
    if (res && res.ok) {
      this.showSuccess(res.message || `Invoice ${ref} cancelled.`);
      await this.loadDataForTab('invoices');
    } else {
      this.showError(res?.message || 'Failed to cancel invoice.');
    }
  }

  // --- APPROVALS & REJECTIONS ---
  async approvePayment(transactionId: string) {
    const res = await this.backend.approvePayment(transactionId);
    if (res && res.ok) {
      this.showSuccess(res.message || 'Payment approved and tenant activated.');
      await this.loadDataForTab('approvals');
    } else {
      this.showError(res?.message || 'Failed to approve payment.');
    }
  }

  openRejectModal(txn: any) {
    this.rejectingTxn = txn;
    this.rejectReason = 'Bank slip / payment reference could not be verified.';
  }

  async submitRejectPayment() {
    if (!this.rejectingTxn || this.isSubmittingModal) return;
    this.isSubmittingModal = true;
    try {
      const res = await this.backend.rejectPayment(this.rejectingTxn.id, this.rejectReason);
      if (res && res.ok) {
        this.rejectingTxn = null;
        this.showSuccess(res.message || 'Payment rejected and invoice marked REJECTED.');
        await this.loadDataForTab('approvals');
      } else {
        this.showError(res?.message || 'Failed to reject payment.');
      }
    } finally {
      this.isSubmittingModal = false;
      this.cdr.detectChanges();
    }
  }

  // --- WALLET OPERATIONS ---
  async loadWalletForTenant() {
    await this.loadDataForTab('wallet');
  }

  openWalletModal(mode: 'deposit' | 'deduct') {
    this.walletModalMode = mode;
    this.walletForm = {
      tenantId: this.walletTenantId || this.walletBalance?.tenantId || 'tenant-root-platform',
      amount: mode === 'deposit' ? 5000 : 1000,
      currency: this.walletBalance?.currency || 'PKR',
      reference: mode === 'deposit' ? 'Manual SuperAdmin Credit' : 'Manual Service Adjustment'
    };
  }

  async submitWalletAdjustment() {
    if (!this.walletModalMode || this.isSubmittingModal) return;
    const amt = Number(this.walletForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      this.showError('Amount must be greater than zero.');
      return;
    }
    this.isSubmittingModal = true;
    try {
      const res = this.walletModalMode === 'deposit'
        ? await this.backend.depositWallet({
            tenantId: this.walletForm.tenantId.trim(),
            amount: amt,
            currency: this.walletForm.currency,
            reference: this.walletForm.reference
          })
        : await this.backend.deductWallet({
            tenantId: this.walletForm.tenantId.trim(),
            amount: amt,
            reference: this.walletForm.reference
          });
      if (res && res.ok) {
        this.walletModalMode = null;
        this.walletTenantId = res.tenantId || this.walletForm.tenantId;
        this.showSuccess(res.message || 'Wallet updated successfully.');
        await this.loadDataForTab('wallet');
      } else {
        this.showError(res?.message || 'Wallet transaction failed.');
      }
    } finally {
      this.isSubmittingModal = false;
      this.cdr.detectChanges();
    }
  }

  // --- COUPON OPERATIONS ---
  openCreateCouponModal() {
    this.couponForm = {
      code: '',
      type: 'percentage',
      value: 15,
      currency: 'PKR',
      max_uses: 100,
      min_amount: 0,
      valid_until: ''
    };
    this.showCouponModal = true;
  }

  async submitCreateCoupon() {
    if (this.isSubmittingModal) return;
    if (!this.couponForm.code.trim()) {
      this.showError('Coupon code is required.');
      return;
    }
    this.isSubmittingModal = true;
    try {
      const res = await this.backend.createCoupon(this.couponForm);
      if (res && res.ok) {
        this.showCouponModal = false;
        this.showSuccess(res.message || 'Coupon created.');
        await this.loadDataForTab('coupons');
      } else {
        this.showError(res?.message || 'Failed to create coupon.');
      }
    } finally {
      this.isSubmittingModal = false;
      this.cdr.detectChanges();
    }
  }

  async toggleCouponStatus(coupon: any) {
    const res = await this.backend.toggleCoupon({ id: coupon.id, code: coupon.code });
    if (res && res.ok) {
      this.showSuccess(res.message || `Coupon ${coupon.code} updated.`);
      await this.loadDataForTab('coupons');
    } else {
      this.showError(res?.message || 'Failed to update coupon status.');
    }
  }

  // --- TAX RULE OPERATIONS ---
  openCreateTaxModal() {
    this.taxForm = {
      country: '',
      state: 'All',
      tax_name: '',
      tax_rate: 16,
      status: 'active'
    };
    this.showTaxModal = true;
  }

  async submitCreateTaxRule() {
    if (this.isSubmittingModal) return;
    if (!this.taxForm.country.trim() || !this.taxForm.tax_name.trim()) {
      this.showError('Country and Tax Name are required.');
      return;
    }
    this.isSubmittingModal = true;
    try {
      const res = await this.backend.saveTaxRule(this.taxForm);
      if (res && res.ok) {
        this.showTaxModal = false;
        this.showSuccess(res.message || 'Tax rule saved.');
        await this.loadDataForTab('tax');
      } else {
        this.showError(res?.message || 'Failed to save tax rule.');
      }
    } finally {
      this.isSubmittingModal = false;
      this.cdr.detectChanges();
    }
  }

  async toggleTaxRuleStatus(tax: any) {
    const res = await this.backend.toggleTaxRule(tax.id);
    if (res && res.ok) {
      this.showSuccess(res.message || 'Tax rule updated.');
      await this.loadDataForTab('tax');
    } else {
      this.showError(res?.message || 'Failed to toggle tax rule.');
    }
  }

  async sendTestNotification() {
    if (!this.testNotif.recipient || !this.testNotif.message) {
      this.showError('Please provide recipient number/email and message text.');
      return;
    }
    this.isSendingNotif = true;
    try {
      const res = await this.backend.sendTestNotification(this.testNotif);
      if (res && res.ok) {
        this.showSuccess(res.message || 'Message dispatched.');
        this.testNotif.message = '';
      } else {
        this.showError(res?.message || 'Failed to dispatch notification.');
      }
      await this.loadDataForTab('notifications');
    } finally {
      this.isSendingNotif = false;
      this.cdr.detectChanges();
    }
  }
}
