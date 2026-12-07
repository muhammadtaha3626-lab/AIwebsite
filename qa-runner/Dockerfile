# Dedicated Playwright QA execution environment.
# n8n coordinates jobs; do not run long browser QA inside Next.js Route Handlers.
FROM mcr.microsoft.com/playwright:v1.58.2-jammy

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY src ./src
COPY README.md ./

ENV PORT=8090
ENV NODE_ENV=production
EXPOSE 8090

CMD ["node", "src/server.mjs"]
