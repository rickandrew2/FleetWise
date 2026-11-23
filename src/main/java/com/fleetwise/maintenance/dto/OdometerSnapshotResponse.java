package com.fleetwise.maintenance.dto;

import com.fleetwise.maintenance.OdometerDataQuality;
import com.fleetwise.maintenance.OdometerSource;

import java.time.LocalDate;

public record OdometerSnapshotResponse(
        Double valueKm,
        LocalDate observationDate,
        OdometerSource source,
        OdometerDataQuality dataQuality) {
}
