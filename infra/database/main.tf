# Provision/import independently of service releases. Atlas owns every table.
variable "state_passphrase" {
  type      = string
  sensitive = true
  validation {
    condition     = length(trimspace(var.state_passphrase)) >= 32
    error_message = "Use an independent state passphrase of at least 32 characters."
  }
}
variable "planetscale_service_token_id" {
  type      = string
  sensitive = true
}
variable "planetscale_service_token" {
  type      = string
  sensitive = true
}
variable "postgres_organization" {
  type = string
}
variable "postgres_region" {
  type = string
}
variable "postgres_cluster_size" {
  type = string
}

resource "planetscale_postgres_branch" "this" {
  organization       = var.postgres_organization
  database           = "moviefinder"
  name               = "main"
  region             = var.postgres_region
  cluster_size       = var.postgres_cluster_size
  major_version      = 18
  deletion_protected = true
  lifecycle { prevent_destroy = true }
}

resource "planetscale_postgres_branch_role" "app" {
  organization    = var.postgres_organization
  database        = planetscale_postgres_branch.this.database
  branch          = planetscale_postgres_branch.this.name
  name            = "moviefinder"
  inherited_roles = []
  lifecycle { prevent_destroy = true }
}
