#!/usr/bin/env bash
set -euo pipefail

if [[ ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy\ ([0-9a-f]{40})$ ]]; then
  revision="${BASH_REMATCH[1]}"
elif [[ -z ${SSH_ORIGINAL_COMMAND+x} && ${1:-} =~ ^[0-9a-f]{40}$ ]]; then
  revision="$1"
else
  echo "Expected: deploy <main commit SHA>" >&2
  exit 2
fi

deploy_dir="$HOME/.local/share/airoppean"
source_dir="$deploy_dir/source"
releases_dir="$deploy_dir/releases"
env_file="$deploy_dir/.env"
mkdir -p "$releases_dir"
exec 9>"$deploy_dir/deploy.lock"
flock 9

if [[ ! -s "$env_file" ]]; then
  echo "Missing $env_file (create it from .env.example with a strong POSTGRES_PASSWORD)." >&2
  exit 1
fi

if [[ ! -d "$source_dir/.git" ]]; then
  git clone --single-branch --branch main https://github.com/a-i-nur/AIroppean.git "$source_dir"
fi

git -C "$source_dir" fetch --no-tags origin main
if [[ $revision != "$(git -C "$source_dir" rev-parse FETCH_HEAD)" ]]; then
  echo "Only the current main revision can be deployed." >&2
  exit 1
fi

release_dir="$releases_dir/$revision"
mkdir -p "$release_dir"
git -C "$source_dir" archive "$revision" | tar -x -C "$release_dir"

docker build --tag "airoppean:$revision" "$release_dir"
if [[ -f "$release_dir/apps/api/Dockerfile" ]]; then
  docker build --tag "airoppean-api:$revision" \
    --file "$release_dir/apps/api/Dockerfile" "$release_dir"
fi

compose_for() {
  local release="$1"
  shift
  AIROPPEAN_IMAGE="airoppean:$release" \
  AIROPPEAN_API_IMAGE="airoppean-api:$release" \
    docker compose \
      --env-file "$env_file" \
      --file "$releases_dir/$release/compose.yaml" "$@"
}

verify_release() {
  local release="$1"
  local response_file
  response_file="$(mktemp)" || return 1
  if curl --noproxy '*' --fail --silent --show-error --retry 10 \
    --retry-all-errors --retry-delay 1 --max-time 5 \
    --output "$response_file" http://127.0.0.1:8081/ &&
    cmp "$releases_dir/$release/index.html" "$response_file"; then
    rm -f "$response_file"
  else
    rm -f "$response_file"
    return 1
  fi

  if [[ -f "$releases_dir/$release/apps/api/Dockerfile" ]]; then
    curl --noproxy '*' --fail --silent --show-error --retry 10 \
      --retry-all-errors --retry-delay 1 --max-time 5 \
      http://127.0.0.1:8081/api/health | grep -Fq '"status":"ok"' || return 1
    curl --noproxy '*' --fail --silent --show-error --retry 5 \
      --retry-all-errors --retry-delay 1 --max-time 5 \
      http://127.0.0.1:8081/api/examples | grep -Fq '"examples"' || return 1
  fi

  return 0
}

if compose_for "$revision" up --detach --no-build && verify_release "$revision"; then
  printf '%s\n' "$revision" > "$deploy_dir/current-revision"
  exit 0
fi

compose_for "$revision" logs --tail=50 web api || true
if [[ -s "$deploy_dir/current-revision" ]]; then
  read -r previous_revision < "$deploy_dir/current-revision"
  compose_for "$previous_revision" up --detach --no-build
  verify_release "$previous_revision"
else
  compose_for "$revision" stop web api || true
fi
exit 1
