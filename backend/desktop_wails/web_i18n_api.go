package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode"
)

var i18nLangMapGo = map[string]string{
	"en": "en", "ur": "ur", "sd": "sd", "pa": "pa-Arab", "ps": "ps",
	"skr": "skr", "bal": "bal", "ks": "ks", "ar": "ar", "fa": "fa",
	"hi": "hi", "bn": "bn", "ne": "ne", "si": "si", "zh": "zh-CN",
	"ja": "ja", "ko": "ko", "th": "th", "vi": "vi", "ms": "ms",
	"id": "id", "tl": "tl", "my": "my", "km": "km", "lo": "lo",
	"dv": "dv", "tr": "tr", "az": "az", "uz": "uz", "kk": "kk",
	"tg": "tg", "ky": "ky", "tk": "tk", "ka": "ka", "hy": "hy",
	"mn": "mn", "es": "es", "fr": "fr", "de": "de", "it": "it",
	"pt": "pt", "nl": "nl", "pl": "pl", "ru": "ru", "uk": "uk",
	"be": "be", "bg": "bg", "sr": "sr", "hr": "hr", "bs": "bs",
	"mk": "mk", "sl": "sl", "sk": "sk", "cs": "cs", "ro": "ro",
	"hu": "hu", "sv": "sv", "no": "nb", "da": "da", "fi": "fi",
	"is": "is", "el": "el", "he": "he", "lt": "lt", "lv": "lv",
	"et": "et", "sq": "sq", "mt": "mt", "ga": "ga", "sw": "sw",
	"am": "am", "so": "so", "mg": "mg", "rw": "rw",
}

var i18nMinTLangMapGo = map[string]string{
	"ur": "ur", "sd": "sd", "ps": "ps", "skr": "skr", "ks": "ks",
	"ar": "ar", "fa": "fa", "hi": "hi", "bn": "bn", "ne": "ne",
	"si": "si", "zh": "zh", "ja": "ja", "ko": "ko", "th": "th",
	"vi": "vi", "ms": "ms", "id": "id", "tl": "tl", "my": "my",
	"km": "km", "lo": "lo", "tr": "tr", "az": "az", "uz": "uz",
	"kk": "kk", "tg": "tg", "ky": "ky", "tk": "tk", "ka": "ka",
	"hy": "hy", "mn": "mn", "es": "es", "fr": "fr", "de": "de",
	"it": "it", "pt": "pt", "nl": "nl", "pl": "pl", "ru": "ru",
	"uk": "uk", "be": "be", "bg": "bg", "sr": "sr", "hr": "hr",
	"bs": "bs", "mk": "mk", "sl": "sl", "sk": "sk", "cs": "cs",
	"ro": "ro", "hu": "hu", "sv": "sv", "no": "nb", "da": "da",
	"fi": "fi", "is": "is", "el": "el", "he": "he", "lt": "lt",
	"lv": "lv", "et": "et", "sq": "sq", "mt": "mt", "ga": "ga",
	"sw": "sw", "am": "am", "so": "so", "mg": "mg", "rw": "rw",
}

var i18nNonLatinLangsGo = map[string]bool{
	"ur": true, "sd": true, "pa": true, "ps": true, "skr": true, "bal": true, "ks": true, "ar": true, "fa": true,
	"hi": true, "bn": true, "ne": true, "si": true, "zh": true, "ja": true, "ko": true, "th": true, "my": true, "km": true, "lo": true, "dv": true,
	"ru": true, "uk": true, "kk": true, "tg": true, "ky": true, "ka": true, "hy": true, "mn": true, "bg": true, "sr": true, "be": true, "mk": true,
	"el": true, "he": true, "am": true,
}

var i18nCuratedGlossaryGo = map[string]map[string]string{
	"skr": {
		"Home": "گھر", "Solutions": "سافٹ ویئر حل", "Technology": "ٹیکنالوجی",
		"How It Works": "اے کیویں کم کریندے", "Store": "پریمیم اسٹور", "About": "اساݙے بارے وچ",
		"Login": "لاگ ان", "Register": "رجسٹر کرو", "Sign In": "سائن ان",
		"Create Account": "اکاؤنٹ بݨاؤ", "Deploy Now": "ہݨ شروع کرو", "Explore Store": "اسٹور ݙیکھو",
		"Technical Support": "تکنیکی مدد", "Submit Ticket": "ٹکٹ جمع کراؤ", "Live Chat": "لائیو چیٹ",
		"Track Ticket": "ٹکٹ ٹریک کرو", "Enterprise Support": "انٹرپرائز سپورٹ",
		"Done": "مکمل", "Normal": "عام", "High": "اہم", "Urgent": "فوری",
	},
	"ks": {
		"Home": "گھر", "Solutions": "سافٹ ویئر حل", "Technology": "ٹیکنالوجی",
		"How It Works": "یہِ کِتھ کٔنہِ چُھ کٲم کَران", "Store": "پریمیم اسٹور", "About": "اسہِ متعلق",
		"Login": "لاگ ان", "Register": "رجسٹر کٔرِو", "Sign In": "سائن ان",
		"Create Account": "اکاؤنٹ بناوِو", "Deploy Now": "وونہِ شُروع کٔرِو", "Explore Store": "اسٹور وُچھِو",
		"Technical Support": "تکنیکی مدد", "Submit Ticket": "ٹکٹ جمع کٔرِو", "Live Chat": "لائیو چیٹ",
		"Track Ticket": "ٹکٹ ٹریک کٔرِو", "Enterprise Support": "انٹرپرائز سپورٹ",
		"Done": "مکمل", "Normal": "عام", "High": "اہم", "Urgent": "فوری",
	},
}

const i18nSepRawGo = "\n[[998877]]\n"

var (
	i18nSepRegexGo             = regexp.MustCompile(`\s*\[+\s*998877\s*\]+\s*`)
	i18nWordSoftCodeReGo       = regexp.MustCompile(`\bSoftCode\b`)
	i18nUnmaskBrand01ReGo      = regexp.MustCompile(`(?i)SCS\s*BRAND\s*0?1|998101`)
	i18nUnmaskBrand02ReGo      = regexp.MustCompile(`(?i)SCS\s*BRAND\s*0?2|998102`)
	i18nUnmaskBrand03ReGo      = regexp.MustCompile(`(?i)SCS\s*BRAND\s*0?3|998103`)
	i18nLatinOnlyCandidateReGo = regexp.MustCompile(`^[A-Za-z0-9\s.,!?:;'"/+&\-()]+$`)
	i18nLatinFourAlphaReGo     = regexp.MustCompile(`[A-Za-z]{4,}`)
	i18nDigitReGo              = regexp.MustCompile(`\d`)
	i18nLeftoverMaskReGo       = regexp.MustCompile(`(?i)SCS\s*BRAND|SBRAND|SXXXX|99810[123]`)
	i18nHallucinationReGo      = regexp.MustCompile(`(?i)Connor\s*O'?Brien|Pranab\s+Mukherjee`)
	i18nHallucinationSrcReGo   = regexp.MustCompile(`(?i)Connor|Mukherjee`)
	i18nPresidentReGo          = regexp.MustCompile(`(?i)\bPresident\b`)
	i18nMinTParagraphReGo      = regexp.MustCompile(`(?is)<p[^>]*>([\s\S]*?)</p>`)
	i18nIndicSixDigitsReGo     = regexp.MustCompile(`[٠-٩۰-۹]{6}`)

	i18nCacheMu          sync.RWMutex
	i18nMemoryCacheGo    = make(map[string]map[string]string)
	i18nBaselineOnceGo   sync.Once
	i18nBaselinePacksGo  map[string]map[string]string
	i18nHTTPClientGo     = &http.Client{Timeout: 9 * time.Second}
)

func registerI18nHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/i18n/translate", handleI18nTranslateGo)
	mux.HandleFunc("/api/i18n/packs/summary", handleI18nPacksSummaryGo)
	mux.HandleFunc("/api/i18n/pack/import", handleI18nPackImportGo)
	mux.HandleFunc("/api/i18n/pack/", handleI18nPackDownloadGo)
}

func ensureI18nSchemaGo(ctx context.Context, db *sql.DB) {
	if db == nil {
		return
	}
	_, _ = db.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS platform_i18n_cache (
			target_lang TEXT NOT NULL,
			source_text TEXT NOT NULL,
			translated_text TEXT NOT NULL,
			updated_at TEXT NOT NULL,
			PRIMARY KEY (target_lang, source_text)
		)
	`)
}

func loadBaselineI18nPacksGo() map[string]map[string]string {
	i18nBaselineOnceGo.Do(func() {
		out := make(map[string]map[string]string)
		candidates := []string{
			filepath.Join("frontend", "public", "i18n-core-packs.json"),
			filepath.Join("..", "frontend", "public", "i18n-core-packs.json"),
			filepath.Join("frontend", "dist", "softcode-ui", "browser", "i18n-core-packs.json"),
		}
		for _, p := range candidates {
			raw, err := os.ReadFile(p)
			if err != nil {
				continue
			}
			var wrapper struct {
				Packs map[string]map[string]string `json:"packs"`
			}
			if json.Unmarshal(raw, &wrapper) == nil && len(wrapper.Packs) > 0 {
				out = wrapper.Packs
				break
			}
			var flat map[string]map[string]string
			if json.Unmarshal(raw, &flat) == nil && len(flat) > 0 {
				out = flat
				break
			}
		}
		i18nBaselinePacksGo = out
	})
	return i18nBaselinePacksGo
}

func normalizeI18nSourceGo(text string) string {
	return strings.Join(strings.Fields(text), " ")
}

func maskI18nBrandTokensGo(text string) string {
	s := strings.ReplaceAll(text, "SoftCodeSolution", "SCSBRAND01")
	s = strings.ReplaceAll(s, "SoftCode Solution", "SCSBRAND02")
	return i18nWordSoftCodeReGo.ReplaceAllString(s, "SCSBRAND03")
}

func maskI18nBrandTokensNumericGo(text string) string {
	s := strings.ReplaceAll(text, "SoftCodeSolution", "998101")
	s = strings.ReplaceAll(s, "SoftCode Solution", "998102")
	return i18nWordSoftCodeReGo.ReplaceAllString(s, "998103")
}

func unmaskI18nBrandTokensGo(text string) string {
	normalized := i18nIndicSixDigitsReGo.ReplaceAllStringFunc(text, func(match string) string {
		var b strings.Builder
		for _, r := range match {
			if r >= 0x0660 && r <= 0x0669 {
				b.WriteRune('0' + (r - 0x0660))
			} else if r >= 0x06F0 && r <= 0x06F9 {
				b.WriteRune('0' + (r - 0x06F0))
			} else {
				b.WriteRune(r)
			}
		}
		return b.String()
	})
	s := i18nUnmaskBrand01ReGo.ReplaceAllString(normalized, "SoftCodeSolution")
	s = i18nUnmaskBrand02ReGo.ReplaceAllString(s, "SoftCode Solution")
	return i18nUnmaskBrand03ReGo.ReplaceAllString(s, "SoftCode")
}

func shouldPreferSecondaryI18nEngineGo(lang, orig, candidate string) bool {
	tr := strings.TrimSpace(candidate)
	if tr == "" {
		return true
	}
	if strings.Contains(orig, " ") && strings.EqualFold(tr, strings.TrimSpace(orig)) {
		return true
	}
	if i18nNonLatinLangsGo[lang] && i18nLatinOnlyCandidateReGo.MatchString(tr) && i18nLatinFourAlphaReGo.MatchString(tr) {
		return true
	}
	return false
}

func isCleanRegionalTranslationGo(orig, translated string) bool {
	tr := strings.TrimSpace(translated)
	if tr == "" {
		return false
	}
	if !i18nDigitReGo.MatchString(orig) && i18nDigitReGo.MatchString(tr) {
		return false
	}
	if i18nLeftoverMaskReGo.MatchString(tr) {
		return false
	}
	if i18nHallucinationReGo.MatchString(tr) && !i18nHallucinationSrcReGo.MatchString(orig) {
		return false
	}
	if i18nPresidentReGo.MatchString(tr) && !i18nPresidentReGo.MatchString(orig) {
		return false
	}
	maxLen := len(orig) + 80
	if scaled := int(float64(len(orig)) * 4.5); scaled > maxLen {
		maxLen = scaled
	}
	return len(tr) <= maxLen
}

func getI18nCachedGo(ctx context.Context, db *sql.DB, lang, sourceText string) string {
	i18nCacheMu.RLock()
	langMap := i18nMemoryCacheGo[lang]
	if langMap != nil {
		if hit, ok := langMap[sourceText]; ok && hit != "" {
			i18nCacheMu.RUnlock()
			return hit
		}
	}
	i18nCacheMu.RUnlock()

	if db != nil {
		var tr string
		err := db.QueryRowContext(
			ctx,
			rebindHybridSQL(`SELECT translated_text FROM platform_i18n_cache WHERE target_lang = ? AND source_text = ? LIMIT 1`, isPostgresDriverConfigured()),
			lang, sourceText,
		).Scan(&tr)
		if err == nil && strings.TrimSpace(tr) != "" {
			i18nCacheMu.Lock()
			if i18nMemoryCacheGo[lang] == nil {
				i18nMemoryCacheGo[lang] = make(map[string]string)
			}
			i18nMemoryCacheGo[lang][sourceText] = tr
			i18nCacheMu.Unlock()
			return tr
		}
	}

	baseline := loadBaselineI18nPacksGo()
	if pack, ok := baseline[lang]; ok {
		if hit := strings.TrimSpace(pack[sourceText]); hit != "" {
			i18nCacheMu.Lock()
			if i18nMemoryCacheGo[lang] == nil {
				i18nMemoryCacheGo[lang] = make(map[string]string)
			}
			i18nMemoryCacheGo[lang][sourceText] = hit
			i18nCacheMu.Unlock()
			return hit
		}
	}
	return ""
}

func setI18nCachedGo(ctx context.Context, db *sql.DB, lang, sourceText, translatedText string) {
	if sourceText == "" || translatedText == "" {
		return
	}
	i18nCacheMu.Lock()
	if i18nMemoryCacheGo[lang] == nil {
		i18nMemoryCacheGo[lang] = make(map[string]string)
	}
	if len(i18nMemoryCacheGo[lang]) > 6000 {
		for k := range i18nMemoryCacheGo[lang] {
			delete(i18nMemoryCacheGo[lang], k)
			break
		}
	}
	i18nMemoryCacheGo[lang][sourceText] = translatedText
	i18nCacheMu.Unlock()

	if db != nil {
		_, _ = db.ExecContext(
			ctx,
			rebindHybridSQL(`
				INSERT INTO platform_i18n_cache (target_lang, source_text, translated_text, updated_at)
				VALUES (?, ?, ?, ?)
				ON CONFLICT (target_lang, source_text) DO UPDATE SET
					translated_text = EXCLUDED.translated_text,
					updated_at = EXCLUDED.updated_at
			`, isPostgresDriverConfigured()),
			lang, sourceText, translatedText, time.Now().UTC().Format(time.RFC3339),
		)
	}
}

func fetchI18nClients5BatchGo(ctx context.Context, items []string, targetLang string) ([]string, error) {
	params := url.Values{}
	params.Set("client", "dict-chrome-ex")
	params.Set("sl", "en")
	params.Set("tl", targetLang)
	for _, it := range items {
		params.Add("q", maskI18nBrandTokensNumericGo(it))
	}
	endpoint := "https://clients5.google.com/translate_a/t?" + params.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 SoftCodeSolution-Platform/1.0")
	resp, err := i18nHTTPClientGo.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("clients5 HTTP %d", resp.StatusCode)
	}
	bodyBytes, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return nil, err
	}
	var rawArr []interface{}
	if err := json.Unmarshal(bodyBytes, &rawArr); err != nil {
		return nil, err
	}
	out := make([]string, 0, len(rawArr))
	for _, entry := range rawArr {
		raw := ""
		switch v := entry.(type) {
		case []interface{}:
			if len(v) > 0 {
				if s, ok := v[0].(string); ok {
					raw = s
				}
			}
		case string:
			raw = v
		}
		out = append(out, unmaskI18nBrandTokensGo(strings.TrimSpace(raw)))
	}
	return out, nil
}

func fetchI18nMinTBatchGo(ctx context.Context, items []string, mintLang string, useMask bool) ([]string, error) {
	var hb strings.Builder
	hb.WriteString("<div>")
	for _, s := range items {
		val := s
		if useMask {
			val = maskI18nBrandTokensGo(s)
		}
		hb.WriteString("<p>")
		hb.WriteString(html.EscapeString(val))
		hb.WriteString("</p>")
	}
	hb.WriteString("</div>")

	payload, _ := json.Marshal(map[string]string{"html": hb.String()})
	endpoint := "https://cxserver.wikimedia.org/v2/translate/en/" + url.PathEscape(mintLang) + "/MinT"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "SoftCodeSolution-Platform/1.0")

	resp, err := i18nHTTPClientGo.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("MinT HTTP %d", resp.StatusCode)
	}
	var data struct {
		Contents string `json:"contents"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 2<<20)).Decode(&data); err != nil {
		return nil, err
	}
	matches := i18nMinTParagraphReGo.FindAllStringSubmatch(data.Contents, -1)
	out := make([]string, 0, len(matches))
	for _, m := range matches {
		if len(m) >= 2 {
			out = append(out, unmaskI18nBrandTokensGo(strings.TrimSpace(html.UnescapeString(m[1]))))
		}
	}
	return out, nil
}

func fetchI18nGoogleGTXGo(ctx context.Context, query, targetLang string) (string, error) {
	endpoint := fmt.Sprintf(
		"https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=%s&dt=t&q=%s",
		url.QueryEscape(targetLang), url.QueryEscape(query),
	)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 SoftCodeSolution-Platform/1.0")
	resp, err := i18nHTTPClientGo.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("gtx HTTP %d", resp.StatusCode)
	}
	var raw []interface{}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 2<<20)).Decode(&raw); err != nil {
		return "", err
	}
	if len(raw) == 0 {
		return "", fmt.Errorf("empty gtx payload")
	}
	segs, ok := raw[0].([]interface{})
	if !ok {
		return "", fmt.Errorf("invalid gtx payload")
	}
	var out strings.Builder
	for _, seg := range segs {
		if arr, ok := seg.([]interface{}); ok && len(arr) > 0 {
			if s, ok := arr[0].(string); ok {
				out.WriteString(s)
			}
		}
	}
	return out.String(), nil
}

func fetchI18nMyMemoryGo(ctx context.Context, query, targetLang string) (string, error) {
	masked := maskI18nBrandTokensNumericGo(query)
	if len(masked) > 480 {
		return "", fmt.Errorf("text too long for MyMemory")
	}
	endpoint := fmt.Sprintf(
		"https://api.mymemory.translated.net/get?q=%s&langpair=en%%7C%s",
		url.QueryEscape(masked), url.QueryEscape(targetLang),
	)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "SoftCodeSolution-Platform/1.0")
	resp, err := i18nHTTPClientGo.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("MyMemory HTTP %d", resp.StatusCode)
	}
	var data struct {
		QuotaFinished bool `json:"quotaFinished"`
		ResponseData  struct {
			TranslatedText string `json:"translatedText"`
		} `json:"responseData"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&data); err != nil {
		return "", err
	}
	tr := strings.TrimSpace(data.ResponseData.TranslatedText)
	if tr == "" || data.QuotaFinished {
		return "", fmt.Errorf("MyMemory empty or quota exhausted")
	}
	return unmaskI18nBrandTokensGo(tr), nil
}

func trimASCIIWhitespaceSlice(items []string) []string {
	out := make([]string, len(items))
	for i, s := range items {
		out[i] = strings.TrimFunc(s, unicode.IsSpace)
	}
	return out
}

func handleI18nTranslateGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
	defer cancel()

	var body struct {
		TargetLang string   `json:"targetLang"`
		Texts      []string `json:"texts"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&body); err != nil {
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": false, "translations": map[string]string{}, "message": "Invalid JSON body"})
		return
	}

	rawLang := strings.ToLower(strings.TrimSpace(body.TargetLang))
	if rawLang == "" {
		rawLang = "en"
	}
	upstreamLang, langSupported := i18nLangMapGo[rawLang]
	if !langSupported {
		writeAPIJSON(w, http.StatusBadRequest, map[string]interface{}{"ok": false, "message": "Unsupported target language."})
		return
	}

	uniqueTexts := make([]string, 0, len(body.Texts))
	seen := make(map[string]bool)
	for _, raw := range body.Texts {
		s := normalizeI18nSourceGo(raw)
		if s == "" || len(s) > 1400 || seen[s] {
			continue
		}
		seen[s] = true
		uniqueTexts = append(uniqueTexts, s)
		if len(uniqueTexts) >= 80 {
			break
		}
	}

	result := make(map[string]string, len(uniqueTexts))
	if rawLang == "en" || len(uniqueTexts) == 0 {
		for _, t := range uniqueTexts {
			result[t] = t
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "targetLang": rawLang, "translations": result})
		return
	}

	var db *sql.DB
	if opened, err := openRegisterDB(ctx); err == nil {
		db = opened
		defer db.Close()
		ensureI18nSchemaGo(ctx, db)
	}

	glossary := i18nCuratedGlossaryGo[rawLang]
	missing := make([]string, 0)
	for _, t := range uniqueTexts {
		if glossary != nil {
			if g, ok := glossary[t]; ok && g != "" {
				result[t] = g
				continue
			}
		}
		if hit := getI18nCachedGo(ctx, db, rawLang, t); hit != "" {
			result[t] = hit
		} else {
			missing = append(missing, t)
		}
	}

	if len(missing) > 0 {
		strictRegional := rawLang == "skr" || rawLang == "ks"
		mintCode := i18nMinTLangMapGo[rawLang]
		maxChunkItems := 6
		if strictRegional {
			maxChunkItems = 8
		}

		var chunks [][]string
		var current []string
		currentLen := 0
		for _, txt := range missing {
			maskedLen := len(txt) + len(i18nSepRawGo)
			if len(current) > 0 && (len(current) >= maxChunkItems || currentLen+maskedLen > 900) {
				chunks = append(chunks, current)
				current = nil
				currentLen = 0
			}
			current = append(current, txt)
			currentLen += maskedLen
		}
		if len(current) > 0 {
			chunks = append(chunks, current)
		}

		var resMu sync.Mutex
		sem := make(chan struct{}, 3)
		var wg sync.WaitGroup

		setRes := func(k, v string) {
			resMu.Lock()
			result[k] = v
			resMu.Unlock()
		}
		hasRes := func(k string) bool {
			resMu.Lock()
			v := result[k]
			resMu.Unlock()
			return v != ""
		}

		for _, chunk := range chunks {
			ch := chunk
			wg.Add(1)
			go func() {
				defer wg.Done()
				sem <- struct{}{}
				defer func() { <-sem }()

				deferredC5 := make(map[string]string)

				if !strictRegional {
					if parts, err := fetchI18nClients5BatchGo(ctx, ch, upstreamLang); err == nil && len(parts) == len(ch) {
						for idx, orig := range ch {
							cand := strings.TrimSpace(parts[idx])
							if cand != "" {
								if mintCode != "" && shouldPreferSecondaryI18nEngineGo(rawLang, orig, cand) {
									deferredC5[orig] = cand
								} else {
									setRes(orig, cand)
									setI18nCachedGo(ctx, db, rawLang, orig, cand)
								}
							}
						}
					}
				}

				if mintCode != "" {
					var remMinT []string
					for _, orig := range ch {
						if !hasRes(orig) {
							remMinT = append(remMinT, orig)
						}
					}
					if len(remMinT) > 0 {
						if parts, err := fetchI18nMinTBatchGo(ctx, remMinT, mintCode, !strictRegional); err == nil && len(parts) == len(remMinT) {
							for idx, orig := range remMinT {
								cand := strings.TrimSpace(parts[idx])
								valid := cand != ""
								if strictRegional {
									valid = isCleanRegionalTranslationGo(orig, cand)
								}
								if valid {
									setRes(orig, cand)
									setI18nCachedGo(ctx, db, rawLang, orig, cand)
								}
							}
						}
					}
				}

				if !strictRegional {
					var remGtx []string
					for _, orig := range ch {
						if !hasRes(orig) {
							remGtx = append(remGtx, orig)
						}
					}
					if len(remGtx) > 0 {
						masked := make([]string, len(remGtx))
						for i, s := range remGtx {
							masked[i] = maskI18nBrandTokensNumericGo(s)
						}
						if rawGtx, err := fetchI18nGoogleGTXGo(ctx, strings.Join(masked, i18nSepRawGo), upstreamLang); err == nil {
							splitParts := i18nSepRegexGo.Split(rawGtx, -1)
							if len(splitParts) == len(remGtx) {
								allNonEmpty := true
								for i := range splitParts {
									splitParts[i] = unmaskI18nBrandTokensGo(strings.TrimSpace(splitParts[i]))
									if splitParts[i] == "" {
										allNonEmpty = false
										break
									}
								}
								if allNonEmpty {
									for idx, orig := range remGtx {
										setRes(orig, splitParts[idx])
										setI18nCachedGo(ctx, db, rawLang, orig, splitParts[idx])
									}
								}
							}
						}
					}
				}

				if strictRegional {
					var remStrict []string
					for _, orig := range ch {
						if !hasRes(orig) {
							remStrict = append(remStrict, orig)
						}
					}
					if len(remStrict) > 0 {
						if urParts, err := fetchI18nClients5BatchGo(ctx, remStrict, "ur"); err == nil && len(urParts) == len(remStrict) {
							for idx, orig := range remStrict {
								cand := strings.TrimSpace(urParts[idx])
								if cand != "" {
									setRes(orig, cand)
									setI18nCachedGo(ctx, db, rawLang, orig, cand)
								}
							}
						}
					}
				}

				for _, orig := range ch {
					if hasRes(orig) {
						continue
					}
					if !strictRegional {
						if c5, err := fetchI18nClients5BatchGo(ctx, []string{orig}, upstreamLang); err == nil && len(c5) > 0 && strings.TrimSpace(c5[0]) != "" {
							cand := strings.TrimSpace(c5[0])
							setRes(orig, cand)
							setI18nCachedGo(ctx, db, rawLang, orig, cand)
							continue
						}
						if mintCode != "" {
							if mp, err := fetchI18nMinTBatchGo(ctx, []string{orig}, mintCode, true); err == nil && len(mp) > 0 && strings.TrimSpace(mp[0]) != "" {
								cand := strings.TrimSpace(mp[0])
								setRes(orig, cand)
								setI18nCachedGo(ctx, db, rawLang, orig, cand)
								continue
							}
						}
						if rawSingle, err := fetchI18nGoogleGTXGo(ctx, maskI18nBrandTokensNumericGo(orig), upstreamLang); err == nil {
							cleaned := unmaskI18nBrandTokensGo(strings.TrimSpace(rawSingle))
							if cleaned != "" {
								setRes(orig, cleaned)
								setI18nCachedGo(ctx, db, rawLang, orig, cleaned)
								continue
							}
						}
						if rawLang != "pa" && rawLang != "bal" {
							if mm, err := fetchI18nMyMemoryGo(ctx, orig, upstreamLang); err == nil && mm != "" {
								setRes(orig, mm)
								setI18nCachedGo(ctx, db, rawLang, orig, mm)
								continue
							}
						}
					} else {
						if ur, err := fetchI18nClients5BatchGo(ctx, []string{orig}, "ur"); err == nil && len(ur) > 0 && strings.TrimSpace(ur[0]) != "" {
							cand := strings.TrimSpace(ur[0])
							setRes(orig, cand)
							setI18nCachedGo(ctx, db, rawLang, orig, cand)
							continue
						}
					}

					if fallback, ok := deferredC5[orig]; ok && fallback != "" {
						setRes(orig, fallback)
						setI18nCachedGo(ctx, db, rawLang, orig, fallback)
						continue
					}
					setRes(orig, orig)
				}
			}()
		}
		wg.Wait()
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":           true,
		"targetLang":   rawLang,
		"translations": result,
		"request_id":   requestIDFrom(r),
	})
}

func handleI18nPacksSummaryGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	baseline := loadBaselineI18nPacksGo()
	packs := make(map[string]map[string]interface{}, len(i18nLangMapGo))

	i18nCacheMu.RLock()
	for lang := range i18nLangMapGo {
		if lang == "en" {
			continue
		}
		best := len(i18nCuratedGlossaryGo[lang])
		if bLen := len(baseline[lang]); bLen > best {
			best = bLen
		}
		if mLen := len(i18nMemoryCacheGo[lang]); mLen > best {
			best = mLen
		}
		packs[lang] = map[string]interface{}{"count": best}
	}
	i18nCacheMu.RUnlock()

	if db, err := openRegisterDB(ctx); err == nil {
		defer db.Close()
		ensureI18nSchemaGo(ctx, db)
		rows, qErr := db.QueryContext(ctx, `SELECT target_lang, COUNT(*) AS cnt, MAX(updated_at) AS last_updated FROM platform_i18n_cache GROUP BY target_lang`)
		if qErr == nil {
			defer rows.Close()
			for rows.Next() {
				var lang, lastUpdated string
				var cnt int
				if scanErr := rows.Scan(&lang, &cnt, &lastUpdated); scanErr == nil {
					l := strings.ToLower(strings.TrimSpace(lang))
					if _, exists := i18nLangMapGo[l]; !exists || l == "en" {
						continue
					}
					best := cnt
					if cur, ok := packs[l]; ok {
						if prev, ok2 := cur["count"].(int); ok2 && prev > best {
							best = prev
						}
					}
					var upd interface{}
					if strings.TrimSpace(lastUpdated) != "" {
						upd = lastUpdated
					}
					packs[l] = map[string]interface{}{
						"count":     best,
						"updatedAt": upd,
					}
				}
			}
		}
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":         true,
		"packs":      packs,
		"request_id": requestIDFrom(r),
	})
}

func handleI18nPackDownloadGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	rawLang := strings.ToLower(strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/i18n/pack/"), "/"))
	if _, ok := i18nLangMapGo[rawLang]; !ok {
		writeAPIJSON(w, http.StatusBadRequest, map[string]interface{}{"ok": false, "message": "Unsupported language."})
		return
	}
	if rawLang == "en" {
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "targetLang": "en", "count": 0, "translations": map[string]string{}})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	translations := make(map[string]string)
	baseline := loadBaselineI18nPacksGo()
	for k, v := range baseline[rawLang] {
		translations[k] = v
	}

	if db, err := openRegisterDB(ctx); err == nil {
		defer db.Close()
		ensureI18nSchemaGo(ctx, db)
		rows, qErr := db.QueryContext(ctx, rebindHybridSQL(`SELECT source_text, translated_text FROM platform_i18n_cache WHERE target_lang = ?`, isPostgresDriverConfigured()), rawLang)
		if qErr == nil {
			defer rows.Close()
			for rows.Next() {
				var src, tr string
				if scanErr := rows.Scan(&src, &tr); scanErr == nil && src != "" && tr != "" {
					translations[src] = tr
				}
			}
		}
	}

	i18nCacheMu.RLock()
	for k, v := range i18nMemoryCacheGo[rawLang] {
		translations[k] = v
	}
	i18nCacheMu.RUnlock()

	for k, v := range i18nCuratedGlossaryGo[rawLang] {
		translations[k] = v
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":           true,
		"targetLang":   rawLang,
		"count":        len(translations),
		"translations": translations,
		"request_id":   requestIDFrom(r),
	})
}

func handleI18nPackImportGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()

	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureI18nSchemaGo(ctx, db)

	var body struct {
		TargetLang   string            `json:"targetLang"`
		Translations map[string]string `json:"translations"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<20)).Decode(&body); err != nil {
		writeAPIJSON(w, http.StatusBadRequest, map[string]interface{}{"ok": false, "message": "Invalid translations payload."})
		return
	}

	rawLang := strings.ToLower(strings.TrimSpace(body.TargetLang))
	if _, supported := i18nLangMapGo[rawLang]; !supported || rawLang == "en" {
		writeAPIJSON(w, http.StatusBadRequest, map[string]interface{}{"ok": false, "message": "Unsupported target language."})
		return
	}
	if body.Translations == nil {
		writeAPIJSON(w, http.StatusBadRequest, map[string]interface{}{"ok": false, "message": "Invalid translations payload."})
		return
	}

	imported := 0
	for k, v := range body.Translations {
		src := normalizeI18nSourceGo(k)
		tr := strings.TrimSpace(v)
		if src == "" || tr == "" || len(src) > 1400 {
			continue
		}
		if getI18nCachedGo(ctx, db, rawLang, src) == "" {
			setI18nCachedGo(ctx, db, rawLang, src, tr)
			imported++
		}
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":         true,
		"targetLang": rawLang,
		"imported":   imported,
		"request_id": requestIDFrom(r),
	})
}
