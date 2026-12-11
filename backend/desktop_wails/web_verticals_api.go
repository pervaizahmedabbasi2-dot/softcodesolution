package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"math/rand"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

type vmap = map[string]interface{}

var (
	verticalSeedsMu          sync.RWMutex
	verticalSeedInitialized  bool
	seedAccountingVouchers   []vmap
	seedAutoJobs             []vmap
	seedAutoFleet            []vmap
	seedBakeryBatches        []vmap
	seedSalonAppointments    []vmap
	seedCarRentals           []vmap
	seedCateringOrders       []vmap
	seedCleaningSchedules    []vmap
	seedCoachingBatches      []vmap
	seedConstructionProjects []vmap
	seedDentalProcedures     []vmap
	seedLabReports           []vmap
	seedMarketingCampaigns   []vmap
	seedEcommerceParcels     []vmap
	seedFulfillmentQueue     []vmap
	seedEventBookings        []vmap
	seedGymMembers           []vmap
	seedGymCheckins          []vmap
	seedClinicPatients       []vmap
	seedClinicAppointments   []vmap
	seedClinicPrescriptions  []vmap
	seedHospitalDoctors      []vmap
	seedHospitalLabTests     []vmap
	seedHotelRooms           []vmap
	seedHotelReservations    []vmap
	seedHotelHousekeeping    []vmap
	seedLegalCases           []vmap
	seedCargoShipments       []vmap
	seedManufacturingLines   []vmap
	seedNgoCampaigns         []vmap
	seedNgoDonations         []vmap
	seedNgoBeneficiaries     []vmap
	seedPharmacyMedicines    []vmap
	seedPharmacySales        []vmap
	seedMediaShoots          []vmap
	seedPropertiesList       []vmap
	seedPropertyLeases       []vmap
	seedPropertyMaintenance  []vmap
	seedPropertyRentLedger   []vmap
	seedRealtyListings       []vmap
	seedRealtyInstallments   []vmap
	seedRestaurantTables     []vmap
	seedRestaurantMenu       []vmap
	seedRestaurantKDS        []vmap
	seedRetailProducts       []vmap
	seedRetailOrders         []vmap
	seedSolarInstallations   []vmap
	seedSupermarketInventory []vmap
	seedTravelHotels         []vmap
	seedTravelHotelBookings  []vmap
	seedTravelVisas          []vmap
	seedTravelPackages       []vmap
	seedTravelBookings       []vmap
	seedVeterinaryPets       []vmap
	seedVocationalCourses    []vmap
	seedWholesaleOrders      []vmap
)

func initVerticalSeedsLocked() {
	if verticalSeedInitialized {
		return
	}
	verticalSeedInitialized = true

	seedAccountingVouchers = []vmap{
		{"id": "jv-1", "voucherNo": "JV-2026-101", "account": "Cash at Bank - Meezan", "debit": 45000, "credit": 0, "nar": "Monthly Software Subscriptions", "date": "2026-03-27"},
		{"id": "jv-2", "voucherNo": "JV-2026-102", "account": "Accounts Payable - Cloud Hosting", "debit": 0, "credit": 45000, "nar": "Server Infrastructure Provisioning", "date": "2026-03-27"},
	}

	seedAutoJobs = []vmap{
		{"id": "job-1", "jobNo": "JOB-2026-041", "vehicle": "Toyota Corolla Altis (ICT-9921)", "customer": "Adnan Sheikh", "mechanic": "Master Akram", "service": "Full Suspension & Brake Overhaul", "estimate": 340.00, "status": "IN_PROGRESS", "date": "2026-03-26"},
		{"id": "job-2", "jobNo": "JOB-2026-042", "vehicle": "Honda Civic RS (LEE-3310)", "customer": "Noman Bashir", "mechanic": "Tariq Ustad", "service": "Periodic 40,000km Engine Tune-up", "estimate": 120.00, "status": "READY_DELIVERY", "date": "2026-03-27"},
		{"id": "job-3", "jobNo": "JOB-2026-043", "vehicle": "KIA Sportage AWD (BKL-4401)", "customer": "Waqas Javed", "mechanic": "Ustad Imtiaz", "service": "Transmission Flush & AC Gas Refill", "estimate": 210.00, "status": "QUEUED", "date": "2026-03-27"},
	}
	seedAutoFleet = []vmap{
		{"id": "flt-1", "vehicle": "Toyota Fortuner Legender", "plate": "ISB-2024-007", "ratePerDay": 130.00, "status": "ON_RENT", "currentHirer": "Executive Protocol Delegation", "returnDate": "2026-03-30"},
		{"id": "flt-2", "vehicle": "Hyundai Elantra 2.0 GLS", "plate": "LHR-2025-881", "ratePerDay": 55.00, "status": "AVAILABLE", "currentHirer": "In Showroom Yard", "returnDate": "-"},
		{"id": "flt-3", "vehicle": "Suzuki Alto VXL Auto", "plate": "KHI-2024-512", "ratePerDay": 25.00, "status": "AVAILABLE", "currentHirer": "Ready for Dispatch", "returnDate": "-"},
	}

	seedBakeryBatches = []vmap{
		{"id": "bkr-1", "product": "Artisan Sourdough Loaf 700g", "quantityBaked": 80, "oven": "Deck Oven 1", "bakedAt": "05:30 AM", "status": "FRESH"},
		{"id": "bkr-2", "product": "Butter Croissants & Danish Pastries", "quantityBaked": 120, "oven": "Convection 2", "bakedAt": "06:15 AM", "status": "FRESH"},
	}

	seedSalonAppointments = []vmap{
		{"id": "sln-1", "apptNo": "SLN-2026-301", "client": "Mahnoor Khan", "service": "Signature Bridal Makeover & Spa", "stylist": "Sana Senior Artist", "chair": "VIP Suite 1", "timeSlot": "Today 11:30 AM", "price": 180.00, "status": "CONFIRMED"},
		{"id": "sln-2", "apptNo": "SLN-2026-302", "client": "Fatima Zahra", "service": "Keratin Hair Therapy & Cut", "stylist": "Amna Hair Stylist", "chair": "Station 3", "timeSlot": "Today 02:00 PM", "price": 95.00, "status": "IN_SERVICE"},
		{"id": "sln-3", "apptNo": "SLN-2026-303", "client": "Sarah Imran", "service": "HydraFacial Glow Treatment", "stylist": "Nida Skin Specialist", "chair": "Esthetic Room B", "timeSlot": "Today 04:30 PM", "price": 70.00, "status": "SCHEDULED"},
	}

	seedCarRentals = []vmap{
		{"id": "cr-1", "vehicle": "Toyota Fortuner V8", "plateNo": "ICT-2025-990", "hirer": "Embassy Delegation", "perDayUSD": 140, "returnDate": "2026-03-31", "status": "ON_RENT"},
		{"id": "cr-2", "vehicle": "Honda Civic Oriel 1.8", "plateNo": "LHR-2024-441", "hirer": "Walk-in Executive", "perDayUSD": 60, "returnDate": "2026-03-29", "status": "ON_RENT"},
	}

	seedCateringOrders = []vmap{
		{"id": "cat-1", "client": "Bank Alfalah Corporate Lunch", "menu": "Buffet Deal A", "pax": 150, "date": "2026-03-29", "totalUSD": 2450, "status": "PREPARING"},
		{"id": "cat-2", "client": "Walima Reception - Abbasi Family", "menu": "Royal Moghlai Menu", "pax": 500, "date": "2026-04-05", "totalUSD": 7800, "status": "BOOKED"},
	}

	seedCleaningSchedules = []vmap{
		{"id": "cln-1", "facility": "Corporate Tower A - Floors 1-5", "shift": "Night Shift", "supervisor": "Akhtar Ali", "cleanersAssigned": 8, "status": "SCHEDULED"},
		{"id": "cln-2", "facility": "Medical Complex ICU & Sterile Corridors", "shift": "Morning Shift", "supervisor": "Shahida Perveen", "cleanersAssigned": 6, "status": "IN_PROGRESS"},
	}

	seedCoachingBatches = []vmap{
		{"id": "bch-1", "title": "MDCAT Intensive Crash Course 2026", "subject": "Biology & Chemistry", "studentsCount": 45, "timing": "03:00 PM - 06:00 PM", "instructor": "Dr. Kamran", "status": "ACTIVE"},
		{"id": "bch-2", "title": "ECAT Advanced Mathematics & Physics", "subject": "Calculus & Physics", "studentsCount": 38, "timing": "06:00 PM - 08:30 PM", "instructor": "Sir Asad", "status": "ACTIVE"},
	}

	seedConstructionProjects = []vmap{
		{"id": "proj-1", "code": "PRJ-2026-08", "title": "Al-Haram Commercial Tower", "site": "Clifton Block 2", "completion": "68%", "budgetUSD": 4500000, "engineer": "Engr. Rashid", "status": "IN_PROGRESS"},
		{"id": "proj-2", "code": "PRJ-2026-09", "title": "Margalla Valley Highway Flyover", "site": "Sector G-13", "completion": "92%", "budgetUSD": 8200000, "engineer": "Engr. Bilal", "status": "FINAL_FINISHING"},
	}

	seedDentalProcedures = []vmap{
		{"id": "den-1", "patient": "Amina Siddiqui", "procedure": "Root Canal Treatment (RCT)", "toothNo": "16", "feeUSD": 180, "status": "IN_PROGRESS"},
		{"id": "den-2", "patient": "Omer Farooq", "procedure": "Teeth Scaling & Polishing", "toothNo": "Full Arch", "feeUSD": 75, "status": "COMPLETED"},
	}

	seedLabReports = []vmap{
		{"id": "lab-1", "sampleNo": "SMP-2026-901", "patient": "Khalid Mehmood", "testName": "Complete Blood Count (CBC) + ESR", "status": "COMPLETED", "date": "2026-03-27"},
		{"id": "lab-2", "sampleNo": "SMP-2026-902", "patient": "Shagufta Begum", "testName": "Lipid Profile & HbA1c", "status": "PROCESSING", "date": "2026-03-27"},
	}

	seedMarketingCampaigns = []vmap{
		{"id": "mkt-1", "client": "Apex E-Commerce Store", "platform": "Meta & Google Ads", "monthlyAdBudgetUSD": 12000, "roas": "4.8x", "status": "ACTIVE"},
		{"id": "mkt-2", "client": "GreenField Real Estate", "platform": "LinkedIn & YouTube Lead Gen", "monthlyAdBudgetUSD": 8500, "roas": "3.2x", "status": "ACTIVE"},
	}

	seedEcommerceParcels = []vmap{
		{"id": "ecom-1", "parcelNo": "PCL-2026-8801", "store": "Shopify Store A", "recipient": "Bilal Hassan", "warehouseBin": "BIN-C4-12", "status": "PACKED_READY"},
		{"id": "ecom-2", "parcelNo": "PCL-2026-8802", "store": "WooCommerce Store B", "recipient": "Fatima Ali", "warehouseBin": "BIN-A1-09", "status": "IN_TRANSIT"},
	}

	seedFulfillmentQueue = []vmap{
		{"id": "pick-1", "orderRef": "ORD-ECOMM-9901", "itemsCount": 4, "aisleBin": "A-12-04", "picker": "Tariq Mehmood", "status": "PICKING"},
		{"id": "pick-2", "orderRef": "ORD-ECOMM-9902", "itemsCount": 2, "aisleBin": "B-03-01", "picker": "Faisal Shah", "status": "PACKED"},
	}

	seedEventBookings = []vmap{
		{"id": "evt-1", "code": "EVT-2026-90", "title": "Executive Corporate Gala & Awards", "venue": "Grand Pearl Banquet", "guests": 350, "date": "2026-04-12", "budgetUSD": 18000, "status": "CONFIRMED"},
		{"id": "evt-2", "code": "EVT-2026-91", "title": "Royal Destination Wedding Reception", "venue": "Lakeside Pavilion", "guests": 600, "date": "2026-04-20", "budgetUSD": 45000, "status": "PLANNING"},
	}

	seedGymMembers = []vmap{
		{"id": "gym-1", "memberNo": "GYM-2026-101", "name": "Zubair Khan", "plan": "Annual VIP Pro", "fee": 45.00, "dueDate": "2026-12-15", "trainer": "Coach Usman", "lastCheckIn": "Today 07:30 AM", "status": "ACTIVE"},
		{"id": "gym-2", "memberNo": "GYM-2026-102", "name": "Bilal Ahmed", "plan": "Monthly Standard", "fee": 30.00, "dueDate": "2026-04-05", "trainer": "Self-Guided", "lastCheckIn": "Today 08:15 AM", "status": "ACTIVE"},
		{"id": "gym-3", "memberNo": "GYM-2026-103", "name": "Ali Raza", "plan": "CrossFit & PT", "fee": 65.00, "dueDate": "2026-03-25", "trainer": "Coach Farhan", "lastCheckIn": "Yesterday", "status": "EXPIRED"},
	}
	seedGymCheckins = []vmap{
		{"id": "chk-1", "memberName": "Zubair Khan", "plan": "Annual VIP Pro", "time": "07:30 AM", "gate": "Main Turnstile A"},
		{"id": "chk-2", "memberName": "Bilal Ahmed", "plan": "Monthly Standard", "time": "08:15 AM", "gate": "Cardio Floor Gate"},
	}

	seedClinicPatients = []vmap{
		{"id": "pat-1", "mrNo": "MRN-2026-0041", "fullName": "Zubair Shah", "age": 46, "gender": "Male", "phone": "+92 300 2345678", "bloodGroup": "B+", "chronic": "Hypertension", "lastVisit": "2026-03-20", "status": "ACTIVE"},
		{"id": "pat-2", "mrNo": "MRN-2026-0042", "fullName": "Amina Khatoon", "age": 34, "gender": "Female", "phone": "+92 321 8765432", "bloodGroup": "O+", "chronic": "None", "lastVisit": "2026-03-24", "status": "ACTIVE"},
		{"id": "pat-3", "mrNo": "MRN-2026-0043", "fullName": "Rashid Minhas", "age": 58, "gender": "Male", "phone": "+92 333 4455667", "bloodGroup": "A+", "chronic": "Type 2 Diabetes", "lastVisit": "2026-03-15", "status": "ACTIVE"},
		{"id": "pat-4", "mrNo": "MRN-2026-0044", "fullName": "Dr. Mariam Bilal", "age": 29, "gender": "Female", "phone": "+92 345 1122334", "bloodGroup": "AB+", "chronic": "Asthma", "lastVisit": "2026-03-26", "status": "ACTIVE"},
	}
	seedClinicAppointments = []vmap{
		{"id": "apt-1", "tokenNo": "TKN-01", "patientName": "Zubair Shah", "doctor": "Dr. Tariq Al-Mansoor (Cardiology)", "time": "10:30 AM", "date": "2026-03-27", "fee": 40.00, "status": "IN_CONSULTATION", "vitals": "BP 135/85, Pulse 76"},
		{"id": "apt-2", "tokenNo": "TKN-02", "patientName": "Amina Khatoon", "doctor": "Dr. Zainab Tariq (Gynecology)", "time": "11:00 AM", "date": "2026-03-27", "fee": 45.00, "status": "WAITING", "vitals": "BP 118/75, Temp 98.4F"},
		{"id": "apt-3", "tokenNo": "TKN-03", "patientName": "Rashid Minhas", "doctor": "Dr. Haris Vance (Endocrinology)", "time": "11:30 AM", "date": "2026-03-27", "fee": 50.00, "status": "WAITING", "vitals": "Blood Sugar 160 mg/dL"},
		{"id": "apt-4", "tokenNo": "TKN-04", "patientName": "Dr. Mariam Bilal", "doctor": "Dr. Tariq Al-Mansoor (Cardiology)", "time": "12:00 PM", "date": "2026-03-27", "fee": 40.00, "status": "COMPLETED", "vitals": "Normal ECG"},
	}
	seedClinicPrescriptions = []vmap{
		{"id": "rx-1", "rxNo": "RX-2026-891", "patientName": "Zubair Shah", "doctor": "Dr. Tariq Al-Mansoor", "medicines": []vmap{{"name": "Amlodipine 5mg", "dosage": "1 tab daily morning", "days": 30}, {"name": "Cardiopirin 75mg", "dosage": "1 tab after dinner", "days": 30}}, "diagnosis": "Mild Primary Hypertension", "date": "2026-03-20"},
		{"id": "rx-2", "rxNo": "RX-2026-892", "patientName": "Rashid Minhas", "doctor": "Dr. Haris Vance", "medicines": []vmap{{"name": "Metformin 500mg", "dosage": "1 tab twice daily", "days": 60}, {"name": "Vitamin D3 200,000 IU", "dosage": "1 ampoule monthly", "days": 90}}, "diagnosis": "Type 2 Diabetes Mellitus glycemic control", "date": "2026-03-15"},
	}
	seedHospitalDoctors = []vmap{
		{"id": "doc-1", "name": "Dr. Tariq Al-Mansoor", "specialty": "Cardiology", "shift": "Morning OPD (09:00-14:00)", "status": "ON_DUTY"},
		{"id": "doc-2", "name": "Dr. Zainab Tariq", "specialty": "Gynecology", "shift": "Morning OPD (10:00-15:00)", "status": "ON_DUTY"},
		{"id": "doc-3", "name": "Dr. Haris Vance", "specialty": "Endocrinology", "shift": "Evening OPD (16:00-21:00)", "status": "ON_DUTY"},
	}
	seedHospitalLabTests = []vmap{
		{"id": "lab-1", "testCode": "CBC-101", "name": "Complete Blood Count (CBC)", "patient": "Zubair Shah", "status": "COMPLETED"},
		{"id": "lab-2", "testCode": "HBA1C-202", "name": "HbA1c Glycemic Profile", "patient": "Rashid Minhas", "status": "PROCESSING"},
	}

	seedHotelRooms = []vmap{
		{"id": "rm-101", "roomNo": "101", "type": "Deluxe King", "floor": "1st Floor", "ratePerNight": 120.00, "status": "OCCUPIED", "currentGuest": "David Miller", "checkIn": "2026-03-25", "checkOut": "2026-03-29", "features": []string{"King Bed", "Balcony", "Mini Bar"}},
		{"id": "rm-102", "roomNo": "102", "type": "Deluxe Twin", "floor": "1st Floor", "ratePerNight": 110.00, "status": "CLEAN_READY", "currentGuest": "Vacant", "checkIn": "-", "checkOut": "-", "features": []string{"Twin Beds", "Garden View"}},
		{"id": "rm-201", "roomNo": "201", "type": "Executive Suite", "floor": "2nd Floor", "ratePerNight": 240.00, "status": "OCCUPIED", "currentGuest": "Sheikh Mansoor", "checkIn": "2026-03-26", "checkOut": "2026-03-31", "features": []string{"Living Room", "Jacuzzi", "City View"}},
		{"id": "rm-202", "roomNo": "202", "type": "Executive Suite", "floor": "2nd Floor", "ratePerNight": 240.00, "status": "DIRTY_HOUSEKEEPING", "currentGuest": "Vacant (Post Checkout)", "checkIn": "-", "checkOut": "-", "features": []string{"Living Room", "Jacuzzi"}},
		{"id": "rm-301", "roomNo": "301", "type": "Presidential Royal Penthouse", "floor": "3rd Floor", "ratePerNight": 550.00, "status": "RESERVED", "currentGuest": "Diplomatic Delegation", "checkIn": "2026-03-28", "checkOut": "2026-04-02", "features": []string{"Private Butler", "Panoramic Terrace", "Dining Hall"}},
	}
	seedHotelReservations = []vmap{
		{"id": "res-1", "folioNo": "FOL-2026-019", "guestName": "David Miller", "roomNo": "101", "checkIn": "2026-03-25", "checkOut": "2026-03-29", "nights": 4, "ratePerNight": 120.00, "roomCharges": 480.00, "extraCharges": 65.00, "total": 545.00, "status": "CHECKED_IN", "paymentMethod": "Mastercard"},
		{"id": "res-2", "folioNo": "FOL-2026-020", "guestName": "Sheikh Mansoor", "roomNo": "201", "checkIn": "2026-03-26", "checkOut": "2026-03-31", "nights": 5, "ratePerNight": 240.00, "roomCharges": 1200.00, "extraCharges": 180.00, "total": 1380.00, "status": "CHECKED_IN", "paymentMethod": "Corporate Ledger"},
	}
	seedHotelHousekeeping = []vmap{
		{"id": "hk-1", "roomNo": "202", "task": "Deep Sanitization & Linen Replacement", "attendant": "Maria Santos", "priority": "HIGH", "status": "IN_PROGRESS"},
		{"id": "hk-2", "roomNo": "101", "task": "Evening Turn-down Service", "attendant": "Ali Raza", "priority": "MEDIUM", "status": "SCHEDULED"},
	}

	seedLegalCases = []vmap{
		{"id": "law-1", "caseNo": "WP-2026-9041", "title": "Apex Industrial Corp vs. State Revenue", "court": "High Court Commercial Division", "judge": "Justice M. I. Siddiqui", "advocate": "Barrister Shahrukh", "stage": "Final Arguments", "hearingDate": "2026-04-02", "retainer": 3500.00, "status": "ACTIVE"},
		{"id": "law-2", "caseNo": "CRA-2026-118", "title": "Tariq Property Trust vs. City Authority", "court": "District Civil Court Room 4", "judge": "Judge R. A. Malik", "advocate": "Advocate Farzana", "stage": "Cross Examination", "hearingDate": "2026-03-31", "retainer": 1800.00, "status": "ACTIVE"},
		{"id": "law-3", "caseNo": "ARB-2026-022", "title": "Global Logistics Contract Arbitration", "court": "Chamber Arbitration Tribunal", "judge": "Arbitrator S. K. Lodhi", "advocate": "Senior Counsel Danial", "stage": "Evidence Submission", "hearingDate": "2026-04-12", "retainer": 5000.00, "status": "SCHEDULED"},
	}

	seedCargoShipments = []vmap{
		{"id": "crg-1", "trackingNo": "EXP-PK-994102", "sender": "Karachi Wholesale Hub", "consignee": "Mustafa Electronics (Lahore)", "origin": "Karachi Port", "destination": "Lahore Central", "weightKg": 12.5, "codAmount": 420.00, "rider": "Rider Kashif (Bike 08)", "status": "IN_TRANSIT", "bookedDate": "2026-03-26"},
		{"id": "crg-2", "trackingNo": "EXP-PK-994103", "sender": "Islamabad Medical Store", "consignee": "Dr. Zafar Clinic (Rawalpindi)", "origin": "Islamabad F-10", "destination": "Rawalpindi Saddar", "weightKg": 2.1, "codAmount": 85.00, "rider": "Rider Waqar (Van 02)", "status": "OUT_FOR_DELIVERY", "bookedDate": "2026-03-27"},
		{"id": "crg-3", "trackingNo": "EXP-PK-994104", "sender": "Sialkot Surgical Instruments", "consignee": "Airport Cargo Terminal UK", "origin": "Sialkot S.I.E", "destination": "Heathrow London", "weightKg": 65.0, "codAmount": 0.00, "rider": "Freight Carrier Flight 701", "status": "DELIVERED", "bookedDate": "2026-03-24"},
	}

	seedManufacturingLines = []vmap{
		{"id": "line-1", "name": "Assembly Line A - Precision Motors", "outputRate": "240 units/hr", "efficiency": "98.4%", "status": "RUNNING"},
		{"id": "line-2", "name": "Packaging Line B - Vacuum Sealing", "outputRate": "500 packs/hr", "efficiency": "95.2%", "status": "RUNNING"},
	}

	seedNgoCampaigns = []vmap{
		{"id": "cmp-1", "code": "RELIEF-2026-01", "title": "Ramadan Ration Pack Drive", "targetAmount": 50000, "raisedAmount": 38450, "beneficiariesCount": 1200, "category": "Food Relief", "status": "ACTIVE", "location": "Sindh & Balochistan"},
		{"id": "cmp-2", "code": "RELIEF-2026-02", "title": "Clean Water Solar Wells", "targetAmount": 30000, "raisedAmount": 29100, "beneficiariesCount": 850, "category": "Water Sanitation", "status": "ACTIVE", "location": "Tharparkar Desert"},
		{"id": "cmp-3", "code": "RELIEF-2026-03", "title": "Orphan Education Sponsorship", "targetAmount": 25000, "raisedAmount": 18200, "beneficiariesCount": 150, "category": "Education", "status": "ACTIVE", "location": "Nationwide"},
		{"id": "cmp-4", "code": "RELIEF-2026-04", "title": "Mobile Medical Camps & Eye Care", "targetAmount": 15000, "raisedAmount": 15000, "beneficiariesCount": 2200, "category": "Healthcare", "status": "COMPLETED", "location": "KPK Rural Districts"},
	}
	seedNgoDonations = []vmap{
		{"id": "don-1", "receiptNo": "DON-2026-901", "donorName": "Malik Faisal", "amount": 2500.00, "campaign": "Ramadan Ration Pack Drive", "type": "Zakat", "paymentMethod": "Bank Wire", "date": "2026-03-24"},
		{"id": "don-2", "receiptNo": "DON-2026-902", "donorName": "Anonymous Donor", "amount": 500.00, "campaign": "Clean Water Solar Wells", "type": "Sadaqah Jariyah", "paymentMethod": "Card Online", "date": "2026-03-25"},
		{"id": "don-3", "receiptNo": "DON-2026-903", "donorName": "Horizon Overseas Trust", "amount": 10000.00, "campaign": "Orphan Education Sponsorship", "type": "General Grant", "paymentMethod": "Wire Transfer", "date": "2026-03-22"},
	}
	seedNgoBeneficiaries = []vmap{
		{"id": "ben-1", "regNo": "BEN-441", "familyHead": "Nazeer Ahmed", "dependents": 6, "cnic": "42101-1234567-1", "aidReceived": "Monthly Ration Pack (Box #24)", "location": "District Badin", "status": "DISTRIBUTED"},
		{"id": "ben-2", "regNo": "BEN-442", "familyHead": "Khadija Bibi (Widow)", "dependents": 4, "cnic": "42201-9876543-2", "aidReceived": "Education stipend + Clothing kit", "location": "Mithi, Tharparkar", "status": "DISTRIBUTED"},
		{"id": "ben-3", "regNo": "BEN-443", "familyHead": "Muhammad Ramzan", "dependents": 8, "cnic": "42301-4455667-3", "aidReceived": "Emergency medical aid voucher", "location": "Dadu, Sindh", "status": "PENDING_VERIFICATION"},
	}

	seedPharmacyMedicines = []vmap{
		{"id": "med-1", "name": "Augmentin 625mg", "generic": "Co-Amoxiclav", "category": "Antibiotic", "batchNo": "AUG-9921", "barcode": "896400112201", "expiryDate": "2027-02-15", "stock": 140, "minStock": 25, "unitPrice": 4.80, "status": "IN_STOCK"},
		{"id": "med-1b", "name": "Augmentin 625mg", "generic": "Co-Amoxiclav", "category": "Antibiotic", "batchNo": "AUG-8402", "barcode": "896400112201", "expiryDate": "2026-08-10", "stock": 28, "minStock": 25, "unitPrice": 4.80, "status": "NEAR_EXPIRY"},
		{"id": "med-2", "name": "Panadol Extra", "generic": "Paracetamol + Caffeine", "category": "Analgesic", "batchNo": "PAN-4410", "barcode": "896400112202", "expiryDate": "2026-11-20", "stock": 320, "minStock": 50, "unitPrice": 1.50, "status": "IN_STOCK"},
		{"id": "med-3", "name": "Nexum 40mg", "generic": "Esomeprazole", "category": "Antacid / PPI", "batchNo": "NEX-8812", "barcode": "896400112203", "expiryDate": "2026-10-05", "stock": 12, "minStock": 20, "unitPrice": 3.20, "status": "LOW_STOCK"},
		{"id": "med-4", "name": "Zithromax 500mg", "generic": "Azithromycin", "category": "Antibiotic", "batchNo": "ZTH-3109", "barcode": "896400112204", "expiryDate": "2026-04-10", "stock": 45, "minStock": 15, "unitPrice": 6.50, "status": "NEAR_EXPIRY"},
		{"id": "med-5", "name": "Glucophage 1000mg", "generic": "Metformin HCl", "category": "Antidiabetic", "batchNo": "GLU-5521", "barcode": "896400112205", "expiryDate": "2027-08-30", "stock": 210, "minStock": 30, "unitPrice": 2.90, "status": "IN_STOCK"},
	}
	seedPharmacySales = []vmap{
		{"id": "psale-1", "billNo": "RXB-2026-8801", "patient": "Hamza Malik", "doctor": "Dr. Tariq Jamil", "totalAmount": 24.50, "itemsCount": 3, "date": "2026-03-27", "status": "DISPENSED"},
		{"id": "psale-2", "billNo": "RXB-2026-8802", "patient": "Sultana Bibi", "doctor": "Dr. Ayesha Noor", "totalAmount": 18.20, "itemsCount": 2, "date": "2026-03-27", "status": "DISPENSED"},
	}

	seedMediaShoots = []vmap{
		{"id": "sht-1", "client": "Luxe Fashion Line", "type": "Studio Catalog Shoot", "photographer": "Zain Studio", "deliverable": "4K Raw & Edited Photos", "status": "EDITING"},
		{"id": "sht-2", "client": "Tech Summit 2026", "type": "Live Event Coverage", "photographer": "Sarah Visuals", "deliverable": "Full Highlight Reel", "status": "DELIVERED"},
	}

	seedPropertiesList = []vmap{
		{"id": "prop-1", "code": "PRP-101", "title": "Emerald Heights - Luxury Penthouse 14B", "type": "Residential Apartment", "address": "Block 4, Clifton, Karachi", "areaSqFt": 2850, "bedrooms": 4, "bathrooms": 4, "monthlyRent": 2400.00, "salePrice": 450000.00, "status": "RENTED", "tenant": "Kareem Mansoor", "amenities": []string{"Central AC", "Covered Parking", "Sea View", "Gym"}},
		{"id": "prop-2", "code": "PRP-102", "title": "Silver Oak Commercial Plaza - Floor 3", "type": "Commercial Office", "address": "Blue Area, Islamabad", "areaSqFt": 4200, "bedrooms": 0, "bathrooms": 6, "monthlyRent": 4800.00, "salePrice": 850000.00, "status": "AVAILABLE", "tenant": "None", "amenities": []string{"High Speed Elevators", "Backup Generator", "Fiber Optic", "Fire Safety"}},
		{"id": "prop-3", "code": "PRP-103", "title": "Sunset Palm Executive Villa #8", "type": "Residential Villa", "address": "Phase 6, DHA, Lahore", "areaSqFt": 5400, "bedrooms": 5, "bathrooms": 6, "monthlyRent": 3800.00, "salePrice": 720000.00, "status": "RENTED", "tenant": "Sarah Al-Mansoor", "amenities": []string{"Private Pool", "Lawn", "Solar System", "Guard Room"}},
		{"id": "prop-4", "code": "PRP-104", "title": "Metro Retail Boulevard Shop #12", "type": "Retail Storefront", "address": "Main Boulevard, Gulberg, Lahore", "areaSqFt": 1450, "bedrooms": 0, "bathrooms": 1, "monthlyRent": 1950.00, "salePrice": 320000.00, "status": "AVAILABLE", "tenant": "None", "amenities": []string{"Glass Facade", "Heavy Footfall", "Basement Storage"}},
		{"id": "prop-5", "code": "PRP-105", "title": "Al-Noor Tower Studio Unit 604", "type": "Studio Apartment", "address": "E-11/2, Islamabad", "areaSqFt": 680, "bedrooms": 1, "bathrooms": 1, "monthlyRent": 650.00, "salePrice": 95000.00, "status": "MAINTENANCE", "tenant": "Pending Renovation", "amenities": []string{"Furnished", "Balcony", "Secure Access"}},
	}
	seedPropertyLeases = []vmap{
		{"id": "lse-1", "leaseNo": "LSE-2026-091", "propertyId": "prop-1", "propertyTitle": "Emerald Heights 14B", "tenantName": "Kareem Mansoor", "tenantEmail": "kareem@mansoorgroup.com", "tenantPhone": "+92 300 5566778", "monthlyRent": 2400.00, "depositHeld": 4800.00, "startDate": "2025-06-01", "endDate": "2026-06-01", "status": "ACTIVE", "paymentCycle": "Monthly"},
		{"id": "lse-2", "leaseNo": "LSE-2026-092", "propertyId": "prop-3", "propertyTitle": "Sunset Palm Villa #8", "tenantName": "Sarah Al-Mansoor", "tenantEmail": "sarah.mansoor@gulf.ae", "tenantPhone": "+971 50 1234567", "monthlyRent": 3800.00, "depositHeld": 7600.00, "startDate": "2025-01-01", "endDate": "2026-01-01", "status": "EXPIRING_SOON", "paymentCycle": "Quarterly"},
	}
	seedPropertyMaintenance = []vmap{
		{"id": "mnt-1", "ticketNo": "TKT-881", "property": "Emerald Heights 14B", "issue": "Master Bedroom AC cooling leak", "priority": "HIGH", "status": "IN_PROGRESS", "reportedBy": "Kareem Mansoor", "assignedContractor": "Apex HVAC Services", "date": "2026-03-24"},
		{"id": "mnt-2", "ticketNo": "TKT-882", "property": "Silver Oak Commercial Floor 3", "issue": "Main entrance electronic glass door sensor", "priority": "MEDIUM", "status": "OPEN", "reportedBy": "Building Manager", "assignedContractor": "Pending Dispatch", "date": "2026-03-26"},
		{"id": "mnt-3", "ticketNo": "TKT-883", "property": "Al-Noor Tower Unit 604", "issue": "Washroom plumbing drainage overhaul", "priority": "HIGH", "status": "IN_PROGRESS", "reportedBy": "Unit Inspector", "assignedContractor": "Master Plumbers Ltd", "date": "2026-03-22"},
	}
	seedPropertyRentLedger = []vmap{
		{"id": "led-1", "invoiceNo": "RENT-2026-031", "property": "Emerald Heights 14B", "tenant": "Kareem Mansoor", "month": "March 2026", "amount": 2400.00, "status": "PAID", "paidDate": "2026-03-03", "receiptUrl": "#"},
		{"id": "led-2", "invoiceNo": "RENT-2026-032", "property": "Sunset Palm Villa #8", "tenant": "Sarah Al-Mansoor", "month": "March 2026", "amount": 3800.00, "status": "PAID", "paidDate": "2026-03-05", "receiptUrl": "#"},
		{"id": "led-3", "invoiceNo": "RENT-2026-033", "property": "Metro Retail Shop #12", "tenant": "Pending Lease", "month": "March 2026", "amount": 1950.00, "status": "VACANT", "paidDate": "-", "receiptUrl": "#"},
	}
	seedRealtyListings = []vmap{
		{"id": "rea-1", "code": "PLT-DHA-104", "title": "1 Kanal Residential Plot - Phase 6 Boulevard", "society": "DHA Phase 6", "city": "Lahore", "category": "Plot", "price": 145000.00, "installmentOption": true, "downPayment": 35000.00, "monthlyInstallment": 3000.00, "status": "AVAILABLE"},
		{"id": "rea-2", "code": "COM-BHR-208", "title": "Commercial Plaza Ground Floor 1200 SqFt", "society": "Bahria Town Civic Center", "city": "Islamabad", "category": "Commercial", "price": 210000.00, "installmentOption": false, "downPayment": 210000.00, "monthlyInstallment": 0, "status": "UNDER_OFFER"},
		{"id": "rea-3", "code": "APT-EMA-301", "title": "3-Bed Luxury Seafront Penthouse", "society": "Emaar Oceanfront Crescent Bay", "city": "Karachi", "category": "Apartment", "price": 320000.00, "installmentOption": true, "downPayment": 80000.00, "monthlyInstallment": 5500.00, "status": "AVAILABLE"},
	}
	seedRealtyInstallments = []vmap{
		{"id": "fil-1", "fileNo": "FL-2026-9901", "investor": "Chaudhry Pervaiz", "property": "1 Kanal Residential Plot - DHA Phase 6", "totalAmount": 145000.00, "paidAmount": 85000.00, "nextDue": "2026-04-10", "monthlyAmount": 3000.00, "status": "ON_SCHEDULE"},
		{"id": "fil-2", "fileNo": "FL-2026-9902", "investor": "Dr. Shahzad Afzal", "property": "3-Bed Luxury Seafront Penthouse - Emaar", "totalAmount": 320000.00, "paidAmount": 160000.00, "nextDue": "2026-04-15", "monthlyAmount": 5500.00, "status": "ON_SCHEDULE"},
	}

	seedRestaurantTables = []vmap{
		{"id": "T-01", "name": "Table 1", "zone": "Main Dining", "seats": 4, "guests": 3, "status": "OCCUPIED", "orderTotal": 46.50, "waiter": "Hamza", "orderTime": "18 mins ago"},
		{"id": "T-02", "name": "Table 2", "zone": "Main Dining", "seats": 2, "guests": 0, "status": "VACANT", "orderTotal": 0, "waiter": "-", "orderTime": "-"},
		{"id": "T-03", "name": "Table 3", "zone": "Main Dining", "seats": 6, "guests": 5, "status": "BILL_PRINTED", "orderTotal": 88.00, "waiter": "Ayesha", "orderTime": "42 mins ago"},
		{"id": "T-04", "name": "Table 4", "zone": "Terrace Garden", "seats": 4, "guests": 4, "status": "OCCUPIED", "orderTotal": 62.00, "waiter": "Ali", "orderTime": "25 mins ago"},
		{"id": "T-05", "name": "Table 5", "zone": "Terrace Garden", "seats": 2, "guests": 0, "status": "RESERVED", "orderTotal": 0, "waiter": "Ali", "orderTime": "Reserved 8:00 PM"},
		{"id": "T-06", "name": "Table 6 (VIP)", "zone": "VIP Lounge", "seats": 8, "guests": 6, "status": "OCCUPIED", "orderTotal": 175.00, "waiter": "Hamza", "orderTime": "30 mins ago"},
		{"id": "T-07", "name": "Table 7", "zone": "Terrace Garden", "seats": 4, "guests": 0, "status": "VACANT", "orderTotal": 0, "waiter": "-", "orderTime": "-"},
		{"id": "T-08", "name": "Table 8", "zone": "Main Dining", "seats": 4, "guests": 0, "status": "VACANT", "orderTotal": 0, "waiter": "-", "orderTime": "-"},
	}
	seedRestaurantMenu = []vmap{
		{"id": "mnu-1", "name": "Truffle Smash Burger & Crispy Fries", "category": "Mains", "price": 16.50, "prepTime": "12 min", "kitchenStation": "Grill", "dietary": "Non-Veg", "available": true},
		{"id": "mnu-2", "name": "Smoked BBQ Beef Ribs with Garlic Mash", "category": "Mains", "price": 28.00, "prepTime": "20 min", "kitchenStation": "Grill", "dietary": "Non-Veg", "available": true},
		{"id": "mnu-3", "name": "Crispy Calamari with Zesty Tartar", "category": "Starters", "price": 11.50, "prepTime": "8 min", "kitchenStation": "Fryer", "dietary": "Seafood", "available": true},
		{"id": "mnu-4", "name": "Wild Mushroom Risotto with Truffle Oil", "category": "Mains", "price": 18.00, "prepTime": "15 min", "kitchenStation": "Saute", "dietary": "Vegetarian", "available": true},
		{"id": "mnu-5", "name": "Signature Thin Crust Margherita Pizza", "category": "Mains", "price": 14.00, "prepTime": "10 min", "kitchenStation": "Oven", "dietary": "Vegetarian", "available": true},
		{"id": "mnu-6", "name": "Iced Spanish Latte & Caramel Drizzle", "category": "Beverages", "price": 6.50, "prepTime": "4 min", "kitchenStation": "Bar", "dietary": "Veg", "available": true},
		{"id": "mnu-7", "name": "Molten Belgian Chocolate Lava Cake", "category": "Desserts", "price": 9.50, "prepTime": "10 min", "kitchenStation": "Bakery", "dietary": "Veg", "available": true},
	}
	seedRestaurantKDS = []vmap{
		{"id": "KDS-301", "ticketNo": "#K-301", "table": "Table 1", "items": []vmap{{"name": "Truffle Smash Burger", "qty": 2, "notes": "Medium rare, no pickles"}, {"name": "Crispy Calamari", "qty": 1, "notes": "Extra tartar"}}, "timeAgo": "6 min", "status": "PREPARING"},
		{"id": "KDS-302", "ticketNo": "#K-302", "table": "Table 4", "items": []vmap{{"name": "Margherita Pizza", "qty": 1, "notes": "Extra crispy crust"}, {"name": "Spanish Latte", "qty": 2, "notes": "Oat milk"}}, "timeAgo": "14 min", "status": "READY"},
		{"id": "KDS-303", "ticketNo": "#K-303", "table": "Table 6 (VIP)", "items": []vmap{{"name": "Smoked BBQ Beef Ribs", "qty": 2, "notes": "Chef special sauce"}, {"name": "Mushroom Risotto", "qty": 1, "notes": "Gluten free"}}, "timeAgo": "2 min", "status": "NEW"},
	}

	now := time.Now().UTC()
	seedRetailProducts = []vmap{
		{"id": "prd-101", "name": "Ultra Wireless Noise-Cancelling Headphones", "category": "Electronics", "sku": "ELEC-9021", "barcode": "890123456789", "costPrice": 45.00, "sellingPrice": 89.99, "stock": 42, "alertThreshold": 10, "status": "In Stock"},
		{"id": "prd-102", "name": "Organic Arabica Espresso Roast 500g", "category": "Groceries", "sku": "GROC-4412", "barcode": "890987654321", "costPrice": 6.50, "sellingPrice": 14.50, "stock": 110, "alertThreshold": 20, "status": "In Stock"},
		{"id": "prd-103", "name": "Mechanical RGB Gaming Keyboard (Blue Switch)", "category": "Electronics", "sku": "ELEC-3382", "barcode": "890334455667", "costPrice": 32.00, "sellingPrice": 64.99, "stock": 18, "alertThreshold": 5, "status": "In Stock"},
		{"id": "prd-104", "name": "Stainless Steel Insulated Thermal Flask 1L", "category": "Home & Living", "sku": "HOME-1109", "barcode": "890778899001", "costPrice": 8.00, "sellingPrice": 19.99, "stock": 65, "alertThreshold": 15, "status": "In Stock"},
		{"id": "prd-105", "name": "Cotton Crew Neck Minimalist Tee (Navy/L)", "category": "Fashion", "sku": "FASH-8820", "barcode": "890556677889", "costPrice": 7.20, "sellingPrice": 22.00, "stock": 4, "alertThreshold": 10, "status": "Low Stock"},
		{"id": "prd-106", "name": "Ergonomic Memory Foam Lumbar Cushion", "category": "Office", "sku": "OFF-6651", "barcode": "890223344556", "costPrice": 11.50, "sellingPrice": 28.50, "stock": 0, "alertThreshold": 8, "status": "Out of Stock"},
	}
	seedRetailOrders = []vmap{
		{"id": "ORD-9021", "receiptNo": "RCP-2026-9021", "customerName": "Walk-in Customer", "itemsCount": 3, "total": 118.98, "paymentMethod": "Card", "cashier": "Sara Jenkins", "date": now.Add(-time.Hour).Format(time.RFC3339)},
		{"id": "ORD-9020", "receiptNo": "RCP-2026-9020", "customerName": "Zainab Qasim", "itemsCount": 1, "total": 14.50, "paymentMethod": "Cash", "cashier": "Bilal Ahmed", "date": now.Add(-2 * time.Hour).Format(time.RFC3339)},
		{"id": "ORD-9019", "receiptNo": "RCP-2026-9019", "customerName": "David Sterling", "itemsCount": 4, "total": 247.97, "paymentMethod": "Digital Transfer", "cashier": "Sara Jenkins", "date": now.Add(-4 * time.Hour).Format(time.RFC3339)},
	}

	seedSolarInstallations = []vmap{
		{"id": "sol-1", "client": "Crescent Textile Mill", "capacityKw": 250, "panelsCount": 460, "inverter": "Huawei SUN2000-100KTL", "generationTodayKwh": 1120.5, "status": "GENERATING"},
		{"id": "sol-2", "client": "Al-Noor Cold Storage", "capacityKw": 120, "panelsCount": 220, "inverter": "Sungrow SG110CX", "generationTodayKwh": 540.2, "status": "GENERATING"},
	}

	seedSupermarketInventory = []vmap{
		{"id": "g-1", "barcode": "890112233445", "item": "Fresh Organic Milk 1L", "category": "Dairy", "price": 2.50, "stock": 450},
		{"id": "g-2", "barcode": "890223344556", "item": "Whole Wheat Flour 10kg", "category": "Grains", "price": 8.90, "stock": 210},
	}

	seedTravelHotels = []vmap{
		{"id": "th-1", "hotelName": "Swissôtel Al Maqam (Clock Tower)", "city": "Makkah", "country": "Saudi Arabia", "starRating": 5, "distanceToHaram": "0m Direct Clock Tower Haram Access", "allottedRooms": 25, "bookedRooms": 19, "availableRooms": 6, "contractedRate": 210.00, "roomTypes": []string{"Classic Haram View", "Deluxe Kaaba View", "Family Quad Suite"}, "contactDesk": "+966 12 571 7777", "amenities": []string{"Direct Haram Audio", "Buffet Breakfast", "VIP Transport Shuttle", "24/7 Concierge"}},
		{"id": "th-2", "hotelName": "Anwar Al Madinah Mövenpick", "city": "Madinah", "country": "Saudi Arabia", "starRating": 5, "distanceToHaram": "Adjacent to Prophet's Mosque Courtyard", "allottedRooms": 20, "bookedRooms": 14, "availableRooms": 6, "contractedRate": 175.00, "roomTypes": []string{"Superior King", "Executive City View", "Quad Family Room"}, "contactDesk": "+966 14 818 1000", "amenities": []string{"Near Gate 15 (Ladies Gate)", "3 Multi-Cuisine Restaurants", "Business Centre"}},
		{"id": "th-3", "hotelName": "Grand Hyatt Dubai & Residences", "city": "Dubai", "country": "United Arab Emirates", "starRating": 5, "distanceToHaram": "10 mins to Downtown & Burj Khalifa", "allottedRooms": 15, "bookedRooms": 11, "availableRooms": 4, "contractedRate": 160.00, "roomTypes": []string{"Grand King Room", "Club View Suite", "2-Bedroom Family Suite"}, "contactDesk": "+971 4 317 1234", "amenities": []string{"Resort Pools", "Complimentary Metro Shuttle", "Halal Breakfast Buffet"}},
		{"id": "th-4", "hotelName": "Sultanahmet Palace Boutique Hotel", "city": "Istanbul", "country": "Turkey", "starRating": 4, "distanceToHaram": "Historic Old City (Behind Blue Mosque)", "allottedRooms": 12, "bookedRooms": 8, "availableRooms": 4, "contractedRate": 115.00, "roomTypes": []string{"Standard Ottoman Room", "Sea View Deluxe", "Family Suite"}, "contactDesk": "+90 212 458 0460", "amenities": []string{"Bosphorus Terrace", "Traditional Turkish Breakfast", "Airport Transfer Desk"}},
		{"id": "th-5", "hotelName": "The Landmark Hotel London (Marylebone)", "city": "London", "country": "United Kingdom", "starRating": 5, "distanceToHaram": "Central London (Opposite Marylebone Station)", "allottedRooms": 10, "bookedRooms": 7, "availableRooms": 3, "contractedRate": 290.00, "roomTypes": []string{"Superior Room", "Deluxe Marylebone King", "Atrium Executive Suite"}, "contactDesk": "+44 20 7631 8000", "amenities": []string{"Glass Roof Atrium", "Winter Garden Afternoon Tea", "Spa & Heated Pool"}},
	}
	seedTravelHotelBookings = []vmap{
		{"id": "thb-1", "voucherNo": "VCH-TRV-2026-901", "confirmationCode": "KSA-CONF-7741", "guestName": "Saima Bano & Family", "passportNo": "PK3344119", "linkedVisaApp": "VSA-2026-082", "hotelId": "th-1", "hotelName": "Swissôtel Al Maqam (Clock Tower)", "city": "Makkah", "roomType": "Family Quad Suite", "checkIn": "2026-04-18", "checkOut": "2026-04-24", "nights": 6, "roomsCount": 1, "paxCount": 4, "mealPlan": "Bed & Breakfast (Buffet)", "ratePerNight": 240.00, "totalAmount": 1440.00, "paidAmount": 1440.00, "paymentStatus": "PAID", "voucherStatus": "ISSUED_EMBASSY_CONFIRMED", "purpose": "Umrah Pilgrimage Visa Documentation", "createdDate": "2026-03-22"},
		{"id": "thb-2", "voucherNo": "VCH-TRV-2026-902", "confirmationCode": "TURK-RES-3829", "guestName": "Kamran Siddiqui", "passportNo": "PK9988771", "linkedVisaApp": "VSA-2026-081", "hotelId": "th-4", "hotelName": "Sultanahmet Palace Boutique Hotel", "city": "Istanbul", "roomType": "Sea View Deluxe", "checkIn": "2026-04-10", "checkOut": "2026-04-16", "nights": 6, "roomsCount": 1, "paxCount": 2, "mealPlan": "Bed & Breakfast", "ratePerNight": 125.00, "totalAmount": 750.00, "paidAmount": 750.00, "paymentStatus": "PAID", "voucherStatus": "ISSUED_EMBASSY_CONFIRMED", "purpose": "Tourist Visa Proof of Accommodation", "createdDate": "2026-03-20"},
		{"id": "thb-3", "voucherNo": "VCH-TRV-2026-903", "confirmationCode": "DXB-CONF-1102", "guestName": "Zainab Qureshi", "passportNo": "PK7711223", "linkedVisaApp": "VSA-2026-084", "hotelId": "th-3", "hotelName": "Grand Hyatt Dubai & Residences", "city": "Dubai", "roomType": "Grand King Room", "checkIn": "2026-04-05", "checkOut": "2026-04-12", "nights": 7, "roomsCount": 1, "paxCount": 1, "mealPlan": "Room Only", "ratePerNight": 160.00, "totalAmount": 1120.00, "paidAmount": 600.00, "paymentStatus": "PARTIAL", "voucherStatus": "PROVISIONAL", "purpose": "UAE Visit Visa Itinerary Proof", "createdDate": "2026-03-25"},
	}
	seedTravelVisas = []vmap{
		{"id": "vsa-1", "appNo": "VSA-2026-081", "clientName": "Kamran Siddiqui", "passportNo": "PK9988771", "country": "United Kingdom", "visaType": "Standard Visitor (6 Months)", "embassyFee": 160.00, "serviceFee": 75.00, "status": "SUBMITTED", "submissionDate": "2026-03-20", "trackingRef": "UKVI-094182", "hotelVoucherRef": "VCH-TRV-2026-902", "hotelName": "Sultanahmet Palace Boutique Hotel"},
		{"id": "vsa-2", "appNo": "VSA-2026-082", "clientName": "Saima Bano", "passportNo": "PK3344119", "country": "Saudi Arabia", "visaType": "Umrah Tourist E-Visa", "embassyFee": 120.00, "serviceFee": 50.00, "status": "APPROVED", "submissionDate": "2026-03-22", "trackingRef": "KSA-EV-88421", "hotelVoucherRef": "VCH-TRV-2026-901", "hotelName": "Swissôtel Al Maqam (Clock Tower)"},
		{"id": "vsa-3", "appNo": "VSA-2026-083", "clientName": "Farooq Azam", "passportNo": "PK5566228", "country": "Schengen (Italy)", "visaType": "Business / Conference", "embassyFee": 90.00, "serviceFee": 80.00, "status": "PROCESSING", "submissionDate": "2026-03-18", "trackingRef": "VFS-IT-33109", "hotelVoucherRef": nil, "hotelName": nil},
		{"id": "vsa-4", "appNo": "VSA-2026-084", "clientName": "Zainab Qureshi", "passportNo": "PK7711223", "country": "United Arab Emirates", "visaType": "30 Days Tourist", "embassyFee": 85.00, "serviceFee": 35.00, "status": "APPROVED", "submissionDate": "2026-03-25", "trackingRef": "GDRFA-991204", "hotelVoucherRef": "VCH-TRV-2026-903", "hotelName": "Grand Hyatt Dubai & Residences"},
	}
	seedTravelPackages = []vmap{
		{"id": "pkg-1", "code": "TRV-TURK-01", "title": "Scenic Turkey: Istanbul & Cappadocia Cave Stay", "duration": "7 Days / 6 Nights", "pricePerPerson": 1250.00, "inclusions": []string{"4-Star Sultanahmet Hotel", "Hot Air Balloon Ride", "Bosphorus Cruise", "Airport Transfers"}, "departure": "Every Tuesday", "status": "ACTIVE"},
		{"id": "pkg-2", "code": "TRV-UMR-02", "title": "Premium Umrah Deluxe Package 2026", "duration": "14 Days / 13 Nights", "pricePerPerson": 1850.00, "inclusions": []string{"5-Star Clock Tower Makkah", "Madinah Haram Front", "VIP Bus Ziyarat", "Visa Processing"}, "departure": "Weekly", "status": "ACTIVE"},
		{"id": "pkg-3", "code": "TRV-BAK-03", "title": "Baku Splendors: City & Shahdag Mountain", "duration": "5 Days / 4 Nights", "pricePerPerson": 699.00, "inclusions": []string{"City Center Hotel", "Cable Car Pass", "Daily Breakfast", "Guide"}, "departure": "Bi-weekly", "status": "ACTIVE"},
	}
	seedTravelBookings = []vmap{
		{"id": "bkg-1", "refNo": "BKG-2026-4401", "client": "Kamran Siddiqui", "package": "Scenic Turkey: Istanbul & Cappadocia", "pax": 2, "totalAmount": 2500.00, "paidAmount": 2500.00, "status": "CONFIRMED", "travelDate": "2026-04-10"},
		{"id": "bkg-2", "refNo": "BKG-2026-4402", "client": "Saima Bano & Family", "package": "Premium Umrah Deluxe Package 2026", "pax": 4, "totalAmount": 7400.00, "paidAmount": 3700.00, "status": "PARTIALLY_PAID", "travelDate": "2026-04-18"},
	}

	seedVeterinaryPets = []vmap{
		{"id": "pet-1", "petName": "Leo (German Shepherd)", "owner": "Kamran Ali", "breed": "Canine", "ageYears": 3, "vaccinationStatus": "UP_TO_DATE", "lastCheckup": "2026-03-15"},
		{"id": "pet-2", "petName": "Milo (Persian Cat)", "owner": "Zainab Bibi", "breed": "Feline", "ageYears": 1.5, "vaccinationStatus": "BOOSTER_DUE", "lastCheckup": "2026-03-20"},
	}

	seedVocationalCourses = []vmap{
		{"id": "voc-1", "title": "Industrial CNC Lathe Operation", "durationMonths": 6, "enrolled": 28, "certification": "NVQ Level 3"},
		{"id": "voc-2", "title": "Solar PV Systems Installation", "durationMonths": 3, "enrolled": 42, "certification": "NABCEP Certified"},
	}

	seedWholesaleOrders = []vmap{
		{"id": "w-1", "invoiceNo": "WHL-2026-001", "retailer": "Metro Hypermarket", "itemsCount": 450, "totalUSD": 14200, "status": "DISPATCHED"},
		{"id": "w-2", "invoiceNo": "WHL-2026-002", "retailer": "Al-Madina Marts", "itemsCount": 180, "totalUSD": 5800, "status": "DELIVERED"},
	}
}

func cloneVmap(src vmap) vmap {
	if src == nil {
		return vmap{}
	}
	raw, err := json.Marshal(src)
	if err != nil {
		out := make(vmap, len(src))
		for k, v := range src {
			out[k] = v
		}
		return out
	}
	var out vmap
	if json.Unmarshal(raw, &out) != nil || out == nil {
		out = make(vmap, len(src))
		for k, v := range src {
			out[k] = v
		}
	}
	return out
}

func cloneVmapSlice(list []vmap) []vmap {
	verticalSeedsMu.Lock()
	initVerticalSeedsLocked()
	verticalSeedsMu.Unlock()

	verticalSeedsMu.RLock()
	defer verticalSeedsMu.RUnlock()
	out := make([]vmap, len(list))
	for i, item := range list {
		out[i] = cloneVmap(item)
	}
	return out
}

func ensureVerticalDomainTablesGo(ctx context.Context, db *sql.DB) {
	if db == nil {
		return
	}
	ensureVaultSchema(db)
	pg := isPostgresDriverConfigured()
	tsType := "DATETIME DEFAULT CURRENT_TIMESTAMP"
	numType := "REAL"
	if pg {
		tsType = "TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP"
		numType = "DOUBLE PRECISION"
	}
	stmts := []string{
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS encrypted_domain_records (
			id TEXT PRIMARY KEY,
			tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
			domain_key TEXT NOT NULL,
			entity_type TEXT NOT NULL,
			encrypted_payload TEXT NOT NULL,
			payload_hmac TEXT,
			payload_blake2b TEXT,
			is_synced INTEGER DEFAULT 0,
			created_at %s,
			updated_at %s
		);`, tsType, tsType),
		`ALTER TABLE encrypted_domain_records ADD COLUMN payload_blake2b TEXT;`,
		`CREATE INDEX IF NOT EXISTS idx_enc_domain_lookup ON encrypted_domain_records(tenant_id, domain_key, entity_type);`,
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_pos_orders (
			id TEXT PRIMARY KEY,
			tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
			receipt_no TEXT,
			customer_name TEXT,
			items_count INTEGER DEFAULT 1,
			total_amount %s DEFAULT 0,
			payment_method TEXT,
			cashier TEXT,
			items_json TEXT,
			is_synced INTEGER DEFAULT 0,
			created_at TEXT
		);`, numType),
		`ALTER TABLE local_pos_orders ADD COLUMN tenant_id TEXT DEFAULT 'tenant-root-platform';`,
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_pharmacy_sales (
			id TEXT PRIMARY KEY,
			tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
			bill_no TEXT,
			patient_name TEXT,
			doctor_name TEXT,
			total_amount %s DEFAULT 0,
			items_count INTEGER DEFAULT 1,
			is_synced INTEGER DEFAULT 0,
			created_at TEXT
		);`, numType),
		`ALTER TABLE local_pharmacy_sales ADD COLUMN tenant_id TEXT DEFAULT 'tenant-root-platform';`,
	}
	for _, s := range stmts {
		_, _ = db.ExecContext(ctx, s)
	}
}

func isTenantVaultLockedGo(db *sql.DB, tid string) bool {
	dek, mode := ensureTenantDEK(db, tid)
	return len(dek) != 32 || mode == "SHREDDED" || mode == "VIP_ZERO_KNOWLEDGE"
}

func maskSensitiveRecordVIPGo(rec vmap) vmap {
	out := cloneVmap(rec)
	sensitive := map[string]bool{
		"name": true, "fullName": true, "title": true, "customerName": true, "customer": true,
		"patientName": true, "patient": true, "guestName": true, "currentGuest": true,
		"clientName": true, "client": true, "donorName": true, "familyHead": true,
		"tenantName": true, "tenant": true, "hirer": true, "owner": true, "investor": true,
		"phone": true, "tenantPhone": true, "tenantEmail": true, "cnic": true, "passportNo": true,
		"address": true, "cashier": true, "doctor": true, "sender": true, "consignee": true,
	}
	for k := range out {
		if sensitive[k] {
			out[k] = "[LOCKED_VIP_VAULT]"
		}
	}
	out["vault_encrypted"] = true
	return out
}

func saveEncryptedDomainRecordGo(ctx context.Context, db *sql.DB, domainKey, entityType, tid string, record vmap) {
	if db == nil || record == nil {
		return
	}
	ensureVerticalDomainTablesGo(ctx, db)
	cleanTid := strings.TrimSpace(tid)
	if cleanTid == "" {
		cleanTid = "tenant-root-platform"
	}
	recID := vstr(record, "id", "")
	if recID == "" {
		recID = fmt.Sprintf("%s-%d-%s", domainKey, time.Now().UnixMilli(), randomHexToken(2))
		record["id"] = recID
	}
	raw, err := json.Marshal(record)
	if err != nil {
		return
	}
	encPayload := vaultEncryptField(db, cleanTid, string(raw))
	if !isVaultCiphertext(encPayload) {
		return
	}
	compositeID := fmt.Sprintf("%s::%s::%s::%s", cleanTid, domainKey, entityType, recID)
	payloadHmac := vaultBlindIndex(fmt.Sprintf("%s:%s:%s:%s", cleanTid, domainKey, recID, encPayload), "domain_record")
	payloadBlake2b := vaultDigestBLAKE2b([]byte(encPayload))
	nowISO := time.Now().UTC().Format(time.RFC3339)

	pg := isPostgresDriverConfigured()
	_, _ = db.ExecContext(ctx, rebindHybridSQL(`
		INSERT INTO encrypted_domain_records (
			id, tenant_id, domain_key, entity_type, encrypted_payload, payload_hmac, payload_blake2b, is_synced, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
		ON CONFLICT (id) DO UPDATE SET
			encrypted_payload = EXCLUDED.encrypted_payload,
			payload_hmac = EXCLUDED.payload_hmac,
			payload_blake2b = EXCLUDED.payload_blake2b,
			is_synced = 0,
			updated_at = EXCLUDED.updated_at
	`, pg), compositeID, cleanTid, domainKey, entityType, encPayload, payloadHmac, payloadBlake2b, nowISO, nowISO)
}

func loadDecryptedDomainRecordsGo(ctx context.Context, db *sql.DB, domainKey, entityType, tid string) ([]vmap, bool) {
	if db == nil {
		return nil, false
	}
	ensureVerticalDomainTablesGo(ctx, db)
	cleanTid := strings.TrimSpace(tid)
	if cleanTid == "" {
		cleanTid = "tenant-root-platform"
	}
	locked := isTenantVaultLockedGo(db, cleanTid)
	pg := isPostgresDriverConfigured()

	rows, err := db.QueryContext(ctx, rebindHybridSQL(`
		SELECT id, encrypted_payload FROM encrypted_domain_records
		WHERE tenant_id = ? AND domain_key = ? AND entity_type = ?
		ORDER BY updated_at DESC, created_at DESC
		LIMIT 200
	`, pg), cleanTid, domainKey, entityType)
	if err != nil {
		return nil, locked
	}
	defer rows.Close()

	var out []vmap
	for rows.Next() {
		var rowID, encPayload string
		if rows.Scan(&rowID, &encPayload) != nil {
			continue
		}
		parts := strings.Split(rowID, "::")
		shortID := parts[len(parts)-1]
		if locked {
			out = append(out, vmap{
				"id":              shortID,
				"tenant_id":       cleanTid,
				"status":          "LOCKED_VIP_VAULT",
				"title":           "[LOCKED_VIP_VAULT]",
				"name":            "[LOCKED_VIP_VAULT]",
				"fullName":        "[LOCKED_VIP_VAULT]",
				"vault_encrypted": true,
			})
			continue
		}
		dec := vaultDecryptField(db, cleanTid, encPayload)
		if dec == "[LOCKED_VIP_VAULT]" || dec == "[ENCRYPTED_PROTECTED]" {
			out = append(out, vmap{"id": shortID, "status": dec, "vault_encrypted": true})
			continue
		}
		var parsed vmap
		if json.Unmarshal([]byte(dec), &parsed) == nil && parsed != nil {
			out = append(out, parsed)
		}
	}
	return out, locked
}

func mergeVerticalRecordsGo(ctx context.Context, db *sql.DB, domainKey, entityType, tid string, seeds []vmap) ([]vmap, bool) {
	persisted, locked := loadDecryptedDomainRecordsGo(ctx, db, domainKey, entityType, tid)
	seen := make(map[string]bool, len(persisted)+len(seeds))
	merged := make([]vmap, 0, len(persisted)+len(seeds))

	for _, item := range persisted {
		id := vstr(item, "id", "")
		if id != "" {
			if seen[id] {
				continue
			}
			seen[id] = true
		}
		merged = append(merged, item)
	}
	for _, item := range seeds {
		id := vstr(item, "id", "")
		if id != "" && seen[id] {
			continue
		}
		if locked {
			merged = append(merged, maskSensitiveRecordVIPGo(item))
		} else {
			merged = append(merged, item)
		}
	}
	return merged, locked
}

func findVerticalRecordForUpdateGo(ctx context.Context, db *sql.DB, domainKey, entityType, tid, id string, seeds []vmap) (vmap, bool) {
	persisted, _ := loadDecryptedDomainRecordsGo(ctx, db, domainKey, entityType, tid)
	for _, item := range persisted {
		if vstr(item, "id", "") == id || vstr(item, "folioNo", "") == id {
			return item, true
		}
	}
	for _, item := range seeds {
		if vstr(item, "id", "") == id || vstr(item, "folioNo", "") == id {
			return cloneVmap(item), true
		}
	}
	return nil, false
}

func writeVerticalJSON(w http.ResponseWriter, domainKey, tid string, locked bool, payload vmap) {
	payload["vaultProtection"] = vmap{
		"enabled":   true,
		"domain":    domainKey,
		"tenantId":  tid,
		"vipLocked": locked,
		"algorithm": "PQ_L5_HYBRID",
	}
	writeAPIJSON(w, http.StatusOK, payload)
}

func vstr(m vmap, key, fallback string) string {
	if m == nil {
		return fallback
	}
	val, ok := m[key]
	if !ok || val == nil {
		return fallback
	}
	switch v := val.(type) {
	case string:
		if strings.TrimSpace(v) == "" {
			return fallback
		}
		return v
	case float64:
		return strconv.FormatFloat(v, 'f', -1, 64)
	case int:
		return strconv.Itoa(v)
	case int64:
		return strconv.FormatInt(v, 10)
	case bool:
		return strconv.FormatBool(v)
	default:
		return fallback
	}
}

func vnum(m vmap, key string, fallback float64) float64 {
	if m == nil {
		return fallback
	}
	val, ok := m[key]
	if !ok || val == nil {
		return fallback
	}
	switch v := val.(type) {
	case float64:
		return v
	case int:
		return float64(v)
	case int64:
		return float64(v)
	case string:
		if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil {
			return f
		}
	}
	return fallback
}

func vbool(m vmap, key string) bool {
	if m == nil {
		return false
	}
	val, ok := m[key]
	if !ok || val == nil {
		return false
	}
	switch v := val.(type) {
	case bool:
		return v
	case string:
		return truthy(v)
	case float64:
		return v != 0
	case int:
		return v != 0
	}
	return false
}

func todayISODateGo() string {
	return time.Now().UTC().Format("2006-01-02")
}

func randDigitsGo(minVal, maxVal int) int {
	if maxVal <= minVal {
		return minVal
	}
	return minVal + rand.Intn(maxVal-minVal)
}

type verticalContextGo struct {
	Scope authenticatedScopeGo
	Body  vmap
	Sub   string
}

func ensureVerticalSeedsInitGo() {
	verticalSeedsMu.RLock()
	inited := verticalSeedInitialized
	verticalSeedsMu.RUnlock()
	if inited {
		return
	}
	verticalSeedsMu.Lock()
	initVerticalSeedsLocked()
	verticalSeedsMu.Unlock()
}

func beginVerticalRequestGo(w http.ResponseWriter, r *http.Request, prefix string) (verticalContextGo, bool) {
	if phase3Begin(w, r) {
		return verticalContextGo{}, false
	}
	ensureVerticalSeedsInitGo()
	body := decodeJSONBodyMapGo(r)
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	scope, ok := resolveAuthenticatedTenantScopeGo(ctx, w, r, vstr(body, "tenantId", vstr(body, "tenant_id", "")), vstr(body, "role", ""))
	if !ok {
		return verticalContextGo{}, false
	}
	sub := "/" + strings.Trim(strings.TrimPrefix(r.URL.Path, prefix), "/")
	return verticalContextGo{
		Scope: scope,
		Body:  body,
		Sub:   sub,
	}, true
}

func registerBusinessVerticalsHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/accounting/", handleVerticalAccountingGo)
	mux.HandleFunc("/api/auto/", handleVerticalAutoGo)
	mux.HandleFunc("/api/bakery/", handleVerticalBakeryGo)
	mux.HandleFunc("/api/salon/", handleVerticalSalonGo)
	mux.HandleFunc("/api/car-rental/", handleVerticalCarRentalGo)
	mux.HandleFunc("/api/catering/", handleVerticalCateringGo)
	mux.HandleFunc("/api/cleaning/", handleVerticalCleaningGo)
	mux.HandleFunc("/api/coaching/", handleVerticalCoachingGo)
	mux.HandleFunc("/api/construction/", handleVerticalConstructionGo)
	mux.HandleFunc("/api/dental/", handleVerticalDentalGo)
	mux.HandleFunc("/api/diagnostic-lab/", handleVerticalDiagnosticLabGo)
	mux.HandleFunc("/api/marketing/", handleVerticalMarketingGo)

	mux.HandleFunc("/api/ecommerce/", handleVerticalEcommerceGo)
	mux.HandleFunc("/api/fulfillment/", handleVerticalFulfillmentGo)

	mux.HandleFunc("/api/events/", handleVerticalEventsGo)
	mux.HandleFunc("/api/gym/", handleVerticalGymGo)
	mux.HandleFunc("/api/clinic/", handleVerticalClinicGo)
	mux.HandleFunc("/api/hospital/", handleVerticalHospitalGo)
	mux.HandleFunc("/api/hotel/", handleVerticalHotelGo)

	mux.HandleFunc("/api/law-firm/", handleVerticalLegalGo("/api/law-firm"))
	mux.HandleFunc("/api/legal/", handleVerticalLegalGo("/api/legal"))

	mux.HandleFunc("/api/logistics/", handleVerticalLogisticsGo("/api/logistics"))
	mux.HandleFunc("/api/cargo/", handleVerticalLogisticsGo("/api/cargo"))

	mux.HandleFunc("/api/manufacturing/", handleVerticalManufacturingGo)
	mux.HandleFunc("/api/ngo/", handleVerticalNgoGo)
	mux.HandleFunc("/api/pharmacy/", handleVerticalPharmacyGo)
	mux.HandleFunc("/api/media-studio/", handleVerticalMediaStudioGo)

	mux.HandleFunc("/api/properties", handleVerticalPropertiesGo)
	mux.HandleFunc("/api/properties/", handleVerticalPropertiesGo)
	mux.HandleFunc("/api/realty/", handleVerticalRealEstateGo("/api/realty"))
	mux.HandleFunc("/api/real-estate/", handleVerticalRealEstateGo("/api/real-estate"))

	mux.HandleFunc("/api/restaurant/", handleVerticalRestaurantGo)
	mux.HandleFunc("/api/retail/", handleVerticalRetailGo)
	mux.HandleFunc("/api/solar/", handleVerticalSolarGo)
	mux.HandleFunc("/api/supermarket/", handleVerticalSupermarketGo)
	mux.HandleFunc("/api/travel/", handleVerticalTravelGo)
	mux.HandleFunc("/api/veterinary/", handleVerticalVeterinaryGo)
	mux.HandleFunc("/api/vocational/", handleVerticalVocationalGo)
	mux.HandleFunc("/api/wholesale/", handleVerticalWholesaleGo)
}

func serveSimpleVerticalGetGo(w http.ResponseWriter, r *http.Request, prefix, domainKey, expectedSub, listKey string, seeds *[]vmap) {
	vc, ok := beginVerticalRequestGo(w, r, prefix)
	if !ok {
		return
	}
	defer vc.Scope.DB.Close()

	if r.Method != http.MethodGet {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only GET is allowed.")
		return
	}
	if vc.Sub != expectedSub {
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
		return
	}

	ctx := r.Context()
	verticalSeedsMu.Lock()
	initVerticalSeedsLocked()
	verticalSeedsMu.Unlock()

	items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, domainKey, listKey, vc.Scope.TenantID, cloneVmapSlice(*seeds))
	writeVerticalJSON(w, domainKey, vc.Scope.TenantID, locked, vmap{"ok": true, listKey: items})
}

func handleVerticalAccountingGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/accounting", "accounting_tax", "/vouchers", "vouchers", &seedAccountingVouchers)
}
func handleVerticalBakeryGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/bakery", "bakery_confectionery", "/batches", "batches", &seedBakeryBatches)
}
func handleVerticalCarRentalGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/car-rental", "car_rental", "/rentals", "rentals", &seedCarRentals)
}
func handleVerticalCateringGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/catering", "catering_services", "/orders", "orders", &seedCateringOrders)
}
func handleVerticalCleaningGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/cleaning", "cleaning_janitorial", "/schedules", "schedules", &seedCleaningSchedules)
}
func handleVerticalCoachingGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/coaching", "coaching_academy", "/batches", "batches", &seedCoachingBatches)
}
func handleVerticalConstructionGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/construction", "construction_contractor", "/projects", "projects", &seedConstructionProjects)
}
func handleVerticalDentalGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/dental", "dental_clinic", "/procedures", "procedures", &seedDentalProcedures)
}
func handleVerticalDiagnosticLabGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/diagnostic-lab", "diagnostic_lab", "/reports", "reports", &seedLabReports)
}
func handleVerticalMarketingGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/marketing", "digital_marketing_agency", "/campaigns", "campaigns", &seedMarketingCampaigns)
}
func handleVerticalFulfillmentGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/fulfillment", "ecommerce_fulfillment", "/pick-queue", "queue", &seedFulfillmentQueue)
}
func handleVerticalEventsGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/events", "event_management", "/bookings", "events", &seedEventBookings)
}
func handleVerticalManufacturingGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/manufacturing", "manufacturing_plant", "/production-lines", "lines", &seedManufacturingLines)
}
func handleVerticalMediaStudioGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/media-studio", "photography_studio", "/shoots", "shoots", &seedMediaShoots)
}
func handleVerticalSolarGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/solar", "solar_energy", "/installations", "installations", &seedSolarInstallations)
}
func handleVerticalSupermarketGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/supermarket", "supermarket_grocery", "/inventory", "items", &seedSupermarketInventory)
}
func handleVerticalVeterinaryGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/veterinary", "veterinary_clinic", "/pets", "pets", &seedVeterinaryPets)
}
func handleVerticalVocationalGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/vocational", "vocational_training", "/courses", "courses", &seedVocationalCourses)
}
func handleVerticalWholesaleGo(w http.ResponseWriter, r *http.Request) {
	serveSimpleVerticalGetGo(w, r, "/api/wholesale", "wholesale_distribution", "/orders", "orders", &seedWholesaleOrders)
}

func handleVerticalEcommerceGo(w http.ResponseWriter, r *http.Request) {
	vc, ok := beginVerticalRequestGo(w, r, "/api/ecommerce")
	if !ok {
		return
	}
	defer vc.Scope.DB.Close()
	if r.Method != http.MethodGet {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only GET is allowed.")
		return
	}
	ctx := r.Context()
	switch vc.Sub {
	case "/fulfillment":
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, "ecommerce_fulfillment", "parcels", vc.Scope.TenantID, cloneVmapSlice(seedEcommerceParcels))
		writeVerticalJSON(w, "ecommerce_fulfillment", vc.Scope.TenantID, locked, vmap{"ok": true, "parcels": items})
	case "/pick-queue":
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, "ecommerce_fulfillment", "queue", vc.Scope.TenantID, cloneVmapSlice(seedFulfillmentQueue))
		writeVerticalJSON(w, "ecommerce_fulfillment", vc.Scope.TenantID, locked, vmap{"ok": true, "queue": items})
	default:
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
	}
}

func handleVerticalAutoGo(w http.ResponseWriter, r *http.Request) {
	vc, ok := beginVerticalRequestGo(w, r, "/api/auto")
	if !ok {
		return
	}
	defer vc.Scope.DB.Close()
	ctx := r.Context()
	const dom = "auto_workshop"

	if vc.Sub == "/jobs" && r.Method == http.MethodGet {
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "jobs", vc.Scope.TenantID, cloneVmapSlice(seedAutoJobs))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "jobs": items})
		return
	}
	if vc.Sub == "/jobs" && r.Method == http.MethodPost {
		verticalSeedsMu.Lock()
		initVerticalSeedsLocked()
		seq := len(seedAutoJobs) + 45
		newJob := vmap{
			"id":       fmt.Sprintf("job-%d", time.Now().UnixMilli()),
			"jobNo":    fmt.Sprintf("JOB-2026-%03d", seq),
			"vehicle":  vstr(vc.Body, "vehicle", "Vehicle Details"),
			"customer": vstr(vc.Body, "customer", "Vehicle Owner"),
			"mechanic": vstr(vc.Body, "mechanic", "Lead Mechanic"),
			"service":  vstr(vc.Body, "service", "Diagnostic & Repair"),
			"estimate": vnum(vc.Body, "estimate", 150.0),
			"status":   "QUEUED",
			"date":     todayISODateGo(),
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			seedAutoJobs = append([]vmap{cloneVmap(newJob)}, seedAutoJobs...)
		}
		verticalSeedsMu.Unlock()
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "jobs", vc.Scope.TenantID, newJob)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "job": newJob})
		return
	}
	if strings.HasPrefix(vc.Sub, "/jobs/") && strings.HasSuffix(vc.Sub, "/status") && r.Method == http.MethodPost {
		id := strings.TrimSuffix(strings.TrimPrefix(vc.Sub, "/jobs/"), "/status")
		status := vstr(vc.Body, "status", "")
		job, found := findVerticalRecordForUpdateGo(ctx, vc.Scope.DB, dom, "jobs", vc.Scope.TenantID, id, cloneVmapSlice(seedAutoJobs))
		if !found {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Job not found.")
			return
		}
		job["status"] = status
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			for _, item := range seedAutoJobs {
				if vstr(item, "id", "") == id {
					item["status"] = status
				}
			}
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "jobs", vc.Scope.TenantID, job)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "job": job})
		return
	}
	if vc.Sub == "/fleet" && r.Method == http.MethodGet {
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "fleet", vc.Scope.TenantID, cloneVmapSlice(seedAutoFleet))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "fleet": items})
		return
	}
	writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
}

func handleVerticalSalonGo(w http.ResponseWriter, r *http.Request) {
	vc, ok := beginVerticalRequestGo(w, r, "/api/salon")
	if !ok {
		return
	}
	defer vc.Scope.DB.Close()
	ctx := r.Context()
	const dom = "beauty_salon"

	if vc.Sub == "/appointments" && r.Method == http.MethodGet {
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "appointments", vc.Scope.TenantID, cloneVmapSlice(seedSalonAppointments))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "appointments": items})
		return
	}
	if vc.Sub == "/appointments" && r.Method == http.MethodPost {
		verticalSeedsMu.Lock()
		initVerticalSeedsLocked()
		seq := len(seedSalonAppointments) + 305
		newAppt := vmap{
			"id":       fmt.Sprintf("sln-%d", time.Now().UnixMilli()),
			"apptNo":   fmt.Sprintf("SLN-2026-%d", seq),
			"client":   vstr(vc.Body, "client", "Client Guest"),
			"service":  vstr(vc.Body, "service", "Hair & Skin Service"),
			"stylist":  vstr(vc.Body, "stylist", "Lead Stylist"),
			"chair":    vstr(vc.Body, "chair", "Station 1"),
			"timeSlot": vstr(vc.Body, "timeSlot", "Today 03:00 PM"),
			"price":    vnum(vc.Body, "price", 50.0),
			"status":   "CONFIRMED",
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			seedSalonAppointments = append([]vmap{cloneVmap(newAppt)}, seedSalonAppointments...)
		}
		verticalSeedsMu.Unlock()
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "appointments", vc.Scope.TenantID, newAppt)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "appointment": newAppt})
		return
	}
	if strings.HasPrefix(vc.Sub, "/appointments/") && strings.HasSuffix(vc.Sub, "/status") && r.Method == http.MethodPost {
		id := strings.TrimSuffix(strings.TrimPrefix(vc.Sub, "/appointments/"), "/status")
		status := vstr(vc.Body, "status", "")
		appt, found := findVerticalRecordForUpdateGo(ctx, vc.Scope.DB, dom, "appointments", vc.Scope.TenantID, id, cloneVmapSlice(seedSalonAppointments))
		if !found {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Appointment not found.")
			return
		}
		appt["status"] = status
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			for _, item := range seedSalonAppointments {
				if vstr(item, "id", "") == id {
					item["status"] = status
				}
			}
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "appointments", vc.Scope.TenantID, appt)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "appointment": appt})
		return
	}
	writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
}

func handleVerticalGymGo(w http.ResponseWriter, r *http.Request) {
	vc, ok := beginVerticalRequestGo(w, r, "/api/gym")
	if !ok {
		return
	}
	defer vc.Scope.DB.Close()
	ctx := r.Context()
	const dom = "gym_fitness"

	switch {
	case vc.Sub == "/members" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "members", vc.Scope.TenantID, cloneVmapSlice(seedGymMembers))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "members": items})
	case vc.Sub == "/members" && r.Method == http.MethodPost:
		verticalSeedsMu.Lock()
		initVerticalSeedsLocked()
		seq := len(seedGymMembers) + 101
		newMem := vmap{
			"id":          fmt.Sprintf("gym-%d", time.Now().UnixMilli()),
			"memberNo":    fmt.Sprintf("GYM-2026-%d", seq),
			"name":        vstr(vc.Body, "name", "Gym Member"),
			"plan":        vstr(vc.Body, "plan", "Monthly Standard"),
			"fee":         vnum(vc.Body, "fee", 35.0),
			"dueDate":     vstr(vc.Body, "dueDate", "2026-04-30"),
			"trainer":     vstr(vc.Body, "trainer", "Coach Staff"),
			"lastCheckIn": "Registered Today",
			"status":      "ACTIVE",
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			seedGymMembers = append([]vmap{cloneVmap(newMem)}, seedGymMembers...)
		}
		verticalSeedsMu.Unlock()
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "members", vc.Scope.TenantID, newMem)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "member": newMem})
	case vc.Sub == "/checkins" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "checkins", vc.Scope.TenantID, cloneVmapSlice(seedGymCheckins))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "checkins": items})
	case vc.Sub == "/checkin" && r.Method == http.MethodPost:
		memberID := vstr(vc.Body, "memberId", "")
		allMembers, _ := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "members", vc.Scope.TenantID, cloneVmapSlice(seedGymMembers))
		var mem vmap
		for _, m := range allMembers {
			if vstr(m, "id", "") == memberID || vstr(m, "memberNo", "") == memberID {
				mem = m
				break
			}
		}
		if mem == nil {
			writePhase3Error(w, http.StatusNotFound, "MEMBER_NOT_FOUND", "Member not found")
			return
		}
		tStr := "Today " + time.Now().UTC().Format("03:04 PM")
		mem["lastCheckIn"] = tStr
		logEntry := vmap{
			"id":         fmt.Sprintf("chk-%d", time.Now().UnixMilli()),
			"memberName": vstr(mem, "name", "Member"),
			"plan":       vstr(mem, "plan", "Standard"),
			"time":       tStr,
			"gate":       "RFID Turnstile Gate",
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			seedGymCheckins = append([]vmap{cloneVmap(logEntry)}, seedGymCheckins...)
			for _, m := range seedGymMembers {
				if vstr(m, "id", "") == vstr(mem, "id", "") {
					m["lastCheckIn"] = tStr
				}
			}
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "members", vc.Scope.TenantID, mem)
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "checkins", vc.Scope.TenantID, logEntry)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{
			"ok":      true,
			"message": fmt.Sprintf("Access Granted for %s", vstr(mem, "name", "Member")),
			"log":     logEntry,
		})
	default:
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
	}
}

func handleVerticalClinicGo(w http.ResponseWriter, r *http.Request) {
	vc, ok := beginVerticalRequestGo(w, r, "/api/clinic")
	if !ok {
		return
	}
	defer vc.Scope.DB.Close()
	ctx := r.Context()
	const dom = "hospital_clinic"

	switch {
	case vc.Sub == "/patients" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "patients", vc.Scope.TenantID, cloneVmapSlice(seedClinicPatients))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "patients": items})
	case vc.Sub == "/patients" && r.Method == http.MethodPost:
		verticalSeedsMu.Lock()
		initVerticalSeedsLocked()
		seq := len(seedClinicPatients) + 1
		newPat := vmap{
			"id":         fmt.Sprintf("pat-%d", time.Now().UnixMilli()),
			"mrNo":       fmt.Sprintf("MRN-2026-%04d", seq),
			"fullName":   vstr(vc.Body, "fullName", "New Patient"),
			"age":        vnum(vc.Body, "age", 30),
			"gender":     vstr(vc.Body, "gender", "Male"),
			"phone":      vstr(vc.Body, "phone", ""),
			"bloodGroup": vstr(vc.Body, "bloodGroup", "O+"),
			"chronic":    vstr(vc.Body, "chronic", "None"),
			"lastVisit":  todayISODateGo(),
			"status":     "ACTIVE",
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			seedClinicPatients = append([]vmap{cloneVmap(newPat)}, seedClinicPatients...)
		}
		verticalSeedsMu.Unlock()
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "patients", vc.Scope.TenantID, newPat)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": "Patient registered in EHR", "patient": newPat})
	case vc.Sub == "/appointments" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "appointments", vc.Scope.TenantID, cloneVmapSlice(seedClinicAppointments))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "appointments": items})
	case vc.Sub == "/appointments" && r.Method == http.MethodPost:
		verticalSeedsMu.Lock()
		initVerticalSeedsLocked()
		seq := len(seedClinicAppointments) + 1
		newApt := vmap{
			"id":          fmt.Sprintf("apt-%d", time.Now().UnixMilli()),
			"tokenNo":     fmt.Sprintf("TKN-%02d", seq),
			"patientName": vstr(vc.Body, "patientName", "Walk-in Patient"),
			"doctor":      vstr(vc.Body, "doctor", "Duty Consultant"),
			"time":        vstr(vc.Body, "time", "10:00 AM"),
			"date":        vstr(vc.Body, "date", todayISODateGo()),
			"fee":         vnum(vc.Body, "fee", 40),
			"status":      "WAITING",
			"vitals":      vstr(vc.Body, "vitals", "Vitals Pending"),
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			seedClinicAppointments = append([]vmap{cloneVmap(newApt)}, seedClinicAppointments...)
		}
		verticalSeedsMu.Unlock()
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "appointments", vc.Scope.TenantID, newApt)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": "Appointment queued", "appointment": newApt})
	case strings.HasPrefix(vc.Sub, "/appointments/") && strings.HasSuffix(vc.Sub, "/status") && r.Method == http.MethodPost:
		id := strings.TrimSuffix(strings.TrimPrefix(vc.Sub, "/appointments/"), "/status")
		status := vstr(vc.Body, "status", "")
		apt, found := findVerticalRecordForUpdateGo(ctx, vc.Scope.DB, dom, "appointments", vc.Scope.TenantID, id, cloneVmapSlice(seedClinicAppointments))
		if !found {
			writePhase3Error(w, http.StatusNotFound, "APPOINTMENT_NOT_FOUND", "Appointment not found")
			return
		}
		apt["status"] = status
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			for _, item := range seedClinicAppointments {
				if vstr(item, "id", "") == id {
					item["status"] = status
				}
			}
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "appointments", vc.Scope.TenantID, apt)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": fmt.Sprintf("Appointment status set to %s", status), "appointment": apt})
	case vc.Sub == "/prescriptions" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "prescriptions", vc.Scope.TenantID, cloneVmapSlice(seedClinicPrescriptions))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "prescriptions": items})
	case vc.Sub == "/prescriptions" && r.Method == http.MethodPost:
		meds := vc.Body["medicines"]
		if meds == nil {
			meds = []vmap{{"name": "Paracetamol 500mg", "dosage": "1 tab SOS", "days": 3}}
		}
		newRx := vmap{
			"id":          fmt.Sprintf("rx-%d", time.Now().UnixMilli()),
			"rxNo":        fmt.Sprintf("RX-2026-%d", randDigitsGo(100, 999)),
			"patientName": vstr(vc.Body, "patientName", "Patient"),
			"doctor":      vstr(vc.Body, "doctor", "Doctor"),
			"medicines":   meds,
			"diagnosis":   vstr(vc.Body, "diagnosis", "Clinical review"),
			"date":        todayISODateGo(),
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			initVerticalSeedsLocked()
			seedClinicPrescriptions = append([]vmap{cloneVmap(newRx)}, seedClinicPrescriptions...)
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "prescriptions", vc.Scope.TenantID, newRx)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": "Digital Rx issued", "prescription": newRx})
	default:
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
	}
}

func handleVerticalHospitalGo(w http.ResponseWriter, r *http.Request) {
	vc, ok := beginVerticalRequestGo(w, r, "/api/hospital")
	if !ok {
		return
	}
	defer vc.Scope.DB.Close()
	if r.Method != http.MethodGet {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only GET is allowed.")
		return
	}
	ctx := r.Context()
	const dom = "hospital_clinic"

	switch vc.Sub {
	case "/patients":
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "patients", vc.Scope.TenantID, cloneVmapSlice(seedClinicPatients))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "patients": items})
	case "/doctors":
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "doctors", vc.Scope.TenantID, cloneVmapSlice(seedHospitalDoctors))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "doctors": items})
	case "/appointments":
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "appointments", vc.Scope.TenantID, cloneVmapSlice(seedClinicAppointments))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "appointments": items})
	case "/lab-tests":
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "tests", vc.Scope.TenantID, cloneVmapSlice(seedHospitalLabTests))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "tests": items})
	default:
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
	}
}

func handleVerticalHotelGo(w http.ResponseWriter, r *http.Request) {
	vc, ok := beginVerticalRequestGo(w, r, "/api/hotel")
	if !ok {
		return
	}
	defer vc.Scope.DB.Close()
	ctx := r.Context()
	const dom = "hotel_hospitality"

	switch {
	case vc.Sub == "/rooms" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "rooms", vc.Scope.TenantID, cloneVmapSlice(seedHotelRooms))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "rooms": items})
	case strings.HasPrefix(vc.Sub, "/rooms/") && strings.HasSuffix(vc.Sub, "/status") && r.Method == http.MethodPost:
		id := strings.TrimSuffix(strings.TrimPrefix(vc.Sub, "/rooms/"), "/status")
		status := vstr(vc.Body, "status", "")
		room, found := findVerticalRecordForUpdateGo(ctx, vc.Scope.DB, dom, "rooms", vc.Scope.TenantID, id, cloneVmapSlice(seedHotelRooms))
		if !found {
			writePhase3Error(w, http.StatusNotFound, "ROOM_NOT_FOUND", "Room not found")
			return
		}
		room["status"] = status
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			for _, item := range seedHotelRooms {
				if vstr(item, "id", "") == id {
					item["status"] = status
				}
			}
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "rooms", vc.Scope.TenantID, room)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": fmt.Sprintf("Room %s marked as %s", vstr(room, "roomNo", id), status), "room": room})
	case vc.Sub == "/reservations" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "reservations", vc.Scope.TenantID, cloneVmapSlice(seedHotelReservations))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "reservations": items})
	case vc.Sub == "/bookings" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "reservations", vc.Scope.TenantID, cloneVmapSlice(seedHotelReservations))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "bookings": items})
	case vc.Sub == "/checkin" && r.Method == http.MethodPost:
		nights := vnum(vc.Body, "nights", 2)
		rate := vnum(vc.Body, "ratePerNight", 120)
		roomNo := vstr(vc.Body, "roomNo", "102")
		guest := vstr(vc.Body, "guestName", "Hotel Guest")
		checkOut := vstr(vc.Body, "checkOut", "2026-03-30")
		today := todayISODateGo()
		newFolio := vmap{
			"id":            fmt.Sprintf("res-%d", time.Now().UnixMilli()),
			"folioNo":       fmt.Sprintf("FOL-2026-%d", randDigitsGo(100, 999)),
			"guestName":     guest,
			"roomNo":        roomNo,
			"checkIn":       today,
			"checkOut":      checkOut,
			"nights":        nights,
			"ratePerNight":  rate,
			"roomCharges":   nights * rate,
			"extraCharges":  0,
			"total":         nights * rate,
			"status":        "CHECKED_IN",
			"paymentMethod": vstr(vc.Body, "paymentMethod", "Credit Card"),
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			initVerticalSeedsLocked()
			seedHotelReservations = append([]vmap{cloneVmap(newFolio)}, seedHotelReservations...)
			for _, rm := range seedHotelRooms {
				if vstr(rm, "roomNo", "") == roomNo {
					rm["status"] = "OCCUPIED"
					rm["currentGuest"] = guest
					rm["checkIn"] = today
					rm["checkOut"] = checkOut
				}
			}
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "reservations", vc.Scope.TenantID, newFolio)
		allRooms, _ := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "rooms", vc.Scope.TenantID, cloneVmapSlice(seedHotelRooms))
		for _, rm := range allRooms {
			if vstr(rm, "roomNo", "") == roomNo {
				rm["status"] = "OCCUPIED"
				rm["currentGuest"] = guest
				rm["checkIn"] = today
				rm["checkOut"] = checkOut
				saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "rooms", vc.Scope.TenantID, rm)
			}
		}
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": "Guest checked in and room card activated", "folio": newFolio})
	case vc.Sub == "/checkout" && r.Method == http.MethodPost:
		folioNo := vstr(vc.Body, "folioNo", "")
		allRes, _ := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "reservations", vc.Scope.TenantID, cloneVmapSlice(seedHotelReservations))
		var target vmap
		for _, f := range allRes {
			if vstr(f, "folioNo", "") == folioNo {
				target = f
				break
			}
		}
		if target == nil {
			writePhase3Error(w, http.StatusNotFound, "FOLIO_NOT_FOUND", "Reservation folio not found")
			return
		}
		target["status"] = "CHECKED_OUT"
		roomNo := vstr(target, "roomNo", "")
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			for _, f := range seedHotelReservations {
				if vstr(f, "folioNo", "") == folioNo {
					f["status"] = "CHECKED_OUT"
				}
			}
			for _, rm := range seedHotelRooms {
				if vstr(rm, "roomNo", "") == roomNo {
					rm["status"] = "DIRTY_HOUSEKEEPING"
					rm["currentGuest"] = "Vacant"
				}
			}
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "reservations", vc.Scope.TenantID, target)
		allRooms, _ := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "rooms", vc.Scope.TenantID, cloneVmapSlice(seedHotelRooms))
		for _, rm := range allRooms {
			if vstr(rm, "roomNo", "") == roomNo {
				rm["status"] = "DIRTY_HOUSEKEEPING"
				rm["currentGuest"] = "Vacant"
				saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "rooms", vc.Scope.TenantID, rm)
			}
		}
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": "Guest checked out & room flagged for housekeeping", "folio": target})
	case vc.Sub == "/housekeeping" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "housekeeping", vc.Scope.TenantID, cloneVmapSlice(seedHotelHousekeeping))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "housekeeping": items})
	default:
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
	}
}

func handleVerticalLegalGo(prefix string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		vc, ok := beginVerticalRequestGo(w, r, prefix)
		if !ok {
			return
		}
		defer vc.Scope.DB.Close()
		ctx := r.Context()
		const dom = "law_firm"

		if vc.Sub == "/cases" && r.Method == http.MethodGet {
			items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "cases", vc.Scope.TenantID, cloneVmapSlice(seedLegalCases))
			writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "cases": items})
			return
		}
		if vc.Sub == "/cases" && r.Method == http.MethodPost {
			newCase := vmap{
				"id":          fmt.Sprintf("law-%d", time.Now().UnixMilli()),
				"caseNo":      vstr(vc.Body, "caseNo", fmt.Sprintf("CA-2026-%d", randDigitsGo(1000, 9999))),
				"title":       vstr(vc.Body, "title", "Legal Matter"),
				"court":       vstr(vc.Body, "court", "High Court of Justice"),
				"judge":       vstr(vc.Body, "judge", "Bench President"),
				"advocate":    vstr(vc.Body, "advocate", "Lead Advocate"),
				"stage":       vstr(vc.Body, "stage", "Initial Hearing"),
				"hearingDate": vstr(vc.Body, "hearingDate", "2026-04-15"),
				"retainer":    vnum(vc.Body, "retainer", 2000.0),
				"status":      "ACTIVE",
			}
			if vc.Scope.TenantID == "tenant-root-platform" {
				verticalSeedsMu.Lock()
				initVerticalSeedsLocked()
				seedLegalCases = append([]vmap{cloneVmap(newCase)}, seedLegalCases...)
				verticalSeedsMu.Unlock()
			}
			saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "cases", vc.Scope.TenantID, newCase)
			writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "legalCase": newCase})
			return
		}
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
	}
}

func handleVerticalLogisticsGo(prefix string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		vc, ok := beginVerticalRequestGo(w, r, prefix)
		if !ok {
			return
		}
		defer vc.Scope.DB.Close()
		ctx := r.Context()
		const dom = "logistics_courier"

		switch {
		case vc.Sub == "/shipments" && r.Method == http.MethodGet:
			items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "shipments", vc.Scope.TenantID, cloneVmapSlice(seedCargoShipments))
			writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "shipments": items})
		case vc.Sub == "/shipments" && r.Method == http.MethodPost:
			newShipment := vmap{
				"id":          fmt.Sprintf("crg-%d", time.Now().UnixMilli()),
				"trackingNo":  fmt.Sprintf("EXP-PK-%d", randDigitsGo(100000, 999999)),
				"sender":      vstr(vc.Body, "sender", "Origin Shipper"),
				"consignee":   vstr(vc.Body, "consignee", "Destination Recipient"),
				"origin":      vstr(vc.Body, "origin", "Karachi Hub"),
				"destination": vstr(vc.Body, "destination", "Lahore Hub"),
				"weightKg":    vnum(vc.Body, "weightKg", 1.5),
				"codAmount":   vnum(vc.Body, "codAmount", 0.0),
				"rider":       vstr(vc.Body, "rider", "Unassigned / Sorting Hub"),
				"status":      "BOOKED",
				"bookedDate":  todayISODateGo(),
			}
			if vc.Scope.TenantID == "tenant-root-platform" {
				verticalSeedsMu.Lock()
				initVerticalSeedsLocked()
				seedCargoShipments = append([]vmap{cloneVmap(newShipment)}, seedCargoShipments...)
				verticalSeedsMu.Unlock()
			}
			saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "shipments", vc.Scope.TenantID, newShipment)
			writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "shipment": newShipment})
		case strings.HasPrefix(vc.Sub, "/shipments/") && strings.HasSuffix(vc.Sub, "/status") && r.Method == http.MethodPost:
			id := strings.TrimSuffix(strings.TrimPrefix(vc.Sub, "/shipments/"), "/status")
			status := vstr(vc.Body, "status", "")
			shp, found := findVerticalRecordForUpdateGo(ctx, vc.Scope.DB, dom, "shipments", vc.Scope.TenantID, id, cloneVmapSlice(seedCargoShipments))
			if !found {
				writePhase3Error(w, http.StatusNotFound, "SHIPMENT_NOT_FOUND", "Shipment not found.")
				return
			}
			shp["status"] = status
			if vc.Scope.TenantID == "tenant-root-platform" {
				verticalSeedsMu.Lock()
				for _, item := range seedCargoShipments {
					if vstr(item, "id", "") == id {
						item["status"] = status
					}
				}
				verticalSeedsMu.Unlock()
			}
			saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "shipments", vc.Scope.TenantID, shp)
			writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "shipment": shp})
		case strings.HasPrefix(vc.Sub, "/waybill/") && r.Method == http.MethodGet:
			code := strings.ToUpper(strings.TrimSpace(strings.TrimPrefix(vc.Sub, "/waybill/")))
			allShipments, _ := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "shipments", vc.Scope.TenantID, cloneVmapSlice(seedCargoShipments))
			var match vmap
			for _, s := range allShipments {
				if strings.ToUpper(vstr(s, "trackingNo", "")) == code || strings.ToUpper(vstr(s, "id", "")) == code {
					match = s
					break
				}
			}
			if match == nil {
				writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", fmt.Sprintf("Waybill %s not found.", code))
				return
			}
			writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{
				"ok": true,
				"waybill": vmap{
					"trackingNo":     vstr(match, "trackingNo", ""),
					"senderName":     vstr(match, "sender", ""),
					"origin":         vstr(match, "origin", ""),
					"consigneeName":  vstr(match, "consignee", ""),
					"destination":    vstr(match, "destination", ""),
					"weightKg":       vnum(match, "weightKg", 1),
					"codAmount":      vnum(match, "codAmount", 0),
					"riderOrCarrier": vstr(match, "rider", ""),
					"bookedDate":     vstr(match, "bookedDate", ""),
					"status":         vstr(match, "status", ""),
				},
			})
		default:
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
		}
	}
}

func handleVerticalNgoGo(w http.ResponseWriter, r *http.Request) {
	vc, ok := beginVerticalRequestGo(w, r, "/api/ngo")
	if !ok {
		return
	}
	defer vc.Scope.DB.Close()
	ctx := r.Context()
	const dom = "ngo_charity"

	switch {
	case vc.Sub == "/campaigns" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "campaigns", vc.Scope.TenantID, cloneVmapSlice(seedNgoCampaigns))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "campaigns": items})
	case vc.Sub == "/campaigns" && r.Method == http.MethodPost:
		verticalSeedsMu.Lock()
		initVerticalSeedsLocked()
		seq := len(seedNgoCampaigns) + 1
		newCmp := vmap{
			"id":                 fmt.Sprintf("cmp-%d", time.Now().UnixMilli()),
			"code":               fmt.Sprintf("RELIEF-2026-%02d", seq),
			"title":              vstr(vc.Body, "title", "New Relief Campaign"),
			"targetAmount":       vnum(vc.Body, "targetAmount", 10000),
			"raisedAmount":       0,
			"beneficiariesCount": vnum(vc.Body, "beneficiariesCount", 100),
			"category":           vstr(vc.Body, "category", "General Aid"),
			"status":             "ACTIVE",
			"location":           vstr(vc.Body, "location", "Rural Region"),
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			seedNgoCampaigns = append([]vmap{cloneVmap(newCmp)}, seedNgoCampaigns...)
		}
		verticalSeedsMu.Unlock()
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "campaigns", vc.Scope.TenantID, newCmp)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": "Relief campaign launched", "campaign": newCmp})
	case vc.Sub == "/donations" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "donations", vc.Scope.TenantID, cloneVmapSlice(seedNgoDonations))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "donations": items})
	case vc.Sub == "/donations" && r.Method == http.MethodPost:
		cmpTitle := vstr(vc.Body, "campaign", "General Relief")
		amount := vnum(vc.Body, "amount", 100)
		newDon := vmap{
			"id":            fmt.Sprintf("don-%d", time.Now().UnixMilli()),
			"receiptNo":     fmt.Sprintf("DON-2026-%d", randDigitsGo(100, 999)),
			"donorName":     vstr(vc.Body, "donorName", "Anonymous Donor"),
			"amount":        amount,
			"campaign":      cmpTitle,
			"type":          vstr(vc.Body, "type", "Sadaqah"),
			"paymentMethod": vstr(vc.Body, "paymentMethod", "Online"),
			"date":          todayISODateGo(),
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			initVerticalSeedsLocked()
			seedNgoDonations = append([]vmap{cloneVmap(newDon)}, seedNgoDonations...)
			for _, cmp := range seedNgoCampaigns {
				if vstr(cmp, "title", "") == cmpTitle {
					cmp["raisedAmount"] = vnum(cmp, "raisedAmount", 0) + amount
				}
			}
			verticalSeedsMu.Unlock()
		}
		allCampaigns, _ := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "campaigns", vc.Scope.TenantID, cloneVmapSlice(seedNgoCampaigns))
		for _, cmp := range allCampaigns {
			if vstr(cmp, "title", "") == cmpTitle {
				cmp["raisedAmount"] = vnum(cmp, "raisedAmount", 0) + amount
				saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "campaigns", vc.Scope.TenantID, cmp)
			}
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "donations", vc.Scope.TenantID, newDon)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": "Donation credited & receipt issued", "donation": newDon})
	case vc.Sub == "/beneficiaries" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "beneficiaries", vc.Scope.TenantID, cloneVmapSlice(seedNgoBeneficiaries))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "beneficiaries": items})
	default:
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
	}
}

func handleVerticalPharmacyGo(w http.ResponseWriter, r *http.Request) {
	vc, ok := beginVerticalRequestGo(w, r, "/api/pharmacy")
	if !ok {
		return
	}
	defer vc.Scope.DB.Close()
	ctx := r.Context()
	const dom = "pharmacy_store"
	ensureVerticalDomainTablesGo(ctx, vc.Scope.DB)

	switch {
	case vc.Sub == "/medicines" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "medicines", vc.Scope.TenantID, cloneVmapSlice(seedPharmacyMedicines))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "medicines": items})
	case vc.Sub == "/medicines" && r.Method == http.MethodPost:
		stock := vnum(vc.Body, "stock", 50)
		status := "IN_STOCK"
		if stock <= 15 {
			status = "LOW_STOCK"
		}
		newMed := vmap{
			"id":         fmt.Sprintf("med-%d", time.Now().UnixMilli()),
			"name":       vstr(vc.Body, "name", "New Medicine"),
			"generic":    vstr(vc.Body, "generic", "Generic Formula"),
			"category":   vstr(vc.Body, "category", "General"),
			"batchNo":    vstr(vc.Body, "batchNo", fmt.Sprintf("BAT-%d", randDigitsGo(1000, 9999))),
			"barcode":    vstr(vc.Body, "barcode", fmt.Sprintf("8964%d", randDigitsGo(10000000, 99999999))),
			"expiryDate": vstr(vc.Body, "expiryDate", "2027-06-30"),
			"stock":      stock,
			"minStock":   vnum(vc.Body, "minStock", 15),
			"unitPrice":  vnum(vc.Body, "unitPrice", 5.0),
			"status":     status,
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			initVerticalSeedsLocked()
			seedPharmacyMedicines = append([]vmap{cloneVmap(newMed)}, seedPharmacyMedicines...)
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "medicines", vc.Scope.TenantID, newMed)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "medicine": newMed})
	case vc.Sub == "/sales" && r.Method == http.MethodGet:
		list, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "sales", vc.Scope.TenantID, cloneVmapSlice(seedPharmacySales))
		seen := make(map[string]bool, len(list))
		for _, item := range list {
			if id := vstr(item, "id", ""); id != "" {
				seen[id] = true
			}
		}
		pg := isPostgresDriverConfigured()
		isRoot := vc.Scope.TenantID == "tenant-root-platform"
		var rows *sql.Rows
		var err error
		if isRoot {
			rows, err = vc.Scope.DB.QueryContext(ctx, `SELECT id, COALESCE(tenant_id, 'tenant-root-platform'), bill_no, patient_name, doctor_name, total_amount, items_count, created_at FROM local_pharmacy_sales ORDER BY created_at DESC LIMIT 100`)
		} else {
			rows, err = vc.Scope.DB.QueryContext(ctx, rebindHybridSQL(`SELECT id, COALESCE(tenant_id, ?), bill_no, patient_name, doctor_name, total_amount, items_count, created_at FROM local_pharmacy_sales WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 100`, pg), vc.Scope.TenantID, vc.Scope.TenantID)
		}
		if err == nil {
			defer rows.Close()
			var dbSales []vmap
			for rows.Next() {
				var id, rowTid, billNo, encPat, encDoc, created string
				var totalAmt float64
				var itemsCnt int
				if rows.Scan(&id, &rowTid, &billNo, &encPat, &encDoc, &totalAmt, &itemsCnt, &created) != nil {
					continue
				}
				if seen[id] {
					continue
				}
				seen[id] = true
				dbSales = append(dbSales, vmap{
					"id":          id,
					"tenant_id":   rowTid,
					"billNo":      billNo,
					"patient":     vaultDecryptField(vc.Scope.DB, rowTid, encPat),
					"doctor":      vaultDecryptField(vc.Scope.DB, rowTid, encDoc),
					"totalAmount": totalAmt,
					"itemsCount":  itemsCnt,
					"date":        created,
					"status":      "DISPENSED",
				})
			}
			list = append(dbSales, list...)
		}
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "sales": list})
	case vc.Sub == "/dispense" && r.Method == http.MethodPost:
		patient := vstr(vc.Body, "patient", "Counter Walk-in")
		doctor := vstr(vc.Body, "doctor", "General Practitioner")
		totalAmt := vnum(vc.Body, "totalAmount", 15.0)
		itemsCnt := int(vnum(vc.Body, "itemsCount", 1))
		saleID := fmt.Sprintf("psale-%d", time.Now().UnixMilli())
		billNo := fmt.Sprintf("RXB-2026-%d", randDigitsGo(1000, 9999))
		today := todayISODateGo()
		newSale := vmap{
			"id":          saleID,
			"tenant_id":   vc.Scope.TenantID,
			"billNo":      billNo,
			"patient":     patient,
			"doctor":      doctor,
			"totalAmount": totalAmt,
			"itemsCount":  itemsCnt,
			"date":        today,
			"status":      "DISPENSED",
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			initVerticalSeedsLocked()
			seedPharmacySales = append([]vmap{cloneVmap(newSale)}, seedPharmacySales...)
			verticalSeedsMu.Unlock()
		}
		encPatient := vaultEncryptField(vc.Scope.DB, vc.Scope.TenantID, patient)
		encDoctor := vaultEncryptField(vc.Scope.DB, vc.Scope.TenantID, doctor)
		pg := isPostgresDriverConfigured()
		_, _ = vc.Scope.DB.ExecContext(ctx, rebindHybridSQL(`
			INSERT INTO local_pharmacy_sales (
				id, tenant_id, bill_no, patient_name, doctor_name, total_amount, items_count, is_synced, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
		`, pg), saleID, vc.Scope.TenantID, billNo, encPatient, encDoctor, totalAmt, itemsCnt, today)
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "sales", vc.Scope.TenantID, newSale)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{
			"ok":      true,
			"message": "Prescription dispensed & encrypted (PQ-Hybrid Cascading AES-256-GCM + ChaCha20) in database",
			"sale":    newSale,
		})
	default:
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
	}
}

func handleVerticalPropertiesGo(w http.ResponseWriter, r *http.Request) {
	vc, ok := beginVerticalRequestGo(w, r, "/api/properties")
	if !ok {
		return
	}
	defer vc.Scope.DB.Close()
	ctx := r.Context()
	const dom = "real_estate"

	switch {
	case (vc.Sub == "/" || vc.Sub == "/properties") && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "properties", vc.Scope.TenantID, cloneVmapSlice(seedPropertiesList))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "properties": items})
	case (vc.Sub == "/" || vc.Sub == "/properties") && r.Method == http.MethodPost:
		amenities := vc.Body["amenities"]
		if amenities == nil {
			amenities = []string{"Parking", "Security"}
		}
		newProp := vmap{
			"id":          fmt.Sprintf("prop-%d", time.Now().UnixMilli()),
			"code":        fmt.Sprintf("PRP-%d", randDigitsGo(100, 999)),
			"title":       vstr(vc.Body, "title", "New Property Unit"),
			"type":        vstr(vc.Body, "type", "Residential Apartment"),
			"address":     vstr(vc.Body, "address", "Central City Location"),
			"areaSqFt":    vnum(vc.Body, "areaSqFt", 1200),
			"bedrooms":    vnum(vc.Body, "bedrooms", 2),
			"bathrooms":   vnum(vc.Body, "bathrooms", 2),
			"monthlyRent": vnum(vc.Body, "monthlyRent", 1500),
			"salePrice":   vnum(vc.Body, "salePrice", 250000),
			"status":      vstr(vc.Body, "status", "AVAILABLE"),
			"tenant":      vstr(vc.Body, "tenant", "None"),
			"amenities":   amenities,
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			initVerticalSeedsLocked()
			seedPropertiesList = append([]vmap{cloneVmap(newProp)}, seedPropertiesList...)
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "properties", vc.Scope.TenantID, newProp)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": "Property added successfully", "property": newProp})
	case vc.Sub == "/leases" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "leases", vc.Scope.TenantID, cloneVmapSlice(seedPropertyLeases))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "leases": items})
	case vc.Sub == "/leases" && r.Method == http.MethodPost:
		newLease := vmap{
			"id":            fmt.Sprintf("lse-%d", time.Now().UnixMilli()),
			"leaseNo":       fmt.Sprintf("LSE-2026-%d", randDigitsGo(100, 999)),
			"propertyId":    vstr(vc.Body, "propertyId", "prop-1"),
			"propertyTitle": vstr(vc.Body, "propertyTitle", "Property Unit"),
			"tenantName":    vstr(vc.Body, "tenantName", "New Tenant"),
			"tenantEmail":   vstr(vc.Body, "tenantEmail", ""),
			"tenantPhone":   vstr(vc.Body, "tenantPhone", ""),
			"monthlyRent":   vnum(vc.Body, "monthlyRent", 1000),
			"depositHeld":   vnum(vc.Body, "depositHeld", 2000),
			"startDate":     vstr(vc.Body, "startDate", todayISODateGo()),
			"endDate":       vstr(vc.Body, "endDate", "2027-01-01"),
			"status":        "ACTIVE",
			"paymentCycle":  vstr(vc.Body, "paymentCycle", "Monthly"),
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			initVerticalSeedsLocked()
			seedPropertyLeases = append([]vmap{cloneVmap(newLease)}, seedPropertyLeases...)
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "leases", vc.Scope.TenantID, newLease)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": "Lease agreement created", "lease": newLease})
	case vc.Sub == "/maintenance" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "tickets", vc.Scope.TenantID, cloneVmapSlice(seedPropertyMaintenance))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "tickets": items, "maintenance": items})
	case vc.Sub == "/maintenance" && r.Method == http.MethodPost:
		newTicket := vmap{
			"id":                 fmt.Sprintf("mnt-%d", time.Now().UnixMilli()),
			"ticketNo":           fmt.Sprintf("TKT-%d", randDigitsGo(100, 999)),
			"property":           vstr(vc.Body, "property", "Property Unit"),
			"issue":              vstr(vc.Body, "issue", "Maintenance issue"),
			"priority":           vstr(vc.Body, "priority", "MEDIUM"),
			"status":             "OPEN",
			"reportedBy":         vstr(vc.Body, "reportedBy", "Tenant"),
			"assignedContractor": vstr(vc.Body, "assignedContractor", "Pending Assignment"),
			"date":               todayISODateGo(),
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			initVerticalSeedsLocked()
			seedPropertyMaintenance = append([]vmap{cloneVmap(newTicket)}, seedPropertyMaintenance...)
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "tickets", vc.Scope.TenantID, newTicket)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": "Maintenance ticket lodged", "ticket": newTicket})
	case strings.HasPrefix(vc.Sub, "/maintenance/") && strings.HasSuffix(vc.Sub, "/status") && r.Method == http.MethodPost:
		id := strings.TrimSuffix(strings.TrimPrefix(vc.Sub, "/maintenance/"), "/status")
		status := vstr(vc.Body, "status", "")
		ticket, found := findVerticalRecordForUpdateGo(ctx, vc.Scope.DB, dom, "tickets", vc.Scope.TenantID, id, cloneVmapSlice(seedPropertyMaintenance))
		if !found {
			writePhase3Error(w, http.StatusNotFound, "TICKET_NOT_FOUND", "Ticket not found")
			return
		}
		ticket["status"] = status
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			for _, item := range seedPropertyMaintenance {
				if vstr(item, "id", "") == id {
					item["status"] = status
				}
			}
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "tickets", vc.Scope.TenantID, ticket)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": fmt.Sprintf("Ticket status updated to %s", status), "ticket": ticket})
	case (vc.Sub == "/payments" || vc.Sub == "/rent-ledger") && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "payments", vc.Scope.TenantID, cloneVmapSlice(seedPropertyRentLedger))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "payments": items, "ledger": items})
	case vc.Sub == "/payments" && r.Method == http.MethodPost:
		newPayment := vmap{
			"id":         fmt.Sprintf("led-%d", time.Now().UnixMilli()),
			"invoiceNo":  fmt.Sprintf("RENT-2026-%d", randDigitsGo(100, 999)),
			"property":   vstr(vc.Body, "property", "Property Unit"),
			"tenant":     vstr(vc.Body, "tenant", "Tenant"),
			"month":      vstr(vc.Body, "month", "Current Month"),
			"amount":     vnum(vc.Body, "amount", 0),
			"status":     "PAID",
			"paidDate":   todayISODateGo(),
			"receiptUrl": "#",
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			initVerticalSeedsLocked()
			seedPropertyRentLedger = append([]vmap{cloneVmap(newPayment)}, seedPropertyRentLedger...)
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "payments", vc.Scope.TenantID, newPayment)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": "Rent payment recorded", "payment": newPayment})
	default:
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
	}
}

func handleVerticalRealEstateGo(prefix string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		vc, ok := beginVerticalRequestGo(w, r, prefix)
		if !ok {
			return
		}
		defer vc.Scope.DB.Close()
		ctx := r.Context()
		const dom = "real_estate"

		switch {
		case vc.Sub == "/properties" && r.Method == http.MethodGet:
			items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "properties", vc.Scope.TenantID, cloneVmapSlice(seedPropertiesList))
			writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "properties": items})
		case vc.Sub == "/agreements" && r.Method == http.MethodGet:
			items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "leases", vc.Scope.TenantID, cloneVmapSlice(seedPropertyLeases))
			writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "agreements": items})
		case vc.Sub == "/listings" && r.Method == http.MethodGet:
			items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "listings", vc.Scope.TenantID, cloneVmapSlice(seedRealtyListings))
			writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "listings": items})
		case vc.Sub == "/listings" && r.Method == http.MethodPost:
			newListing := vmap{
				"id":                 fmt.Sprintf("rea-%d", time.Now().UnixMilli()),
				"code":               fmt.Sprintf("PLT-%d", randDigitsGo(100, 999)),
				"title":              vstr(vc.Body, "title", "Prime Real Estate Property"),
				"society":            vstr(vc.Body, "society", "Exclusive Society"),
				"city":               vstr(vc.Body, "city", "Islamabad"),
				"category":           vstr(vc.Body, "category", "Plot"),
				"price":              vnum(vc.Body, "price", 100000.0),
				"installmentOption":  vbool(vc.Body, "installmentOption"),
				"downPayment":        vnum(vc.Body, "downPayment", 20000.0),
				"monthlyInstallment": vnum(vc.Body, "monthlyInstallment", 2500.0),
				"status":             "AVAILABLE",
			}
			if vc.Scope.TenantID == "tenant-root-platform" {
				verticalSeedsMu.Lock()
				initVerticalSeedsLocked()
				seedRealtyListings = append([]vmap{cloneVmap(newListing)}, seedRealtyListings...)
				verticalSeedsMu.Unlock()
			}
			saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "listings", vc.Scope.TenantID, newListing)
			writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "listing": newListing})
		case vc.Sub == "/installments" && r.Method == http.MethodGet:
			items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "installments", vc.Scope.TenantID, cloneVmapSlice(seedRealtyInstallments))
			writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "installments": items})
		default:
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
		}
	}
}

func handleVerticalRestaurantGo(w http.ResponseWriter, r *http.Request) {
	vc, ok := beginVerticalRequestGo(w, r, "/api/restaurant")
	if !ok {
		return
	}
	defer vc.Scope.DB.Close()
	ctx := r.Context()
	const dom = "restaurant_cafe"

	switch {
	case vc.Sub == "/tables" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "tables", vc.Scope.TenantID, cloneVmapSlice(seedRestaurantTables))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "tables": items})
	case strings.HasPrefix(vc.Sub, "/tables/") && strings.HasSuffix(vc.Sub, "/status") && r.Method == http.MethodPost:
		id := strings.TrimSuffix(strings.TrimPrefix(vc.Sub, "/tables/"), "/status")
		tbl, found := findVerticalRecordForUpdateGo(ctx, vc.Scope.DB, dom, "tables", vc.Scope.TenantID, id, cloneVmapSlice(seedRestaurantTables))
		if !found {
			writePhase3Error(w, http.StatusNotFound, "TABLE_NOT_FOUND", "Table not found")
			return
		}
		if st := vstr(vc.Body, "status", ""); st != "" {
			tbl["status"] = st
		}
		if _, hasG := vc.Body["guests"]; hasG {
			tbl["guests"] = vnum(vc.Body, "guests", 0)
		}
		if _, hasO := vc.Body["orderTotal"]; hasO {
			tbl["orderTotal"] = vnum(vc.Body, "orderTotal", 0)
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			for _, item := range seedRestaurantTables {
				if vstr(item, "id", "") == id {
					item["status"] = tbl["status"]
					item["guests"] = tbl["guests"]
					item["orderTotal"] = tbl["orderTotal"]
				}
			}
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "tables", vc.Scope.TenantID, tbl)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": fmt.Sprintf("Table %s updated", id), "table": tbl})
	case vc.Sub == "/menu" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "menu", vc.Scope.TenantID, cloneVmapSlice(seedRestaurantMenu))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "menu": items})
	case vc.Sub == "/kds" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "tickets", vc.Scope.TenantID, cloneVmapSlice(seedRestaurantKDS))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "tickets": items})
	case strings.HasPrefix(vc.Sub, "/kds/") && strings.HasSuffix(vc.Sub, "/status") && r.Method == http.MethodPost:
		id := strings.TrimSuffix(strings.TrimPrefix(vc.Sub, "/kds/"), "/status")
		status := vstr(vc.Body, "status", "")
		tkt, found := findVerticalRecordForUpdateGo(ctx, vc.Scope.DB, dom, "tickets", vc.Scope.TenantID, id, cloneVmapSlice(seedRestaurantKDS))
		if !found {
			writePhase3Error(w, http.StatusNotFound, "TICKET_NOT_FOUND", "Ticket not found")
			return
		}
		tkt["status"] = status
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			for _, item := range seedRestaurantKDS {
				if vstr(item, "id", "") == id {
					item["status"] = status
				}
			}
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "tickets", vc.Scope.TenantID, tkt)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": fmt.Sprintf("Ticket %s status set to %s", id, status), "ticket": tkt})
	default:
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
	}
}

func handleVerticalRetailGo(w http.ResponseWriter, r *http.Request) {
	vc, ok := beginVerticalRequestGo(w, r, "/api/retail")
	if !ok {
		return
	}
	defer vc.Scope.DB.Close()
	ctx := r.Context()
	const dom = "retail_pos"
	ensureVerticalDomainTablesGo(ctx, vc.Scope.DB)

	switch {
	case vc.Sub == "/products" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "products", vc.Scope.TenantID, cloneVmapSlice(seedRetailProducts))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "products": items})
	case vc.Sub == "/products" && r.Method == http.MethodPost:
		stock := vnum(vc.Body, "stock", 0)
		status := "In Stock"
		if stock <= 0 {
			status = "Out of Stock"
		} else if stock <= 10 {
			status = "Low Stock"
		}
		newPrd := vmap{
			"id":             fmt.Sprintf("prd-%d", time.Now().UnixMilli()),
			"name":           vstr(vc.Body, "name", "New Product"),
			"category":       vstr(vc.Body, "category", "General"),
			"sku":            vstr(vc.Body, "sku", fmt.Sprintf("SKU-%d", randDigitsGo(1000, 9999))),
			"barcode":        vstr(vc.Body, "barcode", fmt.Sprintf("890%d", randDigitsGo(100000000, 999999999))),
			"costPrice":      vnum(vc.Body, "costPrice", 0),
			"sellingPrice":   vnum(vc.Body, "sellingPrice", 0),
			"stock":          stock,
			"alertThreshold": vnum(vc.Body, "alertThreshold", 5),
			"status":         status,
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			initVerticalSeedsLocked()
			seedRetailProducts = append([]vmap{cloneVmap(newPrd)}, seedRetailProducts...)
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "products", vc.Scope.TenantID, newPrd)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": "Product added successfully", "product": newPrd})
	case vc.Sub == "/checkout" && r.Method == http.MethodPost:
		rawItems, _ := vc.Body["items"].([]interface{})
		total := vnum(vc.Body, "total", 0)
		paymentMethod := vstr(vc.Body, "paymentMethod", "Cash")
		customerName := vstr(vc.Body, "customerName", "Walk-in Customer")
		cashier := vstr(vc.Body, "cashier", "POS Cashier")

		itemsCount := 0
		verticalSeedsMu.Lock()
		initVerticalSeedsLocked()
		for _, entry := range rawItems {
			m, ok := entry.(map[string]interface{})
			if !ok {
				continue
			}
			qty := int(vnum(m, "qty", 1))
			if qty <= 0 {
				qty = 1
			}
			itemsCount += qty
			prdID := vstr(m, "id", "")
			if vc.Scope.TenantID == "tenant-root-platform" && prdID != "" {
				for _, p := range seedRetailProducts {
					if vstr(p, "id", "") == prdID {
						cur := int(vnum(p, "stock", 0)) - qty
						if cur < 0 {
							cur = 0
						}
						p["stock"] = cur
						if cur <= 0 {
							p["status"] = "Out of Stock"
						} else if cur <= 10 {
							p["status"] = "Low Stock"
						} else {
							p["status"] = "In Stock"
						}
					}
				}
			}
		}
		verticalSeedsMu.Unlock()
		if itemsCount == 0 {
			if len(rawItems) > 0 {
				itemsCount = len(rawItems)
			} else {
				itemsCount = 1
			}
		}
		uniqueSuffix := strings.ToUpper(randomHexToken(3))
		receiptNo := fmt.Sprintf("RCP-2026-%s", uniqueSuffix)
		orderID := fmt.Sprintf("ORD-%d-%s", time.Now().UnixMilli(), uniqueSuffix)
		nowISO := time.Now().UTC().Format(time.RFC3339)
		if rawItems == nil {
			rawItems = []interface{}{}
		}
		newOrder := vmap{
			"id":            orderID,
			"tenant_id":     vc.Scope.TenantID,
			"receiptNo":     receiptNo,
			"customerName":  customerName,
			"itemsCount":    itemsCount,
			"total":         total,
			"paymentMethod": paymentMethod,
			"cashier":       cashier,
			"items":         rawItems,
			"date":          nowISO,
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			seedRetailOrders = append([]vmap{cloneVmap(newOrder)}, seedRetailOrders...)
			verticalSeedsMu.Unlock()
		}
		itemsBytes, _ := json.Marshal(rawItems)
		encCustomer := vaultEncryptField(vc.Scope.DB, vc.Scope.TenantID, customerName)
		encCashier := vaultEncryptField(vc.Scope.DB, vc.Scope.TenantID, cashier)
		encItemsJSON := vaultEncryptField(vc.Scope.DB, vc.Scope.TenantID, string(itemsBytes))
		pg := isPostgresDriverConfigured()
		_, _ = vc.Scope.DB.ExecContext(ctx, rebindHybridSQL(`
			INSERT INTO local_pos_orders (
				id, tenant_id, receipt_no, customer_name, items_count, total_amount,
				payment_method, cashier, items_json, is_synced, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
		`, pg), orderID, vc.Scope.TenantID, receiptNo, encCustomer, itemsCount, total, paymentMethod, encCashier, encItemsJSON, nowISO)
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "orders", vc.Scope.TenantID, newOrder)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{
			"ok":        true,
			"message":   "Checkout recorded & encrypted (PQ-Hybrid Cascading AES-256-GCM + ChaCha20) in database",
			"receiptNo": receiptNo,
			"orderId":   orderID,
			"order":     newOrder,
		})
	case vc.Sub == "/orders" && r.Method == http.MethodGet:
		var baseOrders []vmap
		if vc.Scope.TenantID == "tenant-root-platform" {
			baseOrders = cloneVmapSlice(seedRetailOrders)
		}
		orders, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "orders", vc.Scope.TenantID, baseOrders)
		seen := make(map[string]bool, len(orders))
		for _, o := range orders {
			if id := vstr(o, "id", ""); id != "" {
				seen[id] = true
			}
		}
		pg := isPostgresDriverConfigured()
		isRoot := vc.Scope.TenantID == "tenant-root-platform"
		var rows *sql.Rows
		var err error
		if isRoot {
			rows, err = vc.Scope.DB.QueryContext(ctx, `SELECT id, COALESCE(tenant_id, 'tenant-root-platform'), receipt_no, customer_name, items_count, total_amount, payment_method, cashier, items_json, created_at FROM local_pos_orders ORDER BY created_at DESC LIMIT 100`)
		} else {
			rows, err = vc.Scope.DB.QueryContext(ctx, rebindHybridSQL(`SELECT id, COALESCE(tenant_id, ?), receipt_no, customer_name, items_count, total_amount, payment_method, cashier, items_json, created_at FROM local_pos_orders WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 100`, pg), vc.Scope.TenantID, vc.Scope.TenantID)
		}
		if err == nil {
			defer rows.Close()
			var dbOrders []vmap
			for rows.Next() {
				var id, rowTid, receiptNo, encCust, payMethod, encCashier, encItems, created string
				var itemsCnt int
				var totalAmt float64
				if rows.Scan(&id, &rowTid, &receiptNo, &encCust, &itemsCnt, &totalAmt, &payMethod, &encCashier, &encItems, &created) != nil {
					continue
				}
				if seen[id] {
					continue
				}
				seen[id] = true
				decItems := vaultDecryptField(vc.Scope.DB, rowTid, encItems)
				var parsedItems []interface{}
				_ = json.Unmarshal([]byte(decItems), &parsedItems)
				if parsedItems == nil {
					parsedItems = []interface{}{}
				}
				dbOrders = append(dbOrders, vmap{
					"id":            id,
					"tenant_id":     rowTid,
					"receiptNo":     receiptNo,
					"customerName":  vaultDecryptField(vc.Scope.DB, rowTid, encCust),
					"itemsCount":    itemsCnt,
					"total":         totalAmt,
					"paymentMethod": payMethod,
					"cashier":       vaultDecryptField(vc.Scope.DB, rowTid, encCashier),
					"items":         parsedItems,
					"date":          created,
				})
			}
			orders = append(dbOrders, orders...)
		}
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "orders": orders})
	default:
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
	}
}

func handleVerticalTravelGo(w http.ResponseWriter, r *http.Request) {
	vc, ok := beginVerticalRequestGo(w, r, "/api/travel")
	if !ok {
		return
	}
	defer vc.Scope.DB.Close()
	ctx := r.Context()
	const dom = "travel_agency"

	switch {
	case vc.Sub == "/visas" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "visas", vc.Scope.TenantID, cloneVmapSlice(seedTravelVisas))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "visas": items})
	case vc.Sub == "/visas" && r.Method == http.MethodPost:
		var voucherRef interface{} = nil
		var assignedHotel interface{} = nil
		var linkedBooking vmap

		allHotels, _ := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "hotels", vc.Scope.TenantID, cloneVmapSlice(seedTravelHotels))
		if vbool(vc.Body, "includeHotelBooking") && vstr(vc.Body, "hotelId", "") != "" {
			hotelID := vstr(vc.Body, "hotelId", "")
			var hotel vmap
			for _, h := range allHotels {
				if vstr(h, "id", "") == hotelID {
					hotel = h
					break
				}
			}
			if hotel != nil {
				hName := vstr(hotel, "hotelName", "Hotel")
				assignedHotel = hName
				vRef := fmt.Sprintf("VCH-TRV-2026-%d", randDigitsGo(910, 999))
				voucherRef = vRef
				nights := vnum(vc.Body, "hotelNights", 6)
				rate := vnum(hotel, "contractedRate", 150)
				linkedBooking = vmap{
					"id":               fmt.Sprintf("thb-%d", time.Now().UnixMilli()),
					"voucherNo":        vRef,
					"confirmationCode": fmt.Sprintf("HTL-%d", randDigitsGo(1000, 9999)),
					"guestName":        vstr(vc.Body, "clientName", "Travel Client"),
					"passportNo":       vstr(vc.Body, "passportNo", fmt.Sprintf("PK%d", randDigitsGo(1000000, 9999999))),
					"linkedVisaApp":    "Pending",
					"hotelId":          hotelID,
					"hotelName":        hName,
					"city":             vstr(hotel, "city", ""),
					"roomType":         vstr(vc.Body, "hotelRoomType", "Standard Room"),
					"checkIn":          vstr(vc.Body, "hotelCheckIn", "2026-05-01"),
					"checkOut":         vstr(vc.Body, "hotelCheckOut", "2026-05-07"),
					"nights":           nights,
					"roomsCount":       vnum(vc.Body, "roomsCount", 1),
					"paxCount":         vnum(vc.Body, "paxCount", 1),
					"mealPlan":         vstr(vc.Body, "hotelMealPlan", "Bed & Breakfast"),
					"ratePerNight":     rate,
					"totalAmount":      rate * nights,
					"paidAmount":       rate * nights,
					"paymentStatus":    "PAID",
					"voucherStatus":    "ISSUED_EMBASSY_CONFIRMED",
					"purpose":          "Embassy Visa Proof of Accommodation",
					"createdDate":      todayISODateGo(),
				}
				avail := vnum(hotel, "availableRooms", 0)
				if avail > 0 {
					hotel["availableRooms"] = avail - 1
					hotel["bookedRooms"] = vnum(hotel, "bookedRooms", 0) + 1
					saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "hotels", vc.Scope.TenantID, hotel)
				}
			}
		}
		verticalSeedsMu.Lock()
		initVerticalSeedsLocked()
		seq := len(seedTravelVisas) + 1
		appNo := fmt.Sprintf("VSA-2026-%03d", seq)
		newVisa := vmap{
			"id":              fmt.Sprintf("vsa-%d", time.Now().UnixMilli()),
			"appNo":           appNo,
			"clientName":      vstr(vc.Body, "clientName", "Travel Client"),
			"passportNo":      vstr(vc.Body, "passportNo", fmt.Sprintf("PK%d", randDigitsGo(1000000, 9999999))),
			"country":         vstr(vc.Body, "country", "United Kingdom"),
			"visaType":        vstr(vc.Body, "visaType", "Tourist Visa"),
			"embassyFee":      vnum(vc.Body, "embassyFee", 100),
			"serviceFee":      vnum(vc.Body, "serviceFee", 50),
			"status":          "SUBMITTED",
			"submissionDate":  todayISODateGo(),
			"trackingRef":     fmt.Sprintf("TRK-%d", randDigitsGo(100000, 999999)),
			"hotelVoucherRef": voucherRef,
			"hotelName":       assignedHotel,
		}
		if linkedBooking != nil {
			linkedBooking["linkedVisaApp"] = appNo
			if vc.Scope.TenantID == "tenant-root-platform" {
				seedTravelHotelBookings = append([]vmap{cloneVmap(linkedBooking)}, seedTravelHotelBookings...)
			}
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			seedTravelVisas = append([]vmap{cloneVmap(newVisa)}, seedTravelVisas...)
		}
		verticalSeedsMu.Unlock()
		if linkedBooking != nil {
			saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "hotel_bookings", vc.Scope.TenantID, linkedBooking)
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "visas", vc.Scope.TenantID, newVisa)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": "Visa file submitted for embassy tracking", "visa": newVisa})
	case strings.HasPrefix(vc.Sub, "/visas/") && strings.HasSuffix(vc.Sub, "/status") && r.Method == http.MethodPost:
		id := strings.TrimSuffix(strings.TrimPrefix(vc.Sub, "/visas/"), "/status")
		status := vstr(vc.Body, "status", "")
		visa, found := findVerticalRecordForUpdateGo(ctx, vc.Scope.DB, dom, "visas", vc.Scope.TenantID, id, cloneVmapSlice(seedTravelVisas))
		if !found {
			writePhase3Error(w, http.StatusNotFound, "VISA_NOT_FOUND", "Visa file not found")
			return
		}
		visa["status"] = status
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			for _, item := range seedTravelVisas {
				if vstr(item, "id", "") == id {
					item["status"] = status
				}
			}
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "visas", vc.Scope.TenantID, visa)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": fmt.Sprintf("Visa status updated to %s", status), "visa": visa})
	case vc.Sub == "/packages" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "packages", vc.Scope.TenantID, cloneVmapSlice(seedTravelPackages))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "packages": items})
	case vc.Sub == "/bookings" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "bookings", vc.Scope.TenantID, cloneVmapSlice(seedTravelBookings))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "bookings": items})
	case vc.Sub == "/hotels" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "hotels", vc.Scope.TenantID, cloneVmapSlice(seedTravelHotels))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "hotels": items})
	case vc.Sub == "/hotel-bookings" && r.Method == http.MethodGet:
		items, locked := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "hotel_bookings", vc.Scope.TenantID, cloneVmapSlice(seedTravelHotelBookings))
		writeVerticalJSON(w, dom, vc.Scope.TenantID, locked, vmap{"ok": true, "bookings": items})
	case vc.Sub == "/hotel-bookings" && r.Method == http.MethodPost:
		allHotels, _ := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "hotels", vc.Scope.TenantID, cloneVmapSlice(seedTravelHotels))
		hotelID := vstr(vc.Body, "hotelId", "")
		var hotel vmap
		for _, h := range allHotels {
			if vstr(h, "id", "") == hotelID {
				hotel = h
				break
			}
		}
		if hotel == nil && len(allHotels) > 0 {
			hotel = allHotels[0]
		}
		nights := vnum(vc.Body, "nights", 5)
		rate := vnum(vc.Body, "ratePerNight", vnum(hotel, "contractedRate", 150))
		roomsCount := vnum(vc.Body, "roomsCount", 1)
		totalAmount := nights * rate * roomsCount
		paidAmount := vnum(vc.Body, "paidAmount", totalAmount)
		payStatus := "UNPAID"
		if paidAmount >= totalAmount || vc.Body["paidAmount"] == nil {
			payStatus = "PAID"
		} else if paidAmount > 0 {
			payStatus = "PARTIAL"
		}
		voucherNo := fmt.Sprintf("VCH-TRV-2026-%d", randDigitsGo(920, 999))
		hName := vstr(hotel, "hotelName", "Hotel")
		newBooking := vmap{
			"id":               fmt.Sprintf("thb-%d", time.Now().UnixMilli()),
			"voucherNo":        voucherNo,
			"confirmationCode": fmt.Sprintf("%s-CONF-%d", vstr(vc.Body, "countryCode", "HTL"), randDigitsGo(1000, 9999)),
			"guestName":        vstr(vc.Body, "guestName", "Tourist Client"),
			"passportNo":       vstr(vc.Body, "passportNo", fmt.Sprintf("PK%d", randDigitsGo(1000000, 9999999))),
			"linkedVisaApp":    vstr(vc.Body, "linkedVisaApp", "None"),
			"hotelId":          vstr(hotel, "id", "th-1"),
			"hotelName":        hName,
			"city":             vstr(hotel, "city", ""),
			"roomType":         vstr(vc.Body, "roomType", "Standard Room"),
			"checkIn":          vstr(vc.Body, "checkIn", "2026-05-10"),
			"checkOut":         vstr(vc.Body, "checkOut", "2026-05-15"),
			"nights":           nights,
			"roomsCount":       roomsCount,
			"paxCount":         vnum(vc.Body, "paxCount", 2),
			"mealPlan":         vstr(vc.Body, "mealPlan", "Bed & Breakfast"),
			"ratePerNight":     rate,
			"totalAmount":      totalAmount,
			"paidAmount":       paidAmount,
			"paymentStatus":    payStatus,
			"voucherStatus":    "ISSUED_EMBASSY_CONFIRMED",
			"purpose":          vstr(vc.Body, "purpose", "Tourist Visa & Holiday Accommodation"),
			"createdDate":      todayISODateGo(),
		}
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			initVerticalSeedsLocked()
			seedTravelHotelBookings = append([]vmap{cloneVmap(newBooking)}, seedTravelHotelBookings...)
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "hotel_bookings", vc.Scope.TenantID, newBooking)
		if linkedApp := vstr(vc.Body, "linkedVisaApp", ""); linkedApp != "" && linkedApp != "None" {
			allVisas, _ := mergeVerticalRecordsGo(ctx, vc.Scope.DB, dom, "visas", vc.Scope.TenantID, cloneVmapSlice(seedTravelVisas))
			for _, v := range allVisas {
				if vstr(v, "appNo", "") == linkedApp {
					v["hotelVoucherRef"] = voucherNo
					v["hotelName"] = hName
					saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "visas", vc.Scope.TenantID, v)
				}
			}
		}
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": "Hotel booking registered & embassy voucher generated", "booking": newBooking})
	case strings.HasPrefix(vc.Sub, "/hotel-bookings/") && strings.HasSuffix(vc.Sub, "/status") && r.Method == http.MethodPost:
		id := strings.TrimSuffix(strings.TrimPrefix(vc.Sub, "/hotel-bookings/"), "/status")
		status := vstr(vc.Body, "status", "")
		bkg, found := findVerticalRecordForUpdateGo(ctx, vc.Scope.DB, dom, "hotel_bookings", vc.Scope.TenantID, id, cloneVmapSlice(seedTravelHotelBookings))
		if !found {
			writePhase3Error(w, http.StatusNotFound, "BOOKING_NOT_FOUND", "Hotel booking voucher not found")
			return
		}
		bkg["voucherStatus"] = status
		if vc.Scope.TenantID == "tenant-root-platform" {
			verticalSeedsMu.Lock()
			for _, item := range seedTravelHotelBookings {
				if vstr(item, "id", "") == id {
					item["voucherStatus"] = status
				}
			}
			verticalSeedsMu.Unlock()
		}
		saveEncryptedDomainRecordGo(ctx, vc.Scope.DB, dom, "hotel_bookings", vc.Scope.TenantID, bkg)
		writeVerticalJSON(w, dom, vc.Scope.TenantID, false, vmap{"ok": true, "message": fmt.Sprintf("Voucher status updated to %s", status), "booking": bkg})
	default:
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
	}
}
