import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  CheckCircle2,
  Clock,
  Code,
  Database,
  Download,
  Eye,
  Layers,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  UserX,
  X,
  XCircle,
} from 'lucide-angular';
import { DashboardAllClientsComponent } from './all-clients.component';

describe('DashboardAllClientsComponent', () => {
  let component: DashboardAllClientsComponent;
  let fixture: ComponentFixture<DashboardAllClientsComponent>;

  const sampleClient = {
    id: 'cl_101',
    full_name: 'Tariq Mahmood',
    email: 'tariq@academy.edu',
    company_name: 'Al-Huda Academy',
    business_type: 'school_college',
    status: 'approved',
    plan_name: 'Starter',
    subscription_status: 'active',
    created_at: '2026-12-01',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DashboardAllClientsComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(DashboardAllClientsComponent);
    component = fixture.componentInstance;
    component.activeView = 'all-tenants';
    component.userRole = 'SUPER_ADMIN';
    component.icons = {
      Users,
      ShieldCheck,
      Clock,
      UserCheck,
      UserX,
      Database,
      Download,
      Code,
      Search,
      X,
      Sparkles,
      Layers,
      Eye,
      CheckCircle2,
      XCircle,
      Lock,
    };
    component.getInitials = () => 'TM';
    component.allSuperadminClients = [sampleClient];
    component.superadminClients = [sampleClient];
    component.clientTotal = 1;
    component.clientTotals = { pending: 0, approved: 1, rejected: 0, all: 1 };
    fixture.detectChanges();
  });

  it('should render the client directory with Plan quick action button', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Al-Huda Academy');
    expect(compiled.textContent).toContain('Plan');
  });

  it('should emit assignSubscription when clicking Plan quick action for a client', () => {
    let emittedClient: unknown = null;
    component.assignSubscription.subscribe((client) => {
      emittedClient = client;
    });

    component.openAssignSubscription(sampleClient);
    expect(emittedClient).toEqual(sampleClient);
  });
});
