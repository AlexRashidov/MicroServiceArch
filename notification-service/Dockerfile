FROM node:18-alpine

WORKDIR /app

# Копируем package.json и устанавливаем зависимости
COPY package*.json ./
RUN npm ci --only=production --no-optional

# Копируем исходный код
COPY src/ ./src/

# Создаем не-root пользователя для безопасности
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001
USER nodejs

# Открываем порт
EXPOSE 3007

# Запускаем приложение
CMD ["node", "src/app.js"]