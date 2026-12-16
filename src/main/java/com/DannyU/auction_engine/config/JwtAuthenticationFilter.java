package com.DannyU.auction_engine.config;

import com.DannyU.auction_engine.service.CustomUserDetailsService;
import com.DannyU.auction_engine.service.DatabaseHealth;
import com.DannyU.auction_engine.service.JwtService;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

@Component
@RequiredArgsConstructor
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final CustomUserDetailsService userDetailsService;
    private final DatabaseHealth databaseHealth;

    @Override
    protected void doFilterInternal(
            @NonNull HttpServletRequest request,
            @NonNull HttpServletResponse response,
            @NonNull FilterChain filterChain
    ) throws ServletException, IOException {

        final String authHeader = request.getHeader("Authorization");
        final String jwt;
        final String username;

        // 1. Verificam daca request-ul are header-ul Authorization si incepe cu "Bearer "
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        // 2. Extragem token-ul (taiem primele 7 caractere, adica "Bearer ")
        jwt = authHeader.substring(7);

        try {
            username = jwtService.extractUsername(jwt);

            // 3. Daca avem un username si utilizatorul nu este deja autentificat in contextul curent
            if (username != null && SecurityContextHolder.getContext().getAuthentication() == null) {
                UserDetails userDetails = this.userDetailsService.loadUserByUsername(username);

                // 4. Daca token-ul este valid, il autentificam in Spring Security
                if (userDetails.isEnabled() && jwtService.isTokenValid(jwt, userDetails.getUsername(), userDetails.getPassword())) {
                    UsernamePasswordAuthenticationToken authToken = new UsernamePasswordAuthenticationToken(
                            userDetails,
                            null,
                            userDetails.getAuthorities()
                    );
                    authToken.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                    SecurityContextHolder.getContext().setAuthentication(authToken);
                }
            }
        } catch (JwtException | IllegalArgumentException | UsernameNotFoundException e) {
            // Token expirat, falsificat sau pentru un utilizator sters:
            // cererea merge mai departe neautentificata, iar Spring Security raspunde cu 401
        } catch (RuntimeException e) {
            // The user couldn't be read because the database doesn't answer: 503 like the rest of the API then
            // (an error page or 401 would log the user out in the browser)
            if (!DatabaseHealth.isConnectionFailure(e)) {
                throw e;
            }
            databaseHealth.failed();
            DatabaseGateFilter.refuse(response);
            return;
        }

        // 5. Trimitem request-ul mai departe catre controller
        filterChain.doFilter(request, response);
    }
}