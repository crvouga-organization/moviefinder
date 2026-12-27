locals {
  service   = jsondecode(file("${path.module}/../hosting.json")).services.moviefinder
  image     = "ghcr.io/crvouga-organization/moviefinder:${var.image_tag}"
  aliases   = { for alias in local.service.aliases : alias.hostname => alias }
  variables = merge(local.service.env, var.app_secrets)
}

resource "railway_project" "this" {
  name = "moviefinder"
  lifecycle { prevent_destroy = true }
}

module "service" {
  source         = "./modules/railway-service"
  project_id     = railway_project.this.id
  environment_id = railway_project.this.default_environment.id
  zone_id        = var.zones[local.service.hostname]
  region         = var.region
  service = merge(local.service, {
    id      = "moviefinder"
    railway = merge(try(local.service.railway, {}), { health_check = try(local.service.health_check, true) })
  })
  image     = local.image
  variables = local.variables
}

resource "railway_custom_domain" "alias" {
  for_each       = local.aliases
  domain         = each.key
  environment_id = railway_project.this.default_environment.id
  service_id     = module.service.id
  target_port    = local.service.port
  lifecycle { prevent_destroy = true }
}

resource "cloudflare_dns_record" "alias" {
  for_each = local.aliases
  zone_id  = var.zones[each.value.zone]
  name     = each.key
  type     = "CNAME"
  content  = railway_custom_domain.alias[each.key].dns_record_value
  ttl      = 1
  proxied  = each.value.proxied
  lifecycle { prevent_destroy = true }
}

resource "cloudflare_dns_record" "alias_verification" {
  for_each = local.aliases
  zone_id  = var.zones[each.value.zone]
  name     = railway_custom_domain.alias[each.key].verification_host_label
  type     = "TXT"
  content  = railway_custom_domain.alias[each.key].verification_record_value
  ttl      = 1
  lifecycle { prevent_destroy = true }
}

output "project_id" { value = railway_project.this.id }
output "service_id" { value = module.service.id }
