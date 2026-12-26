package com.krikbuzzlive.Krikbuzz_live.service;

import com.zaxxer.hikari.HikariDataSource;
import java.net.URI;
import java.util.Locale;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;

/** Normalizes hosted PostgreSQL URLs (postgresql://...) for the JDBC driver. */
@Configuration
@Profile("!hackathon")
class DatabaseConfiguration {
    @Bean
    @Primary
    HikariDataSource dataSource(Environment environment) {
        String configuredUrl = first(environment, "DATABASE_URL", "JDBC_DATABASE_URL", "POSTGRES_URL");
        if (configuredUrl == null || configuredUrl.isBlank()) {
            configuredUrl = "jdbc:postgresql://localhost:5432/krikbuzz";
        }

        String jdbcUrl = configuredUrl.trim();
        String username = first(environment, "DATABASE_USER", "POSTGRES_USER");
        String password = first(environment, "DATABASE_PASSWORD", "POSTGRES_PASSWORD");
        String lower = jdbcUrl.toLowerCase(Locale.ROOT);
        if (lower.startsWith("postgres://") || lower.startsWith("postgresql://")) {
            URI uri = URI.create(jdbcUrl);
            jdbcUrl = "jdbc:postgresql://" + uri.getRawAuthority() + uri.getRawPath()
                    + (uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery());
            String userInfo = uri.getUserInfo();
            if (userInfo != null) {
                int separator = userInfo.indexOf(':');
                if (username == null || username.isBlank()) {
                    username = separator < 0 ? userInfo : userInfo.substring(0, separator);
                }
                if ((password == null || password.isBlank()) && separator >= 0) {
                    password = userInfo.substring(separator + 1);
                }
                jdbcUrl = "jdbc:postgresql://" + uri.getHost()
                        + (uri.getPort() < 0 ? "" : ":" + uri.getPort()) + uri.getRawPath()
                        + (uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery());
            }
        }

        HikariDataSource dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(jdbcUrl);
        dataSource.setDriverClassName("org.postgresql.Driver");
        if (username != null && !username.isBlank()) dataSource.setUsername(username);
        if (password != null && !password.isBlank()) dataSource.setPassword(password);
        dataSource.setMaximumPoolSize(5);
        dataSource.setMinimumIdle(0);
        dataSource.setConnectionTimeout(10_000);
        return dataSource;
    }

    private String first(Environment environment, String... names) {
        for (String name : names) {
            String value = environment.getProperty(name);
            if (value != null && !value.isBlank()) return value;
        }
        return null;
    }
}
