-- Document overview generated at ingestion, and section titles for chunks
-- from documents without pages (DOCX headings). Safe to re-run.

ALTER TABLE documents ADD COLUMN IF NOT EXISTS summary TEXT;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS suggested_questions JSONB;
ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS section TEXT;
