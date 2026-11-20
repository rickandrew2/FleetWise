package com.fleetwise.location;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fleetwise.location.dto.LocationSuggestionResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;

@Service
@RequiredArgsConstructor
public class LocationLookupService {

    private static final int DEFAULT_MAX_SUGGESTIONS = 5;
    private static final String DEFAULT_LOOKUP_USER_AGENT = "FleetWise/1.0 (local-dev)";
    private static final String PROVIDER_GOOGLE = "google";

    private final RestTemplateBuilder restTemplateBuilder;

    @Value("${location.lookup.provider:nominatim}")
    private String lookupProvider;

    @Value("${location.lookup.max-suggestions:5}")
    private int maxSuggestions;

    @Value("${location.lookup.user-agent:FleetWise/1.0 (local-dev)}")
    private String lookupUserAgent;

    @Value("${location.lookup.nominatim-base-url:https://nominatim.openstreetmap.org/search}")
    private String nominatimBaseUrl;

    @Value("${google.maps.api-key:}")
    private String googleMapsApiKey;

    @Value("${google.maps.geocode-base-url:https://maps.googleapis.com/maps/api/geocode/json}")
    private String googleGeocodeBaseUrl;

    public List<LocationSuggestionResponse> search(String query) {
        String normalizedQuery = query == null ? "" : query.trim();
        if (normalizedQuery.length() < 3) {
            return List.of();
        }

        RestTemplate restTemplate = restTemplateBuilder
                .setConnectTimeout(Duration.ofSeconds(5))
                .setReadTimeout(Duration.ofSeconds(8))
                .build();

        String provider = lookupProvider == null ? "" : lookupProvider.trim().toLowerCase();
        if (PROVIDER_GOOGLE.equals(provider)) {
            return searchGoogle(restTemplate, normalizedQuery);
        }

        return searchNominatim(restTemplate, normalizedQuery);
    }

    private List<LocationSuggestionResponse> searchNominatim(RestTemplate restTemplate, String query) {
        String uri = UriComponentsBuilder.fromUriString(nominatimBaseUrl)
                .queryParam("q", query)
                .queryParam("format", "jsonv2")
                .queryParam("limit", effectiveMaxSuggestions())
                .build(true)
                .toUriString();

        HttpHeaders headers = new HttpHeaders();
        headers.setAccept(List.of(MediaType.APPLICATION_JSON));
        headers.set(HttpHeaders.USER_AGENT, effectiveUserAgent());

        try {
            ResponseEntity<NominatimResult[]> responseEntity = restTemplate.exchange(
                    uri,
                    HttpMethod.GET,
                    new HttpEntity<>(headers),
                    NominatimResult[].class);

            NominatimResult[] body = responseEntity.getBody();
            if (body == null || body.length == 0) {
                return List.of();
            }

            return Arrays.stream(body)
                    .map(result -> new LocationSuggestionResponse(
                            result.displayName(),
                            parseCoordinate(result.latitude()),
                            parseCoordinate(result.longitude())))
                    .filter(result -> result.label() != null && !result.label().isBlank())
                    .filter(result -> result.latitude() != null && result.longitude() != null)
                    .limit(effectiveMaxSuggestions())
                    .toList();
        } catch (RestClientException ex) {
            return List.of();
        }
    }

    private List<LocationSuggestionResponse> searchGoogle(RestTemplate restTemplate, String query) {
        if (googleMapsApiKey == null || googleMapsApiKey.isBlank()) {
            return List.of();
        }

        String uri = UriComponentsBuilder.fromUriString(googleGeocodeBaseUrl)
                .queryParam("address", query)
                .queryParam("key", googleMapsApiKey)
                .build(true)
                .toUriString();

        try {
            ResponseEntity<GeocodeResponse> responseEntity = restTemplate.getForEntity(uri, GeocodeResponse.class);
            GeocodeResponse body = responseEntity.getBody();
            if (body == null || body.results() == null || body.results().isEmpty()) {
                return List.of();
            }

            return body.results().stream()
                    .filter(result -> result.geometry() != null && result.geometry().location() != null)
                    .limit(effectiveMaxSuggestions())
                    .map(result -> new LocationSuggestionResponse(
                            result.formattedAddress(),
                            result.geometry().location().lat(),
                            result.geometry().location().lng()))
                    .toList();
        } catch (RestClientException ex) {
            return List.of();
        }
    }

    private int effectiveMaxSuggestions() {
        return maxSuggestions > 0 ? maxSuggestions : DEFAULT_MAX_SUGGESTIONS;
    }

    private String effectiveUserAgent() {
        if (lookupUserAgent == null || lookupUserAgent.isBlank()) {
            return DEFAULT_LOOKUP_USER_AGENT;
        }
        return lookupUserAgent;
    }

    private Double parseCoordinate(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }

        try {
            return Double.parseDouble(value);
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record GeocodeResponse(List<GeocodeResult> results) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record GeocodeResult(String formattedAddress, GeocodeGeometry geometry) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record GeocodeGeometry(GeocodeLocation location) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record GeocodeLocation(Double lat, Double lng) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record NominatimResult(
            @JsonProperty("display_name") String displayName,
            @JsonProperty("lat") String latitude,
            @JsonProperty("lon") String longitude) {
    }
}
