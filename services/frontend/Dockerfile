FROM node:20-alpine AS build

WORKDIR /app

COPY services/frontend/package.json services/frontend/package-lock.json ./
RUN npm ci

COPY services/frontend/ ./

ARG VITE_CORE_API_URL=http://localhost:8000
ARG VITE_INFERENCE_URL=http://localhost:8001
ENV VITE_CORE_API_URL=$VITE_CORE_API_URL \
    VITE_INFERENCE_URL=$VITE_INFERENCE_URL

RUN npm run build

FROM nginx:alpine

COPY --from=build /app/dist /usr/share/nginx/html
COPY services/frontend/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
