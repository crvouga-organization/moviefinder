# serviceInstance does not return regional counts. Keep this write separate
# so normal settings still detect drift and changing replicas never resets them.
locals {
  update_regions = <<-GRAPHQL
    mutation Regions($serviceId: String!, $environmentId: String!, $multiRegionConfig: JSON!) {
      serviceInstanceUpdate(serviceId: $serviceId, environmentId: $environmentId, input: {
        multiRegionConfig: $multiRegionConfig
      })
    }
  GRAPHQL
}

resource "graphql_mutation" "regions" {
  depends_on = [graphql_mutation.settings]
  mutation_variables = {
    serviceId         = railway_service.this.id
    environmentId     = var.environment_id
    multiRegionConfig = jsonencode({ (var.region) = { numReplicas = try(var.service.railway.replicas, 1) } })
  }
  read_query_variables = {
    serviceId     = railway_service.this.id
    environmentId = var.environment_id
  }
  compute_mutation_keys            = {}
  enable_remote_state_verification = false
  create_mutation                  = local.update_regions
  update_mutation                  = local.update_regions
  read_query                       = "query Regions($serviceId: String!, $environmentId: String!) { serviceInstance(serviceId: $serviceId, environmentId: $environmentId) { serviceId environmentId } }"
  delete_mutation                  = "query Keep($serviceId: String!) { service(id: $serviceId) { id } }"
  delete_mutation_variables        = { serviceId = railway_service.this.id }
}
