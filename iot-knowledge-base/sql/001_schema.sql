-- IoT Design Studio knowledge base. Re-runnable.
create schema if not exists kb;

-- Raw seed text exactly as collected. Every other table is derived from it.
create table if not exists kb.seed_files (
  name text primary key,
  content text not null,
  md5 text generated always as (md5(content)) stored,
  loaded_at timestamptz not null default now()
);

create table if not exists kb.sources (
  source_id text primary key,
  title text not null,
  publisher text not null,
  canonical_url text not null unique,
  source_type text not null check (source_type in ('manufacturer','official_standard','distributor','repository','community','other')),
  publication_date text,
  revision text,
  license text not null default 'unknown',
  robots_review text not null check (robots_review in ('not_checked','allowed','restricted','unknown')),
  content_hash text not null,
  permitted_usage_notes text,
  extraction_method text not null default 'document text, tables checked against page images',
  accessed_at date not null default current_date,
  review_status text not null default 'needs_review'
);

create table if not exists kb.components (
  component_id text primary key,
  canonical_name text not null,
  aliases text[] not null default '{}',
  category text not null check (category in ('microcontroller','sensor','actuator','communication','power','passive','display','other')),
  manufacturer text not null,
  manufacturer_part_number text,
  model text not null,
  board_revision text,
  description text not null,
  use_cases text[] not null default '{}',
  pin_source_id text not null references kb.sources,
  pin_source_location text not null,
  known_limitations text,
  lifecycle_status text,
  image_url text,
  verification_status text not null default 'needs_review' check (verification_status in ('unverified','needs_review','reviewed','verified','rejected','stale')),
  reviewed_by text,
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (verification_status <> 'verified' or (reviewed_by is not null and last_verified_at is not null))
);

create table if not exists kb.specifications (
  specification_id text primary key,
  component_id text not null references kb.components on delete cascade,
  spec_key text not null,
  min_value numeric,
  typical_value numeric,
  max_value numeric,
  unit text not null,
  rating_type text not null check (rating_type in ('recommended','typical','absolute_maximum','characteristic','measured','unknown')),
  original_value text,
  conditions text,
  source_id text not null references kb.sources,
  source_location text not null,
  verification_status text not null default 'needs_review' check (verification_status in ('unverified','needs_review','reviewed','verified','rejected','stale')),
  reviewed_by text,
  updated_at timestamptz not null default now(),
  unique (component_id, spec_key),
  check (coalesce(min_value, typical_value, max_value) is not null or original_value is not null),
  check (verification_status <> 'verified' or reviewed_by is not null)
);

create table if not exists kb.pins (
  pin_id text primary key,
  component_id text not null references kb.components on delete cascade,
  physical_pin text not null,
  pin_name text not null,
  direction text not null check (direction in ('input','output','bidirectional','power','ground','unknown')),
  voltage_domain text,
  alternate_functions text[] not null default '{}',
  capabilities text[] not null default '{}',
  restrictions text[] not null default '{}',
  source_id text not null references kb.sources,
  source_location text not null,
  verification_status text not null default 'needs_review' check (verification_status in ('unverified','needs_review','reviewed','verified','rejected','stale')),
  unique (component_id, physical_pin)
);

create table if not exists kb.engineering_rules (
  rule_id text primary key,
  title text not null,
  rule_type text not null check (rule_type in ('voltage','current','gpio','power','signal','protection','safety','other')),
  severity text not null check (severity in ('info','warning','error','critical')),
  scope text not null,
  expression text not null,
  failure_message text not null,
  remediation text not null,
  source_ids text[] not null default '{}',
  rule_origin text not null check (rule_origin in ('datasheet','project_policy')),
  test_cases jsonb not null,
  verification_status text not null default 'needs_review' check (verification_status in ('unverified','needs_review','reviewed','verified','rejected','stale')),
  updated_at timestamptz not null default now(),
  check (rule_origin = 'project_policy' or cardinality(source_ids) > 0)
);

create table if not exists kb.protocols (
  protocol_id text primary key,
  name text not null,
  purpose text not null,
  topology text,
  node_roles text[] not null default '{}',
  addressing text,
  speed_and_range text,
  security text,
  constraints text,
  source_ids text[] not null,
  source_location text not null,
  verification_status text not null default 'needs_review'
);

create table if not exists kb.circuit_templates (
  circuit_id text primary key,
  name text not null,
  description text not null,
  use_cases text[] not null default '{}',
  power_configuration text not null,
  test_procedure text[] not null default '{}',
  known_limitations text[] not null default '{}',
  safety_notes text[] not null default '{}',
  source_ids text[] not null,
  design_origin text not null default 'ai_assembled_from_datasheets',
  validation_level text not null default 'documented' check (validation_level in ('documented','rule_validated','simulated','hardware_tested','unknown')),
  verification_status text not null default 'needs_review',
  updated_at timestamptz not null default now()
);

create table if not exists kb.circuit_components (
  circuit_id text not null references kb.circuit_templates on delete cascade,
  reference text not null,
  component_id text references kb.components,
  value text,
  quantity int not null default 1,
  primary key (circuit_id, reference),
  check (component_id is not null or value is not null)
);

create table if not exists kb.circuit_connections (
  circuit_id text not null references kb.circuit_templates on delete cascade,
  net_name text not null,
  signal_type text not null check (signal_type in ('power','ground','digital','analog','i2c','spi','uart')),
  from_reference text not null,
  from_pin text not null,
  to_reference text not null,
  to_pin text not null,
  nominal_voltage numeric,
  primary key (circuit_id, from_reference, from_pin, to_reference, to_pin),
  foreign key (circuit_id, from_reference) references kb.circuit_components,
  foreign key (circuit_id, to_reference) references kb.circuit_components
);

create table if not exists kb.circuit_rule_checks (
  circuit_id text not null references kb.circuit_templates on delete cascade,
  rule_id text not null references kb.engineering_rules,
  inputs jsonb not null,
  passed boolean not null,
  checked_at timestamptz not null default now(),
  primary key (circuit_id, rule_id)
);

create table if not exists kb.unresolved_items (
  item_id text primary key,
  kind text not null check (kind in ('missing','conflict','blocked_source','license_review')),
  component_id text references kb.components,
  field text,
  detail text not null,
  source_ids text[] not null default '{}',
  status text not null default 'open' check (status in ('open','resolved')),
  created_at timestamptz not null default now()
);

create table if not exists kb.libraries (
  library_id text primary key,
  name text not null,
  version text not null,
  license text not null,
  repository_url text not null,
  platforms text[] not null default '{}',
  notes text,
  source_id text not null references kb.sources
);

create table if not exists kb.firmware_examples (
  circuit_id text primary key references kb.circuit_templates on delete cascade,
  platform text not null check (platform in ('esp32','rp2','arduino-avr')),
  language text not null check (language in ('micropython','arduino-cpp')),
  entry_file text not null,
  source_code text not null,
  library_ids text[] not null default '{}',
  code_origin text not null default 'ai_written_for_project',
  license text not null default 'not_chosen',
  validation_level text not null check (validation_level in ('static_checked','host_tested','compiled','hardware_tested')),
  description text not null,
  source_ids text[] not null default '{}',
  verification_status text not null default 'needs_review',
  updated_at timestamptz not null default now()
);

alter table kb.unresolved_items add column if not exists resolution text;

create index if not exists specifications_source_idx on kb.specifications (source_id);
create index if not exists specifications_key_idx on kb.specifications (spec_key);
create index if not exists pins_capabilities_idx on kb.pins using gin (capabilities);
create index if not exists pins_functions_idx on kb.pins using gin (alternate_functions);
create index if not exists components_category_idx on kb.components (category);
