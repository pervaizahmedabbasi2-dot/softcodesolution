import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import type { SchoolDashboardComponent } from '../../school-dashboard/school-dashboard.component';
import { LucideAngularModule } from 'lucide-angular';
import { MatIconModule } from '@angular/material/icon';
import { SchoolAttendanceHubComponent } from '../school-attendance-hub/school-attendance-hub.component';
import { SchoolAttendanceAnalyticsComponent } from '../school-attendance-analytics/school-attendance-analytics.component';
import { SchoolQrScannerComponent } from '../school-qr-scanner/school-qr-scanner.component';
import { SchoolLiveStageComponent } from '../school-live-stage/school-live-stage.component';
import { OfflineRecordingsVaultComponent } from '../offline-recordings-vault/offline-recordings-vault.component';
import { SchoolTableDirective } from '../../directives/school-table.directive';
import { SchoolCustomFormFieldsComponent } from '../school-custom-form-fields/school-custom-form-fields.component';

@Component({
  selector: 'app-school-principal-portal',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, MatIconModule, SchoolAttendanceHubComponent, SchoolAttendanceAnalyticsComponent, SchoolQrScannerComponent, SchoolLiveStageComponent, OfflineRecordingsVaultComponent, SchoolTableDirective, SchoolCustomFormFieldsComponent],
  templateUrl: './school-principal-portal.component.html',
  styleUrl: '../../school-dashboard/school-dashboard-shared.css'
})
export class SchoolPrincipalPortalComponent {
  @Input({ required: true }) vm!: SchoolDashboardComponent;
}
