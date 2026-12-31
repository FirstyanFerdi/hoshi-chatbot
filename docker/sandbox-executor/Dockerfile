FROM docker:28-cli

RUN apk add --no-cache nodejs

WORKDIR /app
COPY server.mjs ./server.mjs

EXPOSE 4100
ENTRYPOINT []
CMD ["node", "/app/server.mjs"]
