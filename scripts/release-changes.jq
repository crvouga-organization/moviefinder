# A release cannot bootstrap resources, transfer domains or repoint DNS.
def allowed:
  .change.actions == ["no-op"] or
  (.change.actions == ["update"] and
   (.address == "module.service.railway_variable_collection.this" or
    .address == "module.service.graphql_mutation.image" or
    .address == "module.service.graphql_mutation.settings" or
    .address == "module.service.graphql_mutation.regions"));

if (env.VERIFIED_PROJECT_ID | length) > 0 and
   (env.VERIFIED_SERVICE_ID | length) > 0 and
   .planned_values.outputs.project_id.value == env.VERIFIED_PROJECT_ID and
   .planned_values.outputs.service_id.value == env.VERIFIED_SERVICE_ID and
   (.resource_changes | length > 0) and
   all(.resource_changes[]; allowed)
then {revision: env.GITHUB_SHA, changes: [.resource_changes[] | {address, change}]}
else error("Only in-place updates to the verified MovieFinder service are allowed.")
end
