# Operator-only bootstrap. Keep this encrypted local state and its backup
# independent of the remote bucket which it owns.
terraform {
  required_version = "~> 1.13.0"
  required_providers {
    cloudflare = { source = "cloudflare/cloudflare", version = "= 5.26.0" }
  }
  encryption {
    key_provider "pbkdf2" "state" { passphrase = var.state_passphrase }
    method "aes_gcm" "state" { keys = key_provider.pbkdf2.state }
    state {
      method   = method.aes_gcm.state
      enforced = true
    }
    plan {
      method   = method.aes_gcm.state
      enforced = true
    }
  }
}

variable "state_passphrase" {
  type      = string
  sensitive = true
  validation {
    condition     = length(trimspace(var.state_passphrase)) >= 32
    error_message = "Use an independent bootstrap passphrase of at least 32 characters."
  }
}

variable "cloudflare_api_token" {
  type      = string
  sensitive = true
}
variable "cloudflare_account_id" { type = string }
variable "bucket_name" {
  type = string
  validation {
    condition     = can(regex("^moviefinder-[a-z0-9-]{1,50}[a-z0-9]$", var.bucket_name))
    error_message = "Use a dedicated MovieFinder state bucket."
  }
}

provider "cloudflare" { api_token = var.cloudflare_api_token }

resource "cloudflare_r2_bucket" "state" {
  account_id = var.cloudflare_account_id
  name       = var.bucket_name
  lifecycle { prevent_destroy = true }
}
data "cloudflare_api_token_permission_groups_list" "objects" {
  name = "Workers R2 Storage Bucket Item Write"
}
resource "cloudflare_account_token" "state" {
  account_id = var.cloudflare_account_id
  name       = "${var.bucket_name}-state"
  policies = [{
    effect            = "allow"
    permission_groups = [{ id = one(data.cloudflare_api_token_permission_groups_list.objects.result).id }]
    resources         = jsonencode({ "com.cloudflare.edge.r2.bucket.${var.cloudflare_account_id}_default_${cloudflare_r2_bucket.state.name}" = "*" })
  }]
  lifecycle { prevent_destroy = true }
}

output "backend_credentials" {
  sensitive = true
  value = {
    STATE_ACCESS_KEY_ID     = cloudflare_account_token.state.id
    STATE_SECRET_ACCESS_KEY = sha256(cloudflare_account_token.state.value)
  }
}
