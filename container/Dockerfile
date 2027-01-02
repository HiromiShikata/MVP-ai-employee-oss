FROM node:26

WORKDIR /app
COPY src/adapter/workspace/containerExecProtocol.ts src/adapter/workspace/containerExecServer.ts ./
RUN echo '{"type":"module"}' > /app/package.json && mkdir -p /work

WORKDIR /work
EXPOSE 8080
CMD ["node", "/app/containerExecServer.ts"]
