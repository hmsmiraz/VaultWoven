# syntax=docker/dockerfile:1
FROM python:3.13-alpine AS api-build
WORKDIR /srv
COPY backend/requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip pip install --no-compile --target=/runtime -r requirements.txt
COPY backend/api.py /runtime/

FROM python:3.13-alpine AS api
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
COPY --from=api-build /runtime /srv
WORKDIR /srv
USER 10001:10001
EXPOSE 8100
CMD ["python", "-m", "gunicorn", "--bind=0.0.0.0:8100", "--threads=4", "--preload", "api:app"]

FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 VW_CONTAINER=1
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
COPY . .
ARG NEXT_PUBLIC_TG_ID
ARG NEXT_PUBLIC_TG_HASH
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID
ARG NEXT_PUBLIC_GOOGLE_PICKER_APPROVED
RUN npm run build && cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/

FROM node:24-alpine AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone /app
WORKDIR /app
USER node
EXPOSE 3000
CMD ["node", "server.js"]
