-- 기존 D1 테이블에 status 컬럼 추가 ('published' | 'draft', 기본값 'published')
ALTER TABLE columns ADD COLUMN status TEXT NOT NULL DEFAULT 'published';
UPDATE columns SET status = 'published' WHERE status IS NULL OR TRIM(status) = '';

ALTER TABLE portfolios ADD COLUMN status TEXT NOT NULL DEFAULT 'published';
UPDATE portfolios SET status = 'published' WHERE status IS NULL OR TRIM(status) = '';
