# ──────────────────────────────────────────────
# Stage 1: build the React SPA
# ──────────────────────────────────────────────
FROM node:20-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ──────────────────────────────────────────────
# Stage 2: Python backend serving SPA + API
# ──────────────────────────────────────────────
FROM python:3.11-slim AS backend
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Bring in the compiled SPA from the frontend stage.
COPY --from=frontend /frontend/dist ./frontend/dist

EXPOSE 7860

# Render injects PORT at runtime; local/Docker Compose falls back to 7860.
HEALTHCHECK CMD curl -f "http://localhost:${PORT:-7860}/health" || exit 1

CMD ["sh", "-c", "uvicorn api.main:app --host 0.0.0.0 --port ${PORT:-7860}"]
