package com.DannyU.auction_engine.config;

import org.springframework.http.client.JdkClientHttpRequestFactory;

import java.net.http.HttpClient;
import java.time.Duration;

// Every call to another server gets time limits. Without them a server that accepts the connection and never answers
// held the calling thread forever, and the scheduled jobs (exchange rates, Neon usage) share one thread with the job
// that closes the auctions.
public final class HttpClients {

    public static final Duration CONNECT = Duration.ofSeconds(10);
    public static final Duration READ = Duration.ofSeconds(30);

    private HttpClients() {
    }

    public static JdkClientHttpRequestFactory factory() {
        return factory(HttpClient.newBuilder());
    }

    public static JdkClientHttpRequestFactory factory(HttpClient.Builder client) {
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(client.connectTimeout(CONNECT).build());
        factory.setReadTimeout(READ);
        return factory;
    }
}
