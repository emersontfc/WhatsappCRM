# ================================================================
# AgentX / WhatsCRM SaaS - Production Dockerfile
# Optimized for Debian Bookworm Slim with native FFmpeg & Baileys
# ================================================================

FROM node:22-bookworm-slim AS base

# Install system dependencies:
# - ffmpeg: audio conversion to native WhatsApp OGG Opus format
# - curl: healthcheck endpoint probes
# - ca-certificates: secure HTTPS connections to Supabase & Gemini
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    curl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Install official yt-dlp binary for admin media downloads
RUN curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
    && chmod a+rx /usr/local/bin/yt-dlp

WORKDIR /app

# Set production environment
ENV NODE_ENV=production
ENV PORT=3000

# Copy package manifests first to leverage Docker layer caching
COPY package*.json ./

# Install all dependencies (including devDependencies required for Vite build and tsx)
RUN npm ci --include=dev --ignore-scripts --no-audit --no-fund

# Copy the rest of the application code
COPY . .

# Build the frontend assets into dist/
RUN npm run build

# Ensure persistent runtime directories exist with proper permissions
RUN mkdir -p /app/uploads /app/whatsapp_sessions_data

# Persistent storage volumes for sessions and media uploads
VOLUME ["/app/uploads", "/app/whatsapp_sessions_data"]

# Expose HTTP port
EXPOSE 3000

# Stage the release identifier after the build so it does not invalidate the source layers.
ARG AGENTX_RELEASE=
ENV AGENTX_RELEASE=$AGENTX_RELEASE

# Verify the frontend and core Supabase schema before accepting a release.
HEALTHCHECK --interval=30s --timeout=8s --start-period=20s --retries=3 \
  CMD curl -fsS --max-time 7 http://localhost:3000/api/ready || exit 1

# Start the unified backend and production static server
CMD ["node", "./node_modules/tsx/dist/cli.mjs", "server.ts"]

