#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
version="${ANIMALS_VERSION:-local}"

docker buildx build -f server/Dockerfile -t "immich-server-animals:${version}" --load .
docker buildx build -f machine-learning/Dockerfile.animals -t "immich-machine-learning-animals:${version}" --load machine-learning
