# SoftCodeSolution Enterprise — Go-First Production Multi-Stage Dockerfile
# Serves Angular 21 static SPA + Pure Go HTTP/WebSocket Backend (Zero Node.js in final runtime)

# ------------------------------------------------------------------------------
# Stage 1: Angular 21 Production Frontend Build
# ------------------------------------------------------------------------------
FROM node:22-bookworm-slim AS frontend-builder
WORKDIR /build

COPY package.json package-lock.json* ./
COPY frontend/package.json frontend/package-lock.json* ./frontend/
RUN if [ -f package-lock.json ]; then npm ci --legacy-peer-deps; else npm install --legacy-peer-deps --no-audit --no-fund; fi && \
    if [ -f frontend/package.json ] && [ ! -d frontend/node_modules ]; then cd frontend && (npm ci --legacy-peer-deps || npm install --legacy-peer-deps --no-audit --no-fund); fi

COPY frontend ./frontend
RUN npm run build

# ------------------------------------------------------------------------------
# Stage 2: Go 1.27+ Enterprise Backend Binary Build
# ------------------------------------------------------------------------------
FROM golang:bookworm AS go-builder
WORKDIR /build

ENV GOTOOLCHAIN=auto \
    CGO_ENABLED=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    pkg-config \
    libgtk-3-dev \
    libwebkit2gtk-4.1-dev && \
    rm -rf /var/lib/apt/lists/*

COPY go.mod go.sum ./
RUN go mod download

COPY backend ./backend
RUN go build -tags webkit2_41 -ldflags="-s -w" -o /out/softcode-server ./backend/desktop_wails

# ------------------------------------------------------------------------------
# Stage 3: Minimal Production Runtime (Go Binary Only — No Node.js)
# ------------------------------------------------------------------------------
FROM debian:bookworm-slim AS runtime
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    libgtk-3-0 \
    libwebkit2gtk-4.1-0 \
    sqlite3 \
    tzdata && \
    rm -rf /var/lib/apt/lists/* && \
    mkdir -p /app/logs /app/backend/auth/database /app/backend/backup/data /app/backend/guardian/data

COPY --from=go-builder /out/softcode-server /app/softcode-server
COPY --from=frontend-builder /build/dist/softcode-ui/browser /app/dist/softcode-ui/browser
COPY backend/auth/database/*.sql /app/backend/auth/database/
COPY backend/softcodesolution_platform/platform_schema.sql /app/backend/softcodesolution_platform/platform_schema.sql
COPY backend/school_business/school_postgres_schema.sql /app/backend/school_business/school_postgres_schema.sql

ENV PORT=3000 \
    GO_ENV=production \
    SOFTCODE_WEB_ONLY=1 \
    SOFTCODE_LICENSE_REQUIRED=false \
    SOFTCODE_SQLITE_DB=/app/backend/auth/database/local_softcodesolution.db \
    SCS_BACKUP_ROOT=/app/backend/backup/data \
    SCS_ALLOWED_ORIGIN=*

EXPOSE 3000

CMD ["/app/softcode-server"]
