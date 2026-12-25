# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM node:24-alpine AS web
RUN corepack enable && corepack prepare pnpm@12.30.1 --activate
WORKDIR /src
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY pacotes ./pacotes
COPY web ./web
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter "web..."
RUN pnpm --filter web build

FROM --platform=$BUILDPLATFORM golang:1.26-alpine AS servidor
ARG TARGETOS=linux
ARG TARGETARCH
WORKDIR /src
COPY servidor/go.mod servidor/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY servidor ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH \
    go build -trimpath -ldflags="-s -w" -o /dion ./cmd/dion

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=servidor /dion /dion
COPY --from=web /src/web/dist /web
ENV DION_WEB_DIR=/web DION_ENDERECO=:8080
EXPOSE 8080
USER nonroot
ENTRYPOINT ["/dion"]
CMD ["servir"]
