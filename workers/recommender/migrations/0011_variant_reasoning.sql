-- Reasoning setting per experiment variant: 'off' | 'default' | 'low' | 'medium' | 'high'.
-- NULL on rows from before this column existed (model default).

ALTER TABLE experiment_variants ADD COLUMN reasoning TEXT;
