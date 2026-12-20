FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS frontend
WORKDIR /web
ENV NEXT_TELEMETRY_DISABLED=1
COPY web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM python:3.13-slim-bookworm@sha256:e7eb637a371cde6969075753238611dfda78dc9eeea4b5790708ebf4f1addee7
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 SECURE_COOKIE=1 DISABLE_DOCS=1 PORT=8000
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m roster
COPY api/ ./api/
COPY alembic.ini .
COPY --from=frontend /web/out ./web/out
USER roster
EXPOSE 8000
HEALTHCHECK --interval=30s --start-period=30s CMD python -c "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:'+os.environ['PORT']+'/api/health',timeout=5)"
CMD ["sh","-ec","case \"$DATABASE_URL\" in postgres://*|postgresql://*|postgresql+psycopg://*) ;; *) echo 'Set DATABASE_URL to a persistent PostgreSQL database' >&2; exit 1 ;; esac; alembic upgrade head && python -m api.seed && exec uvicorn api.main:app --host 0.0.0.0 --port \"$PORT\" --no-server-header"]
