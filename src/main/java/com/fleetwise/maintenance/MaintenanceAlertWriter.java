package com.fleetwise.maintenance;

import com.fleetwise.alert.Alert;
import com.fleetwise.alert.AlertRepository;
import com.fleetwise.alert.AlertType;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class MaintenanceAlertWriter {

    private final AlertRepository alertRepository;
    private final MaintenanceScheduleRepository scheduleRepository;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public Optional<Alert> createOrFind(
            UUID scheduleId,
            UUID assignedDriverId,
            MaintenanceStatus status,
            OdometerSnapshot snapshot,
            String expectedCycleKey) {
        MaintenanceSchedule schedule = scheduleRepository.findByIdForAlertEvaluation(scheduleId).orElse(null);
        if (schedule == null
                || !Boolean.TRUE.equals(schedule.getActive())
                || !MaintenanceCycleKey.from(schedule).equals(expectedCycleKey)) {
            return Optional.empty();
        }

        return Optional.of(alertRepository.findByDeduplicationKey(expectedCycleKey)
                .orElseGet(() -> create(schedule, assignedDriverId, status, snapshot, expectedCycleKey)));
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW, readOnly = true)
    public Alert findAfterConcurrentInsert(String deduplicationKey) {
        return alertRepository.findByDeduplicationKey(deduplicationKey)
                .orElseThrow(() -> new IllegalStateException("Maintenance alert conflict could not be resolved"));
    }

    private Alert create(
            MaintenanceSchedule schedule,
            UUID assignedDriverId,
            MaintenanceStatus status,
            OdometerSnapshot snapshot,
            String deduplicationKey) {
        Alert alert = new Alert();
        alert.setVehicleId(schedule.getVehicleId());
        alert.setDriverId(assignedDriverId);
        alert.setMaintenanceScheduleId(schedule.getId());
        alert.setAlertType(AlertType.MAINTENANCE_DUE);
        applyCycleState(alert, schedule, status, snapshot);
        alert.setDeduplicationKey(deduplicationKey);
        alert.setIsRead(false);
        return alertRepository.saveAndFlush(alert);
    }

    private void applyCycleState(
            Alert alert,
            MaintenanceSchedule schedule,
            MaintenanceStatus status,
            OdometerSnapshot snapshot) {
        String title = schedule == null ? "Maintenance" : schedule.getTitle();
        alert.setMessage(title + (status == MaintenanceStatus.OVERDUE ? " is overdue" : " is due"));
        if (schedule != null && schedule.getNextDueOdometerKm() != null && snapshot.valueKm() != null) {
            alert.setThresholdValue(scale(schedule.getNextDueOdometerKm()));
            alert.setActualValue(scale(snapshot.valueKm()));
        }
    }

    private BigDecimal scale(BigDecimal value) {
        return value.setScale(2, java.math.RoundingMode.HALF_UP);
    }
}
