# Playground worker image. It must run the host DSH version; dsh-playground image
# build passes it as a build argument.
FROM node:24-slim
ARG DSH_VERSION
RUN test -n "$DSH_VERSION"
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git \
  && rm -rf /var/lib/apt/lists/*
RUN npm install -g "@deepseek-ai/dsh@${DSH_VERSION}" \
  && corepack enable --install-directory /usr/local/bin pnpm \
  && mkdir -p /opt/corepack-cache \
  && COREPACK_HOME=/opt/corepack-cache COREPACK_DEFAULT_TO_LATEST=0 corepack install -g pnpm@10.28.0 \
  && chmod -R a+rX /opt/corepack-cache
ENV COREPACK_HOME=/opt/corepack-cache COREPACK_DEFAULT_TO_LATEST=0
COPY entrypoint.sh /usr/local/bin/dsh-web-entrypoint
RUN chmod 755 /usr/local/bin/dsh-web-entrypoint
ENTRYPOINT ["/usr/local/bin/dsh-web-entrypoint"]
