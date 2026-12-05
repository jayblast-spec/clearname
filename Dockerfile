FROM nginx:1.27-alpine
COPY web/nginx.conf /etc/nginx/conf.d/default.conf
COPY web/ /usr/share/nginx/html/
# config.js is already in web/; replace it at runtime if needed
EXPOSE 8080
