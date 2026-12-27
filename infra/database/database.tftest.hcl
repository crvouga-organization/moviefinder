mock_provider "planetscale" {}
variables {
  state_passphrase             = "test-only-passphrase-of-at-least-32-characters"
  planetscale_service_token_id = "test-id"
  planetscale_service_token    = "test-token"
  postgres_organization        = "example"
  postgres_region              = "us-east"
  postgres_cluster_size        = "PS_5_AWS_ARM"
}
run "isolated_database" {
  command = plan
  assert {
    condition = (
      planetscale_postgres_branch.this.deletion_protected &&
      planetscale_postgres_branch_role.app.database == "moviefinder" &&
      planetscale_postgres_branch_role.app.branch == "main" &&
      length(planetscale_postgres_branch_role.app.inherited_roles) == 0
    )
    error_message = "Use the dedicated production database and an unprivileged role."
  }
}
