package com.fleetwise.location;

import com.fleetwise.location.dto.LocationSuggestionResponse;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@Validated
@RequestMapping("/api/locations")
@RequiredArgsConstructor
public class LocationLookupController {

    private final LocationLookupService locationLookupService;

    @GetMapping("/search")
    @Operation(summary = "Search location suggestions from configured geocoding provider")
    @PreAuthorize("hasAnyRole('ADMIN','FLEET_MANAGER','DRIVER')")
    public List<LocationSuggestionResponse> search(
            @RequestParam @Size(min = 3, max = 150) String query) {
        return locationLookupService.search(query);
    }
}
