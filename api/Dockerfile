FROM rust:1-slim-trixie@sha256:f47a8de237dcbb0b0ce1099901e60a89728e3d51f24e664b40e947171538ade7 AS manifests
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
RUN sed -i '/^\[package\]/,/^$/ s/^version = .*/version = "0.0.0"/' Cargo.toml \
 && sed -i '/^name = "awesome-alternatives-api"$/{n;s/^version = .*/version = "0.0.0"/}' Cargo.lock

FROM rust:1-slim-trixie@sha256:f47a8de237dcbb0b0ce1099901e60a89728e3d51f24e664b40e947171538ade7 AS build
RUN apt-get update && apt-get install -y --no-install-recommends g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY --from=manifests /src/Cargo.toml /src/Cargo.lock ./
RUN mkdir src \
 && echo 'fn main() {}' > src/main.rs \
 && cargo build --release --locked \
 && rm -rf src
COPY Cargo.toml Cargo.lock ./
COPY src ./src
RUN touch src/main.rs && cargo build --release --locked
ENV FASTEMBED_CACHE_DIR=/models
RUN ./target/release/awesome-alternatives-api fetch-model
ARG CATALOG_URL=https://raw.githubusercontent.com/awesome-alternatives/awesome-alternatives/main/generated/catalog.json
ADD ${CATALOG_URL} /catalog.json
RUN CATALOG_SOURCE=/catalog.json EMBEDDINGS_PATH=/embeddings.json ./target/release/awesome-alternatives-api embed-catalog

FROM gcr.io/distroless/cc-debian13:nonroot@sha256:54df941ed0d06a1bd95ef5e0ce391fd8d9f94b64782dc9a60062727849ee3f97
COPY --from=build /src/target/release/awesome-alternatives-api /usr/local/bin/awesome-alternatives-api
COPY --from=build /models /models
COPY --from=build /embeddings.json /embeddings.json
ENV BIND=0.0.0.0:3000 \
    FASTEMBED_CACHE_DIR=/models \
    EMBEDDINGS_PATH=/embeddings.json
EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/awesome-alternatives-api"]
