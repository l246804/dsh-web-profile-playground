# Playground worker image. It must run the host DSH version; dsh-playground image
# build passes it as a build argument.
FROM node:24-slim
ARG DSH_VERSION
RUN test -n "$DSH_VERSION"
RUN npm install -g "@deepseek-ai/dsh@${DSH_VERSION}"
COPY entrypoint.sh /usr/local/bin/dsh-web-entrypoint
RUN chmod 755 /usr/local/bin/dsh-web-entrypoint
ENTRYPOINT ["/usr/local/bin/dsh-web-entrypoint"]
