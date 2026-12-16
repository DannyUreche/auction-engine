package com.DannyU.auction_engine.config;

import com.DannyU.auction_engine.service.DatabaseStartup;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.core.Ordered;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Collections;
import java.util.Enumeration;
import java.util.Set;

// While the database is unavailable since startup (DatabaseStartup not ready), the API answers 503 right away instead
// of trying the database (whose migrations may not have run yet): the pages and /api/health keep working and the
// frontend shows why the listings don't load. A request with a login token is refused too (reading its user needs the
// database), except on the few public routes that live in memory, which are answered as for a visitor. Runs before
// Spring Security.
@Component
@RequiredArgsConstructor
public class DatabaseGateFilter extends OncePerRequestFilter implements Ordered {

    public static final String MESSAGE = "Baza de date nu raspunde momentan. Incearca din nou mai tarziu.";

    // Answered from memory: health and status page, the live event stream, exchange rates
    static final Set<String> WITHOUT_DATABASE = Set.of("/api/health", "/api/status", "/api/events", "/api/fx");

    private final DatabaseStartup startup;

    @Override
    public int getOrder() {
        return -150; // before Spring Security's filter chain (-100)
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        if (startup.ready()) {
            chain.doFilter(request, response);
            return;
        }
        String path = request.getRequestURI().substring(request.getContextPath().length());
        if (WITHOUT_DATABASE.contains(path)) {
            chain.doFilter(withoutToken(request), response);
        } else if (path.startsWith("/api/") || request.getHeader(HttpHeaders.AUTHORIZATION) != null) {
            refuse(response);
        } else {
            chain.doFilter(request, response);
        }
    }

    // 503 with the usual error body; also used when the database stops answering later (JwtAuthenticationFilter)
    public static void refuse(HttpServletResponse response) throws IOException {
        response.setStatus(HttpServletResponse.SC_SERVICE_UNAVAILABLE);
        response.setHeader(HttpHeaders.RETRY_AFTER, "60");
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"eroare\":\"" + MESSAGE + "\"}");
    }

    private static HttpServletRequest withoutToken(HttpServletRequest request) {
        if (request.getHeader(HttpHeaders.AUTHORIZATION) == null) {
            return request;
        }
        return new HttpServletRequestWrapper(request) {
            @Override
            public String getHeader(String name) {
                return HttpHeaders.AUTHORIZATION.equalsIgnoreCase(name) ? null : super.getHeader(name);
            }

            @Override
            public Enumeration<String> getHeaders(String name) {
                return HttpHeaders.AUTHORIZATION.equalsIgnoreCase(name) ? Collections.emptyEnumeration() : super.getHeaders(name);
            }

            @Override
            public Enumeration<String> getHeaderNames() {
                return Collections.enumeration(Collections.list(super.getHeaderNames()).stream()
                        .filter(header -> !HttpHeaders.AUTHORIZATION.equalsIgnoreCase(header)).toList());
            }
        };
    }
}
