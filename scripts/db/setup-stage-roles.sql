-- Creates the API's runtime role, gear_app, on a deployed stage's Neon
-- database (docs/environments.md#staging-and-production). gear_app can read
-- and write rows but can't create, alter or drop tables: that stays with the
-- migration role, which owns the schema and is used only by CI.
--
-- Run it as the migration role (the database owner Neon created with the
-- project), over the DIRECT (non-pooled) host, AFTER the first deploy has
-- applied migrations. psql asks for the owner's password, then for a new
-- password for gear_app:
--
--   psql "host=<direct host> dbname=neondb user=neondb_owner sslmode=require" -f scripts/db/setup-stage-roles.sql
--
-- Safe to re-run. Tables created by later migrations are granted
-- automatically (ALTER DEFAULT PRIVILEGES below).

\set ON_ERROR_STOP on

-- Default privileges belong to the role that creates the tables, so this
-- must run as the migration role, not as some other admin.
SELECT current_user = pg_get_userbyid(datdba) AS is_owner
FROM pg_database WHERE datname = current_database() \gset
\if :is_owner
\else
  DO $$ BEGIN RAISE EXCEPTION 'Run this as the database owner (the migration role).'; END $$;
\endif

\prompt 'Choose a password for the gear_app role: ' app_password

SELECT format('CREATE ROLE gear_app LOGIN PASSWORD %L', :'app_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'gear_app') \gexec

SELECT format('GRANT CONNECT ON DATABASE %I TO gear_app', current_database()) \gexec
GRANT USAGE ON SCHEMA public TO gear_app;

-- Existing tables and sequences.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO gear_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO gear_app;

-- Tables and sequences that later migrations create.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gear_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO gear_app;

-- Prisma's migration history is the migration role's business only.
SELECT 'REVOKE ALL ON TABLE public._prisma_migrations FROM gear_app'
WHERE to_regclass('public._prisma_migrations') IS NOT NULL \gexec
