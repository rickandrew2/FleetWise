package com.fleetwise.maintenance;

import com.fleetwise.fuellog.FuelLog;
import com.fleetwise.fuellog.FuelLogRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class OdometerSnapshotResolver {

    private final MaintenanceScheduleRepository scheduleRepository;
    private final MaintenanceServiceRecordRepository serviceRecordRepository;
    private final FuelLogRepository fuelLogRepository;

    @Value("${maintenance.odometer.max-age-days:30}")
    private int maxAgeDays;

    @Transactional(readOnly = true)
    public OdometerSnapshot resolve(UUID vehicleId, LocalDate asOfDate) {
        List<Observation> observations = new ArrayList<>();
        List<UUID> scheduleIds = scheduleRepository.findIdsByVehicleId(vehicleId);
        if (!scheduleIds.isEmpty()) {
            serviceRecordRepository.findAllByScheduleIdInAndOdometerKmIsNotNull(scheduleIds).stream()
                    .filter(record -> !record.getServiceDate().isAfter(asOfDate))
                    .map(record -> new Observation(
                            record.getOdometerKm(),
                            record.getServiceDate(),
                            OdometerSource.PRIVILEGED_SERVICE))
                    .forEach(observations::add);
        }
        fuelLogRepository.findAllByVehicleIdAndOdometerReadingKmIsNotNull(vehicleId).stream()
                .filter(log -> !log.getLogDate().isAfter(asOfDate))
                .filter(log -> log.getOdometerReadingKm().signum() >= 0)
                .map(this::toObservation)
                .forEach(observations::add);

        if (observations.isEmpty()) {
            return OdometerSnapshot.noData();
        }

        observations.sort(Comparator
                .comparing(Observation::date).reversed()
                .thenComparingInt(observation -> sourcePriority(observation.source())));
        Observation selected = observations.getFirst();
        BigDecimal highestObserved = observations.stream()
                .map(Observation::valueKm)
                .max(BigDecimal::compareTo)
                .orElse(selected.valueKm());

        boolean sameDateConflict = observations.stream()
                .filter(observation -> observation.date().equals(selected.date()))
                .anyMatch(observation -> observation.valueKm().compareTo(selected.valueKm()) != 0);
        boolean regression = observations.stream()
                .filter(observation -> observation.date().isBefore(selected.date()))
                .anyMatch(observation -> observation.valueKm().compareTo(selected.valueKm()) > 0);

        OdometerDataQuality quality;
        if (sameDateConflict) {
            quality = OdometerDataQuality.INCONSISTENT;
        } else if (regression) {
            quality = OdometerDataQuality.REGRESSION;
        } else if (selected.date().isBefore(asOfDate.minusDays(maxAgeDays))) {
            quality = OdometerDataQuality.STALE;
        } else {
            quality = OdometerDataQuality.RELIABLE;
        }

        return new OdometerSnapshot(
                selected.valueKm(),
                selected.date(),
                selected.source(),
                quality,
                highestObserved);
    }

    private Observation toObservation(FuelLog log) {
        return new Observation(
                log.getOdometerReadingKm(),
                log.getLogDate(),
                OdometerSource.REPORTED_FUEL_LOG);
    }

    private int sourcePriority(OdometerSource source) {
        return source == OdometerSource.PRIVILEGED_SERVICE ? 0 : 1;
    }

    private record Observation(BigDecimal valueKm, LocalDate date, OdometerSource source) {
    }
}
