-- 0249: How a script writes its scene headings, when the parser's own styles do not read it.
--
-- A script headed in a form the parser does not know can be split from a few hinted words: the heading keyword, where
-- its number sits, and the words for interior, exterior and time of day (packages/screenplay-parser/src/heading-hints.ts).
-- The words are kept here so that a re-parse and its preview give the same scenes without asking a model again.
--
-- NULL is every script read without hints, which is every script before this migration. Additive: no row changes.
-- No CHECK: the parser reads the value back through its own validator and a re-parse stops on one it cannot read.
ALTER TABLE "scripts" ADD COLUMN "heading_hints" jsonb;
