FROM node:22-bookworm-slim AS web
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.11-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 VAULT_SERVE_SPA=1
WORKDIR /app
COPY backend/requirements.txt /tmp/backend-requirements.txt
COPY fl/requirements.txt /tmp/fl-requirements.txt
RUN pip install --no-cache-dir -r /tmp/backend-requirements.txt -r /tmp/fl-requirements.txt
COPY backend/ ./backend/
COPY fl/ ./fl/
RUN pip install --no-cache-dir --no-deps -e ./fl && useradd --uid 10001 --create-home vault && mkdir /app/data && chown vault:vault /app/data
COPY --from=web /build/frontend/dist ./frontend/dist
ENV PYTHONPATH=/app/backend VAULT_DATA_DIR=/app/data
USER vault
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
