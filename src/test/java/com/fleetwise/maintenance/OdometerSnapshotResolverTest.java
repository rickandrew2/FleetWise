package com.fleetwise.maintenance;

import com.fleetwise.fuellog.FuelLog;
import com.fleetwise.fuellog.FuelLogRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class OdometerSnapshotResolverTest {

    @Mock
    private MaintenanceScheduleRepository scheduleRepository;
    @Mock
    private MaintenanceServiceRecordRepository serviceRecordRepository;
    @Mock
    private FuelLogRepository fuelLogRepository;

    private OdometerSnapshotResolver resolver;
    private UUID vehicleId;
    private UUID scheduleId;
    private LocalDate today;

    @BeforeEach
    void setUp() {
        resolver = new OdometerSnapshotResolver(scheduleRepository, serviceRecordRepository, fuelLogRepository);
        ReflectionTestUtils.setField(resolver, "maxAgeDays", 30);
        vehicleId = UUID.randomUUID();
        scheduleId = UUID.randomUUID();
        today = LocalDate.of(2026, 11, 22);
        when(scheduleRepository.findIdsByVehicleId(vehicleId)).thenReturn(List.of(scheduleId));
    }

    @Test
    void prefersPrivilegedServiceReadingOnSameDateAndExcludesFutureFuelReports() {
        MaintenanceServiceRecord service = service(today.minusDays(2), "12000.00");
        FuelLog sameDateFuel = fuel(today.minusDays(2), "12000.00");
        FuelLog futureFuel = fuel(today.plusDays(1), "13000.00");
        when(serviceRecordRepository.findAllByScheduleIdInAndOdometerKmIsNotNull(List.of(scheduleId)))
                .thenReturn(List.of(service));
        when(fuelLogRepository.findAllByVehicleIdAndOdometerReadingKmIsNotNull(vehicleId))
                .thenReturn(List.of(sameDateFuel, futureFuel));

        OdometerSnapshot snapshot = resolver.resolve(vehicleId, today);

        assertThat(snapshot.valueKm()).isEqualByComparingTo("12000.00");
        assertThat(snapshot.source()).isEqualTo(OdometerSource.PRIVILEGED_SERVICE);
        assertThat(snapshot.dataQuality()).isEqualTo(OdometerDataQuality.RELIABLE);
    }

    @Test
    void flagsStaleRegressionAndSameDayInconsistency() {
        when(serviceRecordRepository.findAllByScheduleIdInAndOdometerKmIsNotNull(List.of(scheduleId)))
                .thenReturn(List.of());
        when(fuelLogRepository.findAllByVehicleIdAndOdometerReadingKmIsNotNull(vehicleId))
                .thenReturn(List.of(fuel(today.minusDays(40), "10000.00")));
        assertThat(resolver.resolve(vehicleId, today).dataQuality()).isEqualTo(OdometerDataQuality.STALE);

        when(fuelLogRepository.findAllByVehicleIdAndOdometerReadingKmIsNotNull(vehicleId))
                .thenReturn(List.of(
                        fuel(today, "-1.00"),
                        fuel(today.minusDays(2), "11000.00"),
                        fuel(today.minusDays(1), "10500.00")));
        assertThat(resolver.resolve(vehicleId, today).dataQuality()).isEqualTo(OdometerDataQuality.REGRESSION);

        when(fuelLogRepository.findAllByVehicleIdAndOdometerReadingKmIsNotNull(vehicleId))
                .thenReturn(List.of(
                        fuel(today, "-1.00"),
                        fuel(today, "11000.00"),
                        fuel(today, "11001.00")));
        assertThat(resolver.resolve(vehicleId, today).dataQuality()).isEqualTo(OdometerDataQuality.INCONSISTENT);
    }

    @Test
    void returnsNoDataWhenOnlyStoredObservationIsNegative() {
        when(serviceRecordRepository.findAllByScheduleIdInAndOdometerKmIsNotNull(List.of(scheduleId)))
                .thenReturn(List.of());
        when(fuelLogRepository.findAllByVehicleIdAndOdometerReadingKmIsNotNull(vehicleId))
                .thenReturn(List.of(fuel(today, "-10.00")));

        OdometerSnapshot snapshot = resolver.resolve(vehicleId, today);

        assertThat(snapshot.dataQuality()).isEqualTo(OdometerDataQuality.NO_DATA);
        assertThat(snapshot.source()).isEqualTo(OdometerSource.NONE);
        assertThat(snapshot.valueKm()).isNull();
    }

    @Test
    void ignoresNewerNegativeFuelObservationAndKeepsLatestUsableReading() {
        when(serviceRecordRepository.findAllByScheduleIdInAndOdometerKmIsNotNull(List.of(scheduleId)))
                .thenReturn(List.of());
        when(fuelLogRepository.findAllByVehicleIdAndOdometerReadingKmIsNotNull(vehicleId))
                .thenReturn(List.of(
                        fuel(today.minusDays(1), "12500.00"),
                        fuel(today, "-1.00")));

        OdometerSnapshot snapshot = resolver.resolve(vehicleId, today);

        assertThat(snapshot.valueKm()).isEqualByComparingTo("12500.00");
        assertThat(snapshot.observationDate()).isEqualTo(today.minusDays(1));
        assertThat(snapshot.source()).isEqualTo(OdometerSource.REPORTED_FUEL_LOG);
        assertThat(snapshot.dataQuality()).isEqualTo(OdometerDataQuality.RELIABLE);
    }

    @Test
    void preservesChronologyAcrossMixedServiceAndFuelObservationsAfterInvalidValuesAreRemoved() {
        when(serviceRecordRepository.findAllByScheduleIdInAndOdometerKmIsNotNull(List.of(scheduleId)))
                .thenReturn(List.of(service(today.minusDays(2), "12000.00")));
        when(fuelLogRepository.findAllByVehicleIdAndOdometerReadingKmIsNotNull(vehicleId))
                .thenReturn(List.of(
                        fuel(today, "-100.00"),
                        fuel(today.minusDays(1), "12100.00")));

        OdometerSnapshot snapshot = resolver.resolve(vehicleId, today);

        assertThat(snapshot.valueKm()).isEqualByComparingTo("12100.00");
        assertThat(snapshot.source()).isEqualTo(OdometerSource.REPORTED_FUEL_LOG);
        assertThat(snapshot.dataQuality()).isEqualTo(OdometerDataQuality.RELIABLE);
        assertThat(snapshot.highestObservedKm()).isEqualByComparingTo("12100.00");
    }

    private MaintenanceServiceRecord service(LocalDate date, String value) {
        MaintenanceServiceRecord record = new MaintenanceServiceRecord();
        record.setServiceDate(date);
        record.setOdometerKm(new BigDecimal(value));
        return record;
    }

    private FuelLog fuel(LocalDate date, String value) {
        FuelLog log = new FuelLog();
        log.setLogDate(date);
        log.setOdometerReadingKm(new BigDecimal(value));
        return log;
    }
}
