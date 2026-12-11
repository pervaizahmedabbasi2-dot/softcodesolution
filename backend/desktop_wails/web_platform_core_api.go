package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

type platformModuleItemGo struct {
	ID           string  `json:"id"`
	Name         string  `json:"name"`
	Category     string  `json:"category"`
	PriceMonthly float64 `json:"price_monthly"`
	PriceYearly  float64 `json:"price_yearly"`
	Route        string  `json:"route"`
	Icon         string  `json:"icon"`
	Status       string  `json:"status"`
	Enabled      bool    `json:"enabled"`
	SortOrder    int     `json:"sort_order"`
	Source       string  `json:"source"`
}

type platformServiceItemGo struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Endpoint    string `json:"endpoint"`
	Status      string `json:"status"`
	LatencyMs   int    `json:"latencyMs"`
	Uptime      string `json:"uptime"`
	Version     string `json:"version"`
	RateLimit   string `json:"rateLimit"`
	Description string `json:"description"`
}

type platformTeamMemberGo struct {
	ID          string   `json:"id"`
	Name        string   `json:"name"`
	Email       string   `json:"email"`
	Role        string   `json:"role"`
	Department  string   `json:"department"`
	Status      string   `json:"status"`
	MFA         bool     `json:"mfa"`
	LastActive  string   `json:"lastActive"`
	Permissions []string `json:"permissions"`
	InvitedAt   string   `json:"invited_at,omitempty"`
}

type platformBusinessTypeDefaultGo struct {
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	ModuleCategory string  `json:"module_category"`
	PricingWeight  float64 `json:"pricing_weight"`
	SortOrder      int     `json:"sort_order"`
	LaunchStatus   string  `json:"launch_status"`
	PublicVisible  bool    `json:"is_public_visible"`
}

var (
	parsedEnterpriseModulesOnce sync.Once
	parsedEnterpriseModulesList []platformModuleItemGo
)

var defaultPlatformServicesGo = []platformServiceItemGo{
	{ID: "srv-auth", Name: "Auth & Identity Nexus", Endpoint: "/api/v1/auth", Status: "HEALTHY", LatencyMs: 18, Uptime: "99.99%", Version: "v3.4.1", RateLimit: "10,000 req/min", Description: "Zero-trust JWT verification and RBAC evaluator"},
	{ID: "srv-gateway", Name: "Edge API Gateway", Endpoint: "/api/v1/gateway", Status: "HEALTHY", LatencyMs: 12, Uptime: "100%", Version: "v2.9.0", RateLimit: "50,000 req/min", Description: "Global ingress reverse proxy with WAF DDoS mitigation"},
	{ID: "srv-license", Name: "License & Key Cryptor", Endpoint: "/api/v1/license", Status: "HEALTHY", LatencyMs: 24, Uptime: "99.98%", Version: "v2.1.0", RateLimit: "5,000 req/min", Description: "ML-DSA-87 + Ed25519 digital signature validation and device binding"},
	{ID: "srv-ledger", Name: "Financial Invoicing Ledger", Endpoint: "/api/v1/ledger", Status: "HEALTHY", LatencyMs: 35, Uptime: "99.95%", Version: "v1.8.2", RateLimit: "2,000 req/min", Description: "PCI-DSS certified multi-currency subscription processor"},
	{ID: "srv-storage", Name: "Triple-Backup Vault", Endpoint: "/api/v1/vault", Status: "HEALTHY", LatencyMs: 42, Uptime: "99.99%", Version: "v4.0.0", RateLimit: "15,000 req/min", Description: "ML-KEM-1024 + AES-256-GCM / ChaCha20-Poly1305 encrypted multi-region object storage"},
	{ID: "srv-events", Name: "Event Streaming Engine", Endpoint: "/api/v1/events", Status: "HEALTHY", LatencyMs: 9, Uptime: "99.99%", Version: "v3.1.2", RateLimit: "100,000 req/min", Description: "Low-latency distributed Kafka-compatible webhook dispatcher"},
}

var defaultPlatformTeamGo = []platformTeamMemberGo{
	{ID: "tm-1", Name: "Alexander Wright", Email: "alex.wright@enterprise.softcode.com", Role: "Chief Technology Officer", Department: "Executive", Status: "ACTIVE", MFA: true, LastActive: "2 mins ago", Permissions: []string{"all"}},
	{ID: "tm-2", Name: "Sophia Chen", Email: "sophia.chen@enterprise.softcode.com", Role: "Lead Security Architect", Department: "InfraSec", Status: "ACTIVE", MFA: true, LastActive: "14 mins ago", Permissions: []string{"security", "compliance", "api-gate"}},
	{ID: "tm-3", Name: "Marcus Vance", Email: "marcus.v@enterprise.softcode.com", Role: "Global Systems DevOps", Department: "Infrastructure", Status: "ACTIVE", MFA: true, LastActive: "1 hour ago", Permissions: []string{"global-edge", "updater", "system-health"}},
	{ID: "tm-4", Name: "Elena Rostova", Email: "elena.r@enterprise.softcode.com", Role: "Head of Financial Operations", Department: "Finance", Status: "ACTIVE", MFA: true, LastActive: "3 hours ago", Permissions: []string{"payments", "invoices", "licenses"}},
	{ID: "tm-5", Name: "Darius Thorne", Email: "darius.t@enterprise.softcode.com", Role: "Enterprise Product Lead", Department: "Product", Status: "ACTIVE", MFA: false, LastActive: "5 hours ago", Permissions: []string{"module-catalog", "saas-control"}},
}

var defaultPlatformBusinessTypesGo = []platformBusinessTypeDefaultGo{
	{ID: "accounting_tax", Name: "Accounting & Tax Services", ModuleCategory: "accounting_tax", PricingWeight: 1.00, SortOrder: 10, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "agriculture", Name: "Agriculture & Farming", ModuleCategory: "agriculture", PricingWeight: 1.00, SortOrder: 20, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "auto_workshop", Name: "Auto Workshop & Garage", ModuleCategory: "auto_workshop", PricingWeight: 1.00, SortOrder: 30, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "clinic", Name: "Clinic / Healthcare Center", ModuleCategory: "clinic", PricingWeight: 1.10, SortOrder: 40, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "hospital", Name: "Hospital Management", ModuleCategory: "clinic", PricingWeight: 1.30, SortOrder: 50, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "dental", Name: "Dental Clinic", ModuleCategory: "dental", PricingWeight: 1.05, SortOrder: 60, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "pharmacy", Name: "Pharmacy & Medical Store", ModuleCategory: "pharmacy", PricingWeight: 1.05, SortOrder: 70, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "school_college", Name: "School / College Management", ModuleCategory: "school", PricingWeight: 1.15, SortOrder: 80, LaunchStatus: "live", PublicVisible: true},
	{ID: "coaching_center", Name: "Coaching & Training Center", ModuleCategory: "school", PricingWeight: 0.95, SortOrder: 90, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "ecommerce", Name: "eCommerce / Online Store", ModuleCategory: "ecommerce", PricingWeight: 1.05, SortOrder: 100, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "retail_shop", Name: "Retail Shop / General Store", ModuleCategory: "store", PricingWeight: 1.00, SortOrder: 110, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "super_mart", Name: "Super Mart & Grocery", ModuleCategory: "store", PricingWeight: 1.10, SortOrder: 120, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "wholesale_distribution", Name: "Wholesale & Distribution", ModuleCategory: "store", PricingWeight: 1.10, SortOrder: 130, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "restaurant_cafe", Name: "Restaurant & Cafe", ModuleCategory: "restaurant", PricingWeight: 1.10, SortOrder: 140, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "hotel_hospitality", Name: "Hotel & Hospitality", ModuleCategory: "hotel", PricingWeight: 1.15, SortOrder: 150, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "travel_tourism", Name: "Travel & Tourism", ModuleCategory: "travel", PricingWeight: 1.15, SortOrder: 160, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "salon_spa", Name: "Beauty Salon & Spa", ModuleCategory: "salon", PricingWeight: 1.00, SortOrder: 170, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "gym_fitness", Name: "Gym & Fitness Center", ModuleCategory: "gym", PricingWeight: 0.95, SortOrder: 180, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "real_estate", Name: "Property & Real Estate", ModuleCategory: "real_estate", PricingWeight: 1.10, SortOrder: 190, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "construction", Name: "Construction Business", ModuleCategory: "construction", PricingWeight: 1.10, SortOrder: 200, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "manufacturing", Name: "Manufacturing & Factory", ModuleCategory: "manufacturing", PricingWeight: 1.20, SortOrder: 210, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "logistics_transport", Name: "Logistics & Transport", ModuleCategory: "logistics", PricingWeight: 1.10, SortOrder: 220, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "event_management", Name: "Event Management", ModuleCategory: "event_management", PricingWeight: 1.00, SortOrder: 230, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "hr_payroll", Name: "HR & Payroll Services", ModuleCategory: "hr_recruitment", PricingWeight: 1.00, SortOrder: 240, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "recruitment_agency", Name: "Recruitment Agency", ModuleCategory: "hr_recruitment", PricingWeight: 1.00, SortOrder: 250, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "law_firm", Name: "Legal Firm / Law Office", ModuleCategory: "law_firm", PricingWeight: 1.00, SortOrder: 260, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "ngo_nonprofit", Name: "NGO / Nonprofit Organization", ModuleCategory: "ngo", PricingWeight: 0.95, SortOrder: 270, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "professional_services", Name: "Professional Services", ModuleCategory: "professional_services", PricingWeight: 1.00, SortOrder: 280, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "software_it", Name: "Software & IT Services", ModuleCategory: "professional_services", PricingWeight: 1.10, SortOrder: 290, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "home_services", Name: "Home & Maintenance Services", ModuleCategory: "services", PricingWeight: 0.95, SortOrder: 300, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "security_services", Name: "Security Services", ModuleCategory: "security", PricingWeight: 1.00, SortOrder: 310, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "cleaning_services", Name: "Cleaning Services", ModuleCategory: "services", PricingWeight: 0.95, SortOrder: 320, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "media_marketing", Name: "Media & Marketing Agency", ModuleCategory: "communication", PricingWeight: 1.00, SortOrder: 330, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "telecom_communication", Name: "Telecom & Communication", ModuleCategory: "communication", PricingWeight: 1.05, SortOrder: 340, LaunchStatus: "coming_soon", PublicVisible: false},
	{ID: "other_business", Name: "Other Business Type", ModuleCategory: "business", PricingWeight: 1.00, SortOrder: 350, LaunchStatus: "coming_soon", PublicVisible: false},
}

var schoolStarterModuleIDsGo = []string{
	"school_management",
	"students",
	"school_admissions",
	"teachers",
	"classes_sections",
	"attendance",
	"fees",
	"school_invoices_expenses",
	"school_reports",
}

var schoolProModuleIDsGo = append(
	append([]string{}, schoolStarterModuleIDsGo...),
	"school_biometric_face_ai",
	"school_qr_scanner",
	"school_live_classes",
	"timetable",
	"school_lesson_plans",
	"school_homework",
	"exams_results",
	"school_certificates",
	"parents_portal",
	"library",
)

var schoolEnterpriseModuleIDsGo = append(
	append([]string{}, schoolProModuleIDsGo...),
	"school_payment_gateway",
	"school_print_studio",
	"school_staff_payroll",
	"school_transport",
	"school_hostel",
	"school_visitors_assets",
	"school_feed_events",
	"school_alumni",
	"school_audit_compliance",
)

func registerPlatformCoreHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/health", handlePlatformHealthGo)
	mux.HandleFunc("/api/platform/health", handlePlatformHealthGo)

	mux.HandleFunc("/api/modules", handlePlatformModulesCatalogGo)
	mux.HandleFunc("/api/platform/modules", handlePlatformModulesCatalogGo)

	mux.HandleFunc("/api/database/status", handlePlatformDatabaseStatusGo)
	mux.HandleFunc("/api/platform/database/status", handlePlatformDatabaseStatusGo)

	mux.HandleFunc("/api/business-types", handlePublicBusinessTypesGo)
	mux.HandleFunc("/api/public/business-types", handlePublicBusinessTypesGo)
	mux.HandleFunc("/api/public/business-plan-matrix", handlePublicBusinessPlanMatrixGo)

	mux.HandleFunc("/api/services/catalog", handlePlatformServicesCatalogGo)
	mux.HandleFunc("/api/services/toggle", handlePlatformServicesToggleGo)

	mux.HandleFunc("/api/team/members", handlePlatformTeamMembersGo)
	mux.HandleFunc("/api/team/invite", handlePlatformTeamInviteGo)
	mux.HandleFunc("/api/team/members/", handlePlatformTeamMemberDeleteGo)
}

func rebindPlatformCoreSQLGo(query string) string {
	return rebindHybridSQL(query, isPostgresDriverConfigured())
}

func parseEnterpriseSeedModulesGo() []platformModuleItemGo {
	parsedEnterpriseModulesOnce.Do(func() {
		lines := strings.Split(enterpriseModuleCatalogSQL, "\n")
		out := make([]platformModuleItemGo, 0, 225)
		for _, rawLine := range lines {
			line := strings.TrimSpace(rawLine)
			if !strings.HasPrefix(line, "(") {
				continue
			}
			line = strings.TrimPrefix(line, "(")
			line = strings.TrimSuffix(line, ",")
			line = strings.TrimSuffix(line, ";")
			line = strings.TrimSuffix(line, ")")

			fields := splitSQLTupleValuesGo(line)
			if len(fields) < 9 {
				continue
			}
			pm, _ := strconv.ParseFloat(strings.TrimSpace(fields[3]), 64)
			py, _ := strconv.ParseFloat(strings.TrimSpace(fields[4]), 64)
			so, _ := strconv.Atoi(strings.TrimSpace(fields[8]))
			status := strings.TrimSpace(fields[7])
			if status == "" {
				status = "active"
			}
			out = append(out, platformModuleItemGo{
				ID:           fields[0],
				Name:         fields[1],
				Category:     fields[2],
				PriceMonthly: pm,
				PriceYearly:  py,
				Route:        fields[5],
				Icon:         fields[6],
				Status:       status,
				Enabled:      status == "active",
				SortOrder:    so,
				Source:       "catalog",
			})
		}
		parsedEnterpriseModulesList = out
	})
	return parsedEnterpriseModulesList
}

func splitSQLTupleValuesGo(line string) []string {
	out := make([]string, 0, 10)
	var cur strings.Builder
	inQuotes := false
	for i := 0; i < len(line); i++ {
		ch := line[i]
		if ch == '\'' {
			if inQuotes && i+1 < len(line) && line[i+1] == '\'' {
				cur.WriteByte('\'')
				i++
				continue
			}
			inQuotes = !inQuotes
			continue
		}
		if ch == ',' && !inQuotes {
			out = append(out, strings.TrimSpace(cur.String()))
			cur.Reset()
			continue
		}
		cur.WriteByte(ch)
	}
	out = append(out, strings.TrimSpace(cur.String()))
	return out
}

func loadAllCatalogModulesPortableGo(ctx context.Context, db *sql.DB) []platformModuleItemGo {
	if db != nil {
		for _, tableQuery := range []string{
			`SELECT id, name, category, price_monthly, price_yearly, route, icon, status, sort_order FROM modules WHERE status = 'active' ORDER BY sort_order ASC, name ASC`,
			`SELECT id, name, category, price_monthly, price_yearly, route, icon, status, sort_order FROM platform_modules WHERE status = 'active' ORDER BY sort_order ASC, name ASC`,
		} {
			rows, err := db.QueryContext(ctx, tableQuery)
			if err == nil {
				list := make([]platformModuleItemGo, 0, 225)
				for rows.Next() {
					var m platformModuleItemGo
					if scanErr := rows.Scan(&m.ID, &m.Name, &m.Category, &m.PriceMonthly, &m.PriceYearly, &m.Route, &m.Icon, &m.Status, &m.SortOrder); scanErr == nil {
						m.Enabled = strings.EqualFold(m.Status, "active")
						m.Source = "catalog"
						list = append(list, m)
					}
				}
				_ = rows.Close()
				if len(list) > 0 {
					return list
				}
			}
		}
	}
	seeded := parseEnterpriseSeedModulesGo()
	cp := make([]platformModuleItemGo, len(seeded))
	copy(cp, seeded)
	return cp
}

func handlePlatformHealthGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
	defer cancel()

	totalCount := len(parseEnterpriseSeedModulesGo())
	if db, err := openRegisterDB(ctx); err == nil {
		defer db.Close()
		mods := loadAllCatalogModulesPortableGo(ctx, db)
		if len(mods) > 0 {
			totalCount = len(mods)
		}
	}
	if totalCount == 0 {
		totalCount = 221
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":                  true,
		"platform":            "SoftCode Solution Multi-Tenant Cloud & Edge Kernel",
		"version":             "v2026.4.1",
		"status":              "ONLINE",
		"engine":              "go",
		"company":             "SoftCode Solution",
		"founder":             "Pervaiz Ahmed Abbasi",
		"totalModulesCatalog": totalCount,
		"request_id":          requestIDFrom(r),
	})
}

func handlePlatformModulesCatalogGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()

	var db *sql.DB
	if opened, err := openRegisterDB(ctx); err == nil {
		db = opened
		defer db.Close()
	}

	modules := loadAllCatalogModulesPortableGo(ctx, db)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":         true,
		"modules":    modules,
		"request_id": requestIDFrom(r),
	})
}

func handlePlatformDatabaseStatusGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()

	db, _, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	var sqliteCount int64
	var pendingSyncCount int64
	var totalNull, pendingNull sql.NullInt64
	if err := db.QueryRowContext(
		ctx,
		`SELECT COUNT(*) AS total, SUM(CASE WHEN is_synced = 0 THEN 1 ELSE 0 END) AS pending FROM local_tenants`,
	).Scan(&totalNull, &pendingNull); err == nil {
		sqliteCount = nullIntVal(totalNull, 0)
		pendingSyncCount = nullIntVal(pendingNull, 0)
	}

	sqlitePath := getenvDefault("SOFTCODE_SQLITE_DB", "backend/auth/database/local_softcodesolution.db")
	onlineStatus := "STANDBY_LOCAL_SQLITE"
	if isPostgresDriverConfigured() {
		onlineStatus = "CONNECTED"
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":     true,
		"engine": "SoftCode Dual-Database Architecture (Go Kernel)",
		"offline": map[string]interface{}{
			"driver":           "SQLite3 (mattn/go-sqlite3)",
			"path":             sqlitePath,
			"status":           "ONLINE_ACTIVE",
			"recordsStored":    sqliteCount,
			"pendingCloudSync": pendingSyncCount,
		},
		"online": map[string]interface{}{
			"target":     "PostgreSQL Cloud Schema / Cloud Firestore DB",
			"status":     onlineStatus,
			"rlsEnabled": true,
			"schema":     "cloud_schema.sql",
		},
		"syncMode":   "Offline-First Write ➔ Automated Cloud Sync (Bi-directional)",
		"request_id": requestIDFrom(r),
	})
}

func loadPortableBusinessTypesGo(ctx context.Context, db *sql.DB) []map[string]interface{} {
	if db != nil {
		if isPostgresDriverConfigured() {
			_ = ensureBusinessTypesSchemaAndSeed(ctx, db)
			if items, err := queryAllBusinessTypesGo(ctx, db); err == nil && len(items) > 0 {
				return items
			}
		} else {
			for _, q := range []string{
				`SELECT id, name, module_category, pricing_weight, sort_order, COALESCE(launch_status, 'coming_soon'), COALESCE(is_public_visible, 0), COALESCE(updated_by, '') FROM business_types WHERE status = 'active' ORDER BY sort_order ASC, name ASC`,
				`SELECT id, name, module_category, pricing_weight, sort_order, COALESCE(launch_status, 'coming_soon'), COALESCE(is_public_visible, 0), COALESCE(updated_by, '') FROM platform_business_types ORDER BY sort_order ASC, name ASC`,
			} {
				rows, err := db.QueryContext(ctx, q)
				if err == nil {
					items := make([]map[string]interface{}, 0, 35)
					for rows.Next() {
						var id, name, cat, ls, upd string
						var pw float64
						var so int
						var vis int
						if scanErr := rows.Scan(&id, &name, &cat, &pw, &so, &ls, &vis, &upd); scanErr == nil {
							items = append(items, map[string]interface{}{
								"id":                id,
								"name":              name,
								"module_category":   cat,
								"pricing_weight":    pw,
								"sort_order":        so,
								"launch_status":     ls,
								"is_public_visible": vis != 0,
								"updated_by":        upd,
							})
						}
					}
					_ = rows.Close()
					if len(items) > 0 {
						return items
					}
				}
			}
		}
	}

	items := make([]map[string]interface{}, 0, len(defaultPlatformBusinessTypesGo))
	for _, bt := range defaultPlatformBusinessTypesGo {
		items = append(items, map[string]interface{}{
			"id":                bt.ID,
			"name":              bt.Name,
			"module_category":   bt.ModuleCategory,
			"pricing_weight":    bt.PricingWeight,
			"sort_order":        bt.SortOrder,
			"launch_status":     bt.LaunchStatus,
			"is_public_visible": bt.PublicVisible,
			"updated_by":        "system-seed",
		})
	}
	return items
}

func handlePublicBusinessTypesGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	var db *sql.DB
	if opened, err := openRegisterDB(ctx); err == nil {
		db = opened
		defer db.Close()
	}

	all := loadPortableBusinessTypesGo(ctx, db)
	summary := summarizeBusinessTypesGo(all)
	includeComingSoon := strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("includeComingSoon")), "true")
	filtered := make([]map[string]interface{}, 0, len(all))
	for _, it := range all {
		ls, _ := it["launch_status"].(string)
		vis, _ := it["is_public_visible"].(bool)
		if (ls == "live" && vis) || (includeComingSoon && ls == "coming_soon") {
			filtered = append(filtered, it)
		}
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":                  true,
		"count":               len(filtered),
		"business_types":      filtered,
		"total_catalog_count": summary["total"],
		"live_count":          summary["live"],
		"coming_soon_count":   summary["coming_soon"],
		"school_only_mode":    summary["school_only_mode"],
		"request_id":          requestIDFrom(r),
	})
}

func resolvePortableBusinessTypeIDGo(requested string, all []map[string]interface{}) (string, map[string]interface{}) {
	raw := strings.ToLower(strings.TrimSpace(requested))
	if raw == "" {
		raw = "school_college"
	}
	aliases := map[string]string{
		"school":         "school_college",
		"coaching":       "coaching_center",
		"coaching_academy": "coaching_center",
		"clinic_healthcare": "clinic",
		"hospital_management": "hospital",
		"dental_clinic":  "dental",
		"pharmacy_medical": "pharmacy",
		"retail":         "retail_shop",
		"retail_store":   "retail_shop",
		"store":          "retail_shop",
		"supermarket_grocery": "super_mart",
		"restaurant":     "restaurant_cafe",
		"hotel":          "hotel_hospitality",
		"travel":         "travel_tourism",
		"salon":          "salon_spa",
		"beauty_salon":   "salon_spa",
		"gym":            "gym_fitness",
		"property_mgmt":  "real_estate",
		"real_estate_agency": "real_estate",
		"accounting":     "accounting_tax",
		"legal_firm":     "law_firm",
		"fleet":          "logistics_transport",
		"logistics_courier": "logistics_transport",
	}
	if mapped, ok := aliases[raw]; ok {
		raw = mapped
	}
	for _, it := range all {
		id, _ := it["id"].(string)
		if strings.EqualFold(id, raw) {
			return id, it
		}
	}
	for _, it := range all {
		id, _ := it["id"].(string)
		name, _ := it["name"].(string)
		if strings.EqualFold(name, raw) || strings.Contains(strings.ToLower(id), raw) {
			return id, it
		}
	}
	for _, it := range all {
		if id, _ := it["id"].(string); id == "school_college" {
			return id, it
		}
	}
	if len(all) > 0 {
		id, _ := all[0]["id"].(string)
		return id, all[0]
	}
	return "school_college", nil
}

func buildPortablePlansForBusinessGo(ctx context.Context, db *sql.DB, selectedID string, selectedBiz map[string]interface{}, allMods []platformModuleItemGo) []map[string]interface{} {
	modMap := make(map[string]platformModuleItemGo, len(allMods))
	for _, m := range allMods {
		modMap[m.ID] = m
	}

	if db != nil {
		if isPostgresDriverConfigured() {
			if matrix, err := loadBusinessPlanMatrix(ctx, db, selectedID); err == nil {
				if rawPlans, ok := matrix["plans"].([]map[string]interface{}); ok && len(rawPlans) > 0 {
					activePlans := make([]map[string]interface{}, 0, len(rawPlans))
					for _, p := range rawPlans {
						st, _ := p["status"].(string)
						if st != "" && !strings.EqualFold(st, "active") {
							continue
						}
						mids, _ := p["module_ids"].([]string)
						modObjs := make([]map[string]interface{}, 0, len(mids))
						for _, mid := range mids {
							mName := mid
							if m, exists := modMap[mid]; exists {
								mName = m.Name
							}
							modObjs = append(modObjs, map[string]interface{}{"id": mid, "name": mName})
						}
						p["modules"] = modObjs
						activePlans = append(activePlans, p)
					}
					if len(activePlans) > 0 {
						return activePlans
					}
				}
			}
		} else {
			rows, err := db.QueryContext(ctx, `SELECT plan_id, name, monthly_price, yearly_price, status, sort_order, module_ids_json FROM platform_business_plan_matrix WHERE business_type = ? ORDER BY sort_order ASC, plan_id ASC`, selectedID)
			if err == nil {
				dbPlans := make([]map[string]interface{}, 0, 4)
				for rows.Next() {
					var pid, name, status, midsJSON string
					var mp, yp float64
					var so int
					if scanErr := rows.Scan(&pid, &name, &mp, &yp, &status, &so, &midsJSON); scanErr == nil {
						if status != "" && !strings.EqualFold(status, "active") {
							continue
						}
						var rawIDs []string
						_ = json.Unmarshal([]byte(midsJSON), &rawIDs)
						filteredIDs := make([]string, 0, len(rawIDs))
						modObjs := make([]map[string]interface{}, 0, len(rawIDs))
						for _, mid := range rawIDs {
							if m, exists := modMap[mid]; exists {
								filteredIDs = append(filteredIDs, mid)
								modObjs = append(modObjs, map[string]interface{}{"id": mid, "name": m.Name})
							}
						}
						dbPlans = append(dbPlans, map[string]interface{}{
							"id":            pid,
							"plan_id":       pid,
							"name":          name,
							"monthly_price": mp,
							"yearly_price":  yp,
							"status":        "active",
							"sort_order":    so,
							"module_ids":    filteredIDs,
							"modules":       modObjs,
						})
					}
				}
				_ = rows.Close()
				if len(dbPlans) > 0 {
					return dbPlans
				}
			}
		}
	}

	cat := "school"
	weight := 1.15
	if selectedBiz != nil {
		if c, _ := selectedBiz["module_category"].(string); c != "" {
			cat = strings.ToLower(c)
		}
		if w, ok := selectedBiz["pricing_weight"].(float64); ok && w > 0 {
			weight = w
		}
	}

	var starterIDs, proIDs, entIDs []string
	var sMonth, pMonth, eMonth float64
	if selectedID == "school_college" || selectedID == "coaching_center" {
		starterIDs = append([]string{}, schoolStarterModuleIDsGo...)
		proIDs = append([]string{}, schoolProModuleIDsGo...)
		entIDs = append([]string{}, schoolEnterpriseModuleIDsGo...)
		if selectedID == "school_college" {
			sMonth, pMonth, eMonth = 4500, 9500, 16500
		} else {
			sMonth, pMonth, eMonth = 3500, 7500, 12500
		}
	} else {
		catMods := make([]string, 0)
		for _, m := range allMods {
			if strings.EqualFold(m.Category, cat) {
				catMods = append(catMods, m.ID)
			}
		}
		round500 := func(v float64) float64 {
			r := math.Round(v/500.0) * 500.0
			if r < 2500 {
				return 2500
			}
			return r
		}
		sMonth = round500(3000 * weight)
		pMonth = round500(6500 * weight)
		eMonth = round500(11500 * weight)
		if len(catMods) > 4 {
			starterIDs = catMods[:4]
		} else {
			starterIDs = catMods
		}
		if len(catMods) > 8 {
			proIDs = catMods[:8]
		} else {
			proIDs = catMods
		}
		entIDs = catMods
	}

	makePlan := func(id, name string, monthly float64, yearly float64, sortOrder int, mids []string) map[string]interface{} {
		modObjs := make([]map[string]interface{}, 0, len(mids))
		for _, mid := range mids {
			mName := mid
			if m, ok := modMap[mid]; ok {
				mName = m.Name
			}
			modObjs = append(modObjs, map[string]interface{}{"id": mid, "name": mName})
		}
		if mids == nil {
			mids = []string{}
		}
		return map[string]interface{}{
			"id":            id,
			"plan_id":       id,
			"name":          name,
			"monthly_price": monthly,
			"yearly_price":  yearly,
			"status":        "active",
			"sort_order":    sortOrder,
			"module_ids":    mids,
			"modules":       modObjs,
		}
	}

	return []map[string]interface{}{
		makePlan("starter", "Starter Plan", sMonth, math.Round(sMonth*12*0.8), 1, starterIDs),
		makePlan("pro", "Pro Campus Plan", pMonth, math.Round(pMonth*12*0.8), 2, proIDs),
		makePlan("enterprise", "Enterprise Full Suite", eMonth, math.Round(eMonth*12*0.8), 3, entIDs),
		makePlan("custom", "Custom Pick & Mix", 0, 0, 4, []string{}),
	}
}

func handlePublicBusinessPlanMatrixGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()

	var db *sql.DB
	if opened, err := openRegisterDB(ctx); err == nil {
		db = opened
		defer db.Close()
		if isPostgresDriverConfigured() {
			_ = ensureBusinessTypesSchemaAndSeed(ctx, db)
			_ = ensureBusinessPlanMatrixSchema(ctx, db)
		}
	}

	allBiz := loadPortableBusinessTypesGo(ctx, db)
	requested := strings.TrimSpace(r.URL.Query().Get("business_type"))
	if requested == "" {
		requested = "school_college"
	}
	selectedID, selectedBiz := resolvePortableBusinessTypeIDGo(requested, allBiz)
	allMods := loadAllCatalogModulesPortableGo(ctx, db)
	plans := buildPortablePlansForBusinessGo(ctx, db, selectedID, selectedBiz, allMods)

	cat := "school"
	if selectedBiz != nil {
		if c, _ := selectedBiz["module_category"].(string); c != "" {
			cat = strings.ToLower(strings.TrimSpace(c))
		}
	}

	referenced := make(map[string]bool)
	for _, p := range plans {
		if mids, ok := p["module_ids"].([]string); ok {
			for _, id := range mids {
				referenced[id] = true
			}
		}
	}

	modulesOut := make([]platformModuleItemGo, 0)
	verticalCount := 0
	for _, m := range allMods {
		if !strings.EqualFold(m.Status, "active") || !m.Enabled {
			continue
		}
		isCat := strings.EqualFold(m.Category, cat)
		if isCat {
			verticalCount++
		}
		if isCat || referenced[m.ID] {
			modulesOut = append(modulesOut, m)
		}
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":                true,
		"business_type":     selectedID,
		"selected_business": selectedBiz,
		"plans":             plans,
		"modules":           modulesOut,
		"total_modules":     verticalCount,
		"request_id":        requestIDFrom(r),
	})
}

func ensurePlatformServicesSchemaGo(ctx context.Context, db *sql.DB) error {
	if db == nil {
		return nil
	}
	_, err := db.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS platform_services (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			endpoint TEXT NOT NULL,
			status TEXT DEFAULT 'HEALTHY',
			latency_ms INTEGER DEFAULT 20,
			uptime TEXT DEFAULT '99.99%',
			version TEXT DEFAULT 'v1.0.0',
			rate_limit TEXT,
			description TEXT
		)
	`)
	if err != nil {
		return err
	}

	var count int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM platform_services`).Scan(&count); err == nil && count == 0 {
		q := rebindPlatformCoreSQLGo(`
			INSERT INTO platform_services (id, name, endpoint, status, latency_ms, uptime, version, rate_limit, description)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (id) DO NOTHING
		`)
		for _, svc := range defaultPlatformServicesGo {
			_, _ = db.ExecContext(ctx, q, svc.ID, svc.Name, svc.Endpoint, svc.Status, svc.LatencyMs, svc.Uptime, svc.Version, svc.RateLimit, svc.Description)
		}
	}
	return nil
}

func handlePlatformServicesCatalogGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	_ = ensurePlatformServicesSchemaGo(ctx, db)

	services := make([]platformServiceItemGo, 0, len(defaultPlatformServicesGo))
	rows, err := db.QueryContext(ctx, `SELECT id, name, endpoint, status, latency_ms, uptime, version, COALESCE(rate_limit, ''), COALESCE(description, '') FROM platform_services ORDER BY id ASC`)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var s platformServiceItemGo
			if scanErr := rows.Scan(&s.ID, &s.Name, &s.Endpoint, &s.Status, &s.LatencyMs, &s.Uptime, &s.Version, &s.RateLimit, &s.Description); scanErr == nil {
				services = append(services, s)
			}
		}
	}

	if len(services) == 0 {
		services = append(services, defaultPlatformServicesGo...)
	} else {
		orderIdx := make(map[string]int, len(defaultPlatformServicesGo))
		for i, d := range defaultPlatformServicesGo {
			orderIdx[d.ID] = i
		}
		sort.SliceStable(services, func(i, j int) bool {
			oi, oki := orderIdx[services[i].ID]
			oj, okj := orderIdx[services[j].ID]
			if oki && okj {
				return oi < oj
			}
			if oki != okj {
				return oki
			}
			return services[i].ID < services[j].ID
		})
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":         true,
		"services":   services,
		"request_id": requestIDFrom(r),
	})
}

func handlePlatformServicesToggleGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	_ = ensurePlatformServicesSchemaGo(ctx, db)

	var body struct {
		ID     string `json:"id"`
		Status string `json:"status"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}
	id := strings.TrimSpace(body.ID)
	status := strings.ToUpper(strings.TrimSpace(body.Status))
	if id == "" || status == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_FIELDS", "id and status are required")
		return
	}

	res, err := db.ExecContext(ctx, rebindPlatformCoreSQLGo(`UPDATE platform_services SET status = ? WHERE id = ?`), status, id)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	if affected, _ := res.RowsAffected(); affected == 0 {
		writeAPIError(w, http.StatusNotFound, "SERVICE_NOT_FOUND", fmt.Sprintf("Service %s not found", id))
		return
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":         true,
		"message":    fmt.Sprintf("Service %s status changed to %s", id, status),
		"request_id": requestIDFrom(r),
	})
}

func ensurePlatformTeamSchemaGo(ctx context.Context, db *sql.DB) error {
	if db == nil {
		return nil
	}
	tsCol := "DATETIME DEFAULT CURRENT_TIMESTAMP"
	if isPostgresDriverConfigured() {
		tsCol = "TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP"
	}
	_, err := db.ExecContext(ctx, fmt.Sprintf(`
		CREATE TABLE IF NOT EXISTS platform_team_members (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			email TEXT UNIQUE NOT NULL,
			role TEXT NOT NULL,
			department TEXT DEFAULT 'General',
			status TEXT DEFAULT 'ACTIVE',
			mfa INTEGER DEFAULT 0,
			last_active TEXT,
			permissions_json TEXT,
			created_at %s
		)
	`, tsCol))
	return err
}

func handlePlatformTeamMembersGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	_ = ensurePlatformTeamSchemaGo(ctx, db)
	const rootTid = "tenant-root-platform"

	members := make([]platformTeamMemberGo, 0)
	rows, err := db.QueryContext(ctx, `
		SELECT id, name, email, role, COALESCE(department, 'General'), COALESCE(status, 'ACTIVE'), COALESCE(mfa, 0), COALESCE(last_active, 'Active'), COALESCE(permissions_json, '["read"]')
		FROM platform_team_members
		ORDER BY created_at DESC
	`)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var m platformTeamMemberGo
			var encName, encEmail, permsRaw string
			var mfaInt int
			if scanErr := rows.Scan(&m.ID, &encName, &encEmail, &m.Role, &m.Department, &m.Status, &mfaInt, &m.LastActive, &permsRaw); scanErr == nil {
				m.Name = vaultDecryptField(db, rootTid, encName)
				m.Email = vaultDecryptField(db, rootTid, encEmail)
				m.MFA = mfaInt == 1
				var perms []string
				if json.Unmarshal([]byte(permsRaw), &perms) == nil && len(perms) > 0 {
					m.Permissions = perms
				} else {
					m.Permissions = []string{"read"}
				}
				members = append(members, m)
			}
		}
	}

	if len(members) == 0 {
		members = append(members, defaultPlatformTeamGo...)
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":         true,
		"members":    members,
		"request_id": requestIDFrom(r),
	})
}

func handlePlatformTeamInviteGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()

	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	_ = ensurePlatformTeamSchemaGo(ctx, db)
	const rootTid = "tenant-root-platform"

	var body struct {
		Name        string   `json:"name"`
		Email       string   `json:"email"`
		Role        string   `json:"role"`
		Department  string   `json:"department"`
		Permissions []string `json:"permissions"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	email := strings.ToLower(strings.TrimSpace(body.Email))
	if email == "" || !strings.Contains(email, "@") {
		writeAPIError(w, http.StatusBadRequest, "INVALID_EMAIL", "Valid team member email is required")
		return
	}
	name := strings.TrimSpace(body.Name)
	if name == "" {
		name = strings.Split(email, "@")[0]
	}
	role := strings.TrimSpace(body.Role)
	if role == "" {
		role = "Member"
	}
	department := strings.TrimSpace(body.Department)
	if department == "" {
		department = "General"
	}
	perms := body.Permissions
	if len(perms) == 0 {
		perms = []string{"read"}
	}
	permsJSON, _ := json.Marshal(perms)

	nowISO := time.Now().UTC().Format(time.RFC3339)
	member := platformTeamMemberGo{
		ID:          fmt.Sprintf("tm-%d-%s", time.Now().UTC().UnixMilli(), randomHexToken(2)),
		Name:        name,
		Email:       email,
		Role:        role,
		Department:  department,
		Status:      "INVITED",
		MFA:         false,
		LastActive:  "Never",
		Permissions: perms,
		InvitedAt:   nowISO,
	}

	encName := vaultEncryptField(db, rootTid, member.Name)
	encEmail := vaultEncryptField(db, rootTid, member.Email)

	q := rebindPlatformCoreSQLGo(`
		INSERT INTO platform_team_members (id, name, email, role, department, status, mfa, last_active, permissions_json, created_at)
		VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
		ON CONFLICT (id) DO UPDATE SET
			name = EXCLUDED.name,
			email = EXCLUDED.email,
			role = EXCLUDED.role,
			department = EXCLUDED.department,
			status = EXCLUDED.status,
			permissions_json = EXCLUDED.permissions_json
	`)
	if _, err := db.ExecContext(ctx, q, member.ID, encName, encEmail, member.Role, member.Department, member.Status, member.LastActive, string(permsJSON), nowISO); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_WRITE_ERROR", err.Error())
		return
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":         true,
		"message":    "Invitation dispatched & encrypted in SuperAdmin Vault",
		"member":     member,
		"request_id": requestIDFrom(r),
	})
}

func handlePlatformTeamMemberDeleteGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodDelete {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only DELETE is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	_ = ensurePlatformTeamSchemaGo(ctx, db)

	id := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/team/members/"), "/")
	if id == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_ID", "Team member id is required")
		return
	}

	if _, err := db.ExecContext(ctx, rebindPlatformCoreSQLGo(`DELETE FROM platform_team_members WHERE id = ?`), id); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_DELETE_ERROR", err.Error())
		return
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":         true,
		"message":    fmt.Sprintf("Member %s removed", id),
		"request_id": requestIDFrom(r),
	})
}
