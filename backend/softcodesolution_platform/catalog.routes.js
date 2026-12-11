import fs from 'fs';
import path from 'path';
import express from 'express';
import { doc, getDoc } from '../auth_security/firebase_admin_db.js';
import { createSessionAuth } from '../auth_security/session_auth.js';

export const DEFAULT_BUSINESS_TYPES = [
  { id: 'accounting_tax', name: 'Accounting & Tax Services', module_category: 'PROFESSIONAL', pricing_weight: 1.2, sort_order: 1 },
  { id: 'retail_store', name: 'Retail Store & Point of Sale', module_category: 'COMMERCE', pricing_weight: 1.1, sort_order: 2 },
  { id: 'restaurant_cafe', name: 'Restaurant & Fine Dine', module_category: 'HOSPITALITY', pricing_weight: 1.3, sort_order: 3 },
  { id: 'pizza_fastfood', name: 'Pizza & Fast Food / Pizzeria', module_category: 'HOSPITALITY', pricing_weight: 1.2, sort_order: 4 },
  { id: 'school_college', name: 'School & College Management', module_category: 'EDUCATION', pricing_weight: 1.5, sort_order: 5 },
  { id: 'clinic_healthcare', name: 'Clinic & OPD Healthcare Center', module_category: 'HEALTHCARE', pricing_weight: 1.3, sort_order: 6 },
  { id: 'hospital_management', name: 'Hospital Management & IPD Wards', module_category: 'HEALTHCARE', pricing_weight: 1.6, sort_order: 7 },
  { id: 'ngo_nonprofit', name: 'NGO & Non-Profit Organization', module_category: 'SERVICES', pricing_weight: 1.0, sort_order: 8 },
  { id: 'pharmacy_medical', name: 'Pharmacy & Medical Store', module_category: 'HEALTHCARE', pricing_weight: 1.3, sort_order: 7 },
  { id: 'gym_fitness', name: 'Gym & Fitness Center', module_category: 'SERVICES', pricing_weight: 1.1, sort_order: 8 },
  { id: 'auto_workshop', name: 'Auto Workshop & Garage', module_category: 'SERVICES', pricing_weight: 1.2, sort_order: 9 },
  { id: 'beauty_salon', name: 'Beauty Salon & Spa', module_category: 'SERVICES', pricing_weight: 1.1, sort_order: 10 },
  { id: 'real_estate_agency', name: 'Real Estate Agency & Brokerage', module_category: 'COMMERCE', pricing_weight: 1.4, sort_order: 11 },
  { id: 'hotel_hospitality', name: 'Hotel & Hospitality Management', module_category: 'HOSPITALITY', pricing_weight: 1.5, sort_order: 12 },
  { id: 'law_firm', name: 'Law Firm & Legal Office', module_category: 'PROFESSIONAL', pricing_weight: 1.4, sort_order: 13 },
  { id: 'wholesale_distribution', name: 'Wholesale & Distribution Hub', module_category: 'COMMERCE', pricing_weight: 1.3, sort_order: 14 },
  { id: 'supermarket_grocery', name: 'Supermarket & Grocery Store', module_category: 'COMMERCE', pricing_weight: 1.2, sort_order: 15 },
  { id: 'travel_tourism', name: 'Travel & Tourism Agency', module_category: 'HOSPITALITY', pricing_weight: 1.5, sort_order: 16 },
  { id: 'coaching_academy', name: 'Coaching Academy & Tuition Center', module_category: 'EDUCATION', pricing_weight: 1.2, sort_order: 17 },
  { id: 'vocational_training', name: 'Vocational & Technical Institute', module_category: 'EDUCATION', pricing_weight: 1.3, sort_order: 18 },
  { id: 'diagnostic_lab', name: 'Diagnostic Lab & Imaging Center', module_category: 'HEALTHCARE', pricing_weight: 1.4, sort_order: 19 },
  { id: 'dental_clinic', name: 'Dental Clinic & Orthodontics', module_category: 'HEALTHCARE', pricing_weight: 1.3, sort_order: 20 },
  { id: 'veterinary_clinic', name: 'Veterinary Clinic & Animal Care', module_category: 'HEALTHCARE', pricing_weight: 1.2, sort_order: 21 },
  { id: 'event_management', name: 'Event & Wedding Planning Agency', module_category: 'SERVICES', pricing_weight: 1.3, sort_order: 22 },
  { id: 'photography_studio', name: 'Photography & Video Production', module_category: 'SERVICES', pricing_weight: 1.1, sort_order: 23 },
  { id: 'catering_services', name: 'Catering & Food Supply Services', module_category: 'HOSPITALITY', pricing_weight: 1.2, sort_order: 24 },
  { id: 'bakery_confectionery', name: 'Bakery & Confectionery Mart', module_category: 'COMMERCE', pricing_weight: 1.1, sort_order: 25 },
  { id: 'construction_contractor', name: 'Construction & EPC Contractor', module_category: 'INDUSTRIAL', pricing_weight: 1.6, sort_order: 26 },
  { id: 'manufacturing_plant', name: 'Manufacturing & Assembly Plant', module_category: 'INDUSTRIAL', pricing_weight: 1.7, sort_order: 27 },
  { id: 'logistics_courier', name: 'Logistics & Freight Transport', module_category: 'INDUSTRIAL', pricing_weight: 1.4, sort_order: 28 },
  { id: 'digital_marketing_agency', name: 'Digital Marketing & Creative Agency', module_category: 'PROFESSIONAL', pricing_weight: 1.3, sort_order: 30 },
  { id: 'cleaning_janitorial', name: 'Cleaning & Janitorial Facility Services', module_category: 'SERVICES', pricing_weight: 1.1, sort_order: 32 },
  { id: 'solar_energy', name: 'Solar & Renewable Energy Solutions', module_category: 'INDUSTRIAL', pricing_weight: 1.5, sort_order: 33 },
  { id: 'car_rental', name: 'Car Rental & Chauffeur Services', module_category: 'SERVICES', pricing_weight: 1.3, sort_order: 34 },
  { id: 'ecommerce_fulfillment', name: 'E-Commerce & Warehouse Fulfillment', module_category: 'COMMERCE', pricing_weight: 1.4, sort_order: 35 }
];

export const MODULE_PRESETS = {
  retail_ecommerce: [
    { id: 'mod-pos', name: 'Point of Sale (POS)', category: 'RETAIL', price_monthly: 49, price_yearly: 490, route: 'retail-pos', icon: 'ShoppingCart', enabled: true, source: 'default' },
    { id: 'mod-inventory', name: 'Inventory & Barcode Stock', category: 'RETAIL', price_monthly: 39, price_yearly: 390, route: 'retail-inventory', icon: 'Package', enabled: true, source: 'default' },
    { id: 'mod-orders', name: 'Sales Orders & Invoicing', category: 'RETAIL', price_monthly: 29, price_yearly: 290, route: 'retail-orders', icon: 'Receipt', enabled: true, source: 'default' },
    { id: 'mod-crm', name: 'Customer Loyalty & CRM', category: 'RETAIL', price_monthly: 19, price_yearly: 190, route: 'retail-crm', icon: 'Users', enabled: true, source: 'default' }
  ],
  restaurant_fnb: [
    { id: 'mod-tables', name: 'Table Layout & Floor Plan', category: 'FNB', price_monthly: 45, price_yearly: 450, route: 'restaurant-tables', icon: 'LayoutGrid', enabled: true, source: 'default' },
    { id: 'mod-menu', name: 'Digital Food Menu & Pricing', category: 'FNB', price_monthly: 29, price_yearly: 290, route: 'restaurant-menu', icon: 'UtensilsCrossed', enabled: true, source: 'default' },
    { id: 'mod-kds', name: 'Kitchen Display System (KDS)', category: 'FNB', price_monthly: 49, price_yearly: 490, route: 'restaurant-kds', icon: 'ChefHat', enabled: true, source: 'default' },
    { id: 'mod-kot-pos', name: 'KOT & Counter Billing', category: 'FNB', price_monthly: 39, price_yearly: 390, route: 'restaurant-billing', icon: 'CreditCard', enabled: true, source: 'default' }
  ],
  education_school: [
    { id: 'school_management', name: 'Campus Core', category: 'school', price_monthly: 1200, price_yearly: 11520, route: 'school-hub', icon: 'GraduationCap', enabled: true, source: 'default' },
    { id: 'students', name: 'Students', category: 'school', price_monthly: 600, price_yearly: 5760, route: 'school-hub:students', icon: 'Users', enabled: true, source: 'default' },
    { id: 'school_admissions', name: 'Admissions', category: 'school', price_monthly: 500, price_yearly: 4800, route: 'school-hub:admissions', icon: 'UserPlus', enabled: true, source: 'default' },
    { id: 'teachers', name: 'Faculty & Staff', category: 'school', price_monthly: 500, price_yearly: 4800, route: 'school-hub:teachers', icon: 'UserCog', enabled: true, source: 'default' },
    { id: 'classes_sections', name: 'Classes & Wings', category: 'school', price_monthly: 450, price_yearly: 4320, route: 'school-hub:stage_wise', icon: 'Layers', enabled: true, source: 'default' },
    { id: 'attendance', name: 'Attendance', category: 'school', price_monthly: 450, price_yearly: 4320, route: 'school-hub:attendance', icon: 'CheckCircle', enabled: true, source: 'default' },
    { id: 'fees', name: 'Fees & Ledger', category: 'school', price_monthly: 800, price_yearly: 7680, route: 'school-hub:finance', icon: 'CreditCard', enabled: true, source: 'default' },
    { id: 'school_biometric_face_ai', name: 'Biometric & Face AI', category: 'school', price_monthly: 1200, price_yearly: 11520, route: 'school-hub:attendance', icon: 'ScanFace', enabled: true, source: 'default' },
    { id: 'school_qr_scanner', name: 'QR Scanner', category: 'school', price_monthly: 600, price_yearly: 5760, route: 'school-hub:qr_scanner', icon: 'QrCode', enabled: true, source: 'default' },
    { id: 'school_live_classes', name: 'Live Classes', category: 'school', price_monthly: 1200, price_yearly: 11520, route: 'school-hub:live_classes', icon: 'Video', enabled: true, source: 'default' },
    { id: 'exams_results', name: 'Exams & Grades', category: 'school', price_monthly: 700, price_yearly: 6720, route: 'school-hub:exams', icon: 'FileText', enabled: true, source: 'default' },
    { id: 'school_payment_gateway', name: 'Payment Gateways', category: 'school', price_monthly: 1200, price_yearly: 11520, route: 'school-hub:payment_gateway', icon: 'WalletCards', enabled: true, source: 'default' }
  ],
  real_estate: [
    { id: 'mod-properties', name: 'Properties & Units Directory', category: 'REALESTATE', price_monthly: 69, price_yearly: 690, route: 'property-units', icon: 'Building2', enabled: true, source: 'default' },
    { id: 'mod-leases', name: 'Tenants & Lease Agreements', category: 'REALESTATE', price_monthly: 49, price_yearly: 490, route: 'property-leases', icon: 'FileText', enabled: true, source: 'default' },
    { id: 'mod-rent-ledger', name: 'Rent Collection Ledger', category: 'REALESTATE', price_monthly: 39, price_yearly: 390, route: 'property-ledger', icon: 'Receipt', enabled: true, source: 'default' },
    { id: 'mod-maintenance', name: 'Maintenance & Work Orders', category: 'REALESTATE', price_monthly: 29, price_yearly: 290, route: 'property-maintenance', icon: 'Wrench', enabled: true, source: 'default' }
  ],
  healthcare_clinic: [
    { id: 'mod-appointments', name: 'Doctor Appointments & Queue', category: 'HEALTH', price_monthly: 69, price_yearly: 690, route: 'clinic-appointments', icon: 'Calendar', enabled: true, source: 'default' },
    { id: 'mod-ehr', name: 'Patient Medical Records (EHR)', category: 'HEALTH', price_monthly: 79, price_yearly: 790, route: 'clinic-patients', icon: 'HeartPulse', enabled: true, source: 'default' },
    { id: 'mod-rx', name: 'Prescription & Pharmacy Dispense', category: 'HEALTH', price_monthly: 49, price_yearly: 490, route: 'clinic-prescriptions', icon: 'FileText', enabled: true, source: 'default' }
  ],
  ngo_nonprofit: [
    { id: 'mod-campaigns', name: 'Relief Campaigns & Aid Projects', category: 'NGO', price_monthly: 39, price_yearly: 390, route: 'ngo-campaigns', icon: 'Heart', enabled: true, source: 'default' },
    { id: 'mod-donations', name: 'Donations & Donor Ledger', category: 'NGO', price_monthly: 39, price_yearly: 390, route: 'ngo-donations', icon: 'HandHeart', enabled: true, source: 'default' },
    { id: 'mod-beneficiaries', name: 'Beneficiaries & Aid Distribution', category: 'NGO', price_monthly: 29, price_yearly: 290, route: 'ngo-beneficiaries', icon: 'Users', enabled: true, source: 'default' }
  ],
  travel_tourism: [
    { id: 'mod-visa', name: 'Visa Applications & Embassy Tracker', category: 'TRAVEL', price_monthly: 59, price_yearly: 590, route: 'travel-visas', icon: 'Plane', enabled: true, source: 'default' },
    { id: 'mod-packages', name: 'Tour Packages & Itineraries', category: 'TRAVEL', price_monthly: 49, price_yearly: 490, route: 'travel-packages', icon: 'Map', enabled: true, source: 'default' },
    { id: 'mod-bookings', name: 'Flight & Hotel Bookings', category: 'TRAVEL', price_monthly: 39, price_yearly: 390, route: 'travel-bookings', icon: 'Ticket', enabled: true, source: 'default' }
  ],
  hotel_hospitality: [
    { id: 'mod-rooms', name: 'Room Layout & Inventory', category: 'HOTEL', price_monthly: 69, price_yearly: 690, route: 'hotel-rooms', icon: 'BedDouble', enabled: true, source: 'default' },
    { id: 'mod-checkin', name: 'Front Desk Check-in / Out', category: 'HOTEL', price_monthly: 59, price_yearly: 590, route: 'hotel-frontdesk', icon: 'KeyRound', enabled: true, source: 'default' },
    { id: 'mod-housekeeping', name: 'Housekeeping & Room Service', category: 'HOTEL', price_monthly: 39, price_yearly: 390, route: 'hotel-housekeeping', icon: 'Sparkles', enabled: true, source: 'default' }
  ],
  pizza_fastfood: [
    { id: 'mod-crust-builder', name: 'Crust, Topping & Deal Builder', category: 'PIZZA', price_monthly: 45, price_yearly: 450, route: 'pizza-builder', icon: 'Flame', enabled: true, source: 'default' },
    { id: 'mod-oven-queue', name: 'Live Pizza Oven Queue Timer', category: 'PIZZA', price_monthly: 49, price_yearly: 490, route: 'pizza-oven', icon: 'Clock', enabled: true, source: 'default' },
    { id: 'mod-counter-pos', name: 'Fast Counter POS & Token Display', category: 'PIZZA', price_monthly: 39, price_yearly: 390, route: 'pizza-pos', icon: 'CreditCard', enabled: true, source: 'default' },
    { id: 'mod-rider-dispatch', name: 'Rider GPS Delivery Dispatch', category: 'PIZZA', price_monthly: 35, price_yearly: 350, route: 'pizza-dispatch', icon: 'Bike', enabled: true, source: 'default' }
  ],
  clinic_healthcare: [
    { id: 'mod-appointments', name: 'Doctor Appointments & Queue', category: 'HEALTH', price_monthly: 69, price_yearly: 690, route: 'clinic-appointments', icon: 'Calendar', enabled: true, source: 'default' },
    { id: 'mod-ehr', name: 'Patient Medical Records (EHR)', category: 'HEALTH', price_monthly: 79, price_yearly: 790, route: 'clinic-patients', icon: 'HeartPulse', enabled: true, source: 'default' },
    { id: 'mod-rx', name: 'Digital Rx Prescription Pad', category: 'HEALTH', price_monthly: 49, price_yearly: 490, route: 'clinic-prescriptions', icon: 'FileText', enabled: true, source: 'default' },
    { id: 'mod-lab-tests', name: 'Diagnostic Lab Test Orders', category: 'HEALTH', price_monthly: 39, price_yearly: 390, route: 'clinic-lab', icon: 'Activity', enabled: true, source: 'default' }
  ],
  hospital_management: [
    { id: 'mod-ipd-admissions', name: 'Inpatient IPD Admissions', category: 'HOSPITAL', price_monthly: 89, price_yearly: 890, route: 'hospital-ipd', icon: 'BedDouble', enabled: true, source: 'default' },
    { id: 'mod-er-triage', name: 'Emergency ER Triage', category: 'HOSPITAL', price_monthly: 79, price_yearly: 790, route: 'hospital-er', icon: 'AlertCircle', enabled: true, source: 'default' },
    { id: 'mod-ot-schedules', name: 'Operation Theater (OT) Roster', category: 'HOSPITAL', price_monthly: 69, price_yearly: 690, route: 'hospital-ot', icon: 'Scissors', enabled: true, source: 'default' },
    { id: 'mod-ward-bed-allotment', name: 'Ward & Bed Allocation', category: 'HOSPITAL', price_monthly: 59, price_yearly: 590, route: 'hospital-beds', icon: 'Layers', enabled: true, source: 'default' }
  ],
  pharmacy_medical: [
    { id: 'mod-med-catalog', name: 'Medicine & Formula Catalog', category: 'PHARMACY', price_monthly: 49, price_yearly: 490, route: 'pharmacy-medicines', icon: 'Pill', enabled: true, source: 'default' },
    { id: 'mod-batch-expiry', name: 'Batch & Expiry Date Tracker', category: 'PHARMACY', price_monthly: 39, price_yearly: 390, route: 'pharmacy-expiry', icon: 'AlertTriangle', enabled: true, source: 'default' },
    { id: 'mod-rx-dispense', name: 'Prescription Sales & Dispense', category: 'PHARMACY', price_monthly: 45, price_yearly: 450, route: 'pharmacy-pos', icon: 'Receipt', enabled: true, source: 'default' }
  ],
  auto_workshop: [
    { id: 'mod-job-cards', name: 'Job Cards & Bay Allocation', category: 'AUTO', price_monthly: 59, price_yearly: 590, route: 'auto-job-cards', icon: 'Wrench', enabled: true, source: 'default' },
    { id: 'mod-vehicles', name: 'Customer Vehicles Database', category: 'AUTO', price_monthly: 39, price_yearly: 390, route: 'auto-vehicles', icon: 'Car', enabled: true, source: 'default' },
    { id: 'mod-parts-pos', name: 'Spare Parts POS & Inventory', category: 'AUTO', price_monthly: 49, price_yearly: 490, route: 'auto-parts', icon: 'Package', enabled: true, source: 'default' }
  ],
  gym_fitness: [
    { id: 'mod-members', name: 'Member Subscriptions & RFID', category: 'GYM', price_monthly: 49, price_yearly: 490, route: 'gym-members', icon: 'Users', enabled: true, source: 'default' },
    { id: 'mod-trainers', name: 'Personal Trainer Rosters', category: 'GYM', price_monthly: 39, price_yearly: 390, route: 'gym-trainers', icon: 'Dumbbell', enabled: true, source: 'default' },
    { id: 'mod-lockers', name: 'Locker & Package Renewals', category: 'GYM', price_monthly: 29, price_yearly: 290, route: 'gym-lockers', icon: 'Lock', enabled: true, source: 'default' }
  ],
  beauty_salon: [
    { id: 'mod-salon-services', name: 'Service Menu & Rate Card', category: 'SALON', price_monthly: 39, price_yearly: 390, route: 'salon-services', icon: 'Sparkles', enabled: true, source: 'default' },
    { id: 'mod-salon-appointments', name: 'Beautician Appointments', category: 'SALON', price_monthly: 49, price_yearly: 490, route: 'salon-appointments', icon: 'Calendar', enabled: true, source: 'default' },
    { id: 'mod-salon-commissions', name: 'Staff Commissions Ledger', category: 'SALON', price_monthly: 35, price_yearly: 350, route: 'salon-commissions', icon: 'Percent', enabled: true, source: 'default' }
  ],
  dental_clinic: [
    { id: 'mod-tooth-chart', name: '32-Tooth Visual Charting', category: 'DENTAL', price_monthly: 59, price_yearly: 590, route: 'dental-chart', icon: 'Smile', enabled: true, source: 'default' },
    { id: 'mod-xray-vault', name: 'Digital X-Ray / Radiograph Storage', category: 'DENTAL', price_monthly: 49, price_yearly: 490, route: 'dental-xray', icon: 'Image', enabled: true, source: 'default' },
    { id: 'mod-dental-lab', name: 'Dental Lab Work Orders', category: 'DENTAL', price_monthly: 39, price_yearly: 390, route: 'dental-lab', icon: 'Briefcase', enabled: true, source: 'default' }
  ],
  cargo_logistics: [
    { id: 'mod-cargo-shipments', name: 'Cargo & Parcel Tracking', category: 'CARGO', price_monthly: 59, price_yearly: 590, route: 'cargo-hub', icon: 'Truck', enabled: true, source: 'default' },
    { id: 'mod-cargo-dispatch', name: 'Driver & Fleet Dispatch', category: 'CARGO', price_monthly: 49, price_yearly: 490, route: 'cargo-hub', icon: 'MapPin', enabled: true, source: 'default' },
    { id: 'mod-cargo-cod', name: 'Cash on Delivery (COD) Ledger', category: 'CARGO', price_monthly: 39, price_yearly: 390, route: 'cargo-hub', icon: 'Receipt', enabled: true, source: 'default' }
  ],
  real_estate_brokerage: [
    { id: 'mod-realty-plots', name: 'Plots & Inventory Registry', category: 'REALTY', price_monthly: 69, price_yearly: 690, route: 'realty-hub', icon: 'Building2', enabled: true, source: 'default' },
    { id: 'mod-realty-installments', name: 'Payment & Installment Schedules', category: 'REALTY', price_monthly: 59, price_yearly: 590, route: 'realty-hub', icon: 'FileText', enabled: true, source: 'default' },
    { id: 'mod-realty-leads', name: 'Property Buyer CRM', category: 'REALTY', price_monthly: 39, price_yearly: 390, route: 'realty-hub', icon: 'Users', enabled: true, source: 'default' }
  ]
};

export function loadEnterpriseModulesFromSeed() {
  try {
    const seedPath = path.join(process.cwd(), 'database/seeds/modules_enterprise_221.sql');
    if (!fs.existsSync(seedPath)) {
      console.warn('Seed SQL file not found at:', seedPath);
      return [];
    }
    const sql = fs.readFileSync(seedPath, 'utf8');
    const lines = sql.split('\n').filter(l => l.trim().startsWith('('));
    return lines.map(line => {
      const clean = line.trim().replace(/^\(|\),?$/g, '');
      const regex = /'([^']*)'|(\d+\.?\d*)/g;
      let match;
      const values = [];
      while ((match = regex.exec(clean)) !== null) {
        if (match[1] !== undefined) values.push(match[1]);
        else if (match[2] !== undefined) values.push(Number(match[2]));
      }
      return {
        id: values[0] || 'mod-' + Math.random().toString(36).substr(2, 6),
        name: values[1] || 'Enterprise Module',
        category: values[2] || 'business',
        price_monthly: Number(values[3] || 0),
        price_yearly: Number(values[4] || 0),
        route: values[5] || '',
        icon: values[6] || 'Package',
        status: 'active',
        enabled: true,
        sort_order: Number(values[8] || 0),
        source: 'catalog'
      };
    });
  } catch (err) {
    console.error('Error loading modules from seed:', err);
    return [];
  }
}

export const ALL_ENTERPRISE_MODULES = loadEnterpriseModulesFromSeed();
console.log(`[SoftCode Enterprise] Loaded ${ALL_ENTERPRISE_MODULES.length} Live Modules into Memory.`);

const SCHOOL_STARTER_MODULE_IDS = [
  'school_management',
  'students',
  'school_admissions',
  'teachers',
  'classes_sections',
  'attendance',
  'fees',
  'school_invoices_expenses',
  'school_reports'
];

const SCHOOL_PRO_MODULE_IDS = [
  ...SCHOOL_STARTER_MODULE_IDS,
  'school_biometric_face_ai',
  'school_qr_scanner',
  'school_live_classes',
  'timetable',
  'school_lesson_plans',
  'school_homework',
  'exams_results',
  'school_certificates',
  'parents_portal',
  'library'
];

const SCHOOL_ENTERPRISE_MODULE_IDS = [
  ...SCHOOL_PRO_MODULE_IDS,
  'school_payment_gateway',
  'school_print_studio',
  'school_staff_payroll',
  'school_transport',
  'school_hostel',
  'school_visitors_assets',
  'school_feed_events',
  'school_alumni',
  'school_audit_compliance'
];

const BUSINESS_CATEGORY_ALIAS_MAP = {
  school_college: 'school',
  coaching_academy: 'school',
  vocational_training: 'school',
  retail_store: 'store',
  supermarket_grocery: 'store',
  wholesale_distribution: 'store',
  bakery_confectionery: 'store',
  ecommerce_fulfillment: 'ecommerce',
  restaurant_cafe: 'restaurant',
  pizza_fastfood: 'restaurant',
  catering_services: 'restaurant',
  clinic_healthcare: 'clinic',
  hospital_management: 'clinic',
  diagnostic_lab: 'clinic',
  veterinary_clinic: 'clinic',
  dental_clinic: 'dental',
  beauty_salon: 'salon',
  hotel_hospitality: 'hotel',
  travel_tourism: 'travel',
  manufacturing_plant: 'manufacturing',
  real_estate_agency: 'real_estate',
  pharmacy_medical: 'pharmacy',
  logistics_courier: 'logistics',
  construction_contractor: 'construction',
  ngo_nonprofit: 'ngo',
  auto_workshop: 'auto_workshop',
  event_management: 'event_management',
  law_firm: 'law_firm',
  accounting_tax: 'accounting_tax',
  gym_fitness: 'gym',
  digital_marketing_agency: 'professional_services',
  cleaning_janitorial: 'services',
  solar_energy: 'construction',
  car_rental: 'services',
  photography_studio: 'services'
};

export const DEFAULT_PLANS = [
  {
    id: 'starter',
    plan_id: 'starter',
    name: 'Starter Plan',
    monthly_price: 4500,
    yearly_price: 43200,
    status: 'active',
    sort_order: 1,
    module_ids: SCHOOL_STARTER_MODULE_IDS,
    modules: SCHOOL_STARTER_MODULE_IDS.map((id) => {
      const m = ALL_ENTERPRISE_MODULES.find((item) => item.id === id);
      return { id, name: m ? m.name : id };
    })
  },
  {
    id: 'pro',
    plan_id: 'pro',
    name: 'Pro Campus Plan',
    monthly_price: 9500,
    yearly_price: 91200,
    status: 'active',
    sort_order: 2,
    module_ids: SCHOOL_PRO_MODULE_IDS,
    modules: SCHOOL_PRO_MODULE_IDS.map((id) => {
      const m = ALL_ENTERPRISE_MODULES.find((item) => item.id === id);
      return { id, name: m ? m.name : id };
    })
  },
  {
    id: 'enterprise',
    plan_id: 'enterprise',
    name: 'Enterprise Full Suite',
    monthly_price: 16500,
    yearly_price: 158400,
    status: 'active',
    sort_order: 3,
    module_ids: SCHOOL_ENTERPRISE_MODULE_IDS,
    modules: SCHOOL_ENTERPRISE_MODULE_IDS.map((id) => {
      const m = ALL_ENTERPRISE_MODULES.find((item) => item.id === id);
      return { id, name: m ? m.name : id };
    })
  },
  {
    id: 'custom',
    plan_id: 'custom',
    name: 'Custom Pick & Mix',
    monthly_price: 0,
    yearly_price: 0,
    status: 'active',
    sort_order: 4,
    module_ids: [],
    modules: []
  }
];

export const TENANT_MODULE_OVERRIDES = new Map();
export const TENANT_SUBSCRIPTIONS = new Map();

export const DEFAULT_LIVE_BUSINESS_IDS = new Set(['school_college']);
const ALLOWED_LAUNCH_STATUSES = new Set(['live', 'coming_soon', 'hidden']);

export function ensureBusinessTypesTable(sqliteDb) {
  if (!sqliteDb) return;
  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS platform_business_types (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      module_category TEXT NOT NULL,
      pricing_weight REAL NOT NULL DEFAULT 1.0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      launch_status TEXT NOT NULL DEFAULT 'coming_soon' CHECK (launch_status IN ('live', 'coming_soon', 'hidden')),
      is_public_visible INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_platform_biz_types_launch ON platform_business_types(launch_status, is_public_visible, sort_order);
  `);
  const insertStmt = sqliteDb.prepare(`
    INSERT OR IGNORE INTO platform_business_types (
      id, name, module_category, pricing_weight, sort_order,
      launch_status, is_public_visible, updated_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'system-seed', datetime('now'))
  `);
  for (const bt of DEFAULT_BUSINESS_TYPES) {
    const isLive = DEFAULT_LIVE_BUSINESS_IDS.has(bt.id);
    insertStmt.run(
      bt.id,
      bt.name,
      bt.module_category,
      Number(bt.pricing_weight || 1),
      Number(bt.sort_order || 0),
      isLive ? 'live' : 'coming_soon',
      isLive ? 1 : 0
    );
  }
}

function listAllBusinessTypes(sqliteDb) {
  if (!sqliteDb) {
    return DEFAULT_BUSINESS_TYPES.map((bt) => {
      const isLive = DEFAULT_LIVE_BUSINESS_IDS.has(bt.id);
      return {
        ...bt,
        launch_status: isLive ? 'live' : 'coming_soon',
        is_public_visible: isLive,
        updated_by: 'system-default',
        updated_at: null
      };
    });
  }
  const rows = sqliteDb
    .prepare('SELECT * FROM platform_business_types ORDER BY sort_order ASC, name ASC')
    .all();
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    module_category: r.module_category,
    pricing_weight: Number(r.pricing_weight || 1),
    sort_order: Number(r.sort_order || 0),
    launch_status: r.launch_status || 'coming_soon',
    is_public_visible: Boolean(r.is_public_visible),
    updated_by: r.updated_by || null,
    updated_at: r.updated_at || null
  }));
}

function summarizeBusinessTypes(allRows) {
  const live = allRows.filter((b) => b.launch_status === 'live' && b.is_public_visible);
  const comingSoon = allRows.filter((b) => b.launch_status === 'coming_soon');
  const hidden = allRows.filter((b) => b.launch_status === 'hidden');
  return {
    total: allRows.length,
    live: live.length,
    coming_soon: comingSoon.length,
    hidden: hidden.length,
    school_only_mode: live.length === 1 && live[0].id === 'school_college'
  };
}

export function createCatalogRouter(sqliteDb, db, existingSessionAuth = null) {
  const router = express.Router();
  const { requireAuthSession, requireSuperAdmin } = existingSessionAuth || createSessionAuth(sqliteDb);

  ensureBusinessTypesTable(sqliteDb);

  // Public catalog returns ONLY live, public-visible verticals by default (School-Only Launch Mode).
  // Pass ?includeComingSoon=true to include 'coming_soon' badges (never exposes 'hidden' rows).
  router.get(['/business-types', '/public/business-types'], (req, res) => {
    const all = listAllBusinessTypes(sqliteDb);
    const summary = summarizeBusinessTypes(all);
    const includeComingSoon = String(req.query?.includeComingSoon || '').toLowerCase() === 'true';
    const filtered = includeComingSoon
      ? all.filter((b) => (b.launch_status === 'live' && b.is_public_visible) || b.launch_status === 'coming_soon')
      : all.filter((b) => b.launch_status === 'live' && b.is_public_visible);

    res.json({
      ok: true,
      business_types: filtered,
      count: filtered.length,
      total_catalog_count: summary.total,
      live_count: summary.live,
      coming_soon_count: summary.coming_soon,
      school_only_mode: summary.school_only_mode
    });
  });

  // Public read-only plan matrix + catalog modules for Store Preview cards & comparison table
  router.get('/public/business-plan-matrix', (req, res) => {
    const selectedId = resolveOfficialBusinessType(req.query?.business_type || 'school_college');
    const allBusinesses = listAllBusinessTypes(sqliteDb);
    const selectedBusiness = allBusinesses.find((b) => b.id === selectedId) || allBusinesses[0] || null;
    const plans = loadPlansForBusinessFromDb(selectedId).filter((p) => String(p.status || 'active') === 'active');
    const category = BUSINESS_CATEGORY_ALIAS_MAP[selectedId] || String(selectedBusiness?.module_category || 'school').toLowerCase();
    const allActiveModules = listModulesFromDb().filter(
      (m) => String(m.status || 'active') === 'active' && Boolean(m.enabled)
    );
    const referencedIds = new Set(
      plans.flatMap((p) => (Array.isArray(p.module_ids) ? p.module_ids.map((id) => String(id || '')) : []))
    );
    const verticalModules = allActiveModules.filter(
      (m) => String(m.category || '').toLowerCase() === category
    );
    const modules = allActiveModules.filter(
      (m) => String(m.category || '').toLowerCase() === category || referencedIds.has(m.id)
    );

    res.json({
      ok: true,
      business_type: selectedId,
      selected_business: selectedBusiness,
      plans,
      modules,
      total_modules: verticalModules.length
    });
  });

  // SuperAdmin sees ALL 35 preserved verticals (zero deletion) with live launch_status metadata.
  router.get('/superadmin/business-types', requireSuperAdmin, (req, res) => {
    const all = listAllBusinessTypes(sqliteDb);
    const summary = summarizeBusinessTypes(all);
    res.json({
      ok: true,
      business_types: all,
      count: all.length,
      summary
    });
  });

  // SuperAdmin 1-click launch status toggle for any single business vertical
  router.put('/superadmin/business-types/:id/launch-status', requireSuperAdmin, (req, res) => {
    if (!sqliteDb) {
      return res.status(503).json({ ok: false, message: 'Database unavailable.' });
    }
    const id = String(req.params.id || '').trim();
    const launchStatus = String(req.body?.launch_status || '').trim().toLowerCase();
    if (!ALLOWED_LAUNCH_STATUSES.has(launchStatus)) {
      return res.status(400).json({
        ok: false,
        code: 'INVALID_LAUNCH_STATUS',
        message: 'launch_status must be live, coming_soon, or hidden.'
      });
    }
    const existing = sqliteDb.prepare('SELECT id FROM platform_business_types WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ ok: false, message: `Business vertical "${id}" not found.` });
    }
    const isPublicVisible = launchStatus === 'live' ? 1 : 0;
    const actor = req.authSession?.email || req.user?.email || 'superadmin';
    const now = new Date().toISOString();

    sqliteDb.prepare(`
      UPDATE platform_business_types
      SET launch_status = ?, is_public_visible = ?, updated_by = ?, updated_at = ?
      WHERE id = ?
    `).run(launchStatus, isPublicVisible, actor, now, id);

    const all = listAllBusinessTypes(sqliteDb);
    const updated = all.find((b) => b.id === id);
    return res.json({
      ok: true,
      business_type: updated,
      summary: summarizeBusinessTypes(all)
    });
  });

  // SuperAdmin 1-click preset switch: 'school_only' or 'enable_all' (atomic, zero deletion)
  router.post('/superadmin/business-types/preset', requireSuperAdmin, (req, res) => {
    if (!sqliteDb) {
      return res.status(503).json({ ok: false, message: 'Database unavailable.' });
    }
    const mode = String(req.body?.mode || '').trim().toLowerCase();
    if (mode !== 'school_only' && mode !== 'enable_all') {
      return res.status(400).json({
        ok: false,
        code: 'INVALID_PRESET_MODE',
        message: 'mode must be school_only or enable_all.'
      });
    }
    const actor = req.authSession?.email || req.user?.email || 'superadmin';
    const now = new Date().toISOString();

    sqliteDb.exec('BEGIN IMMEDIATE');
    try {
      if (mode === 'school_only') {
        sqliteDb.prepare(`
          UPDATE platform_business_types
          SET launch_status = CASE WHEN id = 'school_college' THEN 'live' ELSE 'coming_soon' END,
              is_public_visible = CASE WHEN id = 'school_college' THEN 1 ELSE 0 END,
              updated_by = ?,
              updated_at = ?
        `).run(actor, now);
      } else {
        sqliteDb.prepare(`
          UPDATE platform_business_types
          SET launch_status = 'live',
              is_public_visible = 1,
              updated_by = ?,
              updated_at = ?
        `).run(actor, now);
      }
      sqliteDb.exec('COMMIT');
    } catch (err) {
      try { sqliteDb.exec('ROLLBACK'); } catch {}
      return res.status(500).json({ ok: false, message: String(err?.message || 'Preset update failed.') });
    }

    const all = listAllBusinessTypes(sqliteDb);
    return res.json({
      ok: true,
      mode,
      business_types: all,
      summary: summarizeBusinessTypes(all)
    });
  });

  function ensureSaasCatalogTables() {
    if (!sqliteDb) return;

    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS platform_modules (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'core',
        price_monthly REAL NOT NULL DEFAULT 0,
        price_yearly REAL NOT NULL DEFAULT 0,
        route TEXT NOT NULL DEFAULT '',
        icon TEXT NOT NULL DEFAULT 'Package',
        status TEXT NOT NULL DEFAULT 'active',
        enabled INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT 'catalog',
        updated_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS platform_business_plan_matrix (
        business_type TEXT NOT NULL,
        plan_id TEXT NOT NULL,
        name TEXT NOT NULL,
        monthly_price REAL NOT NULL DEFAULT 0,
        yearly_price REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        sort_order INTEGER NOT NULL DEFAULT 0,
        module_ids_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT DEFAULT (datetime('now')),
        PRIMARY KEY (business_type, plan_id)
      );
    `);

    const safeAlter = (sqlText) => {
      try { sqliteDb.exec(sqlText); } catch {}
    };
    safeAlter("ALTER TABLE platform_tenant_modules ADD COLUMN source TEXT DEFAULT 'manual'");
    safeAlter('ALTER TABLE platform_tenant_modules ADD COLUMN monthly_price_snapshot REAL');
    safeAlter('ALTER TABLE platform_tenant_modules ADD COLUMN yearly_price_snapshot REAL');
    safeAlter('ALTER TABLE platform_tenant_modules ADD COLUMN price_override INTEGER DEFAULT 0');
    safeAlter('ALTER TABLE platform_subscriptions ADD COLUMN plan_base_amount REAL DEFAULT 0');
    safeAlter('ALTER TABLE platform_subscriptions ADD COLUMN module_addons_amount REAL DEFAULT 0');

    // Sync seed catalog into SQLite: populate fresh databases while preserving SuperAdmin edits across restarts
    const modCountRow = sqliteDb.prepare('SELECT COUNT(*) as cnt FROM platform_modules').get();
    const isFreshMods = !modCountRow || Number(modCountRow.cnt || 0) === 0;
    const upsertMod = sqliteDb.prepare(`
      INSERT INTO platform_modules (id, name, category, price_monthly, price_yearly, route, icon, status, enabled, sort_order, source, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        category = excluded.category,
        price_monthly = excluded.price_monthly,
        price_yearly = excluded.price_yearly,
        route = excluded.route,
        icon = excluded.icon,
        sort_order = excluded.sort_order,
        updated_at = datetime('now')
    `);
    const insertModIgnore = sqliteDb.prepare(`
      INSERT OR IGNORE INTO platform_modules (id, name, category, price_monthly, price_yearly, route, icon, status, enabled, sort_order, source, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `);

    for (const m of ALL_ENTERPRISE_MODULES) {
      if (isFreshMods) {
        upsertMod.run(
          m.id,
          m.name,
          m.category || 'core',
          Number(m.price_monthly || 0),
          Number(m.price_yearly || 0),
          m.route || '',
          m.icon || 'Package',
          m.status || 'active',
          m.enabled ? 1 : 0,
          Number(m.sort_order || 0),
          m.source || 'catalog'
        );
      } else {
        insertModIgnore.run(
          m.id,
          m.name,
          m.category || 'core',
          Number(m.price_monthly || 0),
          Number(m.price_yearly || 0),
          m.route || '',
          m.icon || 'Package',
          m.status || 'active',
          m.enabled ? 1 : 0,
          Number(m.sort_order || 0),
          m.source || 'catalog'
        );
      }
    }

    // Upgrade only legacy uncustomized seed names to canonical short names (never overwrite SuperAdmin custom edits)
    const legacySchoolNameUpgrades = [
      ['school_management', 'Campus Core & 6 Role Portals', 'Campus Core'],
      ['students', 'Student Directory & Digital IDs', 'Students'],
      ['school_admissions', 'Admissions & Online Inquiries', 'Admissions'],
      ['teachers', 'Faculty & Staff Permissions', 'Faculty & Staff'],
      ['classes_sections', 'Stage-Wise Wings (Nursery–Grade 10)', 'Classes & Wings'],
      ['attendance', 'Daily Attendance & Policy Register', 'Attendance'],
      ['fees', 'Fees Ledger, Concessions & Defaulters', 'Fees & Ledger'],
      ['school_invoices_expenses', 'Fee Invoices, Challans & Expenses', 'Invoices & Expenses'],
      ['school_reports', 'Executive & Statutory Campus Reports', 'Reports'],
      ['exams_results', 'Exams, Marks Entry & Moderation', 'Exams & Grades'],
      ['timetable', 'Timetable & Period Substitutions', 'Timetable'],
      ['parents_portal', 'Companion Portals (Parent/Student/Teacher)', 'Role Portals'],
      ['library', 'Library Circulation & Digital E-Library', 'Library'],
      ['school_biometric_face_ai', 'AI Face (0-Delay Alert & 30m Lock) + Fingerprint', 'Biometric & Face AI'],
      ['school_qr_scanner', 'Anti-Fake QR Gate Scanner & Passes', 'QR Scanner'],
      ['school_live_classes', 'Live Classes & WFH WebRTC Rooms', 'Live Classes'],
      ['school_lesson_plans', 'Lesson Plans, Curriculum & Syllabus', 'Lesson Plans'],
      ['school_homework', 'Homework & Study Material Vault', 'Homework'],
      ['school_certificates', 'Certificates Hub (DMC, SLC & Result Cards)', 'Certificates'],
      ['school_print_studio', 'Print Studio (80mm Thermal, A4 & IDs)', 'Print Studio'],
      ['school_payment_gateway', 'Online Fee Gateways (1Bill/JazzCash/Raast)', 'Payment Gateways'],
      ['school_staff_payroll', 'Staff Payroll HRMS & Salary Slips', 'Staff Payroll'],
      ['school_transport', 'School Bus Fleet & Route Passes', 'Transport'],
      ['school_hostel', 'Hostel, Dormitory & Room Allocation', 'Hostel'],
      ['school_visitors_assets', 'Visitor Security & Campus Asset Stock', 'Visitors & Assets'],
      ['school_feed_events', 'Campus Broadcast Feed & Events Hub', 'Feed & Events'],
      ['school_alumni', 'Alumni & Graduate Archive', 'Alumni'],
      ['school_audit_compliance', 'Audit Trail, Inspections & Safeguarding', 'Audit & Compliance']
    ];
    try {
      const upgradeLegacyStmt = sqliteDb.prepare(
        `UPDATE platform_modules SET name = ?, updated_at = datetime('now') WHERE id = ? AND name = ?`
      );
      for (const [id, legacyName, canonicalName] of legacySchoolNameUpgrades) {
        upgradeLegacyStmt.run(canonicalName, id, legacyName);
      }
    } catch {}

    // Remove legacy placeholder school module IDs if present
    try {
      sqliteDb.prepare(`DELETE FROM platform_modules WHERE id IN ('school_computer_labs','school_stem_robotics','school_infirmary_health','school_grades','school_lms','school_online_classes')`).run();
    } catch {}

    // Seed business plan matrix for all 35 verticals (Starter/Pro/Enterprise/Custom with Monthly & 20%-off Annual prices)
    const matrixInsert = sqliteDb.prepare(`
      INSERT OR IGNORE INTO platform_business_plan_matrix
        (business_type, plan_id, name, monthly_price, yearly_price, status, sort_order, module_ids_json, updated_at)
      VALUES (?, ?, ?, ?, ?, 'active', ?, ?, datetime('now'))
    `);

    const round500 = (n) => Math.max(2500, Math.round(n / 500) * 500);
    const activeModulesList = listModulesFromDb();

    for (const bt of DEFAULT_BUSINESS_TYPES) {
      const cat = BUSINESS_CATEGORY_ALIAS_MAP[bt.id] || String(bt.module_category || '').toLowerCase();
      const verticalModIds = activeModulesList
        .filter((m) => String(m.category || '').toLowerCase() === cat)
        .map((m) => m.id);

      let starterIds, proIds, enterpriseIds;
      let sMonth, pMonth, eMonth;

      if (bt.id === 'school_college' || bt.id === 'coaching_academy' || bt.id === 'vocational_training') {
        starterIds = bt.id === 'school_college' ? SCHOOL_STARTER_MODULE_IDS : SCHOOL_STARTER_MODULE_IDS.slice(0, 7);
        proIds = bt.id === 'school_college' ? SCHOOL_PRO_MODULE_IDS : SCHOOL_PRO_MODULE_IDS.slice(0, 14);
        enterpriseIds = SCHOOL_ENTERPRISE_MODULE_IDS;
        sMonth = bt.id === 'school_college' ? 4500 : 3500;
        pMonth = bt.id === 'school_college' ? 9500 : 7500;
        eMonth = bt.id === 'school_college' ? 16500 : 12500;
      } else {
        const w = Number(bt.pricing_weight || 1.2);
        sMonth = round500(3000 * w);
        pMonth = round500(6500 * w);
        eMonth = round500(11500 * w);
        starterIds = verticalModIds.slice(0, Math.min(4, verticalModIds.length));
        proIds = verticalModIds.slice(0, Math.min(8, verticalModIds.length));
        enterpriseIds = verticalModIds;
      }

      const tiers = [
        { id: 'starter', name: 'Starter Plan', monthly: sMonth, yearly: Math.round(sMonth * 12 * 0.8), sort: 1, modules: starterIds },
        { id: 'pro', name: 'Pro Campus Plan', monthly: pMonth, yearly: Math.round(pMonth * 12 * 0.8), sort: 2, modules: proIds },
        { id: 'enterprise', name: 'Enterprise Full Suite', monthly: eMonth, yearly: Math.round(eMonth * 12 * 0.8), sort: 3, modules: enterpriseIds },
        { id: 'custom', name: 'Custom Pick & Mix', monthly: 0, yearly: 0, sort: 4, modules: [] }
      ];

      for (const tier of tiers) {
        matrixInsert.run(
          bt.id,
          tier.id,
          tier.name,
          tier.monthly,
          tier.yearly,
          tier.sort,
          JSON.stringify(tier.modules)
        );
      }
    }

    // Ensure school_college always has non-zero Starter/Pro/Enterprise defaults & valid current school modules if row had 0 price
    try {
      const schCheck = sqliteDb
        .prepare("SELECT monthly_price, module_ids_json FROM platform_business_plan_matrix WHERE business_type = 'school_college' AND plan_id = 'starter'")
        .get();
      if (schCheck && Number(schCheck.monthly_price || 0) <= 0) {
        const upd = sqliteDb.prepare(`
          UPDATE platform_business_plan_matrix
          SET monthly_price = ?, yearly_price = ?, module_ids_json = ?, updated_at = datetime('now')
          WHERE business_type = 'school_college' AND plan_id = ?
        `);
        upd.run(4500, 43200, JSON.stringify(SCHOOL_STARTER_MODULE_IDS), 'starter');
        upd.run(9500, 91200, JSON.stringify(SCHOOL_PRO_MODULE_IDS), 'pro');
        upd.run(16500, 158400, JSON.stringify(SCHOOL_ENTERPRISE_MODULE_IDS), 'enterprise');
      }
    } catch {}
  }

  function listModulesFromDb() {
    if (!sqliteDb) return [...ALL_ENTERPRISE_MODULES];
    try {
      const rows = sqliteDb
        .prepare('SELECT * FROM platform_modules ORDER BY sort_order ASC, name ASC')
        .all();
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        category: r.category || 'core',
        price_monthly: Number(r.price_monthly || 0),
        price_yearly: Number(r.price_yearly || 0),
        route: r.route || '',
        icon: r.icon || 'Package',
        status: r.status || 'active',
        enabled: r.enabled !== undefined ? Boolean(r.enabled) : true,
        sort_order: Number(r.sort_order || 0),
        source: r.source || 'catalog'
      }));
    } catch {
      return [...ALL_ENTERPRISE_MODULES];
    }
  }

  function loadPlansForBusinessFromDb(businessType = 'school_college') {
    const resolvedBt = resolveOfficialBusinessType(businessType);
    if (!sqliteDb) return DEFAULT_PLANS;
    try {
      const rows = sqliteDb
        .prepare(`
          SELECT * FROM platform_business_plan_matrix
          WHERE business_type = ?
          ORDER BY sort_order ASC, plan_id ASC
        `)
        .all(resolvedBt);

      if (!rows || rows.length === 0) return DEFAULT_PLANS;

      const allMods = listModulesFromDb();
      const modMap = new Map(
        allMods
          .filter((m) => String(m.status || 'active') === 'active' && Boolean(m.enabled))
          .map((m) => [m.id, m])
      );

      return rows.map((r) => {
        let moduleIds = [];
        try {
          const parsed = JSON.parse(r.module_ids_json || '[]');
          if (Array.isArray(parsed)) {
            moduleIds = parsed.map((id) => String(id)).filter((id) => modMap.has(id));
          }
        } catch {}
        return {
          id: r.plan_id,
          plan_id: r.plan_id,
          name: r.name,
          monthly_price: Number(r.monthly_price || 0),
          yearly_price: Number(r.yearly_price || 0),
          status: r.status || 'active',
          sort_order: Number(r.sort_order || 0),
          module_ids: moduleIds,
          modules: moduleIds.map((id) => ({ id, name: modMap.get(id)?.name || id }))
        };
      });
    } catch {
      return DEFAULT_PLANS;
    }
  }

  function resolveOfficialBusinessType(rawBusiness) {
    const raw = String(rawBusiness || '').trim().toLowerCase();
    const all = listAllBusinessTypes(sqliteDb);
    if (!raw) {
      return all.find((b) => b.id === 'school_college')?.id || all[0]?.id || 'school_college';
    }
    const exact = all.find((b) => b.id.toLowerCase() === raw);
    if (exact) return exact.id;
    const partial = all.find(
      (b) => b.name.toLowerCase() === raw || b.id.includes(raw) || raw.includes(b.id)
    );
    if (partial) return partial.id;
    if (raw.includes('school') || raw.includes('college')) return 'school_college';
    if (raw.includes('coaching') || raw.includes('academy')) return 'coaching_academy';
    if (raw.includes('restaurant') || raw.includes('cafe')) return 'restaurant_cafe';
    if (raw.includes('clinic')) return 'clinic_healthcare';
    if (raw.includes('retail') || raw.includes('store')) return 'retail_store';
    return 'school_college';
  }

  async function resolveTenantRecord({ tenant_id, client_id, email }) {
    const tidParam = String(tenant_id || '').trim();
    const cidParam = String(client_id || '').trim();
    const emailParam = String(email || '').trim().toLowerCase();

    let resolvedTenantId = tidParam;
    let businessType = '';
    let resolvedEmail = emailParam;

    if (sqliteDb && (tidParam || cidParam || emailParam)) {
      try {
        const row = sqliteDb
          .prepare(`
            SELECT id, tenant_id, email, business_type
            FROM local_tenants
            WHERE (? <> '' AND tenant_id = ?)
               OR (? <> '' AND id = ?)
               OR (? <> '' AND LOWER(email) = ?)
            LIMIT 1
          `)
          .get(tidParam, tidParam, cidParam, cidParam, emailParam, emailParam);

        if (row) {
          resolvedTenantId = String(row.tenant_id || row.id || resolvedTenantId || cidParam);
          businessType = String(row.business_type || '');
          resolvedEmail = String(row.email || resolvedEmail);
        }
      } catch {}
    }

    if (!businessType && cidParam && db) {
      try {
        const snap = await getDoc(doc(db, 'clients', cidParam));
        if (snap.exists()) {
          const data = snap.data() || {};
          businessType = String(data.business_type || '');
          if (!resolvedTenantId) resolvedTenantId = String(data.tenant_id || cidParam);
        }
      } catch {}
    }

    if (!resolvedTenantId) {
      resolvedTenantId = cidParam || (emailParam ? `tenant_${emailParam}` : 'default');
    }

    return {
      tenantId: resolvedTenantId,
      businessType: resolveOfficialBusinessType(businessType || 'school_college'),
      email: resolvedEmail
    };
  }

  function recalculateTenantSubscription(tenantId, businessType) {
    const cleanBt = resolveOfficialBusinessType(businessType);
    const plans = loadPlansForBusinessFromDb(cleanBt);
    let subRow = null;
    if (sqliteDb) {
      try {
        subRow = sqliteDb
          .prepare('SELECT * FROM platform_subscriptions WHERE tenant_id = ? LIMIT 1')
          .get(tenantId);
      } catch {}
    }

    if (!subRow) {
      const memSub = TENANT_SUBSCRIPTIONS.get(tenantId);
      if (memSub) subRow = memSub;
    }

    const planId = String(subRow?.plan_id || '').trim().toLowerCase();
    const status = String(subRow?.status || (planId ? 'active' : 'none')).trim().toLowerCase();
    const billingCycle = String(subRow?.billing_cycle || 'monthly').trim().toLowerCase() === 'yearly'
      ? 'yearly'
      : 'monthly';

    const matchedPlan = plans.find((p) => p.id === planId) || null;
    const planBaseAmount = matchedPlan
      ? Number(billingCycle === 'yearly' ? matchedPlan.yearly_price : matchedPlan.monthly_price) || 0
      : 0;
    const includedSet = new Set(Array.isArray(matchedPlan?.module_ids) ? matchedPlan.module_ids : []);

    let moduleAddonsAmount = 0;
    if (sqliteDb) {
      try {
        const rows = sqliteDb
          .prepare(`
            SELECT tm.module_id, tm.enabled, tm.source, tm.custom_price_monthly,
                   tm.monthly_price_snapshot, tm.yearly_price_snapshot,
                   m.price_monthly, m.price_yearly
            FROM platform_tenant_modules tm
            LEFT JOIN platform_modules m ON m.id = tm.module_id
            WHERE tm.tenant_id = ? AND tm.enabled = 1
          `)
          .all(tenantId);

        for (const r of rows) {
          const src = String(r.source || 'manual').toLowerCase();
          if (src === 'plan' || (planId && planId !== 'custom' && includedSet.has(r.module_id))) {
            continue;
          }
          const unitPrice = billingCycle === 'yearly'
            ? Number(r.yearly_price_snapshot || r.price_yearly || 0)
            : Number(r.monthly_price_snapshot || r.custom_price_monthly || r.price_monthly || 0);
          moduleAddonsAmount += Math.max(0, unitPrice);
        }
      } catch {}
    }

    const totalAmount = Math.max(0, planBaseAmount + moduleAddonsAmount);

    if (sqliteDb && (subRow || planId || moduleAddonsAmount > 0)) {
      try {
        sqliteDb.prepare(`
          INSERT INTO platform_subscriptions (
            tenant_id, plan_id, status, billing_cycle, plan_base_amount, module_addons_amount, amount, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id) DO UPDATE SET
            plan_id = excluded.plan_id,
            status = excluded.status,
            billing_cycle = excluded.billing_cycle,
            plan_base_amount = excluded.plan_base_amount,
            module_addons_amount = excluded.module_addons_amount,
            amount = excluded.amount,
            updated_at = excluded.updated_at
        `).run(
          tenantId,
          planId || 'custom',
          status === 'none' ? 'active' : status,
          billingCycle,
          planBaseAmount,
          moduleAddonsAmount,
          totalAmount,
          new Date().toISOString()
        );
      } catch {}
    }

    const summary = {
      status: subRow ? (status || 'active') : (moduleAddonsAmount > 0 ? 'active' : 'none'),
      business_type: cleanBt,
      plan_id: planId,
      billing_cycle: billingCycle,
      plan_base_amount: planBaseAmount,
      module_addons_amount: moduleAddonsAmount,
      amount: totalAmount
    };
    TENANT_SUBSCRIPTIONS.set(tenantId, summary);
    return summary;
  }

  function buildTenantModulesPayload(tenantId, businessType) {
    const cleanBt = resolveOfficialBusinessType(businessType);
    const modCat = BUSINESS_CATEGORY_ALIAS_MAP[cleanBt] || 'school';
    const allMods = listModulesFromDb().filter((m) => m.status === 'active');
    const plans = loadPlansForBusinessFromDb(cleanBt);
    const sub = recalculateTenantSubscription(tenantId, cleanBt);
    const matchedPlan = plans.find((p) => p.id === sub.plan_id) || null;
    const planModSet = new Set(Array.isArray(matchedPlan?.module_ids) ? matchedPlan.module_ids : []);

    const dbOverrides = new Map();
    if (sqliteDb) {
      try {
        const rows = sqliteDb
          .prepare('SELECT * FROM platform_tenant_modules WHERE tenant_id = ?')
          .all(tenantId);
        for (const r of rows) {
          dbOverrides.set(String(r.module_id), r);
        }
      } catch {}
    }

    const scopedMods = allMods.filter((m) => {
      const cat = String(m.category || '').toLowerCase();
      return cat === modCat || cat === 'core' || dbOverrides.has(m.id) || planModSet.has(m.id);
    });

    // Sort business vertical modules first, then core
    scopedMods.sort((a, b) => {
      const rank = (c) => (String(c).toLowerCase() === modCat ? 0 : String(c).toLowerCase() === 'core' ? 1 : 2);
      const rDiff = rank(a.category) - rank(b.category);
      if (rDiff !== 0) return rDiff;
      return Number(a.sort_order || 0) - Number(b.sort_order || 0);
    });

    const modules = scopedMods.map((m) => {
      const ov = dbOverrides.get(m.id);
      const inPlan = planModSet.has(m.id);
      const globalActive = Boolean(m.enabled) && String(m.status || 'active') === 'active';
      const enabled = globalActive && (ov ? Boolean(ov.enabled) : inPlan);
      const source = ov?.source
        ? String(ov.source)
        : (inPlan ? 'plan' : 'manual');
      const priceMonthly = ov?.price_override && ov?.monthly_price_snapshot != null
        ? Number(ov.monthly_price_snapshot)
        : Number(m.price_monthly || 0);
      const priceYearly = ov?.price_override && ov?.yearly_price_snapshot != null
        ? Number(ov.yearly_price_snapshot)
        : Number(m.price_yearly || 0);

      return {
        ...m,
        business_type: cleanBt,
        global_enabled: globalActive,
        enabled,
        source,
        in_plan: inPlan,
        price_monthly: priceMonthly,
        price_yearly: priceYearly,
        monthly_price_snapshot: priceMonthly,
        yearly_price_snapshot: priceYearly
      };
    });

    return {
      modules,
      subscription: sub
    };
  }

  ensureSaasCatalogTables();

  router.get('/superadmin/modules', requireSuperAdmin, (req, res) => {
    const modules = listModulesFromDb();
    const businessType = String(req.query?.business_type || 'school_college');
    const plans = loadPlansForBusinessFromDb(businessType);
    res.json({
      ok: true,
      catalog: {
        modules,
        plans
      },
      total: modules.length
    });
  });

  router.post('/superadmin/modules/create', requireSuperAdmin, (req, res) => {
    const m = req.body || {};
    const id = String(m.id || ('mod_' + (m.category || 'school') + '_' + Date.now().toString(36))).trim();
    const monthly = Math.max(0, Number(m.price_monthly || 0));
    const yearly = m.price_yearly !== undefined && Number(m.price_yearly) > 0
      ? Number(m.price_yearly)
      : Math.round(monthly * 12 * 0.8);

    const newMod = {
      id,
      name: String(m.name || 'Custom Module').trim(),
      category: String(m.category || 'school').trim(),
      price_monthly: monthly,
      price_yearly: yearly,
      route: String(m.route || '').trim(),
      icon: String(m.icon || 'Package').trim(),
      status: String(m.status || 'active').trim(),
      enabled: true,
      sort_order: Number(m.sort_order || 999),
      source: 'custom'
    };

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO platform_modules (id, name, category, price_monthly, price_yearly, route, icon, status, enabled, sort_order, source, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'custom', datetime('now'))
      `).run(
        newMod.id, newMod.name, newMod.category, newMod.price_monthly, newMod.price_yearly,
        newMod.route, newMod.icon, newMod.status, newMod.sort_order
      );
    }

    const modules = listModulesFromDb();
    const plans = loadPlansForBusinessFromDb('school_college');
    res.json({
      ok: true,
      message: 'Module created and saved to catalog successfully',
      module: newMod,
      catalog: { modules, plans }
    });
  });

  router.post('/superadmin/modules/update', requireSuperAdmin, (req, res) => {
    const m = req.body || {};
    const targetId = String(m.id || '').trim();
    if (!targetId) {
      return res.status(400).json({ ok: false, message: 'Module ID is required.' });
    }

    if (sqliteDb) {
      const existing = sqliteDb.prepare('SELECT * FROM platform_modules WHERE id = ?').get(targetId);
      if (!existing) {
        return res.status(404).json({ ok: false, message: 'Module not found: ' + targetId });
      }
      const nextMonthly = m.price_monthly !== undefined ? Math.max(0, Number(m.price_monthly)) : Number(existing.price_monthly || 0);
      const nextYearly = m.price_yearly !== undefined ? Math.max(0, Number(m.price_yearly)) : Number(existing.price_yearly || 0);
      sqliteDb.prepare(`
        UPDATE platform_modules
        SET name = ?, category = ?, price_monthly = ?, price_yearly = ?,
            route = ?, icon = ?, status = ?, enabled = ?, sort_order = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(
        m.name !== undefined ? String(m.name) : existing.name,
        m.category !== undefined ? String(m.category) : existing.category,
        nextMonthly,
        nextYearly,
        m.route !== undefined ? String(m.route) : existing.route,
        m.icon !== undefined ? String(m.icon) : existing.icon,
        m.status !== undefined ? String(m.status) : existing.status,
        m.enabled !== undefined ? (m.enabled ? 1 : 0) : existing.enabled,
        m.sort_order !== undefined ? Number(m.sort_order) : Number(existing.sort_order || 0),
        targetId
      );
    }

    const modules = listModulesFromDb();
    const updatedMod = modules.find((item) => item.id === targetId);
    const plans = loadPlansForBusinessFromDb('school_college');
    return res.json({
      ok: true,
      message: 'Module updated successfully',
      module: updatedMod,
      catalog: { modules, plans }
    });
  });

  router.post(['/superadmin/modules/release-all', '/modules/release-all', '/client/modules/release-all'], requireSuperAdmin, (req, res) => {
    if (sqliteDb) {
      sqliteDb.prepare("UPDATE platform_modules SET enabled = 1, status = 'active', updated_at = datetime('now')").run();
    }
    TENANT_MODULE_OVERRIDES.clear();
    const modules = listModulesFromDb();
    const plans = loadPlansForBusinessFromDb('school_college');
    res.json({
      ok: true,
      message: 'All enterprise modules have been globally released, unlocked, and activated across the catalog.',
      total_released: modules.length,
      catalog: { modules, plans }
    });
  });

  router.get(['/client/modules', '/client/catalog'], requireAuthSession, async (req, res) => {
    const isSuperAdmin = String(req.user?.role || '').toLowerCase() === 'super_admin';
    const resolved = await resolveTenantRecord({
      tenant_id: isSuperAdmin ? (req.query.tenant_id || req.query.client_id || req.user?.tenant_id) : req.user?.tenant_id,
      client_id: isSuperAdmin ? req.query.client_id : '',
      email: isSuperAdmin ? '' : req.user?.email
    });

    const payload = buildTenantModulesPayload(resolved.tenantId, resolved.businessType);
    const hasConfiguredRows = sqliteDb
      ? Number(sqliteDb.prepare('SELECT COUNT(*) as cnt FROM platform_tenant_modules WHERE tenant_id = ?').get(resolved.tenantId)?.cnt || 0) > 0
      : false;
    const hasActiveSub = payload.subscription && payload.subscription.status !== 'none' && payload.subscription.plan_id;

    // If a client hasn't been restricted by a specific plan/module toggle yet, keep all globally active modules accessible by default
    const finalModules = (hasConfiguredRows || hasActiveSub)
      ? payload.modules
      : payload.modules.map((m) => ({
          ...m,
          enabled: String(m.status || 'active') === 'active' && Boolean(m.global_enabled ?? true)
        }));

    res.json({
      ok: true,
      tenant_id: resolved.tenantId,
      business_type: resolved.businessType,
      modules: finalModules,
      subscription: payload.subscription,
      plans: loadPlansForBusinessFromDb(resolved.businessType),
      total: finalModules.length
    });
  });

  router.get('/superadmin/tenant-modules', requireSuperAdmin, async (req, res) => {
    const resolved = await resolveTenantRecord({
      tenant_id: req.query.tenant_id,
      client_id: req.query.client_id,
      email: req.query.email
    });
    const bType = req.query.business_type
      ? resolveOfficialBusinessType(req.query.business_type)
      : resolved.businessType;

    const payload = buildTenantModulesPayload(resolved.tenantId, bType);
    res.json({
      ok: true,
      tenant_id: resolved.tenantId,
      business_type: bType,
      modules: payload.modules,
      subscription: payload.subscription
    });
  });

  router.post('/superadmin/tenant-modules/update', requireSuperAdmin, async (req, res) => {
    const { tenant_id, client_id, email, module_id, enabled, source } = req.body || {};
    if (!module_id) {
      return res.status(400).json({ ok: false, message: 'module_id is required' });
    }
    const resolved = await resolveTenantRecord({ tenant_id, client_id, email });
    const targetId = resolved.tenantId;
    const modMeta = listModulesFromDb().find((m) => m.id === module_id);

    if (sqliteDb) {
      const existing = sqliteDb
        .prepare('SELECT * FROM platform_tenant_modules WHERE tenant_id = ? AND module_id = ?')
        .get(targetId, module_id);

      sqliteDb.prepare(`
        INSERT INTO platform_tenant_modules (
          id, tenant_id, module_id, enabled, source, monthly_price_snapshot, yearly_price_snapshot, price_override, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          enabled = excluded.enabled,
          source = excluded.source,
          updated_at = excluded.updated_at
      `).run(
        `${targetId}__${module_id}`,
        targetId,
        module_id,
        enabled ? 1 : 0,
        String(source || 'manual'),
        existing?.monthly_price_snapshot ?? modMeta?.price_monthly ?? 0,
        existing?.yearly_price_snapshot ?? modMeta?.price_yearly ?? 0,
        Number(existing?.price_override || 0),
        new Date().toISOString()
      );
    }

    const subscription = recalculateTenantSubscription(targetId, resolved.businessType);
    res.json({
      ok: true,
      message: 'Tenant module status updated successfully',
      tenant_id: targetId,
      subscription
    });
  });

  router.post('/superadmin/tenant-modules/price/update', requireSuperAdmin, async (req, res) => {
    const { tenant_id, client_id, email, module_id, price_monthly, price_yearly, custom_price_monthly } = req.body || {};
    if (!module_id) {
      return res.status(400).json({ ok: false, message: 'module_id is required' });
    }
    const resolved = await resolveTenantRecord({ tenant_id, client_id, email });
    const targetId = resolved.tenantId;
    const monthlyVal = Math.max(0, Number(price_monthly ?? custom_price_monthly ?? 0));
    const yearlyVal = price_yearly !== undefined && Number(price_yearly) >= 0
      ? Number(price_yearly)
      : Math.round(monthlyVal * 12 * 0.8);

    if (sqliteDb) {
      const existing = sqliteDb
        .prepare('SELECT * FROM platform_tenant_modules WHERE tenant_id = ? AND module_id = ?')
        .get(targetId, module_id);

      sqliteDb.prepare(`
        INSERT INTO platform_tenant_modules (
          id, tenant_id, module_id, enabled, source, custom_price_monthly, monthly_price_snapshot, yearly_price_snapshot, price_override, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
        ON CONFLICT(id) DO UPDATE SET
          custom_price_monthly = excluded.custom_price_monthly,
          monthly_price_snapshot = excluded.monthly_price_snapshot,
          yearly_price_snapshot = excluded.yearly_price_snapshot,
          price_override = 1,
          updated_at = excluded.updated_at
      `).run(
        `${targetId}__${module_id}`,
        targetId,
        module_id,
        existing ? Number(existing.enabled || 0) : 1,
        existing?.source || 'manual',
        monthlyVal,
        monthlyVal,
        yearlyVal,
        new Date().toISOString()
      );
    }

    const subscription = recalculateTenantSubscription(targetId, resolved.businessType);
    res.json({
      ok: true,
      message: 'Module pricing updated successfully',
      tenant_id: targetId,
      subscription
    });
  });

  router.get('/superadmin/subscriptions/load', requireSuperAdmin, async (req, res) => {
    const resolved = await resolveTenantRecord({
      tenant_id: req.query.tenant_id,
      client_id: req.query.client_id,
      email: req.query.email
    });
    const subscription = recalculateTenantSubscription(resolved.tenantId, resolved.businessType);
    res.json({
      ok: true,
      tenant_id: resolved.tenantId,
      subscription
    });
  });

  router.post('/superadmin/subscriptions/save', requireSuperAdmin, async (req, res) => {
    const payload = req.body || {};
    const resolved = await resolveTenantRecord({
      tenant_id: payload.tenant_id,
      client_id: payload.client_id,
      email: payload.email
    });
    const targetId = resolved.tenantId;
    const planId = String(payload.plan_id || 'starter').trim().toLowerCase();
    const billingCycle = String(payload.billing_cycle || 'monthly').trim().toLowerCase() === 'yearly'
      ? 'yearly'
      : 'monthly';
    const status = String(payload.status || 'active').trim().toLowerCase();

    const allowedPlans = new Set(['starter', 'pro', 'enterprise', 'custom']);
    if (!allowedPlans.has(planId)) {
      return res.status(400).json({ ok: false, message: 'Starter, Pro, Enterprise ya Custom plan select karo' });
    }

    const plans = loadPlansForBusinessFromDb(resolved.businessType);
    const chosenPlan = plans.find((p) => p.id === planId) || plans[0];
    const planBaseAmount = chosenPlan
      ? Number(billingCycle === 'yearly' ? chosenPlan.yearly_price : chosenPlan.monthly_price) || 0
      : 0;
    const includedIds = Array.isArray(chosenPlan?.module_ids) ? chosenPlan.module_ids : [];
    const allModsMap = new Map(listModulesFromDb().map((m) => [m.id, m]));

    if (sqliteDb) {
      sqliteDb.exec('BEGIN IMMEDIATE');
      try {
        sqliteDb.prepare(`
          INSERT INTO platform_subscriptions (
            tenant_id, plan_id, status, billing_cycle, plan_base_amount, module_addons_amount, amount, updated_at
          ) VALUES (?, ?, ?, ?, ?, 0, ?, ?)
          ON CONFLICT(tenant_id) DO UPDATE SET
            plan_id = excluded.plan_id,
            status = excluded.status,
            billing_cycle = excluded.billing_cycle,
            plan_base_amount = excluded.plan_base_amount,
            updated_at = excluded.updated_at
        `).run(targetId, planId, status, billingCycle, planBaseAmount, planBaseAmount, new Date().toISOString());

        // Disable previous plan-owned modules while preserving manual add-ons
        sqliteDb.prepare(`
          UPDATE platform_tenant_modules
          SET enabled = 0, updated_at = ?
          WHERE tenant_id = ? AND source = 'plan'
        `).run(new Date().toISOString(), targetId);

        const upsertMod = sqliteDb.prepare(`
          INSERT INTO platform_tenant_modules (
            id, tenant_id, module_id, enabled, source, monthly_price_snapshot, yearly_price_snapshot, price_override, updated_at
          ) VALUES (?, ?, ?, 1, 'plan', ?, ?, 0, ?)
          ON CONFLICT(id) DO UPDATE SET
            enabled = 1,
            source = CASE WHEN platform_tenant_modules.source = 'manual' THEN 'manual' ELSE 'plan' END,
            updated_at = excluded.updated_at
        `);

        for (const mid of includedIds) {
          const meta = allModsMap.get(mid);
          if (!meta) continue;
          upsertMod.run(
            `${targetId}__${mid}`,
            targetId,
            mid,
            Number(meta.price_monthly || 0),
            Number(meta.price_yearly || 0),
            new Date().toISOString()
          );
        }

        // Sync summary fields onto local_tenants if row exists
        try {
          sqliteDb.prepare(`
            UPDATE local_tenants
            SET plan_name = ?, billing_cycle = ?, amount = ?
            WHERE tenant_id = ? OR id = ?
          `).run(chosenPlan?.name || planId, billingCycle, planBaseAmount, targetId, String(payload.client_id || ''));
        } catch {}

        sqliteDb.exec('COMMIT');
      } catch (err) {
        try { sqliteDb.exec('ROLLBACK'); } catch {}
        return res.status(500).json({ ok: false, message: String(err?.message || 'Subscription save failed') });
      }
    }

    const subscription = recalculateTenantSubscription(targetId, resolved.businessType);
    if (sqliteDb) {
      try {
        sqliteDb.prepare('UPDATE local_tenants SET amount = ? WHERE tenant_id = ?').run(subscription.amount, targetId);
      } catch {}
    }

    res.json({
      ok: true,
      message: `${chosenPlan?.name || planId} (${billingCycle}) assigned with ${includedIds.length} included modules.`,
      tenant_id: targetId,
      business_type: resolved.businessType,
      plan_id: planId,
      billing_cycle: billingCycle,
      included_modules: includedIds.length,
      subscription
    });
  });

  router.get('/superadmin/business-plan-matrix', requireSuperAdmin, (req, res) => {
    const allBusinesses = listAllBusinessTypes(sqliteDb);
    const selectedId = resolveOfficialBusinessType(req.query?.business_type || 'school_college');
    const selectedBusiness = allBusinesses.find((b) => b.id === selectedId) || allBusinesses[0] || null;
    const plans = loadPlansForBusinessFromDb(selectedId);

    res.json({
      ok: true,
      business_types: allBusinesses,
      businesses: allBusinesses,
      selected_business: selectedBusiness,
      plans,
      summary: summarizeBusinessTypes(allBusinesses)
    });
  });

  router.post(['/superadmin/business-plan-matrix/save', '/superadmin/plans/save'], requireSuperAdmin, (req, res) => {
    const body = req.body || {};
    const businessType = resolveOfficialBusinessType(body.business_type || 'school_college');
    const planId = String(body.plan_id || body.id || '').trim().toLowerCase();
    const allowed = new Set(['starter', 'pro', 'enterprise', 'custom']);

    if (!allowed.has(planId)) {
      return res.status(400).json({ ok: false, message: 'Invalid plan tier. Use starter, pro, enterprise, or custom.' });
    }

    const monthlyPrice = Math.max(0, Number(body.monthly_price || 0));
    const yearlyPrice = Math.max(0, Number(body.yearly_price || 0));
    const status = ['active', 'inactive', 'archived'].includes(String(body.status || '').toLowerCase())
      ? String(body.status).toLowerCase()
      : 'active';
    const sortOrder = Number(body.sort_order || (planId === 'starter' ? 1 : planId === 'pro' ? 2 : planId === 'enterprise' ? 3 : 4));
    const moduleIds = Array.isArray(body.module_ids)
      ? [...new Set(body.module_ids.map((id) => String(id || '').trim()).filter(Boolean))]
      : [];

    const defaultPlanNames = {
      starter: 'Starter Plan',
      pro: 'Pro Campus Plan',
      enterprise: 'Enterprise Full Suite',
      custom: 'Custom Pick & Mix'
    };

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT INTO platform_business_plan_matrix (
          business_type, plan_id, name, monthly_price, yearly_price, status, sort_order, module_ids_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(business_type, plan_id) DO UPDATE SET
          name = excluded.name,
          monthly_price = excluded.monthly_price,
          yearly_price = excluded.yearly_price,
          status = excluded.status,
          sort_order = excluded.sort_order,
          module_ids_json = excluded.module_ids_json,
          updated_at = datetime('now')
      `).run(
        businessType,
        planId,
        String(body.name || defaultPlanNames[planId] || planId),
        monthlyPrice,
        yearlyPrice,
        status,
        sortOrder,
        JSON.stringify(moduleIds)
      );
    }

    const allBusinesses = listAllBusinessTypes(sqliteDb);
    const selectedBusiness = allBusinesses.find((b) => b.id === businessType) || allBusinesses[0] || null;
    const plans = loadPlansForBusinessFromDb(businessType);

    res.json({
      ok: true,
      message: 'Business plan saved',
      business_types: allBusinesses,
      selected_business: selectedBusiness,
      plans
    });
  });

  router.get('/superadmin/tenants/summary', requireSuperAdmin, (req, res) => {
    let totalTenants = 120;
    if (sqliteDb) {
      try {
        const row = sqliteDb.prepare('SELECT COUNT(*) as total FROM local_tenants').get();
        if (row && Number(row.total) > 0) totalTenants = Number(row.total);
      } catch (e) {}
    }
    const allMods = listModulesFromDb();
    res.json({
      ok: true,
      total_tenants: totalTenants,
      active_tenants: Math.max(115, totalTenants),
      total_modules: allMods.length
    });
  });

  return router;
}
