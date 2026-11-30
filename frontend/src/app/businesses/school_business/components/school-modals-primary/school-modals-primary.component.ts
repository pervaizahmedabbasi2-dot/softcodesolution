import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import type { SchoolDashboardComponent } from '../../school-dashboard/school-dashboard.component';
import { LucideAngularModule } from 'lucide-angular';
import { MatIconModule } from '@angular/material/icon';
import { SchoolCustomFormFieldsComponent } from '../school-custom-form-fields/school-custom-form-fields.component';
import { SchoolBarcodeComponent } from '../school-barcode/school-barcode.component';
import { SchoolQrCodeComponent } from '../school-barcode/school-barcode.component';

@Component({
  selector: 'app-school-modals-primary',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, MatIconModule, SchoolCustomFormFieldsComponent, SchoolBarcodeComponent, SchoolQrCodeComponent],
  templateUrl: './school-modals-primary.component.html',
  styleUrl: '../../school-dashboard/school-dashboard-shared.css'
})
export class SchoolModalsPrimaryComponent {
  @Input({ required: true }) vm!: SchoolDashboardComponent;
}
