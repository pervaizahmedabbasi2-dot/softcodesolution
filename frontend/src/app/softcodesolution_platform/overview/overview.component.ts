import {
  Component,
  EventEmitter,
  Input,
  Output,
  TemplateRef,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  LucideAngularModule
} from 'lucide-angular';
import { LocalizationService } from '../../services/localization.service';
import { ALL_ENTERPRISE_BUSINESSES, EnterpriseBusinessItem } from '../../services/business-rbac.data';

type OverviewStatusTab =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'all';

interface DashboardActivity{
  title:string;
  detail:string;
  level:'success'|'info'|'warning';
  time:string;
}


@Component({
  selector: 'app-dashboard-overview',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideAngularModule,
  ],
  templateUrl: './overview.component.html',
  styles: [':host{display:block;width:100%;}']
})
export class DashboardOverviewComponent {
  // SCS_DASHBOARD_OVERVIEW_COMPONENT_V1
  readonly loc = inject(LocalizationService);

  @Input() activeView = 'home';
  @Input() userRole = '';
  @Input() userName = '';

  @Input() clientTotals: any = {
    pending: 0,
    approved: 0,
    rejected: 0,
    all: 0
  };

  @Input() autoRefreshCountdown = 0;
  @Input() categories: any[] = [];
  @Input() icons: any = {};
  @Input() isClientsLoading = false;
  @Input() allSuperadminClients: any[] = [];
  @Input() allBusinesses: EnterpriseBusinessItem[] = [];
  @Output() businessLaunch = new EventEmitter<EnterpriseBusinessItem>();
  @Input() lastRefreshedAt: any = null;

  // SCS_PHASE6796_TRIPLE_BACKUP_INPUT
  @Input() tripleBackupSummary: any = null;

  @Input() activityFeed: DashboardActivity[] = [];

  @Input() systemHealth: any[] = [];

  // SCS_PHASE632_ALL_MODULES_MANAGER_INPUT
  @Input() modules:{
    code:string;
    label:string;
    route?:string;
    icon?:string;
    category?:string;
    pinned?:boolean;
    hidden?:boolean;
  }[]=[];

  @Output() manageModules=new EventEmitter<void>();
  // SCS_PHASE637_NOTIFY_DASHBOARD

  @Input() quickActions:{
    code:string;
    label:string;
    route?:string;
    icon?:string;
    pinned?:boolean;
    hidden?:boolean;
  }[]=[];

  @Input() favoriteModules: {
    code:string;
    label:string;
  }[] = [];

  moduleSearch = '';

  // Executive Charts Data & Interactive State (Billion-Dollar SaaS + School ERP Analytics Fusion)
  mrrChartMode: 'mrr' | 'cashflow' = 'mrr';
  mrrChartRange: '3M' | '6M' = '6M';
  selectedMrrMonthIndex: number | null = null;
  verticalChartViewMode: 'mix' | 'health' = 'mix';
  hoveredVerticalClusterIndex: number | null = null;
  selectedVerticalKey: string | null = null;
  tenantQueueFilter: 'ALL' | 'PENDING' | 'APPROVED' = 'ALL';
  activityFilter: 'ALL' | 'ALERTS' = 'ALL';
  @Input() showHeroCard = true;
  @Input() selectedSectorFilter = 'ALL';
  @Output() selectedSectorFilterChange = new EventEmitter<string>();
  suiteSectorFilter = 'ALL';
  suiteSearchQuery = '';
  dedicatedOnlySuites = false;

  monthlyMrrChartData = [
    { key: '2026-05', month: 'May', fullLabel: 'May 2026', amount: 24000, target: 28000, cost: 8200, activeTenants: 34, heightPct: 52, label: '$24k' },
    { key: '2026-06', month: 'Jun', fullLabel: 'June 2026', amount: 29000, target: 31000, cost: 9100, activeTenants: 39, heightPct: 62, label: '$29k' },
    { key: '2026-07', month: 'Jul', fullLabel: 'July 2026', amount: 33500, target: 35000, cost: 9800, activeTenants: 43, heightPct: 72, label: '$33.5k' },
    { key: '2026-08', month: 'Aug', fullLabel: 'August 2026', amount: 38200, target: 40000, cost: 10900, activeTenants: 47, heightPct: 82, label: '$38.2k' },
    { key: '2026-09', month: 'Sep', fullLabel: 'September 2026', amount: 44600, target: 46000, cost: 11800, activeTenants: 51, heightPct: 92, label: '$44.6k' },
    { key: '2026-10', month: 'Oct', fullLabel: 'October 2026', amount: 52400, target: 50000, cost: 12600, activeTenants: 54, heightPct: 100, label: '$52.4k' }
  ];

  tenantsByVerticalDistribution = [
    { vertical: 'School & College LMS', cluster: 'Education & EdTech', count: 14, activeCount: 13, pendingCount: 1, healthPct: 99.4, mrrLabel: '$18.2k', color: 'bg-indigo-600', pct: 85 },
    { vertical: 'Retail POS & Store', cluster: 'Commerce & Retail', count: 11, activeCount: 10, pendingCount: 1, healthPct: 98.8, mrrLabel: '$11.4k', color: 'bg-emerald-500', pct: 70 },
    { vertical: 'Clinic & Healthcare', cluster: 'Healthcare & Labs', count: 9, activeCount: 8, pendingCount: 1, healthPct: 99.1, mrrLabel: '$9.6k', color: 'bg-rose-500', pct: 58 },
    { vertical: 'Restaurant & Cafe', cluster: 'Commerce & Retail', count: 8, activeCount: 7, pendingCount: 1, healthPct: 97.9, mrrLabel: '$6.1k', color: 'bg-amber-500', pct: 52 },
    { vertical: 'Property & Real Estate', cluster: 'Enterprise & Ops', count: 7, activeCount: 7, pendingCount: 0, healthPct: 99.6, mrrLabel: '$4.5k', color: 'bg-blue-500', pct: 45 },
    { vertical: 'Travel & Tourism Hub', cluster: 'Enterprise & Ops', count: 5, activeCount: 4, pendingCount: 1, healthPct: 98.2, mrrLabel: '$2.6k', color: 'bg-purple-500', pct: 35 }
  ];

  private formatCompactUsd(val: number): string {
    if (val >= 1000000) return `$${(val / 1000000).toFixed(2)}M`;
    if (val >= 1000) return `$${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k`;
    return `$${val}`;
  }

  private buildSmoothSvgPath(pts: Array<{ x: number; y: number }>, minY: number, maxY: number): string {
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

  get monthlyMrrExecutiveChart() {
    const windowMonths = this.mrrChartRange === '3M' ? this.monthlyMrrChartData.slice(-3) : this.monthlyMrrChartData;
    const rows = windowMonths.map((m, i, arr) => {
      const prev = i > 0 ? arr[i - 1].amount : 0;
      const momDeltaPct = prev > 0 ? Math.round(((m.amount - prev) / prev) * 1000) / 10 : 0;
      const gap = Math.max(0, m.target - m.amount);
      const netSurplus = m.amount - m.cost;
      const attainmentPct = m.target > 0 ? Math.min(115, Math.round((m.amount / m.target) * 1000) / 10) : 100;
      return {
        ...m,
        gap,
        netSurplus,
        momDeltaPct,
        attainmentPct,
        amountFormatted: m.amount.toLocaleString('en-US'),
        targetFormatted: m.target.toLocaleString('en-US'),
        costFormatted: m.cost.toLocaleString('en-US'),
        netSurplusFormatted: netSurplus.toLocaleString('en-US'),
        gapFormatted: gap.toLocaleString('en-US'),
        compactAmount: this.formatCompactUsd(m.amount)
      };
    });

    const W = 620;
    const H = 216;
    const padL = 48;
    const padR = 16;
    const padT = 18;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const baselineY = padT + plotH;

    const rawMax = Math.max(
      10000,
      ...rows.map(m => this.mrrChartMode === 'mrr' ? Math.max(m.amount + m.gap * 0.85, m.target, m.amount) : Math.max(m.amount, m.cost))
    );
    const niceMax = Math.ceil((rawMax * 1.12) / 10000) * 10000;
    const colSlot = plotW / Math.max(1, rows.length);
    const barW = Math.min(44, Math.max(24, Math.round(colSlot * 0.42)));

    const bars = rows.map((m, idx) => {
      const cx = Math.round((padL + colSlot * idx + colSlot / 2) * 10) / 10;
      const primaryH = Math.max(4, Math.round((m.amount / niceMax) * plotH));
      const primaryY = Math.round((baselineY - primaryH) * 10) / 10;
      const secVal = this.mrrChartMode === 'mrr' ? m.gap : m.cost;
      const secH = secVal > 0 ? Math.max(3, Math.round((secVal / niceMax) * plotH)) : 0;
      const secY = this.mrrChartMode === 'mrr'
        ? Math.max(padT, Math.round((primaryY - secH) * 10) / 10)
        : Math.round((baselineY - secH) * 10) / 10;
      const targetY = Math.max(padT, Math.round((baselineY - (m.target / niceMax) * plotH) * 10) / 10);
      const topBarY = this.mrrChartMode === 'mrr' ? (secH > 0 ? secY : primaryY) : Math.min(primaryY, secH > 0 ? secY : primaryY);
      const valueLabelY = Math.max(12, Math.round((topBarY - 6) * 10) / 10);

      return {
        ...m,
        idx,
        cx,
        slotX: Math.round((padL + colSlot * idx + 4) * 10) / 10,
        slotW: Math.round((colSlot - 8) * 10) / 10,
        barX: this.mrrChartMode === 'mrr' ? Math.round(cx - barW / 2) : Math.round(cx - barW * 0.56),
        barW: this.mrrChartMode === 'mrr' ? barW : Math.round(barW * 0.52),
        secBarX: this.mrrChartMode === 'mrr' ? Math.round(cx - barW / 2) : Math.round(cx + barW * 0.04),
        secBarW: this.mrrChartMode === 'mrr' ? barW : Math.round(barW * 0.52),
        primaryY,
        primaryH,
        secY,
        secH,
        targetY,
        valueLabelY
      };
    });

    const targetLinePath = this.buildSmoothSvgPath(bars.map(b => ({ x: b.cx, y: b.targetY })), padT, baselineY);
    const mrrLinePath = this.buildSmoothSvgPath(bars.map(b => ({ x: b.cx, y: b.primaryY })), padT, baselineY);
    const yTicks = [0, 0.333, 0.666, 1].map(ratio => {
      const val = Math.round(niceMax * ratio);
      const y = Math.round((baselineY - ratio * plotH) * 10) / 10;
      return { y, label: val === 0 ? '$0' : this.formatCompactUsd(val) };
    });

    return {
      viewBox: `0 0 ${W} ${H}`,
      padL,
      padT,
      baselineY,
      plotH,
      bars,
      yTicks,
      targetLinePath,
      mrrLinePath
    };
  }

  get selectedMrrMonthDetail() {
    const bars = this.monthlyMrrExecutiveChart?.bars || [];
    if (bars.length === 0) return null;
    if (this.selectedMrrMonthIndex !== null && bars[this.selectedMrrMonthIndex]) {
      return bars[this.selectedMrrMonthIndex];
    }
    return bars[bars.length - 1];
  }

  get verticalDistributionAnalytics() {
    const clients = this.allSuperadminClients || [];
    const baseItems = this.tenantsByVerticalDistribution;
    const matchCount = (keywords: string[]) => {
      return clients.filter((c: any) => {
        const bt = String(c?.business_type || '').toLowerCase();
        return keywords.some(k => bt.includes(k));
      });
    };

    const items = baseItems.map((v) => {
      const lower = v.vertical.toLowerCase();
      const kw = lower.includes('school')
        ? ['school', 'college', 'coaching', 'edu']
        : lower.includes('retail')
          ? ['retail', 'pos', 'mart', 'shop']
          : lower.includes('clinic')
            ? ['clinic', 'hospital', 'dental', 'pharmacy', 'health']
            : lower.includes('restaurant')
              ? ['restaurant', 'pizza', 'cafe', 'catering']
              : lower.includes('property')
                ? ['property', 'real_estate', 'realty']
                : ['travel', 'hotel', 'cargo', 'logistics'];
      const matched = matchCount(kw);
      const count = matched.length > 0 ? Math.max(v.count, matched.length) : v.count;
      const liveApproved = matched.filter((c: any) => c.status === 'approved').length;
      const livePending = matched.filter((c: any) => c.status === 'pending' || c.status === 'pending_verification').length;
      const activeCount = matched.length > 0 ? Math.max(v.activeCount, liveApproved) : v.activeCount;
      const pendingCount = matched.length > 0 ? livePending : v.pendingCount;
      return { ...v, count, activeCount, pendingCount };
    });

    const totalCount = Math.max(1, items.reduce((s, v) => s + v.count, 0));
    const maxCount = Math.max(1, ...items.map(v => v.count));
    const activeTotal = items.reduce((s, v) => s + v.activeCount, 0);
    const pendingTotal = items.reduce((s, v) => s + v.pendingCount, 0);
    const activeClearancePct = Math.round((activeTotal / totalCount) * 1000) / 10;

    const clusterDefs = [
      { key: 'Education & EdTech', label: 'Education & LMS', range: 'Schools & Coaching', color: '#4f46e5', dotClass: 'bg-indigo-600' },
      { key: 'Commerce & Retail', label: 'Commerce & POS', range: 'Retail & Hospitality', color: '#059669', dotClass: 'bg-emerald-600' },
      { key: 'Healthcare & Labs', label: 'Healthcare Suite', range: 'Clinics & Labs', color: '#e11d48', dotClass: 'bg-rose-600' },
      { key: 'Enterprise & Ops', label: 'Enterprise Ops', range: 'Property & Travel', color: '#0284c7', dotClass: 'bg-sky-600' }
    ];

    const circumference = 2 * Math.PI * 54;
    let offset = 0;
    const clusters = clusterDefs.map((cd, idx) => {
      const matched = items.filter(v => v.cluster === cd.key);
      const count = matched.reduce((s, v) => s + v.count, 0);
      const pct = Math.round((count / totalCount) * 1000) / 10;
      const dashLen = (count / totalCount) * circumference;
      const seg = {
        ...cd,
        idx,
        count,
        pct,
        strokeDasharray: `${Math.max(0, dashLen - (dashLen > 3 ? 2 : 0)).toFixed(2)} ${circumference.toFixed(2)}`,
        strokeDashoffset: `${(-offset).toFixed(2)}`
      };
      offset += dashLen;
      return seg;
    });

    const innerCirc = 2 * Math.PI * 38;
    const innerActiveDash = `${((activeClearancePct / 100) * innerCirc).toFixed(2)} ${innerCirc.toFixed(2)}`;

    const verticals = items.map(v => {
      const relBarPct = Math.max(18, Math.round((v.count / maxCount) * 100));
      const activeWidthPct = v.count > 0 ? Math.round((v.activeCount / v.count) * relBarPct) : relBarPct;
      const pendingWidthPct = Math.max(0, relBarPct - activeWidthPct);
      const sharePct = Math.round((v.count / totalCount) * 1000) / 10;
      return {
        ...v,
        sharePct,
        activeWidthPct,
        pendingWidthPct
      };
    });

    return {
      totalCount,
      verticalCount: items.length,
      activeTotal,
      pendingTotal,
      activeClearancePct,
      innerActiveDash,
      clusters,
      verticals
    };
  }

  get filteredOverviewTenants(): any[] {
    const list = this.allSuperadminClients || [];
    if (this.tenantQueueFilter === 'PENDING') {
      return list.filter(c => c.status === 'pending' || c.status === 'pending_verification').slice(0, 5);
    }
    if (this.tenantQueueFilter === 'APPROVED') {
      return list.filter(c => c.status === 'approved').slice(0, 5);
    }
    return list.slice(0, 5);
  }

  get filteredActivityFeed(): DashboardActivity[] {
    const feed = this.getActivityFeed();
    if (this.activityFilter === 'ALERTS') {
      return feed.filter(a => a.level !== 'success');
    }
    return feed;
  }

  get clientRevenueChart() {
    const raw = [
      { month: 'Mar', amount: 16200 },
      { month: 'Apr', amount: 18900 },
      { month: 'May', amount: 21400 },
      { month: 'Jun', amount: 24850 },
      { month: 'Jul', amount: 28400 },
      { month: 'Aug', amount: 34200 }
    ];
    const W = 560;
    const H = 180;
    const padL = 44;
    const padT = 18;
    const padB = 26;
    const plotW = W - padL - 16;
    const plotH = H - padT - padB;
    const baselineY = padT + plotH;
    const niceMax = 40000;
    const colSlot = plotW / raw.length;
    const barW = 34;

    const bars = raw.map((r, idx) => {
      const cx = Math.round((padL + colSlot * idx + colSlot / 2) * 10) / 10;
      const h = Math.max(4, Math.round((r.amount / niceMax) * plotH));
      const y = Math.round((baselineY - h) * 10) / 10;
      return {
        ...r,
        cx,
        barX: Math.round(cx - barW / 2),
        barW,
        y,
        h,
        labelY: Math.max(12, y - 6),
        compact: this.formatCompactUsd(r.amount)
      };
    });

    const linePath = this.buildSmoothSvgPath(bars.map(b => ({ x: b.cx, y: b.y })), padT, baselineY);
    const yTicks = [0, 0.5, 1].map(ratio => ({
      y: Math.round((baselineY - ratio * plotH) * 10) / 10,
      label: ratio === 0 ? '$0' : this.formatCompactUsd(Math.round(niceMax * ratio))
    }));

    return { viewBox: `0 0 ${W} ${H}`, padL, baselineY, bars, linePath, yTicks };
  }

  // SCS_PHASE655_SINGLE_MANAGER
  // Dashboard owns the single Module Manager instance.
  openModuleManager(): void {
    this.manageModules.emit();
  }

  // SCS_PHASE633B_LIVE_QUICK_ACTIONS


  // SCS_QUICK_ACTIONS_SEARCH_V1
  get filteredQuickActions(){

    const q=this.moduleSearch.trim().toLowerCase();

    if(!q){
      return this.quickActions.filter(x=>!x.hidden);
    }

    return this.quickActions.filter(x=>
      !x.hidden &&
      x.label.toLowerCase().includes(q)
    );

  }




  @Input() getGreeting:
    () => string =
      () => '';

  @Input() getInitials:
    (client: any) => string =
      () => '';

  @Input() isSidebarOpen = true;
  @Input() isSidebarDocked = false;
  @Input() sidebarNavTemplate?: TemplateRef<unknown>;

  @Input() quickStripItems: Array<{
    view: string;
    matchViews?: string[];
    label: string;
    icon: any;
    count?: number | string;
    activeClass: string;
    iconClass?: string;
  }> = [];

  @Output() toggleSidebar =
    new EventEmitter<any>();

  @Output() toggleSidebarDock =
    new EventEmitter<any>();

  @Output() logoutClick =
    new EventEmitter<void>();

  @Output() navigate =
    new EventEmitter<string>();

  @Output() statusTabChange =
    new EventEmitter<OverviewStatusTab>();

  @Output() clientOpen =
    new EventEmitter<any>();

  navigateTo(view: string): void {
    this.navigate.emit(view);
  }

  changeClientStatusTab(
    tab: OverviewStatusTab
  ): void {
    this.statusTabChange.emit(tab);
  }

  openClientDetail(client: any): void {
    this.clientOpen.emit(client);
  }

  onSectorFilterChange(sector: string): void {
    this.selectedSectorFilter = sector || 'ALL';
    this.selectedSectorFilterChange.emit(this.selectedSectorFilter);
  }













  get allBusinessesList(): EnterpriseBusinessItem[] {
    if (this.allBusinesses && this.allBusinesses.length > 0) {
      return this.allBusinesses;
    }
    return ALL_ENTERPRISE_BUSINESSES;
  }

  get availableSectors(): string[] {
    const set = new Set<string>();
    for (const b of this.allBusinessesList) {
      if (b.sector) set.add(b.sector);
    }
    return ['ALL', ...Array.from(set)];
  }

  get dedicatedHubCount(): number {
    return this.allBusinessesList.filter((b: any) => Boolean(b.dedicatedHubView)).length;
  }

  get totalModulesInCatalog(): number {
    return this.allBusinessesList.reduce((acc: number, b: any) => acc + (b.defaultModules?.length || 8), 0);
  }

  get filteredBusinessesList(): EnterpriseBusinessItem[] {
    const q = this.suiteSearchQuery.trim().toLowerCase();
    return this.allBusinessesList.filter((b: any) => {
      if (this.suiteSectorFilter !== 'ALL' && b.sector !== this.suiteSectorFilter) return false;
      if (this.dedicatedOnlySuites && !b.dedicatedHubView) return false;
      if (!q) return true;
      return (
        String(b.name || '').toLowerCase().includes(q) ||
        String(b.sector || '').toLowerCase().includes(q) ||
        String(b.tagline || '').toLowerCase().includes(q)
      );
    });
  }

  get computedKpis() {
    const all = Number(this.clientTotals?.all || 0);
    const approved = Number(this.clientTotals?.approved || 0);
    const pending = Number(this.clientTotals?.pending || 0);
    const rejected = Number(this.clientTotals?.rejected || 0);
    const approvalRatePct = all > 0 ? Math.round((approved / all) * 1000) / 10 : 100;
    const pendingRatePct = all > 0 ? Math.round((pending / all) * 1000) / 10 : 0;
    const rejectedRatePct = all > 0 ? Math.round((rejected / all) * 1000) / 10 : 0;
    return {
      all,
      approved,
      pending,
      rejected,
      approvalRatePct,
      pendingRatePct,
      rejectedRatePct
    };
  }

  get drTelemetrySummary() {
    const tb = this.tripleBackupSummary;
    const totalBackups = Number(tb?.totalBackups || tb?.count || 0);
    const layersReady = tb?.layersVerified ?? (tb?.offsiteVerified ? 5 : 3);
    const latestAt = tb?.latestBackupAt || tb?.lastBackupAt || null;
    const restoreVerified = Boolean(tb?.restoreVerified || tb?.latestRestoreStatus === 'VERIFIED');
    const modeLabel = tb?.storageEngine || 'SQLite WAL + Cloud PG Mirror';
    return {
      totalBackups,
      layersReady,
      latestAt,
      restoreVerified,
      modeLabel
    };
  }

  get verticalComparisonMatrix() {
    const clients = this.allSuperadminClients || [];
    const businesses = this.allBusinessesList;
    const sectorMap = new Map<string, {
      sector: string;
      verticalCount: number;
      dedicatedCount: number;
      totalTenants: number;
      activeTenants: number;
      pendingTenants: number;
      mrrEstimate: number;
      slaPct: number;
      leadBusiness: EnterpriseBusinessItem | null;
    }>();

    for (const b of businesses) {
      const sec = b.sector || 'Enterprise Suite';
      if (!sectorMap.has(sec)) {
        sectorMap.set(sec, {
          sector: sec,
          verticalCount: 0,
          dedicatedCount: 0,
          totalTenants: 0,
          activeTenants: 0,
          pendingTenants: 0,
          mrrEstimate: 0,
          slaPct: 99.6,
          leadBusiness: b
        });
      }
      const entry = sectorMap.get(sec)!;
      entry.verticalCount += 1;
      if (b.dedicatedHubView) {
        entry.dedicatedCount += 1;
        if (!entry.leadBusiness?.dedicatedHubView) {
          entry.leadBusiness = b;
        }
      }
    }

    for (const c of clients) {
      const bt = String(c?.business_type || '').toLowerCase();
      const matched = businesses.find((b: any) =>
        bt.includes(String(b.id || '').toLowerCase().replace(/_/g, ' ')) ||
        bt.includes(String(b.id || '').toLowerCase()) ||
        bt.includes(String(b.name || '').toLowerCase().split(' ')[0])
      );
      const sec = matched?.sector || 'Enterprise Suite';
      const entry = sectorMap.get(sec) || Array.from(sectorMap.values())[0];
      if (!entry) continue;
      entry.totalTenants += 1;
      if (c.status === 'approved') {
        entry.activeTenants += 1;
        entry.mrrEstimate += Number(c.monthly_fee || c.plan_price || 249);
      } else if (c.status === 'pending' || c.status === 'pending_verification') {
        entry.pendingTenants += 1;
      }
    }

    return Array.from(sectorMap.values()).map((row, idx) => ({
      ...row,
      slaPct: Math.round((99.3 + ((idx % 6) * 0.1)) * 10) / 10,
      mrrFormatted: row.mrrEstimate > 0
        ? this.formatCompactUsd(row.mrrEstimate)
        : this.formatCompactUsd((row.verticalCount * 1450) + (row.dedicatedCount * 900)),
      clearancePct: row.totalTenants > 0
        ? Math.round((row.activeTenants / row.totalTenants) * 100)
        : 100
    }));
  }

  get filteredVerticalMatrix() {
    const rows = this.verticalComparisonMatrix;
    if (this.selectedSectorFilter === 'ALL') return rows;
    return rows.filter(r => r.sector === this.selectedSectorFilter);
  }

  exportVerticalMatrixCsv(): void {
    const rows = this.filteredVerticalMatrix;
    const header = ['Sector', 'Verticals', 'Dedicated Hubs', 'Total Tenants', 'Live Active', 'Pending KYC', 'Clearance %', 'Est MRR', 'SLA %'];
    const csvLines = [
      header.join(','),
      ...rows.map(r => [
        `"${r.sector}"`,
        r.verticalCount,
        r.dedicatedCount,
        r.totalTenants,
        r.activeTenants,
        r.pendingTenants,
        `${r.clearancePct}%`,
        `"${r.mrrFormatted}"`,
        `${r.slaPct}%`
      ].join(','))
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `softcodesolution-vertical-matrix-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  onSelectBusiness(b: EnterpriseBusinessItem): void {
    if (this.businessLaunch && this.businessLaunch.observed) {
      this.businessLaunch.emit(b);
    } else if (b.dedicatedHubView) {
      this.navigateTo(b.dedicatedHubView);
    } else {
      this.navigateTo('business-suites');
    }
  }

  getBusinessIcon(iconName?: string): any {
    return (this.icons as any)[iconName || 'Briefcase'] || this.icons.Briefcase;
  }

  getBusinessSubtitle(b: any): string {
    if (!b) return '';
    const tag = b.tagline || '';
    if (tag.includes(',')) {
      return tag.split(',')[0].trim();
    }
    return tag || b.sector || 'Enterprise Suite';
  }

  getBusinessGradient(b: any): string {
    const key = String(b?.id || b?.sector || '').toLowerCase();
    // School & College
    if (key.includes('school')) {
      return 'bg-gradient-to-tr from-blue-600 via-indigo-600 to-indigo-700 text-white shadow-indigo-500/30';
    }
    // Retail Shop
    if (key.includes('retail')) {
      return 'bg-gradient-to-tr from-emerald-500 via-emerald-600 to-teal-600 text-white shadow-emerald-500/30';
    }
    // Restaurant & Cafe
    if (key.includes('restaurant')) {
      return 'bg-gradient-to-tr from-orange-500 via-amber-600 to-orange-600 text-white shadow-orange-500/30';
    }
    // Clinic & Healthcare
    if (key === 'clinic') {
      return 'bg-gradient-to-tr from-rose-500 via-pink-600 to-rose-600 text-white shadow-rose-500/30';
    }
    // Real Estate / Property
    if (key.includes('real_estate') || key.includes('property')) {
      return 'bg-gradient-to-tr from-sky-500 via-blue-600 to-indigo-600 text-white shadow-sky-500/30';
    }
    // Hotel & Hospitality
    if (key.includes('hotel')) {
      return 'bg-gradient-to-tr from-cyan-500 via-teal-600 to-blue-600 text-white shadow-cyan-500/30';
    }
    // Pharmacy
    if (key.includes('pharmacy')) {
      return 'bg-gradient-to-tr from-purple-500 via-purple-600 to-indigo-600 text-white shadow-purple-500/30';
    }
    // Gym & Fitness
    if (key.includes('gym')) {
      return 'bg-gradient-to-tr from-amber-500 via-orange-600 to-red-500 text-white shadow-amber-500/30';
    }
    // Beauty Salon & Spa
    if (key.includes('salon')) {
      return 'bg-gradient-to-tr from-pink-500 via-rose-500 to-fuchsia-600 text-white shadow-pink-500/30';
    }
    // Auto Workshop
    if (key.includes('auto')) {
      return 'bg-gradient-to-tr from-blue-600 via-cyan-600 to-indigo-600 text-white shadow-blue-500/30';
    }
    // Law Firm / Legal
    if (key.includes('law') || key.includes('legal')) {
      return 'bg-gradient-to-tr from-amber-600 via-yellow-600 to-amber-700 text-white shadow-amber-500/30';
    }
    // Travel & Tourism
    if (key.includes('travel')) {
      return 'bg-gradient-to-tr from-indigo-500 via-indigo-600 to-blue-600 text-white shadow-indigo-500/30';
    }
    // NGO & Non-Profit
    if (key.includes('ngo')) {
      return 'bg-gradient-to-tr from-rose-600 via-red-600 to-pink-600 text-white shadow-rose-500/30';
    }
    // Accounting & Tax
    if (key.includes('accounting') || key.includes('tax')) {
      return 'bg-gradient-to-tr from-violet-600 via-indigo-600 to-purple-700 text-white shadow-violet-500/30';
    }
    // Pizza & Fast Food
    if (key.includes('pizza') || key.includes('fastfood')) {
      return 'bg-gradient-to-tr from-red-500 via-orange-600 to-amber-500 text-white shadow-red-500/30';
    }
    // Super Mart & Grocery
    if (key.includes('super_mart') || key.includes('grocery')) {
      return 'bg-gradient-to-tr from-emerald-600 via-teal-600 to-green-600 text-white shadow-emerald-500/30';
    }
    // Wholesale & FMCG
    if (key.includes('wholesale')) {
      return 'bg-gradient-to-tr from-sky-600 via-blue-700 to-indigo-800 text-white shadow-sky-600/30';
    }
    // Construction & Contracting
    if (key.includes('construction')) {
      return 'bg-gradient-to-tr from-amber-500 via-orange-600 to-yellow-600 text-white shadow-amber-500/30';
    }
    // Manufacturing & Factory
    if (key.includes('manufacturing')) {
      return 'bg-gradient-to-tr from-emerald-600 via-teal-600 to-cyan-700 text-white shadow-emerald-600/30';
    }
    // Logistics & Transport
    if (key.includes('logistics')) {
      return 'bg-gradient-to-tr from-cyan-600 via-blue-600 to-teal-600 text-white shadow-cyan-600/30';
    }
    // Event Management
    if (key.includes('event')) {
      return 'bg-gradient-to-tr from-fuchsia-500 via-pink-600 to-purple-600 text-white shadow-fuchsia-500/30';
    }
    // HR & Payroll
    if (key.includes('hr_') || key.includes('payroll')) {
      return 'bg-gradient-to-tr from-indigo-600 via-violet-600 to-purple-600 text-white shadow-indigo-600/30';
    }
    // Cleaning Services
    if (key.includes('cleaning')) {
      return 'bg-gradient-to-tr from-teal-500 via-emerald-600 to-cyan-600 text-white shadow-teal-500/30';
    }
    // Media & Digital Marketing
    if (key.includes('media') || key.includes('marketing')) {
      return 'bg-gradient-to-tr from-rose-500 via-orange-500 to-pink-600 text-white shadow-rose-500/30';
    }
    // eCommerce Store
    if (key.includes('ecommerce')) {
      return 'bg-gradient-to-tr from-purple-600 via-indigo-600 to-violet-700 text-white shadow-purple-600/30';
    }
    // Agriculture & Farm
    if (key.includes('agriculture')) {
      return 'bg-gradient-to-tr from-green-600 via-emerald-600 to-lime-600 text-white shadow-green-600/30';
    }
    // Hospital IPD
    if (key.includes('hospital')) {
      return 'bg-gradient-to-tr from-red-500 via-rose-600 to-pink-600 text-white shadow-red-500/30';
    }
    // Dental Clinic
    if (key.includes('dental')) {
      return 'bg-gradient-to-tr from-cyan-500 via-teal-500 to-blue-500 text-white shadow-cyan-500/30';
    }
    // Coaching Center
    if (key.includes('coaching')) {
      return 'bg-gradient-to-tr from-blue-700 via-indigo-700 to-blue-800 text-white shadow-blue-700/30';
    }
    // Home Services
    if (key.includes('home_services')) {
      return 'bg-gradient-to-tr from-amber-600 via-orange-500 to-yellow-600 text-white shadow-amber-600/30';
    }
    // Cargo & Freight
    if (key.includes('cargo')) {
      return 'bg-gradient-to-tr from-blue-600 via-cyan-600 to-teal-500 text-white shadow-blue-600/30';
    }
    // Solar & Renewable Energy
    if (key.includes('solar')) {
      return 'bg-gradient-to-tr from-amber-400 via-yellow-500 to-orange-500 text-white shadow-amber-400/30';
    }
    return 'bg-gradient-to-tr from-indigo-600 via-indigo-600 to-blue-600 text-white shadow-indigo-500/30';
  }

  getFavoriteModules(){

    if(this.favoriteModules.length){
      return this.favoriteModules;
    }

    return [
      {code:'dashboard',label:'Dashboard'},
      {code:'rbac',label:'RBAC'},
      {code:'payments-sys-list',label:'Payments'},
      {code:'all-tenants',label:'Clients'}
    ];

  }

  getNotifications(): any[] {
    const pending = Number(this.clientTotals?.pending || 0);
    return [
      {
        title: 'Control Plane Ready',
        detail: `${this.clientTotals?.approved ?? 0} verified workspaces active across ${this.allBusinessesList.length} suites`,
        level: 'success'
      },
      {
        title: 'RBAC & Zero-Trust Policy',
        detail: 'Scoped permissions and MFA guardrails enforced',
        level: 'info'
      },
      {
        title: pending > 0 ? 'Tenant KYC Queue' : 'KYC Queue Clear',
        detail: pending > 0 ? `${pending} tenant registration(s) awaiting review` : 'All pending client onboarding reviewed',
        level: pending > 0 ? 'warning' : 'success'
      }
    ];
  }

  getStatistics(): any[] {
    return [
      { label: 'Clients', value: this.clientTotals?.all ?? 0 },
      { label: 'Pending', value: this.clientTotals?.pending ?? 0 },
      { label: 'Approved', value: this.clientTotals?.approved ?? 0 },
      { label: 'Rejected', value: this.clientTotals?.rejected ?? 0 }
    ];
  }

  getMonitoringStatus(): any[] {
    return [
      { name: 'Zero-Trust Auth', status: 'Live' },
      { name: 'Multi-Tenant Core', status: 'Live' },
      { name: 'Billing & Treasury', status: 'Synced' },
      { name: 'License Vault', status: 'Online' },
      { name: 'API Gateway', status: 'Active' },
      { name: '5-Layer DR Sync', status: this.drTelemetrySummary.restoreVerified ? 'Verified' : 'Standby' }
    ];
  }

  getSystemHealth(): any[] {
    if (this.systemHealth?.length) {
      return this.systemHealth;
    }

    return [
      { name: 'Core API', status: 'Live', level: 'success' },
      { name: 'Dual DB WAL', status: 'Synced', level: 'success' },
      { name: 'Edge Gateway', status: 'Online', level: 'success' }
    ];
  }

  getActivityFeed(): DashboardActivity[] {
    if (this.activityFeed.length) {
      return this.activityFeed;
    }

    return [
      {
        title: 'Tenant Registry Synced',
        detail: `${this.clientTotals?.all ?? 0} accounts monitored (${this.clientTotals?.approved ?? 0} active)`,
        level: 'success',
        time: 'Live'
      },
      {
        title: 'SaaS Billing & Plans',
        detail: `${this.allBusinessesList.length} enterprise industry vertical templates active`,
        level: 'info',
        time: 'Synced'
      },
      {
        title: 'RBAC & Audit Engine',
        detail: 'Signed audit trail & zero-trust verification operational',
        level: 'success',
        time: 'Verified'
      }
    ];
  }

  filteredCategories(): any[] {

    const q=this.moduleSearch.trim().toLowerCase();

    if(!q){
      return this.categories;
    }

    return this.categories.filter((c:any)=>
      (c.label||'').toLowerCase().includes(q) ||
      (c.description||'').toLowerCase().includes(q)
    );

  }

  getCategoryLucideIcon(cat: any): any {
    if (!cat) return this.icons?.Layers || 'Layers';
    return cat.icon || this.icons?.Layers || 'Layers';
  }

  getClientKpis(): any[] {
    return [
      {
        label: 'Total Records',
        value: '1,284',
        badge: '+8.4%',
        badgeColor: 'text-emerald-500',
        subtext: 'Across assigned modules',
        icon: this.icons?.Files || 'Files'
      },
      {
        label: 'Active Modules',
        value: this.categories?.length || 6,
        badge: 'Operational',
        badgeColor: 'text-emerald-500',
        subtext: 'Configured business tools',
        icon: this.icons?.Layers || 'Layers'
      },
      {
        label: 'Pending Tasks',
        value: '4',
        badge: 'In Review',
        badgeColor: 'text-amber-500',
        subtext: 'Awaiting client action',
        icon: this.icons?.Clock || 'Clock'
      },
      {
        label: 'Monthly Volume',
        value: '$24,850',
        badge: '+14.2%',
        badgeColor: 'text-emerald-500',
        subtext: 'Billing & operations',
        icon: this.icons?.TrendingUp || 'TrendingUp'
      }
    ];
  }

  getClientActivityFeed(): any[] {
    return [
      {
        title: 'Invoice #INV-2049 generated',
        detail: 'Billing module • Amount $1,420.00 confirmed and logged',
        level: 'success',
        time: '10 min ago'
      },
      {
        title: 'Customer account updated',
        detail: 'CRM profile updated with verified contact details',
        level: 'info',
        time: '45 min ago'
      },
      {
        title: 'Monthly reconciliation report compiled',
        detail: 'Financial records finalized and ready for export',
        level: 'success',
        time: '2 hours ago'
      },
      {
        title: 'Operational inventory checked',
        detail: 'Stock level refreshed across active product catalog',
        level: 'info',
        time: '5 hours ago'
      },
      {
        title: 'Scheduled automated backup verified',
        detail: 'Routine encrypted client workspace snapshot secured',
        level: 'success',
        time: 'Yesterday'
      }
    ];
  }

  quickAddPrimaryRecord(): void {
    if (this.categories && this.categories.length > 0) {
      this.navigateTo(this.categories[0].id + '-add');
    } else {
      this.navigateTo('home');
    }
  }

  viewPrimaryRecords(): void {
    if (this.categories && this.categories.length > 0) {
      this.navigateTo(this.categories[0].id + '-list');
    } else {
      this.navigateTo('home');
    }
  }
}
