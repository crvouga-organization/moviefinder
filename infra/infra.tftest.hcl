mock_provider "railway" {
  mock_resource "railway_project" {
    defaults = {
      id                  = "12345678-1234-4234-8234-123456789012"
      default_environment = { id = "12345678-1234-4234-8234-123456789013", name = "production" }
    }
  }
  mock_resource "railway_service" {
    defaults = { id = "12345678-1234-4234-8234-123456789014" }
  }
  mock_resource "railway_custom_domain" {
    defaults = {
      dns_record_value          = "service.up.railway.app"
      verification_host_label   = "_railway-verify.www.moviefinder.app"
      verification_record_value = "verification-value"
    }
  }
}
mock_provider "graphql" {}
mock_provider "cloudflare" {}
variables {
  state_passphrase     = "test-only-passphrase-of-at-least-32-characters"
  image_tag            = "1234567890123456789012345678901234567890"
  railway_token        = "railway-test"
  cloudflare_api_token = "cloudflare-test"
  zones = {
    "moviefinder.chrisvouga.dev" = "11111111111111111111111111111111"
    "moviefinder.app"            = "22222222222222222222222222222222"
  }
  app_secrets = {
    DATABASE_URL               = "postgres://test.invalid/moviefinder"
    MOVIEFINDER_AUTH_SECRET    = "test-only-auth-secret-at-least-32-characters"
    MOVIEFINDER_OIDC_ISSUER    = "https://login.test/realm"
    MOVIEFINDER_OIDC_CLIENT_ID = "test-app"
    TMDB_API_READ_ACCESS_TOKEN = "test-token"
  }
}
run "hosts_the_manifest" {
  command = plan
  assert {
    condition = (
      local.service.hostname == "moviefinder.chrisvouga.dev" &&
      cloudflare_dns_record.alias["www.moviefinder.app"].zone_id == var.zones["moviefinder.app"] &&
      cloudflare_dns_record.alias["www.moviefinder.app"].proxied &&
      railway_custom_domain.alias["www.moviefinder.app"].target_port == 8080
    )
    error_message = "Both exact hostnames must reach the one service."
  }
  assert {
    condition = (
      toset(module.service.variable_names) == setunion(toset(keys(local.service.env)), toset(local.service.secrets)) &&
      local.variables.DATABASE_URL == var.app_secrets.DATABASE_URL &&
      local.variables.MOVIEFINDER_OIDC_ISSUER == var.app_secrets.MOVIEFINDER_OIDC_ISSUER &&
      local.variables.MOVIEFINDER_OIDC_CLIENT_ID == var.app_secrets.MOVIEFINDER_OIDC_CLIENT_ID
    )
    error_message = "Use the verified database and OIDC registration with no extra injections."
  }
}
run "reject_missing_secrets" {
  command = plan
  variables { app_secrets = {} }
  expect_failures = [var.app_secrets]
}
run "reject_missing_zones" {
  command = plan
  variables { zones = {} }
  expect_failures = [var.zones]
}
