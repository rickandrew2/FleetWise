package com.fleetwise.auth.dto;

public record AuthResponse(
                String token,
                long expiresInMs,
                String email,
                String role) {

    @Override
    public String toString() {
        return "AuthResponse[token=<redacted>, expiresInMs=" + expiresInMs
                + ", email=" + email + ", role=" + role + "]";
    }
}
