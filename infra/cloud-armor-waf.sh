#!/usr/bin/env bash
# Ready-to-run Google Cloud Armor Edge WAF + Adaptive L7 DDoS Protection Policy
# Usage:
#   PROJECT_ID="your-gcp-project" BACKEND_SERVICE="softcodesolution-backend" bash infra/cloud-armor-waf.sh

set -euo pipefail

PROJECT_ID="${PROJECT_ID:?Set PROJECT_ID}"
POLICY_NAME="${POLICY_NAME:-softcodesolution-edge-waf}"
BACKEND_SERVICE="${BACKEND_SERVICE:-softcodesolution-backend}"

gcloud compute security-policies create "$POLICY_NAME" \
  --project="$PROJECT_ID" \
  --description="SoftCodeSolution L7 DDoS + OWASP WAF + Auth Rate Limiting" || true

# Enable Adaptive Protection (ML-based L7 DDoS absorption at Google edge)
gcloud compute security-policies update "$POLICY_NAME" \
  --project="$PROJECT_ID" \
  --enable-layer7-ddos-defense \
  --layer7-ddos-defense-rule-visibility=STANDARD

# Rule 1000: Block SQL injection patterns at the edge
gcloud compute security-policies rules create 1000 \
  --project="$PROJECT_ID" \
  --security-policy="$POLICY_NAME" \
  --expression="evaluatePreconfiguredExpr('sqli-v33-stable')" \
  --action=deny-403 \
  --description="Block SQLi attacks" || true

# Rule 1100: Block XSS patterns at the edge
gcloud compute security-policies rules create 1100 \
  --project="$PROJECT_ID" \
  --security-policy="$POLICY_NAME" \
  --expression="evaluatePreconfiguredExpr('xss-v33-stable')" \
  --action=deny-403 \
  --description="Block XSS attacks" || true

# Rule 1200: Block known vulnerability scanner / automated exploit User-Agents
gcloud compute security-policies rules create 1200 \
  --project="$PROJECT_ID" \
  --security-policy="$POLICY_NAME" \
  --expression="request.headers['user-agent'].matches('(?i)(sqlmap|nikto|hydra|burpsuite|gobuster|dirbuster|masscan|nmap|acunetix|nessus|zgrab)')" \
  --action=deny-403 \
  --description="Block automated security scanners" || true

# Rule 2000: Strict edge rate limit on login & register (NAT / school Wi-Fi friendly: 120 req/min/IP)
gcloud compute security-policies rules create 2000 \
  --project="$PROJECT_ID" \
  --security-policy="$POLICY_NAME" \
  --expression="request.path.matches('^/api/(auth/(login|register)|login)')" \
  --action=throttle \
  --rate-limit-threshold-count=120 \
  --rate-limit-threshold-interval-sec=60 \
  --conform-action=allow \
  --exceed-action=deny-429 \
  --enforce-on-key=IP \
  --description="Edge throttle on auth login/register" || true

# Rule 2100: Edge rate limit on anti-bot challenge endpoint (240 req/min/IP)
gcloud compute security-policies rules create 2100 \
  --project="$PROJECT_ID" \
  --security-policy="$POLICY_NAME" \
  --expression="request.path == '/api/auth/challenge'" \
  --action=throttle \
  --rate-limit-threshold-count=240 \
  --rate-limit-threshold-interval-sec=60 \
  --conform-action=allow \
  --exceed-action=deny-429 \
  --enforce-on-key=IP \
  --description="Edge throttle on PoW challenge endpoint" || true

# Rule 2200: Global API flood ban (1000 req/min/IP -> temporary 5 min edge ban)
gcloud compute security-policies rules create 2200 \
  --project="$PROJECT_ID" \
  --security-policy="$POLICY_NAME" \
  --expression="request.path.startsWith('/api/')" \
  --action=rate-based-ban \
  --rate-limit-threshold-count=1000 \
  --rate-limit-threshold-interval-sec=60 \
  --ban-duration-sec=300 \
  --conform-action=allow \
  --exceed-action=deny-429 \
  --enforce-on-key=IP \
  --description="Temporary ban for abusive API floods" || true

# Attach policy to external HTTPS Load Balancer backend service
gcloud compute backend-services update "$BACKEND_SERVICE" \
  --project="$PROJECT_ID" \
  --global \
  --security-policy="$POLICY_NAME"

echo "Cloud Armor policy '$POLICY_NAME' applied to backend '$BACKEND_SERVICE'."
