# ---------- build ----------
FROM rust:1-bookworm AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY src ./src
COPY migrations ./migrations
RUN cargo build --release

# ---------- runtime ----------
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=builder /app/target/release/turbo_rally_backend /usr/local/bin/turbo_rally_backend
ENV BIND_ADDR=0.0.0.0:8080
EXPOSE 8080
CMD ["turbo_rally_backend"]
