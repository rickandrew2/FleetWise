package com.fleetwise.maintenance.dto;

import com.fleetwise.maintenance.MaintenanceStatus;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record MaintenanceScheduleResponse(
        UUID id,
        UUID vehicleId,
        String maintenanceCode,
        String title,
        Integer intervalDays,
        Double intervalKm,
        LocalDate nextDueDate,
        Double nextDueOdometerKm,
        Integer dueSoonDays,
        Double dueSoonKm,
        boolean active,
        Long version,
        UUID createdBy,
        Instant createdAt,
        Instant updatedAt,
        MaintenanceStatus status,
        MaintenanceStatus dateStatus,
        MaintenanceStatus mileageStatus,
        OdometerSnapshotResponse odometer) {
}
