# Builds the site the way Netlify does (see netlify.toml) and copies exactly
# the files Netlify serves into a bind-mounted directory. With
# `output: "export"` the Next.js Runtime publishes `out/` as-is, so that
# directory is the whole deploy:
#
#   docker build -t aisec-site .
#   rm -rf netlify-out && mkdir netlify-out && docker run --rm --user "$(id -u):$(id -g)" -v "$PWD/netlify-out:/output" aisec-site
#
# The rm keeps files from earlier builds out of it; the mkdir and --user make
# the files yours rather than root's (rootless Podman already maps root to
# you, so drop --user there).
#
# NEXT_PUBLIC_* values are baked in at build time. Netlify reads them from its
# dashboard; pass the same ones to `docker build` with --build-arg to match
# production.

FROM node:22
# Keep in step with BUN_VERSION in netlify.toml.
COPY --from=oven/bun:1.3.14 /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile
# Includes .git: src/lib/last-updated.ts reads the "last updated" date from it.
COPY . .
ARG NEXT_PUBLIC_POSTHOG_KEY
ARG NEXT_PUBLIC_POSTHOG_HOST
ARG NEXT_PUBLIC_KIT_FORM_ACTION
RUN bun run build
CMD ["cp", "-R", "out/.", "/output/"]
