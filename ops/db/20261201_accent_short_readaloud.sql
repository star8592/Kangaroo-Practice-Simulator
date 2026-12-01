BEGIN;
ALTER TABLE accent.sentence_items DROP CONSTRAINT sentence_items_english_text_check;
ALTER TABLE accent.sentence_items ADD CONSTRAINT sentence_items_english_text_check CHECK (length(btrim(english_text)) BETWEEN 2 AND 350);
COMMIT;
