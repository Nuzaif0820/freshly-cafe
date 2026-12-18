FROM node:24-alpine

WORKDIR /app
COPY package.json ./
COPY server.js ./
COPY src ./src
COPY apps ./apps
COPY public ./public

ENV HOST=0.0.0.0
ENV CUSTOMER_PORT=3000
ENV ADMIN_PORT=3001

EXPOSE 3000 3001

CMD ["node", "server.js"]
