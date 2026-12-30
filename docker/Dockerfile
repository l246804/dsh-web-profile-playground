# Playground worker image. It must run the host DSH version; dsh-web-profile-playground image
# build passes it as a build argument. pnpm is installed from npm directly so it
# works in a read-only, non-root container without corepack downloads.
FROM node:24-slim
ARG DSH_VERSION
ARG PNPM_VERSION=12.15.0
RUN test -n "$DSH_VERSION"
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git \
  && rm -rf /var/lib/apt/lists/*
RUN npm install -g "pnpm@${PNPM_VERSION}" \
  && npm cache clean --force
RUN npm install -g "@deepseek-ai/dsh@${DSH_VERSION}" \
  && npm cache clean --force
COPY entrypoint.sh /usr/local/bin/dsh-web-entrypoint
RUN chmod 755 /usr/local/bin/dsh-web-entrypoint
ENTRYPOINT ["/usr/local/bin/dsh-web-entrypoint"]
