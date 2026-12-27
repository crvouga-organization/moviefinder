variable "state_passphrase" {
  type      = string
  sensitive = true
  validation {
    condition     = length(trimspace(var.state_passphrase)) >= 32
    error_message = "Use an independent state passphrase of at least 32 characters."
  }
}

variable "railway_token" {
  type      = string
  sensitive = true
}

variable "cloudflare_api_token" {
  type      = string
  sensitive = true
}

variable "image_tag" {
  type = string
  validation {
    condition     = can(regex("^[0-9a-f]{40}$", var.image_tag))
    error_message = "Deploy only a reviewed commit."
  }
}

variable "region" {
  type    = string
  default = "us-west2"
}

variable "zones" {
  type        = map(string)
  description = "Explicit IDs for the delegated primary zone and the app-owned alias zone."
  validation {
    condition = (
      toset(keys(var.zones)) == toset(["moviefinder.chrisvouga.dev", "moviefinder.app"]) &&
      length(distinct(values(var.zones))) == 2 &&
      alltrue([for id in values(var.zones) : can(regex("^[0-9a-f]{32}$", id))])
    )
    error_message = "Supply both independent DNS zone IDs."
  }
}

variable "app_secrets" {
  type      = map(string)
  sensitive = true
  validation {
    condition = (
      toset(keys(var.app_secrets)) == toset(jsondecode(file("${path.module}/../hosting.json")).services.moviefinder.secrets) &&
      alltrue([for value in values(var.app_secrets) : length(trimspace(value)) > 0]) &&
      length(trimspace(lookup(var.app_secrets, "MOVIEFINDER_AUTH_SECRET", ""))) >= 32
    )
    error_message = "Supply exactly the declared production secrets."
  }
}
