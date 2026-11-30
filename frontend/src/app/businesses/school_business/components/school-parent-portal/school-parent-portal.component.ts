import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import type { SchoolDashboardComponent } from '../../school-dashboard/school-dashboard.component';
import { LucideAngularModule } from 'lucide-angular';
import { MatIconModule } from '@angular/material/icon';
import { SchoolAttendanceAnalyticsComponent } from '../school-attendance-analytics/school-attendance-analytics.component';
import { SchoolLiveStageComponent } from '../school-live-stage/school-live-stage.component';
import { OfflineRecordingsVaultComponent } from '../offline-recordings-vault/offline-recordings-vault.component';
import { SchoolTableDirective } from '../../directives/school-table.directive';

@Component({
  selector: 'app-school-parent-portal',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, MatIconModule, SchoolAttendanceAnalyticsComponent, SchoolLiveStageComponent, OfflineRecordingsVaultComponent, SchoolTableDirective],
  templateUrl: './school-parent-portal.component.html',
  styleUrl: '../../school-dashboard/school-dashboard-shared.css'
})
export class SchoolParentPortalComponent {
  @Input({ required: true }) vm!: SchoolDashboardComponent;
}
