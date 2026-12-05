BEGIN;
CREATE TABLE IF NOT EXISTS accent.digital_textbooks (
 id text PRIMARY KEY,
 title text NOT NULL,
 edition text NOT NULL,
 level integer NOT NULL CHECK(level>0),
 source_pages integer NOT NULL CHECK(source_pages>0),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','verified','published'))
);
CREATE TABLE IF NOT EXISTS accent.digital_textbook_units (
 book_id text NOT NULL REFERENCES accent.digital_textbooks(id),
 unit_number integer NOT NULL CHECK(unit_number>=0),
 title text NOT NULL,
 source_start integer NOT NULL CHECK(source_start>0),
 source_end integer NOT NULL CHECK(source_end>=source_start),
 PRIMARY KEY(book_id,unit_number)
);
CREATE TABLE IF NOT EXISTS accent.digital_textbook_items (
 book_id text NOT NULL,
 unit_number integer NOT NULL,
 item_key text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('vocabulary','sentence','phonics','dialogue','reading','exercise','teaching_note','media_reference')),
 source_page integer NOT NULL CHECK(source_page>0),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 provenance text NOT NULL CHECK(provenance IN ('source_observed','ai_generated')),
 review_status text NOT NULL DEFAULT 'draft' CHECK(review_status IN ('draft','verified','published')),
 PRIMARY KEY(book_id,unit_number,item_key),
 FOREIGN KEY(book_id,unit_number) REFERENCES accent.digital_textbook_units(book_id,unit_number)
);
INSERT INTO accent.digital_textbooks(id,title,edition,level,source_pages) VALUES
 ('kids-box-second-edition-1','Kid’s Box 第二版 Level 1','Second Edition',1,93),
 ('power-up-pupil-1','Power Up Level 1 学生用书','Pupil’s Book',1,129)
ON CONFLICT(id) DO NOTHING;
INSERT INTO accent.digital_textbook_units VALUES
 ('kids-box-second-edition-1',1,'Hello!',2,7),
 ('kids-box-second-edition-1',2,'My school',8,13),
 ('kids-box-second-edition-1',3,'Favourite toys',16,21),
 ('kids-box-second-edition-1',4,'My family',22,27),
 ('kids-box-second-edition-1',5,'Our pets',32,37),
 ('kids-box-second-edition-1',6,'My face',38,43),
 ('kids-box-second-edition-1',7,'Wild animals',46,51),
 ('kids-box-second-edition-1',8,'My clothes',52,57),
 ('kids-box-second-edition-1',9,'Fun time!',62,67),
 ('kids-box-second-edition-1',10,'At the funfair',68,73),
 ('kids-box-second-edition-1',11,'Our house',76,81),
 ('kids-box-second-edition-1',12,'Party time!',82,87),
 ('power-up-pupil-1',0,'Hello',4,5),
 ('power-up-pupil-1',1,'Our new school',6,17),
 ('power-up-pupil-1',2,'All about us',18,29),
 ('power-up-pupil-1',3,'Fun on the farm',30,41),
 ('power-up-pupil-1',4,'Food with friends',44,55),
 ('power-up-pupil-1',5,'Happy birthday!',56,67),
 ('power-up-pupil-1',6,'A day out',68,79),
 ('power-up-pupil-1',7,'Let’s play!',82,93),
 ('power-up-pupil-1',8,'At home',94,105),
 ('power-up-pupil-1',9,'Happy holidays',106,117)
ON CONFLICT(book_id,unit_number) DO NOTHING;

-- The classroom application role is deliberately read-only on the shared
-- digital textbook catalog. Teacher authorization is checked by the API
-- before any catalog query; student routes never call this handler.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='accentclass') THEN
  GRANT SELECT ON accent.digital_textbooks,accent.digital_textbook_units,
    accent.digital_textbook_items TO accentclass;
 END IF;
END $$;
COMMIT;
