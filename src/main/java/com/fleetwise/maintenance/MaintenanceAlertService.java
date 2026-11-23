package com.fleetwise.maintenance;

import com.fleetwise.alert.Alert;
import com.fleetwise.alert.AlertRepository;
import com.fleetwise.vehicle.Vehicle;
import com.fleetwise.vehicle.VehicleRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class MaintenanceAlertService {

    private final MaintenanceScheduleRepository scheduleRepository;
    private final VehicleRepository vehicleRepository;
    private final AlertRepository alertRepository;
    private final OdometerSnapshotResolver odometerSnapshotResolver;
    private final MaintenanceStatusCalculator statusCalculator;
    private final MaintenanceAlertWriter alertWriter;
    private final Clock maintenanceClock;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void handleEvaluationRequest(MaintenanceEvaluationRequested request) {
        evaluateVehicle(request.vehicleId());
    }

    @Transactional(readOnly = true)
    public void evaluateVehicle(UUID vehicleId) {
        Vehicle vehicle = vehicleRepository.findById(vehicleId).orElse(null);
        if (vehicle == null) {
            return;
        }
        LocalDate evaluationDate = LocalDate.now(maintenanceClock);
        OdometerSnapshot snapshot = odometerSnapshotResolver.resolve(vehicleId, evaluationDate);
        scheduleRepository.findAllByVehicleIdAndActiveTrue(vehicleId)
                .forEach(schedule -> evaluateSchedule(schedule, vehicle, snapshot, evaluationDate));
    }

    @Transactional(readOnly = true)
    public void evaluateAllActiveSchedules() {
        LocalDate evaluationDate = LocalDate.now(maintenanceClock);
        scheduleRepository.findAllByActiveTrue().stream()
                .collect(java.util.stream.Collectors.groupingBy(MaintenanceSchedule::getVehicleId))
                .forEach((vehicleId, schedules) -> vehicleRepository.findById(vehicleId).ifPresent(vehicle -> {
                    OdometerSnapshot snapshot = odometerSnapshotResolver.resolve(vehicleId, evaluationDate);
                    schedules.forEach(schedule -> evaluateSchedule(schedule, vehicle, snapshot, evaluationDate));
                }));
    }

    @Transactional
    public void resolveOpenAlerts(UUID scheduleId) {
        resolveOpenAlerts(scheduleId, false);
    }

    @Transactional
    public void archiveOpenAlertsForDeactivation(UUID scheduleId) {
        resolveOpenAlerts(scheduleId, true);
    }

    @Transactional
    public void archiveOpenAlertsForCycleChange(UUID scheduleId) {
        resolveOpenAlerts(scheduleId, true);
    }

    private void resolveOpenAlerts(UUID scheduleId, boolean releaseCycleKey) {
        Instant resolvedAt = maintenanceClock.instant();
        alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(scheduleId)
                .forEach(alert -> {
                    alert.setResolvedAt(resolvedAt);
                    if (releaseCycleKey && alert.getDeduplicationKey() != null) {
                        alert.setDeduplicationKey(alert.getDeduplicationKey() + ":resolved:" + alert.getId());
                    }
                });
    }

    @Transactional
    public void reconcileVehicleAssignment(UUID vehicleId, UUID assignedDriverId) {
        alertRepository.findAllByVehicleIdAndMaintenanceScheduleIdIsNotNullAndResolvedAtIsNull(vehicleId)
                .forEach(alert -> alert.setDriverId(assignedDriverId));
    }

    private void evaluateSchedule(
            MaintenanceSchedule schedule,
            Vehicle vehicle,
            OdometerSnapshot snapshot,
            LocalDate evaluationDate) {
        MaintenanceStatus status = statusCalculator.calculate(schedule, snapshot, evaluationDate).status();
        if (status != MaintenanceStatus.DUE && status != MaintenanceStatus.OVERDUE) {
            return;
        }

        String deduplicationKey = cycleKey(schedule);
        try {
            alertWriter.createOrFind(
                    schedule.getId(),
                    vehicle.getAssignedDriverId(),
                    status,
                    snapshot,
                    deduplicationKey);
        } catch (DataIntegrityViolationException conflict) {
            Alert winner = alertWriter.findAfterConcurrentInsert(deduplicationKey);
            log.debug("Maintenance alert already created concurrently: {}", winner.getId());
        }
    }

    private String cycleKey(MaintenanceSchedule schedule) {
        return MaintenanceCycleKey.from(schedule);
    }
}
