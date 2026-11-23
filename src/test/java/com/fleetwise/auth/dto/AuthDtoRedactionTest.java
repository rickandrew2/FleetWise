package com.fleetwise.auth.dto;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class AuthDtoRedactionTest {

    private static final String SENSITIVE_VALUE = "unique-sensitive-test-value";

    @Test
    void requestRepresentationsDoNotExposePasswords() {
        assertThat(new LoginRequest("driver@example.test", SENSITIVE_VALUE).toString())
                .doesNotContain(SENSITIVE_VALUE)
                .contains("<redacted>");
        assertThat(new RegisterRequest("Driver", "driver@example.test", SENSITIVE_VALUE).toString())
                .doesNotContain(SENSITIVE_VALUE)
                .contains("<redacted>");
    }

    @Test
    void authenticationResponseRepresentationDoesNotExposeJwt() {
        assertThat(new AuthResponse(SENSITIVE_VALUE, 60_000L, "driver@example.test", "DRIVER").toString())
                .doesNotContain(SENSITIVE_VALUE)
                .contains("token=<redacted>");
    }
}
