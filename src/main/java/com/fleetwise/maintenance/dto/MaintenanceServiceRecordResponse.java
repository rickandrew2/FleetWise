package com.fleetwise.maintenance.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record MaintenanceServiceRecordResponse(
        UUID id,
        UUID scheduleId,
        LocalDate serviceDate,
        Double odometerKm,
        Double serviceCost,
        String provider,
        String notes,
        UUID completedBy,
        Instant createdAt) {
}
