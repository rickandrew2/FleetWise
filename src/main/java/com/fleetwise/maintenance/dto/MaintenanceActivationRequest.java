package com.fleetwise.maintenance.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record MaintenanceActivationRequest(
        @NotNull @Min(0) Long version,
        @NotNull Boolean active) {
}
