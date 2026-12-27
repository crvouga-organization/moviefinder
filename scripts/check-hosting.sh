#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Print paths only. Fail on both a match and a Git error.
pattern='crvouga-organization[/]personal|crvouga[/](personal|workspace)|secret[/](data/)?(platform|apps)|(auth(-dev)?|vault)[.]chrisvouga[.]dev|role: app-(ci|deploy|release)|infra[-]vault|hashicorp[/]vault-action|vault[ ]run'
if git grep -IlEi "$pattern" -- .; then
  echo 'Shared hosting references must be removed' >&2
  exit 1
else
  test "$?" -eq 1
fi
