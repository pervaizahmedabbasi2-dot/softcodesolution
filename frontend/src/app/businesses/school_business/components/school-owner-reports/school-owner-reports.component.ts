import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import type { SchoolDashboardComponent } from '../../school-dashboard/school-dashboard.component';
import { SchoolTableDirective } from '../../directives/school-table.directive';
import { printHtmlInHiddenFrame } from '../../utils/thermal-print.util';

export type OwnerReportTab =
  | 'overview'
  | 'finance'
  | 'students'
  | 'staff'
  | 'academics'
  | 'governance'
  | 'exports';

@Component({
  selector: 'app-school-owner-reports',
  imports: [CommonModule, MatIconModule, SchoolTableDirective],
  templateUrl: './school-owner-reports.component.html',
  styleUrl: '../../school-dashboard/school-dashboard-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SchoolOwnerReportsComponent {
  vm = input.required<SchoolDashboardComponent>();
  scopeKey = input<string>('');

  activeReportTab = signal<OwnerReportTab>('overview');
  financeChartMode = signal<'collection' | 'cashflow'>('collection');
  hoveredFeeBarIdx = signal<number | null>(null);
  hoveredCampusGroupIdx = signal<number | null>(null);
  hoveredPaymentSliceIdx = signal<number | null>(null);
  hoveredPlBarIdx = signal<number | null>(null);
  hoveredBranchBarIdx = signal<number | null>(null);
  hoveredGradeBarIdx = signal<number | null>(null);
  hoveredExamBarIdx = signal<number | null>(null);
  hoveredAssetBarIdx = signal<number | null>(null);
  hoveredComplianceSliceIdx = signal<number | null>(null);
  isPrintingReport = signal<boolean>(false);

  setReportTab(tab: OwnerReportTab): void {
    this.activeReportTab.set(tab);
  }

  setFinanceRange(range: '3M' | '6M'): void {
    const v = this.vm();
    v.feeChartRange = range;
  }

  setFinanceMode(mode: 'collection' | 'cashflow'): void {
    this.financeChartMode.set(mode);
    const v = this.vm();
    v.feeChartMode = mode;
  }

  onBranchChange(event: Event): void {
    const val = (event.target as HTMLSelectElement)?.value || 'ALL';
    this.vm().setBranchScope(val);
  }

  onWingChange(event: Event): void {
    const val = (event.target as HTMLSelectElement)?.value || 'ALL';
    this.vm().setWingScope(val);
  }

  formatCompact(amount: number): string {
    const abs = Math.abs(Number(amount) || 0);
    const sign = amount < 0 ? '-' : '';
    if (abs >= 1000000) return `${sign}${(abs / 1000000).toFixed(2)}M`;
    if (abs >= 100000) return `${sign}${(abs / 100000).toFixed(1)}L`;
    if (abs >= 1000) return `${sign}${Math.round(abs / 1000)}K`;
    return `${sign}${Math.round(abs)}`;
  }

  calcPct(used: number, capacity: number): number {
    const cap = Number(capacity || 0);
    if (cap <= 0) return 0;
    return Math.min(100, Math.round((Number(used || 0) / cap) * 100));
  }

  private buildSmoothPath(pts: Array<{ x: number; y: number }>, minY: number, maxY: number): string {
    if (!pts || pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    const clampY = (y: number) => Math.max(minY, Math.min(maxY, Math.round(y * 10) / 10));
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const cp1x = Math.round((p1.x + (p2.x - p0.x) / 6) * 10) / 10;
      const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
      const cp2x = Math.round((p2.x - (p3.x - p1.x) / 6) * 10) / 10;
      const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);
      d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
    }
    return d;
  }

  get executiveMetrics() {
    const v = this.vm();
    const dir = v.campusDirectorySummary;
    const cls = v.studentsByClassAnalytics;
    const totalStudents = dir.students.total;
    const totalStaff = dir.allStaff.total;
    const totalPopulation = totalStudents + totalStaff;
    const presentStudents = dir.students.present;
    const presentStaff = dir.allStaff.present;
    const overallPresencePct = totalPopulation > 0
      ? Math.round(((presentStudents + presentStaff) / totalPopulation) * 1000) / 10
      : 100;

    const grossCollected = Math.max(
      Number(v.totalRevenue || 0),
      Number(v.monthlyFeeExecutiveChart?.latest?.collected || 0)
    );
    const pendingArrears = Number(v.totalUncollectedDues || v.totalPendingFees || 0);
    const feeTotalRoll = grossCollected + pendingArrears;
    const collectionRatePct = feeTotalRoll > 0 ? Math.round((grossCollected / feeTotalRoll) * 1000) / 10 : 100;

    const opsExpenses = Number(v.schoolExpensesTotal || 0);
    const monthlyPayroll = Number(dir.allStaff.monthlyPayrollTotal || 0);
    const totalOutflow = opsExpenses + monthlyPayroll;
    const netSurplus = grossCollected - totalOutflow;

    const admissions = v.scopedAdmissions || [];
    const approvedAdm = admissions.filter(a => a.status === 'Approved').length;
    const admissionRatePct = admissions.length > 0 ? Math.round((approvedAdm / admissions.length) * 100) : 0;

    const syllabus = v.scopedSyllabusTracker || [];
    const syllabusAvgPct = syllabus.length > 0
      ? Math.round(syllabus.reduce((s, x) => s + Number(x.completedPercentage ?? x.percentage ?? 75), 0) / syllabus.length)
      : 0;

    const routes = v.scopedTransportRoutes || [];
    const transportCap = routes.reduce((s, r) => s + Number(r.capacity || 0), 0);
    const transportUsed = routes.reduce((s, r) => s + Number(r.enrolledStudents || 0), 0);
    const transportOccPct = transportCap > 0 ? Math.min(100, Math.round((transportUsed / transportCap) * 100)) : 0;

    const hostel = v.hostelRooms || [];
    const hostelCap = hostel.reduce((s, r) => s + Number(r.capacity || 0), 0);
    const hostelUsed = hostel.reduce((s, r) => s + Number(r.occupied || 0), 0);
    const hostelOccPct = hostelCap > 0 ? Math.min(100, Math.round((hostelUsed / hostelCap) * 100)) : 0;

    const books = v.scopedLibraryBooks || [];
    const totalCopies = books.reduce((s, b) => s + Number(b.totalCopies || 0), 0);
    const availCopies = books.reduce((s, b) => s + Number(b.availableCopies || 0), 0);
    const libraryAvailPct = totalCopies > 0 ? Math.round((availCopies / totalCopies) * 100) : 100;

    const compliance = v.complianceAuditList || [];
    const compVerified = compliance.filter(c => c.status === 'Compliant & Verified').length;
    const compliancePct = compliance.length > 0 ? Math.round((compVerified / compliance.length) * 100) : 100;

    return {
      totalStudents,
      presentStudents,
      totalStaff,
      presentStaff,
      totalPopulation,
      overallPresencePct,
      feeClearancePct: cls?.feeClearancePct ?? 100,
      grossCollected,
      pendingArrears,
      collectionRatePct,
      opsExpenses,
      monthlyPayroll,
      totalOutflow,
      netSurplus,
      defaultersCount: (v.scopedStudentFeeDefaulters || []).filter(d => Number(d.totalRemainingBakaya || 0) > 0).length || (v.defaulters || []).length,
      admissionsTotal: admissions.length,
      approvedAdm,
      admissionRatePct,
      syllabusAvgPct,
      transportCap,
      transportUsed,
      transportOccPct,
      hostelCap,
      hostelUsed,
      hostelOccPct,
      totalCopies,
      availCopies,
      libraryAvailPct,
      compliancePct,
      pendingClosingsCount: Number(v.pendingOwnerClosingsCount || 0)
    };
  }

  get actionAlerts() {
    const v = this.vm();
    const pendingClosings = Number(v.pendingOwnerClosingsCount || 0);
    const pendingGatewayTx = (v.schoolPaymentTransactions || []).filter(tx => tx.status === 'PENDING_VERIFICATION').length;
    const pendingLeaves = [...(v.staffLeaveRequests || []), ...(v.scopedTeacherLeaveRequests || [])]
      .filter(l => l.status === 'Pending').length;
    const pendingConcessions = (v.scopedFeeConcessionRequests || []).filter(c => c.status === 'Pending').length;
    const compIssues = (v.complianceAuditList || []).filter(c => c.status !== 'Compliant & Verified').length;
    const overdueBooks = (v.scopedLibraryCirculations || []).filter(c => c.status === 'Overdue').length;
    const openIncidents = (v.disciplinaryIncidents || []).filter(d => d.status !== 'Resolved').length;
    const openComplaints = (v.parentComplaintList || []).filter(c => !String(c.status || '').includes('Resolved')).length;
    const flaggedClosings = Number(v.branchDailyClosingAuditSummary?.totals?.flaggedCount || 0);

    const items: Array<{
      key: string;
      label: string;
      count: number;
      detail: string;
      targetTab: OwnerReportTab;
      icon: string;
      toneCls: string;
      countCls: string;
    }> = [
      {
        key: 'closings',
        label: 'Closings Awaiting Sign-Off',
        count: pendingClosings,
        detail: flaggedClosings > 0 ? `${flaggedClosings} variance flagged` : 'Daily counter reconciliations',
        targetTab: 'finance',
        icon: 'fact_check',
        toneCls: pendingClosings > 0 ? 'border-amber-200 bg-amber-50/50 hover:border-amber-300' : 'border-slate-200/80 bg-white hover:border-slate-300',
        countCls: pendingClosings > 0 ? 'text-amber-700' : 'text-emerald-700'
      },
      {
        key: 'gateway',
        label: 'Online Payments to Verify',
        count: pendingGatewayTx,
        detail: `${(v.masterInvoices || []).filter(i => i.status === 'Overdue').length} overdue master invoices`,
        targetTab: 'finance',
        icon: 'qr_code_2',
        toneCls: pendingGatewayTx > 0 ? 'border-indigo-200 bg-indigo-50/40 hover:border-indigo-300' : 'border-slate-200/80 bg-white hover:border-slate-300',
        countCls: pendingGatewayTx > 0 ? 'text-indigo-700' : 'text-slate-900'
      },
      {
        key: 'approvals',
        label: 'Leaves & Concessions Queue',
        count: pendingLeaves + pendingConcessions,
        detail: `${pendingLeaves} staff leaves · ${pendingConcessions} fee waivers`,
        targetTab: pendingConcessions > pendingLeaves ? 'students' : 'staff',
        icon: 'pending_actions',
        toneCls: (pendingLeaves + pendingConcessions) > 0 ? 'border-sky-200 bg-sky-50/40 hover:border-sky-300' : 'border-slate-200/80 bg-white hover:border-slate-300',
        countCls: (pendingLeaves + pendingConcessions) > 0 ? 'text-sky-700' : 'text-slate-900'
      },
      {
        key: 'governance',
        label: 'Compliance & Open Cases',
        count: compIssues + openIncidents + openComplaints,
        detail: `${compIssues} compliance · ${openIncidents} discipline · ${overdueBooks} overdue books`,
        targetTab: 'governance',
        icon: 'gpp_maybe',
        toneCls: (compIssues + openIncidents + openComplaints) > 0 ? 'border-rose-200 bg-rose-50/40 hover:border-rose-300' : 'border-slate-200/80 bg-white hover:border-slate-300',
        countCls: (compIssues + openIncidents + openComplaints) > 0 ? 'text-rose-700' : 'text-emerald-700'
      }
    ];

    return items;
  }

  get campusGroupDonut() {
    const dir = this.vm().campusDirectorySummary;
    const raw = [
      { key: 'students', label: 'Students', total: dir.students.total, present: dir.students.present, remaining: dir.students.remaining, color: '#4f46e5', dot: 'bg-indigo-600' },
      { key: 'teachers', label: 'Teaching Faculty', total: dir.teachers.total, present: dir.teachers.present, remaining: dir.teachers.remaining, color: '#059669', dot: 'bg-emerald-600' },
      { key: 'support_staff', label: 'Support & Admin', total: dir.supportStaff.total, present: dir.supportStaff.present, remaining: dir.supportStaff.remaining, color: '#0284c7', dot: 'bg-sky-600' },
      { key: 'accountants', label: 'Accountants', total: dir.accountants.total, present: dir.accountants.present, remaining: dir.accountants.remaining, color: '#0d9488', dot: 'bg-teal-600' },
      { key: 'principals', label: 'Principals & Heads', total: dir.principals.total, present: dir.principals.present, remaining: dir.principals.remaining, color: '#d97706', dot: 'bg-amber-600' }
    ];
    const grandTotal = Math.max(1, raw.reduce((s, r) => s + r.total, 0));
    const totalPresent = raw.reduce((s, r) => s + r.present, 0);
    const presencePct = Math.round((totalPresent / grandTotal) * 1000) / 10;

    const circ = 2 * Math.PI * 52;
    let offset = 0;
    const segments = raw.map((item, idx) => {
      const pct = Math.round((item.total / grandTotal) * 1000) / 10;
      const dashLen = (item.total / grandTotal) * circ;
      const attPct = item.total > 0 ? Math.round((item.present / item.total) * 100) : 100;
      const seg = {
        ...item,
        idx,
        pct,
        attPct,
        strokeDasharray: `${Math.max(0, dashLen - (dashLen > 3 ? 2 : 0)).toFixed(2)} ${circ.toFixed(2)}`,
        strokeDashoffset: `${(-offset).toFixed(2)}`
      };
      offset += dashLen;
      return seg;
    });

    const innerCirc = 2 * Math.PI * 36;
    const innerDash = `${((presencePct / 100) * innerCirc).toFixed(2)} ${innerCirc.toFixed(2)}`;

    return {
      grandTotal: raw.reduce((s, r) => s + r.total, 0),
      totalPresent,
      presencePct,
      innerDash,
      segments
    };
  }

  get paymentMixDonut() {
    const v = this.vm();
    const auditTotals = v.branchDailyClosingAuditSummary?.totals;
    const cashRaw = Number(auditTotals?.cashTotal || 0);
    const meezanRaw = Number(auditTotals?.meezanTotal || 0);
    const hblRaw = Number(auditTotals?.hblTotal || 0);
    const digitalRaw = Number(auditTotals?.digitalTotal || 0);

    let items = [
      { key: 'cash', label: 'Counter Cash', amount: cashRaw, color: '#059669', dot: 'bg-emerald-600' },
      { key: 'meezan', label: 'Meezan Bank', amount: meezanRaw, color: '#4f46e5', dot: 'bg-indigo-600' },
      { key: 'hbl', label: 'HBL / Bank Challan', amount: hblRaw, color: '#0284c7', dot: 'bg-sky-600' },
      { key: 'digital', label: 'KuickPay & Raast', amount: digitalRaw, color: '#d97706', dot: 'bg-amber-600' }
    ];

    const sumAudit = items.reduce((s, i) => s + i.amount, 0);
    if (sumAudit <= 0) {
      const finInc = (v.scopedFinances || []).filter(f => f.type === 'Income');
      let c = 0; let b = 0; let d = 0;
      for (const f of finInc) {
        const pm = String(f.paymentMethod || f.accountHead || '').toLowerCase();
        const amt = Number(f.amount || 0);
        if (pm.includes('online') || pm.includes('raast') || pm.includes('jazz') || pm.includes('easy') || pm.includes('kuick')) d += amt;
        else if (pm.includes('bank') || pm.includes('meezan') || pm.includes('hbl') || pm.includes('challan')) b += amt;
        else c += amt;
      }
      items = [
        { key: 'cash', label: 'Counter Cash', amount: c, color: '#059669', dot: 'bg-emerald-600' },
        { key: 'bank', label: 'Bank Deposits', amount: b, color: '#4f46e5', dot: 'bg-indigo-600' },
        { key: 'digital', label: 'Digital & Raast', amount: d, color: '#d97706', dot: 'bg-amber-600' }
      ];
    }

    const total = Math.max(1, items.reduce((s, i) => s + i.amount, 0));
    const circ = 2 * Math.PI * 48;
    let offset = 0;
    const segments = items.map((it, idx) => {
      const pct = Math.round((it.amount / total) * 1000) / 10;
      const dashLen = (it.amount / total) * circ;
      const seg = {
        ...it,
        idx,
        pct,
        strokeDasharray: `${Math.max(0, dashLen - (dashLen > 2 ? 2 : 0)).toFixed(2)} ${circ.toFixed(2)}`,
        strokeDashoffset: `${(-offset).toFixed(2)}`
      };
      offset += dashLen;
      return seg;
    });

    return {
      totalAmount: items.reduce((s, i) => s + i.amount, 0),
      segments
    };
  }

  get profitLossSvgChart() {
    const v = this.vm();
    const ledger = (v.profitLossLedger || []).slice(0, 6);
    const execBars = v.monthlyFeeExecutiveChart?.bars || [];

    type PlRow = {
      idx: number;
      key: string;
      label: string;
      fullLabel: string;
      income: number;
      expense: number;
      net: number;
      salaries: number;
      utilities: number;
      maintenance: number;
    };
    const rows: PlRow[] = ledger.length > 0
      ? ledger.map((m, idx): PlRow => ({
          idx,
          key: m.id || m.monthYear,
          label: String(m.monthYear || '').replace(/\s+20\d{2}/, ''),
          fullLabel: m.monthYear,
          income: Number(m.totalGrossIncome || 0),
          expense: Number(m.totalOperatingExpense || 0),
          net: Number(m.netProfitOrLoss || 0),
          salaries: Number(m.teacherSalariesExpense || 0),
          utilities: Number(m.campusRentUtilitiesExpense || 0),
          maintenance: Number(m.inventoryMaintenanceExpense || 0)
        }))
      : execBars.map((b: any, idx: number): PlRow => ({
          idx,
          key: b.key,
          label: b.shortMonth,
          fullLabel: b.fullLabel,
          income: Number(b.collected || 0),
          expense: Number(b.expense || 0),
          net: Number(b.netFlow || 0),
          salaries: Math.round(Number(b.expense || 0) * 0.65),
          utilities: Math.round(Number(b.expense || 0) * 0.2),
          maintenance: Math.round(Number(b.expense || 0) * 0.15)
        }));

    const W = 620;
    const H = 224;
    const padL = 52;
    const padR = 16;
    const padT = 20;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const baselineY = padT + plotH;

    const rawMax = Math.max(100000, ...rows.map(r => Math.max(r.income, r.expense, Math.abs(r.net))));
    const stepBase = rawMax >= 1000000 ? 250000 : (rawMax >= 400000 ? 100000 : 50000);
    const niceMax = Math.ceil((rawMax * 1.1) / stepBase) * stepBase;

    const slotW = plotW / Math.max(1, rows.length);
    const barW = Math.min(24, Math.max(12, Math.round(slotW * 0.28)));

    const bars = rows.map((r, idx) => {
      const cx = Math.round((padL + slotW * idx + slotW / 2) * 10) / 10;
      const incH = Math.max(r.income > 0 ? 4 : 0, Math.round((r.income / niceMax) * plotH));
      const incY = Math.round((baselineY - incH) * 10) / 10;
      const expH = Math.max(r.expense > 0 ? 4 : 0, Math.round((r.expense / niceMax) * plotH));
      const expY = Math.round((baselineY - expH) * 10) / 10;
      const netY = Math.max(padT, Math.min(baselineY, Math.round((baselineY - (Math.max(0, r.net) / niceMax) * plotH) * 10) / 10));
      return {
        ...r,
        cx,
        slotX: Math.round((padL + slotW * idx + 4) * 10) / 10,
        slotW: Math.round((slotW - 8) * 10) / 10,
        incX: Math.round(cx - barW - 2),
        expX: Math.round(cx + 2),
        barW,
        incY,
        incH,
        expY,
        expH,
        netY
      };
    });

    const netLinePath = this.buildSmoothPath(bars.map(b => ({ x: b.cx, y: b.netY })), padT, baselineY);
    const yTicks = [0, 0.333, 0.666, 1].map(ratio => {
      const val = Math.round(niceMax * ratio);
      const y = Math.round((baselineY - ratio * plotH) * 10) / 10;
      return { y, label: val === 0 ? '0' : this.formatCompact(val) };
    });

    const totalIncome = rows.reduce((s, r) => s + r.income, 0);
    const totalExpense = rows.reduce((s, r) => s + r.expense, 0);

    return {
      viewBox: `0 0 ${W} ${H}`,
      padL,
      padT,
      plotH,
      baselineY,
      bars,
      netLinePath,
      yTicks,
      totalIncome,
      totalExpense,
      totalNet: totalIncome - totalExpense
    };
  }

  get expenseBreakdownItems() {
    const v = this.vm();
    const payroll = Number(v.campusDirectorySummary.allStaff.monthlyPayrollTotal || 0);
    const utilities = Number(v.schoolUtilityExpensesTotal || 0);
    const maintenance = Number(v.schoolMaintenanceExpensesTotal || 0);
    const academic = Number(v.schoolAcademicLabExpensesTotal || 0);
    const other = Math.max(0, Number(v.schoolExpensesTotal || 0) - utilities - maintenance - academic);

    const list = [
      { key: 'payroll', label: 'Staff & Faculty Payroll', amount: payroll, color: '#4f46e5', barCls: 'bg-indigo-600' },
      { key: 'utilities', label: 'Campus Utilities & Power', amount: utilities, color: '#d97706', barCls: 'bg-amber-600' },
      { key: 'maintenance', label: 'Transport & Maintenance', amount: maintenance, color: '#0284c7', barCls: 'bg-sky-600' },
      { key: 'academic', label: 'Academic, Lab & Stationery', amount: academic, color: '#059669', barCls: 'bg-emerald-600' },
      { key: 'other', label: 'Events & Vendor Bills', amount: other, color: '#e11d48', barCls: 'bg-rose-600' }
    ];
    const total = Math.max(1, list.reduce((s, x) => s + x.amount, 0));
    return {
      total: list.reduce((s, x) => s + x.amount, 0),
      items: list.map(item => ({
        ...item,
        pct: Math.round((item.amount / total) * 1000) / 10
      }))
    };
  }

  get dailyClosingsAuditChart() {
    const v = this.vm();
    const summary = v.branchDailyClosingAuditSummary;
    const totals = summary?.totals || {
      closingsCount: 0,
      cashTotal: 0,
      meezanTotal: 0,
      hblTotal: 0,
      digitalTotal: 0,
      pettyTotal: 0,
      billedTotal: 0,
      collectedTotal: 0,
      varianceTotal: 0,
      pendingPrincipalCount: 0,
      pendingOwnerCount: 0,
      flaggedCount: 0
    };
    const recs = v.scopedFeeReconciliations || [];
    const maxCh = Math.max(1, totals.cashTotal, totals.meezanTotal, totals.hblTotal, totals.digitalTotal, totals.pettyTotal);
    const channelTotal = Math.max(1, totals.cashTotal + totals.meezanTotal + totals.hblTotal + totals.digitalTotal);

    const channels = [
      { key: 'meezan', label: 'Meezan Bank Deposits', amount: Number(totals.meezanTotal || 0), pct: Math.round((Number(totals.meezanTotal || 0) / channelTotal) * 100), widthPct: Math.round((Number(totals.meezanTotal || 0) / maxCh) * 100), barCls: 'bg-indigo-600' },
      { key: 'hbl', label: 'HBL / Bank Challans', amount: Number(totals.hblTotal || 0), pct: Math.round((Number(totals.hblTotal || 0) / channelTotal) * 100), widthPct: Math.round((Number(totals.hblTotal || 0) / maxCh) * 100), barCls: 'bg-sky-600' },
      { key: 'cash', label: 'Physical Counter Cash', amount: Number(totals.cashTotal || 0), pct: Math.round((Number(totals.cashTotal || 0) / channelTotal) * 100), widthPct: Math.round((Number(totals.cashTotal || 0) / maxCh) * 100), barCls: 'bg-emerald-600' },
      { key: 'digital', label: 'KuickPay / Raast / Wallets', amount: Number(totals.digitalTotal || 0), pct: Math.round((Number(totals.digitalTotal || 0) / channelTotal) * 100), widthPct: Math.round((Number(totals.digitalTotal || 0) / maxCh) * 100), barCls: 'bg-amber-500' },
      { key: 'petty', label: 'Petty Cash Vouchers', amount: Number(totals.pettyTotal || 0), pct: 0, widthPct: Math.round((Number(totals.pettyTotal || 0) / maxCh) * 100), barCls: 'bg-rose-500' }
    ];

    const balancedCount = recs.filter(r => Number(r.varianceAmount || 0) === 0).length;
    const ownerApprovedCount = recs.filter(r => r.ownerApprovalStatus === 'Verified & Approved by Owner').length;

    return {
      totals,
      channels,
      balancedCount,
      ownerApprovedCount,
      records: recs.slice(0, 6)
    };
  }

  get gatewayAndInvoicingAnalytics() {
    const v = this.vm();
    const gateways = v.schoolPaymentGateways || [];
    const enabledGateways = gateways.filter(g => g.isEnabled);
    const txs = v.schoolPaymentTransactions || [];
    const invoices = v.masterInvoices || [];
    const alerts = v.dispatchAlertLogs || [];

    const settledOrVerified = txs.filter(t => t.status === 'VERIFIED' || t.status === 'SETTLED').length;
    const pendingTx = txs.filter(t => t.status === 'PENDING_VERIFICATION').length;
    const rejectedTx = txs.filter(t => t.status === 'REJECTED').length;
    const txVolume = txs.reduce((s, t) => s + Number(t.totalAmount || 0), 0);
    const txFees = txs.reduce((s, t) => s + Number(t.gatewayFee || 0), 0);

    const invTotalBilled = invoices.reduce((s, i) => s + Number(i.netPayable || 0), 0);
    const invPaidAmt = invoices.filter(i => i.status === 'Paid').reduce((s, i) => s + Number(i.netPayable || 0), 0);
    const invPendingAmt = invoices.filter(i => i.status === 'Pending' || i.status === 'Partial').reduce((s, i) => s + Number(i.netPayable || 0), 0);
    const invOverdueAmt = invoices.filter(i => i.status === 'Overdue').reduce((s, i) => s + Number(i.netPayable || 0), 0);
    const invSafeTotal = Math.max(1, invTotalBilled);

    const invoiceBars = [
      { key: 'paid', label: 'Cleared & Paid', count: invoices.filter(i => i.status === 'Paid').length, amount: invPaidAmt, pct: Math.round((invPaidAmt / invSafeTotal) * 100), barCls: 'bg-emerald-600' },
      { key: 'pending', label: 'Pending Receivables', count: invoices.filter(i => i.status === 'Pending' || i.status === 'Partial').length, amount: invPendingAmt, pct: Math.round((invPendingAmt / invSafeTotal) * 100), barCls: 'bg-amber-500' },
      { key: 'overdue', label: 'Overdue Recovery', count: invoices.filter(i => i.status === 'Overdue').length, amount: invOverdueAmt, pct: Math.round((invOverdueAmt / invSafeTotal) * 100), barCls: 'bg-rose-600' }
    ];

    const whatsappCount = alerts.filter(a => a.channel === 'WhatsApp').length;
    const smsCount = alerts.filter(a => a.channel === 'SMS').length;
    const portalCount = alerts.filter(a => a.channel === 'Portal Alert').length;
    const deliveredCount = alerts.filter(a => a.deliveryStatus === 'Delivered' || a.deliveryStatus === 'Sent').length;

    return {
      enabledGatewaysCount: enabledGateways.length,
      totalGatewaysCount: gateways.length,
      gateways: gateways.slice(0, 5),
      totalTxCount: txs.length,
      settledOrVerified,
      pendingTx,
      rejectedTx,
      txVolume,
      txFees,
      invoicesCount: invoices.length,
      invTotalBilled,
      invPaidAmt,
      invPendingAmt,
      invOverdueAmt,
      invoiceBars,
      totalAlerts: alerts.length,
      whatsappCount,
      smsCount,
      portalCount,
      deliveredCount
    };
  }

  get branchPerformanceChart() {
    const rows = this.vm().branchComparisonRows || [];
    const W = 580;
    const H = 200;
    const padL = 50;
    const padR = 14;
    const padT = 18;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const baselineY = padT + plotH;

    const maxVal = Math.max(50000, ...rows.map(r => Math.max(r.revenue, r.expenses, r.pendingDues)));
    const slotW = plotW / Math.max(1, rows.length);
    const barW = Math.min(20, Math.max(10, Math.round(slotW * 0.2)));

    const bars = rows.map((r, idx) => {
      const cx = Math.round((padL + slotW * idx + slotW / 2) * 10) / 10;
      const revH = Math.max(r.revenue > 0 ? 4 : 0, Math.round((r.revenue / maxVal) * plotH));
      const dueH = Math.max(r.pendingDues > 0 ? 4 : 0, Math.round((r.pendingDues / maxVal) * plotH));
      const expH = Math.max(r.expenses > 0 ? 4 : 0, Math.round((r.expenses / maxVal) * plotH));
      const shortName = String(r.branch.name || 'Campus').split(/\s+/).slice(0, 2).join(' ');
      return {
        idx,
        id: r.branch.id,
        fullName: r.branch.name,
        shortName,
        studentsCount: r.studentsCount,
        revenue: r.revenue,
        pendingDues: r.pendingDues,
        expenses: r.expenses,
        netBalance: r.netBalance,
        cx,
        slotX: Math.round((padL + slotW * idx + 4) * 10) / 10,
        slotW: Math.round((slotW - 8) * 10) / 10,
        barW,
        revX: Math.round(cx - barW * 1.6),
        dueX: Math.round(cx - barW * 0.5),
        expX: Math.round(cx + barW * 0.6),
        revY: Math.round(baselineY - revH),
        revH,
        dueY: Math.round(baselineY - dueH),
        dueH,
        expY: Math.round(baselineY - expH),
        expH
      };
    });

    const yTicks = [0, 0.5, 1].map(ratio => {
      const val = Math.round(maxVal * ratio);
      const y = Math.round((baselineY - ratio * plotH) * 10) / 10;
      return { y, label: val === 0 ? '0' : this.formatCompact(val) };
    });

    return { viewBox: `0 0 ${W} ${H}`, padL, padT, plotH, baselineY, bars, yTicks };
  }

  get topFeeDefaultersList() {
    const v = this.vm();
    const list = (v.scopedStudentFeeDefaulters || [])
      .filter(d => Number(d.totalRemainingBakaya || 0) > 0)
      .sort((a, b) => Number(b.totalRemainingBakaya || 0) - Number(a.totalRemainingBakaya || 0))
      .slice(0, 8);

    const maxBakaya = Math.max(1, ...list.map(d => Number(d.totalRemainingBakaya || 0)));
    return list.map(d => ({
      ...d,
      barPct: Math.max(10, Math.round((Number(d.totalRemainingBakaya || 0) / maxBakaya) * 100))
    }));
  }

  get gradeEnrollmentChart() {
    const classes = (this.vm().studentsByClassAnalytics?.classes || []).slice(0, 12);
    const W = 620;
    const H = 220;
    const padL = 38;
    const padR = 14;
    const padT = 22;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const baselineY = padT + plotH;

    const maxCnt = Math.max(4, ...classes.map((c: any) => Number(c.count || 0)));
    const slotW = plotW / Math.max(1, classes.length);
    const barW = Math.min(34, Math.max(16, Math.round(slotW * 0.52)));

    const bars = classes.map((c: any, idx: number) => {
      const cx = Math.round((padL + slotW * idx + slotW / 2) * 10) / 10;
      const paidH = Math.round((Number(c.paidCount || 0) / maxCnt) * plotH);
      const pendH = Math.round((Number(c.pendingCount || 0) / maxCnt) * plotH);
      const paidY = Math.round(baselineY - paidH);
      const pendY = Math.round(paidY - pendH);
      const totalY = Math.min(paidY, pendY);
      const shortGrade = String(c.grade || '').replace(/Class\s+/i, 'C-');
      return {
        idx,
        grade: c.grade,
        shortGrade,
        count: c.count,
        paidCount: c.paidCount,
        pendingCount: c.pendingCount,
        dueBakaya: c.dueBakaya,
        avgAttendance: c.avgAttendance,
        cx,
        slotX: Math.round((padL + slotW * idx + 2) * 10) / 10,
        slotW: Math.round((slotW - 4) * 10) / 10,
        barX: Math.round(cx - barW / 2),
        barW,
        paidY,
        paidH,
        pendY,
        pendH,
        labelY: Math.max(12, totalY - 6)
      };
    });

    const yTicks = [0, 0.5, 1].map(ratio => {
      const val = Math.round(maxCnt * ratio);
      const y = Math.round((baselineY - ratio * plotH) * 10) / 10;
      return { y, label: String(val) };
    });

    return { viewBox: `0 0 ${W} ${H}`, padL, padT, plotH, baselineY, bars, yTicks };
  }

  get admissionsAnalytics() {
    const v = this.vm();
    const adms = v.scopedAdmissions || [];
    const total = adms.length;
    const approved = adms.filter(a => a.status === 'Approved').length;
    const interview = adms.filter(a => a.status === 'Interview Scheduled').length;
    const review = adms.filter(a => a.status === 'Under Review').length;
    const rejected = adms.filter(a => a.status === 'Rejected').length;
    const onlineCount = adms.filter(a => a.source === 'Online Parent Portal').length;
    const officeCount = Math.max(0, total - onlineCount);
    const maxVal = Math.max(1, total);

    const stages = [
      { key: 'total', label: 'Total Applications', count: total, pct: 100, widthPct: 100, barCls: 'bg-slate-800' },
      { key: 'interview', label: 'Interview / Entry Test', count: interview + approved, pct: Math.round(((interview + approved) / maxVal) * 100), widthPct: Math.max(12, Math.round(((interview + approved) / maxVal) * 100)), barCls: 'bg-indigo-600' },
      { key: 'approved', label: 'Approved & Enrolled', count: approved, pct: Math.round((approved / maxVal) * 100), widthPct: Math.max(10, Math.round((approved / maxVal) * 100)), barCls: 'bg-emerald-600' },
      { key: 'review', label: 'Under Review', count: review, pct: Math.round((review / maxVal) * 100), widthPct: Math.max(8, Math.round((review / maxVal) * 100)), barCls: 'bg-amber-500' },
      { key: 'rejected', label: 'Declined / Withdrawn', count: rejected, pct: Math.round((rejected / maxVal) * 100), widthPct: rejected > 0 ? Math.max(8, Math.round((rejected / maxVal) * 100)) : 0, barCls: 'bg-rose-500' }
    ];

    const students = v.scopedActiveStudents || [];
    const male = students.filter(s => String(s.gender || 'Male').toLowerCase() === 'male').length;
    const female = students.filter(s => String(s.gender || '').toLowerCase() === 'female').length;
    const other = Math.max(0, students.length - male - female);
    const totalStu = Math.max(1, students.length);
    const totalConcession = students.reduce((s, st) => s + Number(st.discount || 0), 0);

    const waivers = v.auditWaiversList || [];
    const reqs = v.scopedFeeConcessionRequests || [];
    const pendingConcessions = reqs.filter(r => r.status === 'Pending').length;
    const approvedConcessions = reqs.filter(r => r.status === 'Approved').length;
    const requestedWaiverMonthly = reqs.reduce((s, r) => s + Math.max(0, Number(r.regularMonthlyFee || 0) - Number(r.revisedMonthlyFee || 0)), 0);

    return {
      total,
      approved,
      interview,
      review,
      rejected,
      onlineCount,
      officeCount,
      stages,
      gender: {
        male,
        female,
        other,
        malePct: Math.round((male / totalStu) * 100),
        femalePct: Math.round((female / totalStu) * 100)
      },
      totalConcession,
      scholarshipCount: students.filter(s => Number(s.discount || 0) > 0).length,
      waivers,
      concessionRequests: reqs.slice(0, 6),
      pendingConcessions,
      approvedConcessions,
      requestedWaiverMonthly
    };
  }

  get staffAndAttendanceAnalytics() {
    const v = this.vm();
    const dir = v.campusDirectorySummary;
    const payrolls = v.staffPayrolls || [];
    const teachers = v.scopedTeachers || [];
    const principals = v.principalDirectoryRecords || [];
    const accountants = v.accountantDirectoryRecords || [];
    const support = v.supportStaffDirectoryRecords || [];

    const roles = [
      { key: 'students', label: 'Students', total: dir.students.total, present: dir.students.present, away: dir.students.remaining, barCls: 'bg-indigo-600' },
      { key: 'teachers', label: 'Teaching Faculty', total: dir.teachers.total, present: dir.teachers.present, away: dir.teachers.remaining, barCls: 'bg-emerald-600' },
      { key: 'support', label: 'Support & Admin Staff', total: dir.supportStaff.total, present: dir.supportStaff.present, away: dir.supportStaff.remaining, barCls: 'bg-sky-600' },
      { key: 'accountants', label: 'Accountants & Clerks', total: dir.accountants.total, present: dir.accountants.present, away: dir.accountants.remaining, barCls: 'bg-teal-600' },
      { key: 'principals', label: 'Principals & Heads', total: dir.principals.total, present: dir.principals.present, away: dir.principals.remaining, barCls: 'bg-amber-600' }
    ].map(r => ({
      ...r,
      ratePct: r.total > 0 ? Math.round((r.present / r.total) * 1000) / 10 : 100
    }));

    const teacherPay = teachers.reduce((s, t) => s + Number(t.monthlySalary || 0), 0);
    const principalPay = principals.reduce((s, p) => s + Number(p.monthlySalary || 0), 0);
    const accountantPay = accountants.reduce((s, a) => s + Number(a.monthlySalary || 0), 0);
    const supportPay = support.reduce((s, sf) => s + Number(sf.monthlySalary || 0), 0);
    const payrollSum = Math.max(1, teacherPay + principalPay + accountantPay + supportPay);

    const payrollBuckets = [
      { key: 'teachers', label: 'Teaching Faculty', amount: teacherPay, pct: Math.round((teacherPay / payrollSum) * 100), color: '#4f46e5', barCls: 'bg-indigo-600' },
      { key: 'principals', label: 'Executive Principals', amount: principalPay, pct: Math.round((principalPay / payrollSum) * 100), color: '#d97706', barCls: 'bg-amber-600' },
      { key: 'support', label: 'Support & Security', amount: supportPay, pct: Math.round((supportPay / payrollSum) * 100), color: '#0284c7', barCls: 'bg-sky-600' },
      { key: 'accountants', label: 'Accounts Desk', amount: accountantPay, pct: Math.round((accountantPay / payrollSum) * 100), color: '#059669', barCls: 'bg-emerald-600' }
    ];

    const paidSlips = payrolls.filter(p => p.status === 'Paid').length;
    const processingSlips = payrolls.filter(p => p.status === 'Processing').length;
    const holdSlips = payrolls.filter(p => p.status === 'Hold').length;
    const teacherArrearsTotal = teachers.reduce((s, t) => s + Number(t.remainingSalaryArrears || 0), 0);

    const leavesAll = [...(v.staffLeaveRequests || []), ...(v.scopedTeacherLeaveRequests || [])];
    const pendingLeaves = leavesAll.filter(l => l.status === 'Pending').length;
    const approvedLeaves = leavesAll.filter(l => l.status === 'Approved').length;

    return {
      roles,
      payrollBuckets,
      payrollTotal: teacherPay + principalPay + accountantPay + supportPay,
      paidSlips,
      processingSlips,
      holdSlips,
      teacherArrearsTotal,
      faceEnrolled: (v.scopedFaceProfiles || []).length,
      fingerEnrolled: (v.scopedFingerprintProfiles || []).length,
      verificationLogsCount: (v.scopedFaceVerificationLogs || []).length,
      pendingLeaves,
      approvedLeaves
    };
  }

  get facultyAndCurriculumAnalytics() {
    const v = this.vm();
    const appraisalsRaw = v.facultyAppraisalList || [];
    const appraisals = appraisalsRaw.slice(0, 6).map((a: any) => {
      const ratingNum = Number(a.rating || 0);
      return {
        id: a.id,
        teacherName: a.teacherName,
        department: a.department,
        subject: a.subject,
        rating: ratingNum,
        ratingPct: Math.min(100, Math.round((ratingNum / 5) * 100)),
        punctualityScore: a.punctualityScore || '98%',
        lessonPlanCompliance: a.lessonPlanCompliance || 'On Time',
        studentFeedbackScore: a.studentFeedbackScore || '4.6 / 5.0',
        observationDate: a.observationDate || '-',
        status: a.status || 'Approved'
      };
    });
    const avgAppraisalRating = appraisalsRaw.length > 0
      ? Math.round((appraisalsRaw.reduce((s: number, a: any) => s + Number(a.rating || 0), 0) / appraisalsRaw.length) * 10) / 10
      : 4.8;

    const plans = v.scopedTeacherLessonPlans || [];
    const lessonApproved = plans.filter(p => p.status === 'Approved').length;
    const lessonCompleted = plans.filter(p => p.status === 'Completed').length;
    const lessonReviewNeeded = plans.filter(p => p.status === 'Review Needed' || p.status === 'Revision Requested').length;
    const lessonPlannedOrProgress = Math.max(0, plans.length - lessonApproved - lessonCompleted - lessonReviewNeeded);
    const lessonCompliancePct = plans.length > 0
      ? Math.round(((lessonApproved + lessonCompleted) / plans.length) * 100)
      : 100;

    const subs = v.scopedSubstituteArrangements || [];
    const subsAssigned = subs.filter(s => s.status === 'Assigned').length;
    const subsCompleted = subs.filter(s => s.status === 'Completed').length;
    const subsPending = subs.filter(s => s.status === 'Pending').length;

    return {
      appraisals,
      appraisalsTotal: appraisalsRaw.length,
      avgAppraisalRating,
      plansTotal: plans.length,
      lessonApproved,
      lessonCompleted,
      lessonReviewNeeded,
      lessonPlannedOrProgress,
      lessonCompliancePct,
      subsTotal: subs.length,
      subsAssigned,
      subsCompleted,
      subsPending,
      recentSubs: subs.slice(0, 4)
    };
  }

  get academicsAndCampusAnalytics() {
    const v = this.vm();
    const gradebook = v.scopedTeacherGradebook || [];
    const exams = v.scopedExams || [];
    const moderation = v.scopedExamModerationList || [];
    const syllabus = v.scopedSyllabusTracker || [];

    const tiers = [
      { key: 'A+', label: 'A+ (90%+)', min: 90, max: 101, count: 0, color: '#059669' },
      { key: 'A', label: 'A (80-89%)', min: 80, max: 90, count: 0, color: '#4f46e5' },
      { key: 'B', label: 'B (70-79%)', min: 70, max: 80, count: 0, color: '#0284c7' },
      { key: 'C', label: 'C (60-69%)', min: 60, max: 70, count: 0, color: '#d97706' },
      { key: 'D/F', label: 'Below 60%', min: 0, max: 60, count: 0, color: '#e11d48' }
    ];

    let totalPctSum = 0;
    let gradedCount = 0;
    for (const g of gradebook) {
      const maxM = Math.max(1, Number(g.maxMarks || 100));
      const obtM = Number(g.obtainedMarks || 0);
      const pct = (obtM / maxM) * 100;
      totalPctSum += pct;
      gradedCount += 1;
      const tier = tiers.find(t => pct >= t.min && pct < t.max) || tiers[tiers.length - 1];
      tier.count += 1;
    }

    const maxTierCnt = Math.max(2, ...tiers.map(t => t.count));
    const examBars = tiers.map((t, idx) => ({
      ...t,
      idx,
      heightPct: t.count > 0 ? Math.max(14, Math.round((t.count / maxTierCnt) * 100)) : 6
    }));

    const avgExamScorePct = gradedCount > 0 ? Math.round((totalPctSum / gradedCount) * 10) / 10 : 84.5;

    const syllabusItems = syllabus.slice(0, 8).map(s => {
      const pct = Number(s.completedPercentage ?? s.percentage ?? 75);
      return {
        grade: s.grade,
        subject: s.subject,
        teacher: s.teacherName || s.teacher || 'Assigned Faculty',
        pct: Math.min(100, Math.max(0, pct)),
        status: s.status || 'On Track',
        barCls: pct >= 85 ? 'bg-emerald-600' : (pct >= 65 ? 'bg-indigo-600' : 'bg-amber-500')
      };
    });

    // Homework, Study Materials & Live Recordings
    const homeworks = v.scopedTeacherHomeworks || [];
    const hwSubs = v.homeworkSubmissions || [];
    const hwExpected = homeworks.reduce((s, h) => s + Number(h.totalCount || 0), 0);
    const hwSubmittedSum = homeworks.reduce((s, h) => s + Number(h.submissionsCount || 0), 0);
    const hwSubmissionRatePct = hwExpected > 0 ? Math.min(100, Math.round((hwSubmittedSum / hwExpected) * 100)) : 0;
    const hwCheckedCount = hwSubs.filter(s => s.status === 'Checked' || s.status === 'Approved').length;
    const studyMaterials = v.scopedTeacherStudyMaterials || [];
    const studyDownloads = studyMaterials.reduce((s, m) => s + Number(m.downloadsCount || 0), 0);

    const rooms = v.liveRooms || [];
    const recordings = v.liveRecordings || [];
    const liveActiveCount = rooms.filter(r => r.status === 'live').length;
    const liveEndedCount = rooms.filter(r => r.status === 'ended').length;
    const liveRecordedCount = recordings.length || rooms.filter(r => Boolean(r.recordEnabled)).length;
    const liveApprovedRecs = recordings.filter(r => r.approvalStatus === 'approved').length;
    const livePendingRecs = recordings.filter(r => r.approvalStatus === 'pending').length;
    const timetables = v.scopedTimetables || [];

    const routes = v.scopedTransportRoutes || [];
    const transportRev = routes.reduce((s, r) => s + Number(r.enrolledStudents || 0) * Number(r.monthlyFee || 0), 0);

    const roomsHostel = v.hostelRooms || [];
    const hostelCap = roomsHostel.reduce((s, r) => s + Number(r.capacity || 0), 0);
    const hostelOcc = roomsHostel.reduce((s, r) => s + Number(r.occupied || 0), 0);
    const hostelMessRev = roomsHostel.reduce((s, r) => s + Number(r.occupied || 0) * Number(r.messFee || 0), 0);

    const books = v.scopedLibraryBooks || [];
    const circs = v.scopedLibraryCirculations || [];
    const digitalRes = v.scopedLibraryDigitalResources || [];
    const issuedCnt = circs.filter(c => c.status === 'Issued').length;
    const overdueCnt = circs.filter(c => c.status === 'Overdue').length;
    const returnedCnt = circs.filter(c => c.status === 'Returned').length;
    const totalFines = circs.reduce((s, c) => s + Number(c.fineAmount || 0), 0);

    const assets = v.schoolAssets || [];
    const assetTotalValue = assets.reduce((s, a) => s + Number(a.quantity || 0) * Number(a.unitValue || 0), 0);
    const assetUnits = assets.reduce((s, a) => s + Number(a.quantity || 0), 0);
    const visitors = v.visitorGatePasses || [];
    const inSchoolVisitors = visitors.filter(vi => vi.status === 'In-School').length;
    const inspections = v.scopedDailyInspectionLogs || [];

    return {
      examsCount: exams.length,
      exams,
      moderationCount: moderation.length,
      avgExamScorePct,
      gradedCount,
      examBars,
      syllabusItems,
      hwCount: homeworks.length,
      hwSubmissionRatePct,
      hwCheckedCount,
      hwSubmissionsTotal: hwSubs.length,
      studyMaterialsCount: studyMaterials.length,
      studyDownloads,
      liveTotal: rooms.length,
      liveActiveCount,
      liveEndedCount,
      liveRecordedCount,
      liveApprovedRecs,
      livePendingRecs,
      timetablePeriods: timetables.length,
      routes,
      transportRev,
      roomsHostel,
      hostelCap,
      hostelOcc,
      hostelMessRev,
      booksCount: books.length,
      totalCopies: books.reduce((s, b) => s + Number(b.totalCopies || 0), 0),
      availableCopies: books.reduce((s, b) => s + Number(b.availableCopies || 0), 0),
      issuedCnt,
      overdueCnt,
      returnedCnt,
      digitalCount: digitalRes.length,
      totalFines,
      assetTotalValue,
      assetUnits,
      assetsCount: assets.length,
      visitorsTotal: visitors.length,
      inSchoolVisitors,
      inspectionsCount: inspections.length,
      alumniCount: (v.alumniList || []).length
    };
  }

  get assetsAndEventsAnalytics() {
    const v = this.vm();
    const assets = v.schoolAssets || [];
    const stockLogs = v.stockInOutLogs || [];
    const events = v.schoolEventsList || [];

    const categoriesMeta = [
      { key: 'IT Hardware', short: 'IT Lab', color: '#4f46e5', barCls: 'bg-indigo-600' },
      { key: 'Lab Equipment', short: 'Science', color: '#059669', barCls: 'bg-emerald-600' },
      { key: 'Classroom Furniture', short: 'Furniture', color: '#0284c7', barCls: 'bg-sky-600' },
      { key: 'Sports Gear', short: 'Sports', color: '#d97706', barCls: 'bg-amber-600' },
      { key: 'Library Facility', short: 'Library', color: '#0d9488', barCls: 'bg-teal-600' }
    ];

    const catMap = new Map<string, { value: number; units: number; items: number }>();
    for (const a of assets) {
      const cur = catMap.get(a.category) || { value: 0, units: 0, items: 0 };
      cur.value += Number(a.quantity || 0) * Number(a.unitValue || 0);
      cur.units += Number(a.quantity || 0);
      cur.items += 1;
      catMap.set(a.category, cur);
    }

    const totalAssetVal = Math.max(1, assets.reduce((s, a) => s + Number(a.quantity || 0) * Number(a.unitValue || 0), 0));
    const maxCatVal = Math.max(1, ...categoriesMeta.map(m => catMap.get(m.key)?.value || 0));

    const categoryBars = categoriesMeta.map((m, idx) => {
      const data = catMap.get(m.key) || { value: 0, units: 0, items: 0 };
      return {
        ...m,
        idx,
        value: data.value,
        units: data.units,
        items: data.items,
        pctOfTotal: Math.round((data.value / totalAssetVal) * 100),
        barWidthPct: data.value > 0 ? Math.max(8, Math.round((data.value / maxCatVal) * 100)) : 4
      };
    });

    const excellentCnt = assets.filter(a => a.condition === 'Excellent').length;
    const goodCnt = assets.filter(a => a.condition === 'Good').length;
    const repairCnt = assets.filter(a => a.condition === 'Needs Repair' || a.condition === 'Retired').length;

    const inLogs = stockLogs.filter(l => l.direction === 'IN');
    const outLogs = stockLogs.filter(l => l.direction === 'OUT');
    const stockInQty = inLogs.reduce((s, l) => s + Number(l.qtyChange || 0), 0);
    const stockOutQty = outLogs.reduce((s, l) => s + Number(l.qtyChange || 0), 0);
    const stockInValue = inLogs.reduce((s, l) => s + Number(l.totalValue || 0), 0);
    const stockOutValue = outLogs.reduce((s, l) => s + Number(l.totalValue || 0), 0);

    const eventsBudget = events.reduce((s, e) => s + Number(e.allocatedBudget || 0), 0);
    const eventsCollections = events.reduce((s, e) => s + Number(e.sponsorCollections || 0) + Number(e.ticketCollections || 0), 0);
    const eventsExpenses = events.reduce((s, e) => s + Number(e.totalExpenses || 0), 0);
    const eventsNet = eventsCollections - eventsExpenses;

    return {
      totalValue: assets.reduce((s, a) => s + Number(a.quantity || 0) * Number(a.unitValue || 0), 0),
      totalUnits: assets.reduce((s, a) => s + Number(a.quantity || 0), 0),
      categoryBars,
      excellentCnt,
      goodCnt,
      repairCnt,
      stockInQty,
      stockOutQty,
      stockInValue,
      stockOutValue,
      recentStockLogs: stockLogs.slice(0, 4),
      eventsCount: events.length,
      publishedEvents: events.filter(e => e.status === 'Published' || e.status === 'In Progress').length,
      completedEvents: events.filter(e => e.status === 'Completed').length,
      eventsBudget,
      eventsCollections,
      eventsExpenses,
      eventsNet,
      topEvents: events.slice(0, 4)
    };
  }

  get governanceAndSafetyAnalytics() {
    const v = this.vm();
    const compliance = v.complianceAuditList || [];
    const auditLogs = v.schoolAuditLogs || [];
    const medicals = v.studentMedicalRecords || [];
    const discipline = v.disciplinaryIncidents || [];
    const safeguarding = v.safeguardingIncidents || [];
    const complaints = v.parentComplaintList || [];
    const inspections = v.scopedDailyInspectionLogs || [];
    const visitors = v.visitorGatePasses || [];
    const slcs = v.studentLeavingCertificates || [];

    // 1. Compliance Donut
    const verifiedComp = compliance.filter(c => c.status === 'Compliant & Verified').length;
    const actionComp = compliance.filter(c => c.status === 'Action Required').length;
    const warningComp = compliance.filter(c => c.status === 'Audit Warning').length;
    const compTotal = Math.max(1, compliance.length);
    const complianceScorePct = compliance.length > 0 ? Math.round((verifiedComp / compTotal) * 100) : 100;

    const compRaw = [
      { key: 'verified', label: 'Compliant & Verified', count: verifiedComp, color: '#059669', dot: 'bg-emerald-600' },
      { key: 'action', label: 'Action Required', count: actionComp, color: '#e11d48', dot: 'bg-rose-600' },
      { key: 'warning', label: 'Audit Warning', count: warningComp, color: '#d97706', dot: 'bg-amber-600' }
    ];
    const circ = 2 * Math.PI * 46;
    let offset = 0;
    const complianceDonutSegments = compRaw.map((item, idx) => {
      const pct = Math.round((item.count / compTotal) * 1000) / 10;
      const dashLen = (item.count / compTotal) * circ;
      const seg = {
        ...item,
        idx,
        pct,
        strokeDasharray: `${Math.max(0, dashLen - (dashLen > 2 ? 2 : 0)).toFixed(2)} ${circ.toFixed(2)}`,
        strokeDashoffset: `${(-offset).toFixed(2)}`
      };
      offset += dashLen;
      return seg;
    });

    // 2. Audit Trail Breakdown
    const auditSafeTotal = Math.max(1, auditLogs.length);
    const auditCategories = [
      { key: 'Financial', label: 'Financial & Fee Overrides', count: auditLogs.filter(l => l.category === 'Financial').length, barCls: 'bg-emerald-600' },
      { key: 'Academic', label: 'Academic & Moderation', count: auditLogs.filter(l => l.category === 'Academic').length, barCls: 'bg-indigo-600' },
      { key: 'Administrative', label: 'Administrative & SLC', count: auditLogs.filter(l => l.category === 'Administrative').length, barCls: 'bg-sky-600' },
      { key: 'Security & Biometric', label: 'Security & Biometric IP', count: auditLogs.filter(l => l.category === 'Security & Biometric').length, barCls: 'bg-amber-600' }
    ].map(c => ({
      ...c,
      pct: Math.round((c.count / auditSafeTotal) * 100)
    }));

    const highSeverityLogs = auditLogs.filter(l =>
      l.severity === 'Authorized Override' ||
      l.severity === 'Compliance Flag' ||
      String(l.severity || '').includes('Critical')
    ).length;

    // 3. Medical & Vaccination
    const fullyVax = medicals.filter(m => m.vaccinationStatus === 'Fully Vaccinated').length;
    const partialVax = medicals.filter(m => m.vaccinationStatus === 'Partially Vaccinated').length;
    const pendingVax = medicals.filter(m => m.vaccinationStatus === 'Pending').length;
    const medAlerts = medicals.filter(m => Boolean(m.medicalAlert)).length;
    const medTotal = Math.max(1, medicals.length);
    const immunizationPct = medicals.length > 0 ? Math.round((fullyVax / medTotal) * 100) : 100;

    // 4. Disciplinary Incidents & Parent Complaints
    const openIncidents = discipline.filter(d => d.status !== 'Resolved').length;
    const resolvedIncidents = discipline.filter(d => d.status === 'Resolved').length;
    const disciplineFines = discipline.reduce((s, d) => s + Number(d.fineAmount || 0), 0);
    const discCategoriesList = ['Late Arrival', 'Uniform Violation', 'Misbehavior', 'Academic Violation', 'Property Damage'];
    const maxDiscCnt = Math.max(1, ...discCategoriesList.map(cat => discipline.filter(d => d.category === cat).length));
    const discBreakdown = discCategoriesList.map(cat => {
      const cnt = discipline.filter(d => d.category === cat).length;
      return {
        category: cat,
        count: cnt,
        widthPct: cnt > 0 ? Math.max(12, Math.round((cnt / maxDiscCnt) * 100)) : 4
      };
    });

    const complaintsResolved = complaints.filter(c => String(c.status || '').includes('Resolved')).length;
    const complaintsOpen = Math.max(0, complaints.length - complaintsResolved);
    const inSchoolVisitors = visitors.filter(vi => vi.status === 'In-School').length;
    const flaggedVisitors = visitors.filter(vi => vi.status === 'Flagged').length;

    return {
      complianceScorePct,
      complianceTotal: compliance.length,
      verifiedComp,
      actionComp,
      warningComp,
      complianceItems: compliance,
      complianceDonutSegments,
      auditTotal: auditLogs.length,
      highSeverityLogs,
      auditCategories,
      recentAuditLogs: auditLogs.slice(0, 6),
      medicalTotal: medicals.length,
      fullyVax,
      partialVax,
      pendingVax,
      medAlerts,
      immunizationPct,
      medicalAlertRecords: medicals.filter(m => m.medicalAlert).slice(0, 4),
      disciplineTotal: discipline.length,
      openIncidents,
      resolvedIncidents,
      disciplineFines,
      discBreakdown,
      safeguardingCount: safeguarding.length,
      safeguardingList: safeguarding.slice(0, 4),
      complaintsTotal: complaints.length,
      complaintsResolved,
      complaintsOpen,
      complaintsList: complaints.slice(0, 4),
      inspectionsCount: inspections.length,
      inspectionsList: inspections.slice(0, 4),
      visitorsTotal: visitors.length,
      inSchoolVisitors,
      flaggedVisitors,
      slcsCount: slcs.length,
      slcsList: slcs.slice(0, 4)
    };
  }

  private triggerCsvDownload(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
    const escCsv = (val: unknown) => {
      const str = String(val ?? '');
      return `"${str.replace(/"/g, '""')}"`;
    };
    const lines = [headers.map(escCsv).join(','), ...rows.map(r => r.map(escCsv).join(','))];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  exportDailyClosingsCSV(): void {
    const v = this.vm();
    const recs = v.scopedFeeReconciliations || [];
    if (recs.length === 0) {
      v.showToast('No daily cash closing records available in current scope.', 'info');
      return;
    }
    this.triggerCsvDownload(
      `daily-closings-reconciliation-${new Date().toISOString().slice(0, 10)}.csv`,
      ['ID', 'Date', 'Branch', 'Bursar / Cashier', 'Counter Cash', 'Meezan Bank', 'HBL Challan', 'KuickPay/Digital', 'System Billed', 'Actual Collected', 'Variance', 'Status', 'Principal Sign-Off', 'Owner Sign-Off'],
      recs.map(r => [
        r.id,
        r.date,
        r.branchName || 'Main Campus',
        r.cashierName,
        r.counterCashReceived,
        r.bankDepositedMeezan,
        r.bankDepositedHBL,
        r.onlineDigitalKuickPay,
        r.totalSystemBilled,
        r.actualCollected,
        r.varianceAmount,
        r.reconciliationStatus,
        r.principalApprovalStatus || '-',
        r.ownerApprovalStatus || '-'
      ])
    );
    v.showToast(`Exported ${recs.length} daily cash closing & bank reconciliation records to CSV.`, 'success');
  }

  exportInvoicesCSV(): void {
    const v = this.vm();
    const invs = v.masterInvoices || [];
    if (invs.length === 0) {
      v.showToast('No master invoices recorded yet.', 'info');
      return;
    }
    this.triggerCsvDownload(
      `master-invoices-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Invoice No', 'Type', 'Title', 'Recipient', 'Role', 'Amount', 'Discount', 'Tax', 'Net Payable', 'Status', 'Issue Date', 'Due Date', 'Payment Method'],
      invs.map(i => [
        i.invoiceNo,
        i.type,
        i.title,
        i.recipientName,
        i.recipientRole,
        i.amount,
        i.discount,
        i.tax,
        i.netPayable,
        i.status,
        i.issueDate,
        i.dueDate,
        i.paymentMethod || '-'
      ])
    );
    v.showToast(`Exported ${invs.length} master invoices to CSV.`, 'success');
  }

  exportComplianceAndAuditCSV(): void {
    const v = this.vm();
    const logs = v.schoolAuditLogs || [];
    const comp = v.complianceAuditList || [];
    const rows: Array<Array<unknown>> = [
      ...comp.map(c => ['COMPLIANCE', c.id, c.lastCheckedDate, c.area, c.title, c.standard, c.status, c.responsiblePerson, `Renewal: ${c.nextRenewalDate}`]),
      ...logs.map(l => ['AUDIT_LOG', l.id, l.timestamp, l.category, l.actionType, l.entityDescription, l.severity, l.operatorName, l.details])
    ];
    this.triggerCsvDownload(
      `governance-compliance-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Record Type', 'ID', 'Date / Timestamp', 'Area / Category', 'Title / Action', 'Standard / Entity', 'Status / Severity', 'Responsible / Operator', 'Notes / Details'],
      rows
    );
    v.showToast(`Exported ${comp.length} compliance checks & ${logs.length} audit logs to CSV.`, 'success');
  }

  private escHtml(raw: unknown): string {
    return String(raw ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async printExecutiveSummaryPdf(): Promise<void> {
    if (this.isPrintingReport()) return;
    this.isPrintingReport.set(true);
    try {
      const v = this.vm();
      const m = this.executiveMetrics;
      const dir = v.campusDirectorySummary;
      const closings = this.dailyClosingsAuditChart;
      const gov = this.governanceAndSafetyAnalytics;
      const inv = this.gatewayAndInvoicingAnalytics;
      const adm = this.admissionsAnalytics;
      const branches = v.branchComparisonRows || [];
      const classes = (v.studentsByClassAnalytics?.classes || []).slice(0, 12);
      const cur = this.escHtml(v.activeCurrencyCode || 'PKR');
      const schoolTitle = this.escHtml(v.printBranding?.schoolName || v.schoolName || 'SoftCode International School');
      const scopeLabel = this.escHtml(v.activeScopeSummaryLabel || 'All Branches');
      const logoUrl = v.printBranding?.logoDataUrl ? this.escHtml(v.printBranding.logoDataUrl) : '';
      const generatedAt = new Date().toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' });

      const branchRowsHtml = branches.map(b => `
        <tr>
          <td><strong>${this.escHtml(b.branch.name)}</strong></td>
          <td class="num">${b.studentsCount}</td>
          <td class="num">${b.staffCount}</td>
          <td class="num green">${cur} ${this.escHtml(v.formatCurrency(b.revenue))}</td>
          <td class="num red">${cur} ${this.escHtml(v.formatCurrency(b.pendingDues))}</td>
          <td class="num">${cur} ${this.escHtml(v.formatCurrency(b.netBalance))}</td>
        </tr>
      `).join('');

      const classRowsHtml = classes.map((c: any) => `
        <tr>
          <td><strong>${this.escHtml(c.grade)}</strong> <span class="muted">(${this.escHtml(c.cluster)})</span></td>
          <td class="num">${c.count}</td>
          <td class="num green">${c.paidCount}</td>
          <td class="num red">${c.pendingCount}</td>
          <td class="num">${c.avgAttendance}%</td>
          <td class="num red">${cur} ${this.escHtml(v.formatCurrency(c.dueBakaya))}</td>
        </tr>
      `).join('');

      const complianceRowsHtml = gov.complianceItems.map(c => `
        <tr>
          <td><strong>${this.escHtml(c.area)}</strong> — ${this.escHtml(c.title)}</td>
          <td>${this.escHtml(c.responsiblePerson)}</td>
          <td>${this.escHtml(c.nextRenewalDate)}</td>
          <td class="${c.status === 'Compliant & Verified' ? 'green' : 'red'}"><strong>${this.escHtml(c.status)}</strong></td>
        </tr>
      `).join('');

      const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Executive Campus Analytics Report - ${schoolTitle}</title>
  <style>
    @page { size: A4 portrait; margin: 13mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 10.5px; line-height: 1.42; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 9px; margin-bottom: 12px; }
    .brand { display: flex; align-items: center; gap: 10px; }
    .brand img { width: 44px; height: 44px; object-fit: contain; border-radius: 8px; }
    .brand h1 { margin: 0; font-size: 17px; font-weight: 800; }
    .brand p { margin: 2px 0 0; color: #475569; font-size: 10.5px; }
    .meta { text-align: right; color: #475569; font-size: 9.5px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 9px; background: #f8fafc; }
    .kpi .lbl { font-size: 8.5px; text-transform: uppercase; letter-spacing: .04em; color: #64748b; font-weight: 700; }
    .kpi .val { font-size: 14px; font-weight: 800; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .kpi .sub { font-size: 9px; color: #475569; margin-top: 2px; }
    h2 { font-size: 11px; font-weight: 800; margin: 12px 0 5px; padding-bottom: 3px; border-bottom: 1px solid #e2e8f0; text-transform: uppercase; letter-spacing: .03em; color: #1e293b; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 9px; font-variant-numeric: tabular-nums; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 5px 7px; text-align: left; }
    th { background: #f1f5f9; font-size: 9px; text-transform: uppercase; color: #334155; font-weight: 800; }
    .num { text-align: right; font-weight: 600; }
    .green { color: #047857; }
    .red { color: #be123c; }
    .muted { color: #64748b; font-size: 9.5px; }
    .footer { margin-top: 14px; border-top: 1px solid #cbd5e1; padding-top: 7px; display: flex; justify-content: space-between; font-size: 9px; color: #64748b; }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      ${logoUrl ? `<img src="${logoUrl}" alt="Logo" />` : ''}
      <div>
        <h1>${schoolTitle}</h1>
        <p>Executive Campus Analytics, Closings &amp; Governance Summary · Scope: ${scopeLabel}</p>
      </div>
    </div>
    <div class="meta">
      <div><strong>Generated:</strong> ${this.escHtml(generatedAt)}</div>
      <div><strong>Portal:</strong> School Owner Command</div>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi">
      <div class="lbl">Students &amp; Fee Clear</div>
      <div class="val">${m.totalStudents} (${m.feeClearancePct}%)</div>
      <div class="sub">${m.presentStudents} Present · ${adm.scholarshipCount} Concessions</div>
    </div>
    <div class="kpi">
      <div class="lbl">Revenue &amp; Invoices</div>
      <div class="val green">${cur} ${this.escHtml(v.formatCurrency(m.grossCollected))}</div>
      <div class="sub">${m.collectionRatePct}% Recovery · ${inv.invoicesCount} Master Invoices</div>
    </div>
    <div class="kpi">
      <div class="lbl">Closings Variance</div>
      <div class="val ${closings.totals.varianceTotal < 0 ? 'red' : 'green'}">${cur} ${this.escHtml(v.formatCurrency(closings.totals.varianceTotal))}</div>
      <div class="sub">${closings.totals.closingsCount} Sheets · ${closings.totals.pendingOwnerCount} Owner Pending</div>
    </div>
    <div class="kpi">
      <div class="lbl">Compliance &amp; Safety</div>
      <div class="val">${gov.complianceScorePct}% Verified</div>
      <div class="sub">${gov.immunizationPct}% Vaccinated · ${gov.openIncidents} Open Cases</div>
    </div>
  </div>

  <h2>Campus Personnel &amp; Population Audit</h2>
  <table>
    <thead>
      <tr>
        <th>Group</th>
        <th class="num">Total</th>
        <th class="num">Active / Present</th>
        <th class="num">Remaining / Away / Pending</th>
      </tr>
    </thead>
    <tbody>
      <tr><td>Principals &amp; Executive Heads</td><td class="num">${dir.principals.total}</td><td class="num green">${dir.principals.present}</td><td class="num">${dir.principals.remaining}</td></tr>
      <tr><td>Accountants &amp; Fee Desk</td><td class="num">${dir.accountants.total}</td><td class="num green">${dir.accountants.present}</td><td class="num">${dir.accountants.remaining} Away · ${dir.accountants.pendingClosings} Closings</td></tr>
      <tr><td>Teaching Faculty</td><td class="num">${dir.teachers.total}</td><td class="num green">${dir.teachers.present}</td><td class="num">${dir.teachers.remaining}</td></tr>
      <tr><td>Support &amp; Admin Staff</td><td class="num">${dir.supportStaff.total}</td><td class="num green">${dir.supportStaff.present}</td><td class="num">${dir.supportStaff.remaining}</td></tr>
      <tr><td>Enrolled Students</td><td class="num">${dir.students.total}</td><td class="num green">${dir.students.present}</td><td class="num">${dir.students.remaining}</td></tr>
      <tr><td>Parent Families</td><td class="num">${dir.parents.total}</td><td class="num green">${dir.parents.clear} Clear</td><td class="num red">${dir.parents.remainingDues} Dues (${cur} ${this.escHtml(v.formatCurrency(dir.parents.totalDueAmount))})</td></tr>
    </tbody>
  </table>

  <h2>Daily Cash Closings &amp; Channel Reconciliation Snapshot</h2>
  <table>
    <thead>
      <tr>
        <th class="num">Counter Cash</th>
        <th class="num">Meezan Bank</th>
        <th class="num">HBL Challan</th>
        <th class="num">KuickPay / Raast</th>
        <th class="num">System Billed</th>
        <th class="num">Actual Collected</th>
        <th class="num">Net Variance</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="num">${cur} ${this.escHtml(v.formatCurrency(closings.totals.cashTotal))}</td>
        <td class="num">${cur} ${this.escHtml(v.formatCurrency(closings.totals.meezanTotal))}</td>
        <td class="num">${cur} ${this.escHtml(v.formatCurrency(closings.totals.hblTotal))}</td>
        <td class="num">${cur} ${this.escHtml(v.formatCurrency(closings.totals.digitalTotal))}</td>
        <td class="num">${cur} ${this.escHtml(v.formatCurrency(closings.totals.billedTotal))}</td>
        <td class="num green">${cur} ${this.escHtml(v.formatCurrency(closings.totals.collectedTotal))}</td>
        <td class="num ${closings.totals.varianceTotal < 0 ? 'red' : 'green'}">${cur} ${this.escHtml(v.formatCurrency(closings.totals.varianceTotal))}</td>
      </tr>
    </tbody>
  </table>

  <h2>Branch-Wise Financial Comparison</h2>
  <table>
    <thead>
      <tr>
        <th>Campus Branch</th>
        <th class="num">Students</th>
        <th class="num">Staff</th>
        <th class="num">Revenue</th>
        <th class="num">Pending Dues</th>
        <th class="num">Net Balance</th>
      </tr>
    </thead>
    <tbody>${branchRowsHtml}</tbody>
  </table>

  <h2>Grade-Wise Enrollment &amp; Fee Recovery</h2>
  <table>
    <thead>
      <tr>
        <th>Class / Wing Cluster</th>
        <th class="num">Students</th>
        <th class="num">Fee Paid</th>
        <th class="num">Pending</th>
        <th class="num">Attendance</th>
        <th class="num">Due Bakaya</th>
      </tr>
    </thead>
    <tbody>${classRowsHtml}</tbody>
  </table>

  <h2>Institutional Compliance &amp; Regulatory Status</h2>
  <table>
    <thead>
      <tr>
        <th>Compliance Area &amp; Regulation</th>
        <th>Responsible Officer</th>
        <th>Next Renewal</th>
        <th>Status</th>
      </tr>
    </thead>
    <tbody>${complianceRowsHtml}</tbody>
  </table>

  <div class="footer">
    <span>${schoolTitle} — Official Owner Intelligence Pack (${gov.auditTotal} Audit Logs · ${inv.totalAlerts} Recovery Dispatches)</span>
    <span>System Verified Snapshot</span>
  </div>
</body>
</html>`;

      const ok = await printHtmlInHiddenFrame(html);
      v.showToast(
        ok ? 'Executive Analytics & Governance Report prepared for Print / PDF.' : 'Print preview blocked by browser.',
        ok ? 'success' : 'warning'
      );
    } finally {
      this.isPrintingReport.set(false);
    }
  }
}
