FROM node:22-alpine
RUN apk add --no-cache openssl
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . ./
RUN npx prisma generate && npm run build
CMD npx prisma migrate deploy && node dist/main
