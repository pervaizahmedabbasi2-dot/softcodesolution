package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

func isValidBusinessLaunchStatusGo(status string) bool {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "live", "coming_soon", "hidden":
		return true
	default:
		return false
	}
}

// SCS_OFFICIAL_BUSINESS_TYPES_API_V1 + STEP S1 (School-Only Launch Mode, ZERO deletion)
func ensureBusinessTypesSchemaAndSeed(ctx context.Context, db *sql.DB) error {
	_, err := db.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS business_types (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  module_category TEXT NOT NULL,
  pricing_weight NUMERIC(6,2) NOT NULL DEFAULT 1.00 CHECK (pricing_weight > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','archived')),
  launch_status TEXT NOT NULL DEFAULT 'coming_soon' CHECK (launch_status IN ('live','coming_soon','hidden')),
  is_public_visible BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE business_types ADD COLUMN IF NOT EXISTS launch_status TEXT NOT NULL DEFAULT 'coming_soon';
ALTER TABLE business_types ADD COLUMN IF NOT EXISTS is_public_visible BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE business_types ADD COLUMN IF NOT EXISTS updated_by TEXT;

CREATE TABLE IF NOT EXISTS business_type_aliases (
  alias TEXT PRIMARY KEY,
  business_type_id TEXT NOT NULL REFERENCES business_types(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO business_types
  (id, name, module_category, pricing_weight, status, launch_status, is_public_visible, sort_order)
VALUES
  ('accounting_tax',        'Accounting & Tax Services',        'accounting_tax',        1.00, 'active', 'coming_soon', FALSE, 10),
  ('agriculture',           'Agriculture & Farming',            'agriculture',           1.00, 'active', 'coming_soon', FALSE, 20),
  ('auto_workshop',         'Auto Workshop & Garage',           'auto_workshop',         1.00, 'active', 'coming_soon', FALSE, 30),
  ('clinic',                'Clinic / Healthcare Center',       'clinic',                1.10, 'active', 'coming_soon', FALSE, 40),
  ('hospital',              'Hospital Management',              'clinic',                1.30, 'active', 'coming_soon', FALSE, 50),
  ('dental',                'Dental Clinic',                    'dental',                1.05, 'active', 'coming_soon', FALSE, 60),
  ('pharmacy',              'Pharmacy & Medical Store',         'pharmacy',              1.05, 'active', 'coming_soon', FALSE, 70),
  ('school_college',        'School / College Management',      'school',                1.15, 'active', 'live',        TRUE,  80),
  ('coaching_center',       'Coaching & Training Center',       'school',                0.95, 'active', 'coming_soon', FALSE, 90),
  ('ecommerce',             'eCommerce / Online Store',         'ecommerce',             1.05, 'active', 'coming_soon', FALSE, 100),
  ('retail_shop',           'Retail Shop / General Store',      'store',                 1.00, 'active', 'coming_soon', FALSE, 110),
  ('super_mart',            'Super Mart & Grocery',             'store',                 1.10, 'active', 'coming_soon', FALSE, 120),
  ('wholesale_distribution','Wholesale & Distribution',        'store',                 1.10, 'active', 'coming_soon', FALSE, 130),
  ('restaurant_cafe',       'Restaurant & Cafe',                'restaurant',            1.10, 'active', 'coming_soon', FALSE, 140),
  ('hotel_hospitality',     'Hotel & Hospitality',              'hotel',                 1.15, 'active', 'coming_soon', FALSE, 150),
  ('travel_tourism',        'Travel & Tourism',                 'travel',                1.15, 'active', 'coming_soon', FALSE, 160),
  ('salon_spa',             'Beauty Salon & Spa',               'salon',                 1.00, 'active', 'coming_soon', FALSE, 170),
  ('gym_fitness',           'Gym & Fitness Center',             'gym',                   0.95, 'active', 'coming_soon', FALSE, 180),
  ('real_estate',           'Property & Real Estate',           'real_estate',           1.10, 'active', 'coming_soon', FALSE, 190),
  ('construction',          'Construction Business',            'construction',          1.10, 'active', 'coming_soon', FALSE, 200),
  ('manufacturing',         'Manufacturing & Factory',          'manufacturing',         1.20, 'active', 'coming_soon', FALSE, 210),
  ('logistics_transport',   'Logistics & Transport',            'logistics',             1.10, 'active', 'coming_soon', FALSE, 220),
  ('event_management',      'Event Management',                 'event_management',      1.00, 'active', 'coming_soon', FALSE, 230),
  ('hr_payroll',            'HR & Payroll Services',            'hr_recruitment',        1.00, 'active', 'coming_soon', FALSE, 240),
  ('recruitment_agency',    'Recruitment Agency',               'hr_recruitment',        1.00, 'active', 'coming_soon', FALSE, 250),
  ('law_firm',              'Legal Firm / Law Office',          'law_firm',              1.00, 'active', 'coming_soon', FALSE, 260),
  ('ngo_nonprofit',         'NGO / Nonprofit Organization',     'ngo',                   0.95, 'active', 'coming_soon', FALSE, 270),
  ('professional_services', 'Professional Services',            'professional_services', 1.00, 'active', 'coming_soon', FALSE, 280),
  ('software_it',           'Software & IT Services',           'professional_services', 1.10, 'active', 'coming_soon', FALSE, 290),
  ('home_services',         'Home & Maintenance Services',      'services',              0.95, 'active', 'coming_soon', FALSE, 300),
  ('security_services',     'Security Services',                'security',              1.00, 'active', 'coming_soon', FALSE, 310),
  ('cleaning_services',     'Cleaning Services',                'services',              0.95, 'active', 'coming_soon', FALSE, 320),
  ('media_marketing',       'Media & Marketing Agency',         'communication',         1.00, 'active', 'coming_soon', FALSE, 330),
  ('telecom_communication', 'Telecom & Communication',          'communication',         1.05, 'active', 'coming_soon', FALSE, 340),
  ('other_business',        'Other Business Type',              'business',              1.00, 'active', 'coming_soon', FALSE, 350)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  module_category = EXCLUDED.module_category,
  pricing_weight = EXCLUDED.pricing_weight,
  status = EXCLUDED.status,
  sort_order = EXCLUDED.sort_order,
  updated_at = now();

UPDATE business_types
SET launch_status = 'live', is_public_visible = TRUE
WHERE id = 'school_college' AND updated_by IS NULL;

INSERT INTO business_type_aliases (alias, business_type_id)
VALUES
  ('accounting',       'accounting_tax'),
  ('fleet',            'logistics_transport'),
  ('general_store',    'retail_shop'),
  ('gym',              'gym_fitness'),
  ('hotel',            'hotel_hospitality'),
  ('hotel_rental',     'hotel_hospitality'),
  ('hr_recruitment',   'recruitment_agency'),
  ('legal_firm',       'law_firm'),
  ('other',            'other_business'),
  ('property_mgmt',    'real_estate'),
  ('restaurant',       'restaurant_cafe'),
  ('retail',           'retail_shop'),
  ('salon',            'salon_spa'),
  ('school',           'school_college'),
  ('software',         'software_it'),
  ('store',            'retail_shop'),
  ('travel',           'travel_tourism'),
  ('wholesale',        'wholesale_distribution')
ON CONFLICT (alias) DO UPDATE SET
  business_type_id = EXCLUDED.business_type_id;`)
	return err
}

func summarizeBusinessTypesGo(items []map[string]interface{}) map[string]interface{} {
	liveCount, comingCount, hiddenCount := 0, 0, 0
	onlySchool := false
	lastLiveID := ""
	for _, it := range items {
		ls, _ := it["launch_status"].(string)
		vis, _ := it["is_public_visible"].(bool)
		id, _ := it["id"].(string)
		if ls == "live" && vis {
			liveCount++
			lastLiveID = id
		} else if ls == "hidden" {
			hiddenCount++
		} else {
			comingCount++
		}
	}
	if liveCount == 1 && lastLiveID == "school_college" {
		onlySchool = true
	}
	return map[string]interface{}{
		"total":            len(items),
		"live":             liveCount,
		"coming_soon":      comingCount,
		"hidden":           hiddenCount,
		"school_only_mode": onlySchool,
	}
}

func queryAllBusinessTypesGo(ctx context.Context, db *sql.DB) ([]map[string]interface{}, error) {
	rows, err := db.QueryContext(ctx, `
SELECT
  id,
  name,
  module_category,
  pricing_weight::float8,
  sort_order,
  COALESCE(launch_status, 'coming_soon'),
  COALESCE(is_public_visible, FALSE),
  COALESCE(updated_by, '')
FROM business_types
WHERE status='active'
ORDER BY sort_order, name
`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]map[string]interface{}, 0, 35)
	for rows.Next() {
		var id, name, moduleCategory, launchStatus, updatedBy string
		var pricingWeight float64
		var sortOrder int
		var isPublicVisible bool
		if err := rows.Scan(&id, &name, &moduleCategory, &pricingWeight, &sortOrder, &launchStatus, &isPublicVisible, &updatedBy); err != nil {
			return nil, err
		}
		items = append(items, map[string]interface{}{
			"id":                id,
			"name":              name,
			"module_category":   moduleCategory,
			"pricing_weight":    pricingWeight,
			"sort_order":        sortOrder,
			"launch_status":     launchStatus,
			"is_public_visible": isPublicVisible,
			"updated_by":        updatedBy,
		})
	}
	return items, rows.Err()
}

func handlePublicBusinessTypes(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)

	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "db_failed", "Database connection failed")
		return
	}
	defer db.Close()

	if err := ensureBusinessTypesSchemaAndSeed(ctx, db); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "business_types_schema_failed", err.Error())
		return
	}

	all, err := queryAllBusinessTypesGo(ctx, db)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "business_types_failed", "Could not load business types")
		return
	}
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
		"request_id":          requestID,
	})
}

func handleSuperAdminBusinessTypesGo(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensureBusinessTypesSchemaAndSeed(ctx, db)

	all, err := queryAllBusinessTypesGo(ctx, db)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_QUERY_ERROR", err.Error())
		return
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":             true,
		"count":          len(all),
		"business_types": all,
		"summary":        summarizeBusinessTypesGo(all),
	})
}

func handleSuperAdminBusinessTypesSubGo(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, user, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensureBusinessTypesSchemaAndSeed(ctx, db)

	sub := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/superadmin/business-types/"), "/")
	if sub == "preset" && r.Method == http.MethodPost {
		var body struct {
			Mode string `json:"mode"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
			return
		}
		mode := strings.ToLower(strings.TrimSpace(body.Mode))
		if mode != "school_only" && mode != "enable_all" {
			writeAPIError(w, http.StatusBadRequest, "INVALID_PRESET_MODE", "mode must be school_only or enable_all")
			return
		}
		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_TX_ERROR", err.Error())
			return
		}
		if mode == "school_only" {
			_, err = tx.ExecContext(ctx, `
				UPDATE business_types
				SET launch_status = CASE WHEN id = 'school_college' THEN 'live' ELSE 'coming_soon' END,
				    is_public_visible = CASE WHEN id = 'school_college' THEN TRUE ELSE FALSE END,
				    updated_by = $1,
				    updated_at = now()
			`, user.Email)
		} else {
			_, err = tx.ExecContext(ctx, `
				UPDATE business_types
				SET launch_status = 'live',
				    is_public_visible = TRUE,
				    updated_by = $1,
				    updated_at = now()
			`, user.Email)
		}
		if err != nil {
			_ = tx.Rollback()
			writeAPIError(w, http.StatusInternalServerError, "DB_WRITE_ERROR", err.Error())
			return
		}
		if err := tx.Commit(); err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_TX_ERROR", err.Error())
			return
		}
		all, _ := queryAllBusinessTypesGo(ctx, db)
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":             true,
			"mode":           mode,
			"business_types": all,
			"summary":        summarizeBusinessTypesGo(all),
		})
		return
	}

	parts := strings.Split(sub, "/")
	if len(parts) == 2 && parts[1] == "launch-status" && r.Method == http.MethodPut {
		var body struct {
			LaunchStatus string `json:"launch_status"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
			return
		}
		ls := strings.ToLower(strings.TrimSpace(body.LaunchStatus))
		if !isValidBusinessLaunchStatusGo(ls) {
			writeAPIError(w, http.StatusBadRequest, "INVALID_LAUNCH_STATUS", "launch_status must be live, coming_soon, or hidden")
			return
		}
		res, err := db.ExecContext(ctx, `
			UPDATE business_types
			SET launch_status = $1,
			    is_public_visible = $2,
			    updated_by = $3,
			    updated_at = now()
			WHERE id = $4
		`, ls, ls == "live", user.Email, parts[0])
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_WRITE_ERROR", err.Error())
			return
		}
		affected, _ := res.RowsAffected()
		if affected == 0 {
			writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Business vertical not found")
			return
		}
		all, _ := queryAllBusinessTypesGo(ctx, db)
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":            true,
			"id":            parts[0],
			"launch_status": ls,
			"summary":       summarizeBusinessTypesGo(all),
		})
		return
	}

	writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Unknown business-types route")
}

func registerBusinessTypesLaunchRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/superadmin/business-types", handleSuperAdminBusinessTypesGo)
	mux.HandleFunc("/api/superadmin/business-types/", handleSuperAdminBusinessTypesSubGo)
}
