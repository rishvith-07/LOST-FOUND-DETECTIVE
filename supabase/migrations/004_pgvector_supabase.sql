-- ==============================================================================
-- Optional Supabase Production Migration: pgvector Support
-- Run this in Supabase SQL Editor if you want native pgvector indexing on item_embeddings.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE item_embeddings
  ADD COLUMN IF NOT EXISTS pg_vector vector(768);

CREATE INDEX IF NOT EXISTS idx_item_embeddings_pgvector
  ON item_embeddings USING ivfflat (pg_vector vector_cosine_ops)
  WITH (lists = 50);
