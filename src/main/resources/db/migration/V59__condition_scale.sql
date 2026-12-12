-- A finer condition scale for every "Stare" characteristic (owner, 2026-12-12): Nou, Nou fara eticheta, Foarte buna,
-- Buna, Satisfacatoare, plus Pentru piese (kept for electronics and vehicles). Old values move to the closest step:
-- Ca nou -> Foarte buna, Folosit -> Buna. The patterns guess the step from the name and description (the longest
-- option is tried first, so "nou fara eticheta" wins over "nou" and "foarte buna" over "buna").
UPDATE item_attributes
SET value = CASE value WHEN 'Ca nou' THEN 'Foarte buna' WHEN 'Folosit' THEN 'Buna' ELSE value END
WHERE attr_key = 'stare';

UPDATE saved_alerts
SET filters = replace(replace(filters, 'Ca nou', 'Foarte buna'), 'Folosit', 'Buna')
WHERE filters LIKE '%"a.stare"%';

DELETE FROM attribute_options o
USING attribute_definitions d
WHERE o.definition_id = d.id AND d.attr_key = 'stare';

INSERT INTO attribute_options (definition_id, value, pattern, sort_order)
SELECT d.id, v.value, v.pattern, v.sort_order
FROM attribute_definitions d
CROSS JOIN (VALUES
    ('Nou', '(?<![a-z0-9])(nou|noua|nouta|sigilat|sigilata|nefolosit|nefolosita|cu\s*eticheta)(?![a-z0-9])', 0),
    ('Nou fara eticheta', '(?<![a-z0-9])(fara\s*eticheta|nepurtat|nepurtata|purtat\s*o\s*data|probat)(?![a-z0-9])', 1),
    ('Foarte buna', '(?<![a-z0-9])(ca\s*nou|ca\s*noua|impecabil|impecabila|foarte\s*bun|foarte\s*buna|excelent|excelenta)(?![a-z0-9])', 2),
    ('Buna', '(?<![a-z0-9])(folosit|folosita|purtat|purtata|stare\s*buna|stare\s*bun|functional|functionala)(?![a-z0-9])', 3),
    ('Satisfacatoare', '(?<![a-z0-9])(uzat|uzata|satisfacator|satisfacatoare|zgariat|zgariata|urme\s*de\s*uzura|patat|patata)(?![a-z0-9])', 4),
    ('Pentru piese', '(?<![a-z0-9])(pentru\s*piese|defect|defecta|nefunctional|nefunctionala)(?![a-z0-9])', 5)
) AS v(value, pattern, sort_order)
WHERE d.attr_key = 'stare';
