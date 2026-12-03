-- New main categories, the sections of a general marketplace (owner's choice, 2026-12-03). The nine older ones move to the
-- closest new one; electronics, home & garden, art & books and "other" are split by words in the item name.
UPDATE items SET category = CASE
    WHEN category = 'ELECTRONICE' AND (name ILIKE '%laptop%' OR name ILIKE '%macbook%' OR name ILIKE '%notebook%'
        OR name ILIKE '%monitor%' OR name ILIKE '%imprimant%' OR name ILIKE '%tastatur%' OR name ILIKE '%calculator%'
        OR name ILIKE '%ssd%' OR name ILIKE '%placa video%' OR name ILIKE '%procesor%' OR name ILIKE '%router%')
        THEN 'CALCULATOARE_BIROTICA'
    WHEN category = 'ELECTRONICE' AND (name ILIKE '%televizor%' OR name ILIKE '%aparat foto%' OR name ILIKE '%camera%'
        OR name ILIKE '%obiectiv%' OR name ILIKE '%casti%' OR name ILIKE '%boxa%' OR name ILIKE '%boxe%'
        OR name ILIKE '%soundbar%' OR name ILIKE '%playstation%' OR name ILIKE '%xbox%' OR name ILIKE '%nintendo%'
        OR name ILIKE '%consola%' OR name ILIKE '%drona%' OR name ILIKE '%proiector%' OR name ILIKE '%amplificator%'
        OR name ILIKE '%pick-up%' OR name ILIKE '%gopro%')
        THEN 'AUDIO_VIDEO_FOTO'
    WHEN category = 'ELECTRONICE' AND (name ILIKE '%frigider%' OR name ILIKE '%aspirator%' OR name ILIKE '%masina de spalat%'
        OR name ILIKE '%cuptor%' OR name ILIKE '%espressor%' OR name ILIKE '%blender%' OR name ILIKE '%robot de bucatarie%')
        THEN 'TEHNICA_UZ_CASNIC'
    WHEN category = 'ELECTRONICE' THEN 'TELEFOANE_GADGETURI'
    WHEN category IN ('CEASURI_BIJUTERII', 'MODA') THEN 'IMBRACAMINTE_INCALTAMINTE'
    WHEN category IN ('ARTA_COLECTII', 'CARTI_MUZICA') AND (name ILIKE '%chitar%' OR name ILIKE '%pian%' OR name ILIKE '%vioar%'
        OR name ILIKE '%tobe%' OR name ILIKE '%sintetizator%' OR name ILIKE '%saxofon%' OR name ILIKE '%acordeon%')
        THEN 'INSTRUMENTE_MUZICALE'
    WHEN category IN ('ARTA_COLECTII', 'CARTI_MUZICA') THEN 'TURISM_DIVERTISMENT'
    WHEN category = 'CASA_GRADINA' AND (name ILIKE '%bormasin%' OR name ILIKE '%flex%' OR name ILIKE '%scule%'
        OR name ILIKE '%surubelnit%' OR name ILIKE '%fierastrau%' OR name ILIKE '%generator%')
        THEN 'CONSTRUCTII_REPARATII'
    WHEN category = 'CASA_GRADINA' AND (name ILIKE '%gradin%' OR name ILIKE '%motocoasa%' OR name ILIKE '%seminte%'
        OR name ILIKE '%tractor%' OR name ILIKE '%motosapa%')
        THEN 'AGRICULTURA'
    WHEN category = 'CASA_GRADINA' AND (name ILIKE '%planta%' OR name ILIKE '%ghiveci%' OR name ILIKE '%bonsai%' OR name ILIKE '%ficus%')
        THEN 'ANIMALE_PLANTE'
    WHEN category = 'CASA_GRADINA' AND (name ILIKE '%frigider%' OR name ILIKE '%aspirator%' OR name ILIKE '%masina de spalat%'
        OR name ILIKE '%cuptor%' OR name ILIKE '%espressor%' OR name ILIKE '%blender%')
        THEN 'TEHNICA_UZ_CASNIC'
    WHEN category = 'CASA_GRADINA' THEN 'MOBILA_INTERIOR'
    WHEN category = 'SPORT' THEN 'SPORT_SANATATE'
    WHEN category = 'VEHICULE' THEN 'TRANSPORT'
    WHEN category = 'ALTELE' AND (name ILIKE '%jucari%' OR name ILIKE '%lego%' OR name ILIKE '%papus%' OR name ILIKE '%ursulet%'
        OR name ILIKE '%puzzle%' OR name ILIKE '%carucior%' OR name ILIKE '%joc de societate%')
        THEN 'LUMEA_COPIILOR'
    WHEN category = 'ALTELE' AND (name ILIKE '%telescop%' OR name ILIKE '%cort%' OR name ILIKE '%bilet%')
        THEN 'TURISM_DIVERTISMENT'
    WHEN category = 'ALTELE' THEN 'DIVERSE'
    ELSE category
END;

UPDATE saved_alerts SET category = CASE category
    WHEN 'ELECTRONICE' THEN 'TELEFOANE_GADGETURI'
    WHEN 'CEASURI_BIJUTERII' THEN 'IMBRACAMINTE_INCALTAMINTE'
    WHEN 'MODA' THEN 'IMBRACAMINTE_INCALTAMINTE'
    WHEN 'ARTA_COLECTII' THEN 'TURISM_DIVERTISMENT'
    WHEN 'CARTI_MUZICA' THEN 'TURISM_DIVERTISMENT'
    WHEN 'CASA_GRADINA' THEN 'MOBILA_INTERIOR'
    WHEN 'SPORT' THEN 'SPORT_SANATATE'
    WHEN 'VEHICULE' THEN 'TRANSPORT'
    WHEN 'ALTELE' THEN 'DIVERSE'
    ELSE category
END
WHERE category IS NOT NULL;

ALTER TABLE items ALTER COLUMN category SET DEFAULT 'DIVERSE';
