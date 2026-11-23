package com.fleetwise.maintenance.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.util.UUID;

public record MaintenanceScheduleCreateRequest(
        @NotNull UUID vehicleId,
        @NotBlank @Size(max = 40) @Pattern(regexp = "[A-Za-z0-9_-]+") String maintenanceCode,
        @NotBlank @Size(max = 120) String title,
        @Min(1) Integer intervalDays,
        @DecimalMin("0.01") Double intervalKm,
        LocalDate nextDueDate,
        @DecimalMin("0.0") Double nextDueOdometerKm,
        @Min(0) Integer dueSoonDays,
        @DecimalMin("0.0") Double dueSoonKm,
        Boolean active) {
}
