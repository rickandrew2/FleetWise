package com.fleetwise.location.dto;

public record LocationSuggestionResponse(
                String label,
                Double latitude,
                Double longitude) {
}
