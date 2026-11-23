package com.fleetwise.maintenance;

import java.math.BigDecimal;
import java.time.LocalDate;

public record OdometerSnapshot(
        BigDecimal valueKm,
        LocalDate observationDate,
        OdometerSource source,
        OdometerDataQuality dataQuality,
        BigDecimal highestObservedKm) {

    public static OdometerSnapshot noData() {
        return new OdometerSnapshot(null, null, OdometerSource.NONE, OdometerDataQuality.NO_DATA, null);
    }
}
