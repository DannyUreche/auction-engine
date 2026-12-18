package com.DannyU.auction_engine.config;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class RequestSizeLimitFilterTest {

    @RestController
    static class EchoController {
        @PostMapping("/echo")
        int echo(@RequestBody String body) {
            return body.length();
        }
    }

    private final MockMvc mockMvc = MockMvcBuilders.standaloneSetup(new EchoController())
            .addFilters(new RequestSizeLimitFilter()).build();

    @Test
    void smallBodiesPassAndHugeOnesAreRefusedBeforeTheyAreRead() throws Exception {
        mockMvc.perform(post("/echo").contentType(MediaType.APPLICATION_JSON).content("{\"a\":1}"))
                .andExpect(status().isOk())
                .andExpect(content().string("7"));

        byte[] huge = new byte[(int) RequestSizeLimitFilter.MAX_BYTES + 1];
        mockMvc.perform(post("/echo").contentType(MediaType.APPLICATION_JSON).content(huge))
                .andExpect(status().isPayloadTooLarge());
    }

    @Test
    void aBodyWithoutContentLengthStopsAtTheLimit() throws Exception {
        byte[] huge = new byte[(int) RequestSizeLimitFilter.MAX_BYTES + 10];
        int code = mockMvc.perform(post("/echo").contentType(MediaType.APPLICATION_JSON).content(huge)
                        .with(request -> {
                            // Like a chunked upload: no length is announced up front
                            org.springframework.mock.web.MockHttpServletRequest chunked = new org.springframework.mock.web.MockHttpServletRequest(
                                    request.getServletContext(), request.getMethod(), request.getRequestURI()) {
                                @Override
                                public long getContentLengthLong() {
                                    return -1;
                                }

                                @Override
                                public int getContentLength() {
                                    return -1;
                                }
                            };
                            chunked.setContent(huge);
                            chunked.setContentType(MediaType.APPLICATION_JSON_VALUE);
                            return chunked;
                        }))
                .andReturn().getResponse().getStatus();
        assertThat(code).isGreaterThanOrEqualTo(400);
    }
}
