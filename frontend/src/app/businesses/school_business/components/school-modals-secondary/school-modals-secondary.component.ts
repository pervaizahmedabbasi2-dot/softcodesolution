import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import type { SchoolDashboardComponent } from '../../school-dashboard/school-dashboard.component';
import { LucideAngularModule } from 'lucide-angular';
import { MatIconModule } from '@angular/material/icon';
import { SavedWhiteboardModalComponent } from '../saved-whiteboard-modal/saved-whiteboard-modal.component';
import { SchoolTableDirective } from '../../directives/school-table.directive';
import { SchoolTableColumnModalComponent } from '../school-table-column-modal/school-table-column-modal.component';
import { SchoolTableStatementModalComponent } from '../school-table-statement-modal/school-table-statement-modal.component';
import { SchoolCustomFormFieldsComponent } from '../school-custom-form-fields/school-custom-form-fields.component';
import { PasskeyManagerComponent } from '../../../../auth_security/passkey-manager/passkey-manager.component';

@Component({
  selector: 'app-school-modals-secondary',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, MatIconModule, SavedWhiteboardModalComponent, SchoolTableDirective, SchoolTableColumnModalComponent, SchoolTableStatementModalComponent, SchoolCustomFormFieldsComponent, PasskeyManagerComponent],
  templateUrl: './school-modals-secondary.component.html',
  styleUrl: '../../school-dashboard/school-dashboard-shared.css'
})
export class SchoolModalsSecondaryComponent {
  @Input({ required: true }) vm!: SchoolDashboardComponent;
}
