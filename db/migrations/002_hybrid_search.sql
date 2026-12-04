-- Full-text column + index for hybrid (keyword + vector) retrieval.
-- Generated column: existing rows are back-filled automatically. Safe to re-run.

ALTER TABLE document_chunks
  ADD COLUMN IF NOT EXISTS content_tsv tsvector
  GENERATED ALWAYS AS (to_tsvector('english', content)) STORED;

CREATE INDEX IF NOT EXISTS document_chunks_content_tsv_idx
  ON document_chunks USING GIN (content_tsv);
