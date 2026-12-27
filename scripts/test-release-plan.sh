#!/usr/bin/env bash
set -euo pipefail

export VERIFIED_PROJECT_ID=project VERIFIED_SERVICE_ID=service GITHUB_SHA=test-revision
accepts() {
  jq -n --arg address "$1" --argjson actions "$2" '{
    planned_values: {outputs: {project_id: {value: "project"}, service_id: {value: "service"}}},
    resource_changes: [
      {address: "module.service.graphql_mutation.settings", change: {actions: ["update"]}},
      {address: $address, change: {actions: $actions}}
    ]
  }' | jq -ceS -f scripts/release-changes.jq >/dev/null 2>&1
}
image=module.service.graphql_mutation.image
accepts "$image" '["update"]'
accepts module.service.cloudflare_dns_record.traffic '["no-op"]'
for actions in '["create"]' '["delete"]' '["delete","create"]' '["create","delete"]'; do
  if accepts "$image" "$actions"; then exit 1; fi
done
for address in module.service.cloudflare_dns_record.traffic railway_custom_domain.alias railway_project.this; do
  if accepts "$address" '["update"]'; then exit 1; fi
done
if VERIFIED_PROJECT_ID=other accepts "$image" '["update"]'; then exit 1; fi
if VERIFIED_SERVICE_ID=other accepts "$image" '["update"]'; then exit 1; fi
