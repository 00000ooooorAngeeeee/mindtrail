package com.trailmind.backend.controller;

import com.trailmind.backend.common.LiveEventHub;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(EventController.class)
class EventControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private LiveEventHub hub;

    @Test
    void events_allows_wails_localhost_origin() throws Exception {
        when(hub.subscribe()).thenReturn(new SseEmitter(0L));

        mockMvc.perform(get("/api/v1/events").header("Origin", "http://wails.localhost"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://wails.localhost"));
    }

    @Test
    void events_rejects_untrusted_origin() throws Exception {
        mockMvc.perform(get("/api/v1/events").header("Origin", "https://evil.example"))
                .andExpect(status().isForbidden());
    }
}
