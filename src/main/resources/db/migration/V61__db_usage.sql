-- What the app moves out of the database, per day and source (an HTTP route, a scheduled job, startup...), measured
-- on its own sockets (DbUsageService): the free Neon plan allows 5 GB of network transfer out of the database per
-- month and stops the database for the rest of the month when it is used up (it happened on 2026-12-13).
CREATE TABLE db_traffic (
    day       DATE         NOT NULL,
    source    VARCHAR(200) NOT NULL,
    bytes_in  BIGINT       NOT NULL DEFAULT 0, -- from the database to the app (the transfer Neon counts)
    bytes_out BIGINT       NOT NULL DEFAULT 0, -- from the app to the database
    calls     BIGINT       NOT NULL DEFAULT 0, -- requests / job runs that used the database
    PRIMARY KEY (day, source)
);

-- Estimated seconds the database was awake per day (Neon bills compute hours and sleeps 5 minutes after the last
-- query; the free plan has 100 CU-hours a month)
CREATE TABLE db_awake (
    day     DATE   PRIMARY KEY,
    seconds BIGINT NOT NULL DEFAULT 0
);
