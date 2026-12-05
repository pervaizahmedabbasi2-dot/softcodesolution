import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import type { SchoolDashboardComponent } from '../../school-dashboard/school-dashboard.component';
import { LucideAngularModule } from 'lucide-angular';
import { MatIconModule } from '@angular/material/icon';
import { SchoolPrintStudioComponent } from '../school-print-studio/school-print-studio.component';
import { SchoolQrScannerComponent } from '../school-qr-scanner/school-qr-scanner.component';
import { SchoolLiveStageComponent } from '../school-live-stage/school-live-stage.component';
import { OfflineRecordingsVaultComponent } from '../offline-recordings-vault/offline-recordings-vault.component';
import { CourseTimetableComponent } from '../course-timetable/course-timetable.component';
import { SchoolTableDirective } from '../../directives/school-table.directive';
import { SchoolCustomFormFieldsComponent } from '../school-custom-form-fields/school-custom-form-fields.component';
import { PasskeyManagerComponent } from '../../../../auth_security/passkey-manager/passkey-manager.component';
import { SchoolInternationalComplianceComponent } from '../school-international-compliance/school-international-compliance.component';
import { SchoolOwnerReportsComponent } from '../school-owner-reports/school-owner-reports.component';

@Component({
  selector: 'app-school-owner-modules',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, MatIconModule, SchoolPrintStudioComponent, SchoolQrScannerComponent, SchoolLiveStageComponent, OfflineRecordingsVaultComponent, CourseTimetableComponent, SchoolTableDirective, SchoolCustomFormFieldsComponent, PasskeyManagerComponent, SchoolInternationalComplianceComponent, SchoolOwnerReportsComponent],
  templateUrl: './school-owner-modules.component.html',
  styleUrl: '../../school-dashboard/school-dashboard-shared.css'
})
export class SchoolOwnerModulesComponent {
  readonly Math = Math;
  @Input({ required: true }) vm!: SchoolDashboardComponent;
}
