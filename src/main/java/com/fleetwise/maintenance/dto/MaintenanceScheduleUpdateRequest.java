package com.fleetwise.maintenance.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

public record MaintenanceScheduleUpdateRequest(
        @NotNull @Min(0) Long version,
        @NotBlank @Size(max = 120) String title,
        @Min(1) Integer intervalDays,
        @DecimalMin("0.01") Double intervalKm,
        LocalDate nextDueDate,
        @DecimalMin("0.0") Double nextDueOdometerKm,
        @NotNull @Min(0) Integer dueSoonDays,
        @NotNull @DecimalMin("0.0") Double dueSoonKm) {
}
