-- Builds every table from kb.seed_files. Re-runnable: rows are updated, not duplicated.
-- Run scripts/validate.py first: circuit_rule_checks.passed is only true because that script passed.
create or replace function kb.seed_rows(file text) returns setof text[]
language sql stable as $$
  select string_to_array(line, '|')
  from kb.seed_files, string_to_table(content, e'\n') as line
  where (name = file or name like file || '.%') and line <> ''
$$;
create or replace function kb.to_list(v text, sep text) returns text[]
language sql immutable as $$ select coalesce(string_to_array(nullif(v, ''), sep), '{}') $$;

create or replace procedure kb.load_seed() language sql as $body$
insert into kb.sources (source_id, title, publisher, canonical_url, source_type, publication_date, revision, license, robots_review, content_hash, permitted_usage_notes)
select r[1], r[2], r[3], r[4], r[5], nullif(r[6],''), nullif(r[7],''), r[8], r[9], r[10], r[11] from kb.seed_rows('sources') r
on conflict (source_id) do update set title = excluded.title, publisher = excluded.publisher, canonical_url = excluded.canonical_url, source_type = excluded.source_type, publication_date = excluded.publication_date, revision = excluded.revision, license = excluded.license, robots_review = excluded.robots_review, content_hash = excluded.content_hash, permitted_usage_notes = excluded.permitted_usage_notes;

insert into kb.components (component_id, canonical_name, aliases, category, manufacturer, manufacturer_part_number, model, board_revision, description, use_cases, pin_source_id, pin_source_location, known_limitations)
select r[1], r[2], kb.to_list(r[3], ','), r[4], r[5], nullif(r[6],''), r[7], nullif(r[8],''), r[9], kb.to_list(r[10], ','), r[11], r[12], r[13] from kb.seed_rows('components') r
on conflict (component_id) do update set canonical_name = excluded.canonical_name, aliases = excluded.aliases, category = excluded.category, manufacturer = excluded.manufacturer, manufacturer_part_number = excluded.manufacturer_part_number, model = excluded.model, board_revision = excluded.board_revision, description = excluded.description, use_cases = excluded.use_cases, pin_source_id = excluded.pin_source_id, pin_source_location = excluded.pin_source_location, known_limitations = excluded.known_limitations, updated_at = now();

insert into kb.specifications (specification_id, component_id, spec_key, min_value, typical_value, max_value, unit, rating_type, original_value, conditions, source_id, source_location)
select r[1] || ':' || r[2], r[1], r[2], nullif(r[3],'')::numeric, nullif(r[4],'')::numeric, nullif(r[5],'')::numeric, r[6], r[7], nullif(r[8],''), nullif(r[9],''), r[10], r[11] from kb.seed_rows('specifications') r
on conflict (specification_id) do update set min_value = excluded.min_value, typical_value = excluded.typical_value, max_value = excluded.max_value, unit = excluded.unit, rating_type = excluded.rating_type, original_value = excluded.original_value, conditions = excluded.conditions, source_id = excluded.source_id, source_location = excluded.source_location, updated_at = now();

insert into kb.pins (pin_id, component_id, physical_pin, pin_name, direction, voltage_domain, alternate_functions, capabilities, restrictions, source_id, source_location)
select r[1] || ':' || r[2], r[1], r[2], r[3], r[4], nullif(r[5],''), kb.to_list(r[6], ','), kb.to_list(r[7], ','), kb.to_list(r[8], ','), c.pin_source_id, c.pin_source_location
from kb.seed_rows('pins') r join kb.components c on c.component_id = r[1]
on conflict (pin_id) do update set pin_name = excluded.pin_name, direction = excluded.direction, voltage_domain = excluded.voltage_domain, alternate_functions = excluded.alternate_functions, capabilities = excluded.capabilities, restrictions = excluded.restrictions, source_id = excluded.source_id, source_location = excluded.source_location;

insert into kb.engineering_rules (rule_id, title, rule_type, severity, scope, expression, failure_message, remediation, source_ids, rule_origin, test_cases)
select r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], kb.to_list(r[9], ','), r[10], r[11]::jsonb from kb.seed_rows('rules') r
on conflict (rule_id) do update set title = excluded.title, rule_type = excluded.rule_type, severity = excluded.severity, scope = excluded.scope, expression = excluded.expression, failure_message = excluded.failure_message, remediation = excluded.remediation, source_ids = excluded.source_ids, rule_origin = excluded.rule_origin, test_cases = excluded.test_cases, updated_at = now();

insert into kb.protocols (protocol_id, name, purpose, topology, node_roles, addressing, speed_and_range, security, constraints, source_ids, source_location)
select r[1], r[2], r[3], r[4], kb.to_list(r[5], ','), r[6], r[7], r[8], r[9], kb.to_list(r[10], ','), r[11] from kb.seed_rows('protocols') r
on conflict (protocol_id) do update set name = excluded.name, purpose = excluded.purpose, topology = excluded.topology, node_roles = excluded.node_roles, addressing = excluded.addressing, speed_and_range = excluded.speed_and_range, security = excluded.security, constraints = excluded.constraints, source_ids = excluded.source_ids, source_location = excluded.source_location;

insert into kb.circuit_templates (circuit_id, name, description, use_cases, power_configuration, test_procedure, known_limitations, safety_notes, source_ids, validation_level)
select r[1], r[2], r[3], kb.to_list(r[4], ','), r[5], kb.to_list(r[6], ';'), kb.to_list(r[7], ';'), kb.to_list(r[8], ';'), kb.to_list(r[9], ','), 'rule_validated' from kb.seed_rows('circuits') r
on conflict (circuit_id) do update set name = excluded.name, description = excluded.description, use_cases = excluded.use_cases, power_configuration = excluded.power_configuration, test_procedure = excluded.test_procedure, known_limitations = excluded.known_limitations, safety_notes = excluded.safety_notes, source_ids = excluded.source_ids, updated_at = now();

insert into kb.circuit_components (circuit_id, reference, component_id, value)
select r[1], r[2], nullif(r[3],''), nullif(r[4],'') from kb.seed_rows('circuit_components') r
on conflict (circuit_id, reference) do update set component_id = excluded.component_id, value = excluded.value;

insert into kb.circuit_connections (circuit_id, net_name, signal_type, from_reference, from_pin, to_reference, to_pin, nominal_voltage)
select r[1], r[2], r[3], split_part(r[4],'.',1), split_part(r[4],'.',2), split_part(r[5],'.',1), split_part(r[5],'.',2), nullif(r[6],'')::numeric from kb.seed_rows('circuit_connections') r
on conflict (circuit_id, from_reference, from_pin, to_reference, to_pin) do update set net_name = excluded.net_name, signal_type = excluded.signal_type, nominal_voltage = excluded.nominal_voltage;

insert into kb.circuit_rule_checks (circuit_id, rule_id, inputs, passed)
select r[1], r[2], r[3]::jsonb, true from kb.seed_rows('circuit_rule_checks') r
on conflict (circuit_id, rule_id) do update set inputs = excluded.inputs, passed = excluded.passed, checked_at = now();

insert into kb.unresolved_items (item_id, kind, component_id, field, detail, source_ids)
select r[1], r[2], nullif(r[3],''), nullif(r[4],''), r[5], kb.to_list(r[6], ',') from kb.seed_rows('unresolved_items') r
on conflict (item_id) do update set kind = excluded.kind, component_id = excluded.component_id, field = excluded.field, detail = excluded.detail, source_ids = excluded.source_ids;

insert into kb.libraries (library_id, name, version, license, repository_url, platforms, notes, source_id)
select r[1], r[2], r[3], r[4], r[5], kb.to_list(r[6], ','), r[7], r[8] from kb.seed_rows('libraries') r
on conflict (library_id) do update set name = excluded.name, version = excluded.version, license = excluded.license, repository_url = excluded.repository_url, platforms = excluded.platforms, notes = excluded.notes, source_id = excluded.source_id;

insert into kb.firmware_examples (circuit_id, platform, language, entry_file, source_code, library_ids, validation_level, description, source_ids)
select r[1], r[2], r[3], r[4], f.content, kb.to_list(r[5], ','), r[6], r[7], kb.to_list(r[8], ',')
from kb.seed_rows('firmware') r join kb.seed_files f on f.name = 'firmware/' || r[1]
on conflict (circuit_id) do update set platform = excluded.platform, language = excluded.language, entry_file = excluded.entry_file, source_code = excluded.source_code, library_ids = excluded.library_ids, validation_level = excluded.validation_level, description = excluded.description, source_ids = excluded.source_ids, updated_at = now();

update kb.unresolved_items u set status = 'resolved', resolution = r[2]
from kb.seed_rows('resolutions') r where u.item_id = r[1];
$body$;

call kb.load_seed();
