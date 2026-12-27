#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${TF_VAR_state_passphrase:?Missing state passphrase}"
for name in TF_VAR_railway_token TF_VAR_cloudflare_api_token TF_VAR_zones \
  AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY STATE_BUCKET CLOUDFLARE_ACCOUNT_ID VERIFIED_PROJECT_ID VERIFIED_SERVICE_ID; do
  [[ -n "${!name:-}" ]] || { echo "Missing $name." >&2; exit 1; }
done
[[ $CLOUDFLARE_ACCOUNT_ID =~ ^[a-f0-9]{32}$ && $STATE_BUCKET == moviefinder-* && ${#TF_VAR_state_passphrase} -ge 32 ]]
bun scripts/production.ts deploy
export TF_VAR_image_tag="$GITHUB_SHA"
TF_VAR_app_secrets=$(jq -ce '.services.moviefinder.secrets | map({key: ., value: env[.]}) | from_entries' hosting.json)
export TF_VAR_app_secrets
jq -n '{
  bucket: env.STATE_BUCKET, key: "hosting.tfstate", region: "auto",
  endpoints: {s3: ("https://" + env.CLOUDFLARE_ACCOUNT_ID + ".r2.cloudflarestorage.com")},
  skip_credentials_validation: true, skip_region_validation: true,
  skip_requesting_account_id: true, skip_metadata_api_check: true,
  use_path_style: true, use_lockfile: true
}' > infra/backend.backend.json
tofu -chdir=infra init -input=false -lockfile=readonly -backend-config=backend.backend.json
tofu -chdir=infra plan -input=false -lock-timeout=15m -parallelism=1 -out=app.tfplan
# Never write plaintext plan JSON. Approve only in-place service updates,
# binding the complete before/after changes (including sensitive values).
digest=$(tofu -chdir=infra show -json app.tfplan | jq -ceS -f scripts/release-changes.jq | sha256sum | cut -d' ' -f1)
echo "Service changes digest: $digest"
if [[ -n "${REVIEWED_PLAN:-}" ]]; then
  [[ "$REVIEWED_PLAN" == "$digest" ]] || { echo "Plan changed. Review it again." >&2; exit 1; }
  echo 'release=true' >> "$GITHUB_OUTPUT"
fi
