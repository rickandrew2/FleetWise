package com.fleetwise.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
@TestPropertySource(properties = {
        "logging.level.org.springframework.web.servlet.mvc.method.annotation.RequestResponseBodyMethodProcessor=DEBUG",
        "spring.mvc.log-request-details=false"
})
class AuthLoggingIntegrationTest {

    private static final String SENSITIVE_TEST_CREDENTIAL = "SensitiveTestCredential123";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void debugLogsRedactAuthenticationCredentialsAndJwt(CapturedOutput output) throws Exception {
        String email = "logging-test-" + UUID.randomUUID() + "@fleetwise.test";
        String registerPayload = objectMapper.writeValueAsString(new RegisterPayload(
                "Logging Test Driver", email, SENSITIVE_TEST_CREDENTIAL));
        String loginPayload = objectMapper.writeValueAsString(new LoginPayload(email, SENSITIVE_TEST_CREDENTIAL));

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerPayload))
                .andExpect(status().isCreated());

        String loginResponse = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(loginPayload))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        JsonNode responseJson = objectMapper.readTree(loginResponse);
        String jwt = responseJson.get("token").asText();

        assertThat(output.getOut())
                .contains("credentials=<redacted>")
                .contains("token=<redacted>")
                .doesNotContain(SENSITIVE_TEST_CREDENTIAL)
                .doesNotContain(jwt);
    }

    private record RegisterPayload(String name, String email, String password) {
    }

    private record LoginPayload(String email, String password) {
    }
}
