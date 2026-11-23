package com.fleetwise.maintenance;

import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

@Component
public class MaintenanceStatusCalculator {

    private static final List<MaintenanceStatus> PRIORITY = List.of(
            MaintenanceStatus.OVERDUE,
            MaintenanceStatus.DUE,
            MaintenanceStatus.DUE_SOON,
            MaintenanceStatus.UNKNOWN,
            MaintenanceStatus.UPCOMING);

    public MaintenanceStatusResult calculate(
            MaintenanceSchedule schedule,
            OdometerSnapshot odometerSnapshot,
            LocalDate evaluationDate) {
        MaintenanceStatus dateStatus = calculateDateStatus(schedule, evaluationDate);
        MaintenanceStatus mileageStatus = calculateMileageStatus(schedule, odometerSnapshot);
        MaintenanceStatus combined = PRIORITY.stream()
                .filter(status -> status == dateStatus || status == mileageStatus)
                .findFirst()
                .orElse(MaintenanceStatus.UNKNOWN);
        return new MaintenanceStatusResult(combined, dateStatus, mileageStatus);
    }

    private MaintenanceStatus calculateDateStatus(MaintenanceSchedule schedule, LocalDate evaluationDate) {
        if (schedule.getNextDueDate() == null) {
            return MaintenanceStatus.UPCOMING;
        }
        if (evaluationDate.isAfter(schedule.getNextDueDate())) {
            return MaintenanceStatus.OVERDUE;
        }
        if (evaluationDate.isEqual(schedule.getNextDueDate())) {
            return MaintenanceStatus.DUE;
        }
        LocalDate dueSoonDate = schedule.getNextDueDate().minusDays(schedule.getDueSoonDays());
        return evaluationDate.isBefore(dueSoonDate)
                ? MaintenanceStatus.UPCOMING
                : MaintenanceStatus.DUE_SOON;
    }

    private MaintenanceStatus calculateMileageStatus(
            MaintenanceSchedule schedule,
            OdometerSnapshot snapshot) {
        BigDecimal dueKm = schedule.getNextDueOdometerKm();
        if (dueKm == null) {
            return MaintenanceStatus.UPCOMING;
        }
        if (snapshot == null || snapshot.valueKm() == null) {
            return MaintenanceStatus.UNKNOWN;
        }
        if (snapshot.dataQuality() == OdometerDataQuality.REGRESSION
                || snapshot.dataQuality() == OdometerDataQuality.INCONSISTENT) {
            return MaintenanceStatus.UNKNOWN;
        }

        int comparison = snapshot.valueKm().compareTo(dueKm);
        if (comparison > 0) {
            return MaintenanceStatus.OVERDUE;
        }
        if (comparison == 0) {
            return MaintenanceStatus.DUE;
        }
        if (snapshot.dataQuality() == OdometerDataQuality.STALE) {
            return MaintenanceStatus.UNKNOWN;
        }

        BigDecimal dueSoonKm = dueKm.subtract(schedule.getDueSoonKm());
        return snapshot.valueKm().compareTo(dueSoonKm) >= 0
                ? MaintenanceStatus.DUE_SOON
                : MaintenanceStatus.UPCOMING;
    }
}
