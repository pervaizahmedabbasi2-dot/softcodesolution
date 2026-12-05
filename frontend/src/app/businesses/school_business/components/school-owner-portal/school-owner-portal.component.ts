import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import type { SchoolDashboardComponent } from '../../school-dashboard/school-dashboard.component';
import { LucideAngularModule } from 'lucide-angular';
import { MatIconModule } from '@angular/material/icon';
import { SchoolAttendanceHubComponent } from '../school-attendance-hub/school-attendance-hub.component';
import { SchoolTableDirective } from '../../directives/school-table.directive';
import { SchoolOwnerModulesComponent } from '../school-owner-modules/school-owner-modules.component';

@Component({
  selector: 'app-school-owner-portal',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, MatIconModule, SchoolAttendanceHubComponent, SchoolTableDirective, SchoolOwnerModulesComponent],
  templateUrl: './school-owner-portal.component.html',
  styleUrl: '../../school-dashboard/school-dashboard-shared.css'
})
export class SchoolOwnerPortalComponent {
  readonly Math = Math;
  @Input({ required: true }) vm!: SchoolDashboardComponent;
}
