import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { StoreComponent } from './store.component';

describe('StoreComponent', () => {
  let component: StoreComponent;
  let fixture: ComponentFixture<StoreComponent>;
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/business-types')) {
        return new Response(
          JSON.stringify({
            ok: true,
            school_only_mode: true,
            business_types: [
              { id: 'school_college', name: 'School & College Management', launch_status: 'live', is_public_visible: true },
              { id: 'accounting_tax', name: 'Accounting & Tax Services', launch_status: 'coming_soon', is_public_visible: false },
              { id: 'pharmacy_medical', name: 'Pharmacy & Medical Store', launch_status: 'coming_soon', is_public_visible: false }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ ok: true, gateways: [] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    await TestBed.configureTestingModule({
      imports: [StoreComponent],
      providers: [provideRouter([])]
    }).compileComponents();

    fixture = TestBed.createComponent(StoreComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('prioritizes LIVE School / College Management first in School-Only Launch Mode', () => {
    const first = component.displayProducts[0];
    expect(first).toBeTruthy();
    expect(first.title).toBe('School / College Management');
    expect(component.getProductLaunchStatus(first)).toBe('live');

    const html = (fixture.nativeElement as HTMLElement).textContent || '';
    expect(html).toContain('Live Now');
    expect(html).toContain('Coming Soon');
  });

  it('guards unlaunched coming_soon suites with Early Access instead of opening checkout', () => {
    const accounting = component.products.find(p => p.title === 'Accounting & Tax Services')!;
    expect(component.getProductLaunchStatus(accounting)).toBe('coming_soon');

    component.openCheckout(accounting);
    expect(component.checkoutProduct).toBeNull();
    expect(component.authGateProduct).toBeNull();
    expect(component.checkoutBannerMessage).toContain('Coming Soon');
  });

  it('hides suites marked hidden without deleting catalog data', () => {
    component.launchStatusMap = {
      ...component.launchStatusMap,
      accounting_tax: 'hidden'
    };
    const visibleTitles = component.visibleCatalogProducts.map(p => p.title);
    expect(visibleTitles).not.toContain('Accounting & Tax Services');
    expect(visibleTitles).toContain('School / College Management');
  });
});
