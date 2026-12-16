package com.DannyU.auction_engine.config;

import org.apache.commons.logging.Log;
import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.logging.DeferredLogFactory;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

import java.sql.Connection;
import java.sql.Driver;
import java.sql.SQLException;
import java.util.Map;
import java.util.Properties;

// Lets the app start while the database can't be reached. Neon stops a free database that used up its monthly
// transfer or compute until the next month, and without this every deploy failed at startup (Flyway and Hibernate
// connect while the app is built), so Render kept running the old version. Before the app is built this tries one
// connection; when it fails, Hibernate starts without reading the database (the dialect and the PostgreSQL version are
// given instead, and the schema isn't validated) and DatabaseStartup holds the Flyway migrations back. The site then
// serves its pages and /api/health, the API answers 503 (DatabaseGateFilter) and DatabaseStartup tries again every
// 30 s: once the database answers, it migrates, runs the startup work and opens the API.
// Registered in META-INF/spring.factories; runs after application.properties and local.properties are read.
public class DatabaseStartupCheck implements EnvironmentPostProcessor, Ordered {

    public static final String DOWN_AT_START = "app.db.down-at-start";
    // Tests start "without" a database that is actually there, to check what happens when it comes back
    static final String ASSUME_DOWN = "app.db.assume-down-at-start";

    private final Log log;

    public DatabaseStartupCheck(DeferredLogFactory logFactory) {
        this.log = logFactory.getLog(DatabaseStartupCheck.class);
    }

    @Override
    public int getOrder() {
        return Ordered.LOWEST_PRECEDENCE;
    }

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        String url = environment.getProperty("spring.datasource.url");
        if (url == null || url.isBlank()) {
            return;
        }
        if (!environment.getProperty(ASSUME_DOWN, Boolean.class, false)) {
            String problem = problem(url, environment.getProperty("spring.datasource.username"),
                    environment.getProperty("spring.datasource.password"));
            if (problem == null) {
                return;
            }
            log.warn("The database can't be reached (" + problem + "): the site starts without it and the API "
                    + "answers 503 until it does");
        }
        environment.getPropertySources().addFirst(new MapPropertySource("databaseDownAtStart", Map.of(
                DOWN_AT_START, "true",
                "spring.jpa.hibernate.ddl-auto", "none",
                "spring.jpa.properties.hibernate.boot.allow_jdbc_metadata_access", "false",
                "spring.jpa.properties.jakarta.persistence.database-product-name", "PostgreSQL",
                "spring.jpa.properties.jakarta.persistence.database-major-version", "15")));
    }

    // One plain connection, outside the pool (whose every failed start is logged as an error with a stack trace):
    // null when the database answers, otherwise what went wrong. Neon may need a few seconds to wake up.
    public static String problem(String url, String username, String password) {
        Properties properties = new Properties();
        if (username != null) {
            properties.setProperty("user", username);
        }
        if (password != null) {
            properties.setProperty("password", password);
        }
        properties.setProperty("connectTimeout", "10");
        properties.setProperty("loginTimeout", "20");
        properties.setProperty("socketTimeout", "20");
        Driver driver;
        try {
            // the driver is a runtime dependency only
            driver = (Driver) Class.forName("org.postgresql.Driver", true, DatabaseStartupCheck.class.getClassLoader())
                    .getDeclaredConstructor().newInstance();
        } catch (ReflectiveOperationException e) {
            return null; // can't judge: the app starts as usual
        }
        try (Connection connection = driver.connect(url, properties)) {
            // null = not a PostgreSQL address: nothing to judge either
            return connection == null || connection.isValid(10) ? null : "no answer";
        } catch (SQLException | RuntimeException e) {
            return e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
        }
    }
}
