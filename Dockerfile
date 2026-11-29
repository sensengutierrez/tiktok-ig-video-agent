FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production DATA_DIR=/app/data MUSIC_DIR=/app/music
# Render free has 512 MB RAM: cap the JS heap, use fewer malloc arenas and worker threads.
ENV NODE_OPTIONS=--max-old-space-size=192 MALLOC_ARENA_MAX=2 UV_THREADPOOL_SIZE=2
RUN mkdir -p /app/data /app/music
EXPOSE 8787
CMD ["npm", "start"]
