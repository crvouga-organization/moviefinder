mock_provider "railway" {
  mock_resource "railway_service" {
    defaults = { id = "12345678-1234-4234-8234-123456789014" }
  }
  mock_resource "railway_custom_domain" {
    defaults = {
      dns_record_value          = "service.up.railway.app"
      verification_host_label   = "_railway-verify.app.example.com"
      verification_record_value = "verification-value"
    }
  }
}
mock_provider "graphql" {}
mock_provider "cloudflare" {}

variables {
  project_id     = "12345678-1234-4234-8234-123456789012"
  environment_id = "12345678-1234-4234-8234-123456789013"
  zone_id        = "zone-id"
  region         = "us-east4"
  image          = "ghcr.io/example/app:revision"
  variables      = { PORT = "8080", DATABASE_URL = "test-credential" }
  service = {
    id          = "app"
    hostname    = "app.example.com"
    port        = 8080
    health_path = "/health"
    railway     = { sleep = false }
  }
}

run "image_and_environment" {
  command = plan
  assert {
    condition     = railway_service.this.source_image == "ghcr.io/example/app:revision"
    error_message = "An image revision must be owned by OpenTofu, not a deployment script."
  }
  assert {
    condition     = railway_custom_domain.this.target_port == 8080 && railway_custom_domain.this.environment_id == "12345678-1234-4234-8234-123456789013"
    error_message = "Domain routing must use the declared port and environment."
  }
  assert {
    condition     = graphql_mutation.settings.mutation_variables.sleepApplication == "false"
    error_message = "Always-on services must retain their sleep setting."
  }
  assert {
    condition     = graphql_mutation.settings.mutation_variables.healthcheckPath == "/health"
    error_message = "Healthcheck configuration must be managed by OpenTofu."
  }
  assert {
    condition = alltrue([
      strcontains(graphql_mutation.settings.create_mutation, "builder: RAILPACK"),
      strcontains(graphql_mutation.settings.create_mutation, "restartPolicyType: ON_FAILURE"),
      strcontains(graphql_mutation.settings.create_mutation, "ipv6EgressEnabled: false"),
      strcontains(graphql_mutation.settings.create_mutation, "tracingEnabled: false"),
      strcontains(graphql_mutation.settings.create_mutation, "watchPatterns: []"),
    ])
    error_message = "Mutable Railway build and deploy settings must remain owned by OpenTofu."
  }
}

run "locked_writer_handoff" {
  command = plan
  variables {
    service = {
      id          = "writer"
      hostname    = "writer.example.com"
      port        = 20128
      health_path = "/api/health"
      railway     = { sleep = false, health_check = false }
    }
  }
  assert {
    condition     = graphql_mutation.settings.mutation_variables.healthcheckPath == "null"
    error_message = "Disable only the Railway deploy probe so the old writer can stop before the new writer restores. Public health probes remain enabled."
  }
}

run "volume_backed_writer" {
  command = plan
  variables {
    service = {
      id          = "stateful-app"
      hostname    = "stateful.example.com"
      port        = 8080
      health_path = "/health"
      railway = {
        replicas               = 1
        volume                 = { name = "working", mount_path = "/var/lib/app" }
        draining_seconds       = 60
        health_timeout_seconds = 180
      }
    }
  }
  assert {
    condition     = railway_service.this.volume.mount_path == "/var/lib/app" && railway_service.this.regions[0].num_replicas == 1
    error_message = "A volume-backed single writer must retain its working directory and one replica."
  }
  assert {
    condition     = graphql_mutation.settings.mutation_variables.drainingSeconds == "60" && graphql_mutation.settings.mutation_variables.healthcheckTimeout == "180"
    error_message = "Restore and graceful shutdown require explicit platform time budgets."
  }
}

run "volume_rejects_multiple_writers" {
  command = plan
  variables {
    service = {
      id       = "stateful-app"
      hostname = "stateful.example.com"
      port     = 8080
      railway = {
        replicas = 2
        volume   = { name = "working", mount_path = "/var/lib/app" }
      }
    }
  }
  expect_failures = [railway_service.this]
}
