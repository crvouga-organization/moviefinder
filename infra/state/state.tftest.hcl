mock_provider "cloudflare" {
  mock_data "cloudflare_api_token_permission_groups_list" {
    defaults = { result = [{ id = "group-id", name = "Workers R2 Storage Bucket Item Write", scopes = [] }] }
  }
}
variables {
  state_passphrase      = "test-only-passphrase-of-at-least-32-characters"
  cloudflare_api_token  = "test-token"
  cloudflare_account_id = "account"
  bucket_name           = "moviefinder-test-state"
}
run "limited_to_this_bucket" {
  command = plan
  assert {
    condition     = one(cloudflare_account_token.state.policies).resources == jsonencode({ "com.cloudflare.edge.r2.bucket.account_default_moviefinder-test-state" = "*" })
    error_message = "A backend token may only access MovieFinder state."
  }
}
run "reject_unrelated_buckets" {
  command = plan
  variables { bucket_name = "unrelated" }
  expect_failures = [var.bucket_name]
}
