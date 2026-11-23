package com.fleetwise.maintenance;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

class MaintenanceStatusCalculatorTest {

    private final MaintenanceStatusCalculator calculator = new MaintenanceStatusCalculator();
    private final LocalDate today = LocalDate.of(2026, 11, 22);

    @Test
    void appliesDateAndMileageBoundariesAndCombinedPriority() {
        MaintenanceSchedule schedule = schedule();

        assertThat(calculator.calculate(schedule, snapshot("8999.99", OdometerDataQuality.RELIABLE), today).status())
                .isEqualTo(MaintenanceStatus.DUE_SOON);
        assertThat(calculator.calculate(schedule, snapshot("10000.00", OdometerDataQuality.RELIABLE), today).status())
                .isEqualTo(MaintenanceStatus.DUE);
        assertThat(calculator.calculate(schedule, snapshot("10000.01", OdometerDataQuality.RELIABLE), today).status())
                .isEqualTo(MaintenanceStatus.OVERDUE);

        schedule.setNextDueDate(today.minusDays(1));
        assertThat(calculator.calculate(schedule, OdometerSnapshot.noData(), today).status())
                .isEqualTo(MaintenanceStatus.OVERDUE);
    }

    @Test
    void staleBelowThresholdAndInconsistentReadingsRemainUnknown() {
        MaintenanceSchedule schedule = schedule();
        schedule.setNextDueDate(today.plusDays(90));

        assertThat(calculator.calculate(schedule, snapshot("5000.00", OdometerDataQuality.STALE), today).mileageStatus())
                .isEqualTo(MaintenanceStatus.UNKNOWN);
        assertThat(calculator.calculate(schedule, snapshot("10000.00", OdometerDataQuality.STALE), today).mileageStatus())
                .isEqualTo(MaintenanceStatus.DUE);
        assertThat(calculator.calculate(schedule, snapshot("10000.01", OdometerDataQuality.STALE), today).mileageStatus())
                .isEqualTo(MaintenanceStatus.OVERDUE);
        assertThat(calculator.calculate(schedule, snapshot("11000.00", OdometerDataQuality.REGRESSION), today).mileageStatus())
                .isEqualTo(MaintenanceStatus.UNKNOWN);
    }

    @Test
    void handlesNoObservationDateOnlyAndMileageOnlySchedules() {
        MaintenanceSchedule mileageOnly = schedule();
        mileageOnly.setNextDueDate(null);
        assertThat(calculator.calculate(mileageOnly, OdometerSnapshot.noData(), today))
                .isEqualTo(new MaintenanceStatusResult(
                        MaintenanceStatus.UNKNOWN,
                        MaintenanceStatus.UPCOMING,
                        MaintenanceStatus.UNKNOWN));

        MaintenanceSchedule dateOnly = schedule();
        dateOnly.setNextDueOdometerKm(null);
        assertThat(calculator.calculate(dateOnly, OdometerSnapshot.noData(), today))
                .isEqualTo(new MaintenanceStatusResult(
                        MaintenanceStatus.DUE_SOON,
                        MaintenanceStatus.DUE_SOON,
                        MaintenanceStatus.UPCOMING));

        dateOnly.setNextDueDate(today);
        assertThat(calculator.calculate(dateOnly, OdometerSnapshot.noData(), today).dateStatus())
                .isEqualTo(MaintenanceStatus.DUE);
    }

    @Test
    void appliesEveryAggregatePriorityBoundary() {
        MaintenanceSchedule schedule = schedule();

        schedule.setNextDueDate(today.minusDays(1));
        assertThat(calculator.calculate(schedule, snapshot("10000.00", OdometerDataQuality.RELIABLE), today).status())
                .isEqualTo(MaintenanceStatus.OVERDUE);

        schedule.setNextDueDate(today);
        assertThat(calculator.calculate(schedule, snapshot("9500.00", OdometerDataQuality.RELIABLE), today).status())
                .isEqualTo(MaintenanceStatus.DUE);

        schedule.setNextDueDate(today.plusDays(10));
        assertThat(calculator.calculate(schedule, OdometerSnapshot.noData(), today).status())
                .isEqualTo(MaintenanceStatus.DUE_SOON);

        schedule.setNextDueDate(today.plusDays(90));
        assertThat(calculator.calculate(schedule, OdometerSnapshot.noData(), today).status())
                .isEqualTo(MaintenanceStatus.UNKNOWN);

        assertThat(calculator.calculate(schedule, snapshot("1000.00", OdometerDataQuality.RELIABLE), today).status())
                .isEqualTo(MaintenanceStatus.UPCOMING);
    }

    @Test
    void treatsExactMileageThresholdAsDueForMileageOnlySchedule() {
        MaintenanceSchedule schedule = schedule();
        schedule.setNextDueDate(null);

        MaintenanceStatusResult result = calculator.calculate(
                schedule,
                snapshot("10000.00", OdometerDataQuality.RELIABLE),
                today);

        assertThat(result.status()).isEqualTo(MaintenanceStatus.DUE);
        assertThat(result.mileageStatus()).isEqualTo(MaintenanceStatus.DUE);
        assertThat(result.dateStatus()).isEqualTo(MaintenanceStatus.UPCOMING);
    }

    private MaintenanceSchedule schedule() {
        MaintenanceSchedule schedule = new MaintenanceSchedule();
        schedule.setNextDueDate(today.plusDays(10));
        schedule.setDueSoonDays(30);
        schedule.setNextDueOdometerKm(new BigDecimal("10000.00"));
        schedule.setDueSoonKm(new BigDecimal("1000.00"));
        return schedule;
    }

    private OdometerSnapshot snapshot(String value, OdometerDataQuality quality) {
        BigDecimal decimal = new BigDecimal(value);
        return new OdometerSnapshot(decimal, today, OdometerSource.REPORTED_FUEL_LOG, quality, decimal);
    }
}
