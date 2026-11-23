package com.fleetwise.maintenance.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

public record MaintenanceCompletionRequest(
        @NotNull @Min(0) Long version,
        @NotNull LocalDate serviceDate,
        @DecimalMin("0.0") Double odometerKm,
        @DecimalMin("0.0") Double serviceCost,
        @Size(max = 150) String provider,
        @Size(max = 2000) String notes) {
}
