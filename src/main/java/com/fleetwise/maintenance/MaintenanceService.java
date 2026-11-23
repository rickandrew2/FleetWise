package com.fleetwise.maintenance;

import com.fleetwise.auth.FleetAuthorizationService;
import com.fleetwise.common.ConflictException;
import com.fleetwise.maintenance.dto.MaintenanceActivationRequest;
import com.fleetwise.maintenance.dto.MaintenanceCompletionRequest;
import com.fleetwise.maintenance.dto.MaintenanceCompletionResponse;
import com.fleetwise.maintenance.dto.MaintenanceScheduleCreateRequest;
import com.fleetwise.maintenance.dto.MaintenanceScheduleResponse;
import com.fleetwise.maintenance.dto.MaintenanceScheduleUpdateRequest;
import com.fleetwise.maintenance.dto.MaintenanceServiceRecordResponse;
import com.fleetwise.maintenance.dto.OdometerSnapshotResponse;
import com.fleetwise.user.User;
import com.fleetwise.user.UserRole;
import com.fleetwise.vehicle.Vehicle;
import com.fleetwise.vehicle.VehicleRepository;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class MaintenanceService {

    private static final int DEFAULT_DUE_SOON_DAYS = 30;
    private static final BigDecimal DEFAULT_DUE_SOON_KM = new BigDecimal("1000.00");

    private final MaintenanceScheduleRepository scheduleRepository;
    private final MaintenanceServiceRecordRepository serviceRecordRepository;
    private final VehicleRepository vehicleRepository;
    private final FleetAuthorizationService authorizationService;
    private final OdometerSnapshotResolver odometerSnapshotResolver;
    private final MaintenanceStatusCalculator statusCalculator;
    private final MaintenanceAlertService alertService;
    private final ApplicationEventPublisher eventPublisher;
    private final Clock maintenanceClock;

    @Transactional(readOnly = true)
    public List<MaintenanceScheduleResponse> listSchedules(
            String currentEmail,
            UUID vehicleId,
            Boolean active) {
        User currentUser = authorizationService.requireCurrentUser(currentEmail);
        List<MaintenanceSchedule> schedules = currentUser.getRole() == UserRole.DRIVER
                ? scheduleRepository.findFilteredForDriver(currentUser.getId(), vehicleId, active)
                : scheduleRepository.findFiltered(vehicleId, active);
        LocalDate evaluationDate = LocalDate.now(maintenanceClock);
        return schedules.stream().map(schedule -> toResponse(schedule, evaluationDate)).toList();
    }

    @Transactional(readOnly = true)
    public MaintenanceScheduleResponse getSchedule(String currentEmail, UUID scheduleId) {
        User currentUser = authorizationService.requireCurrentUser(currentEmail);
        MaintenanceSchedule schedule = requireReadableSchedule(currentUser, scheduleId);
        return toResponse(schedule, LocalDate.now(maintenanceClock));
    }

    @Transactional(readOnly = true)
    public List<MaintenanceServiceRecordResponse> getHistory(String currentEmail, UUID scheduleId) {
        User currentUser = authorizationService.requireCurrentUser(currentEmail);
        requireReadableSchedule(currentUser, scheduleId);
        return serviceRecordRepository.findAllByScheduleIdOrderByServiceDateDescCreatedAtDesc(scheduleId)
                .stream()
                .map(this::toHistoryResponse)
                .toList();
    }

    @Transactional
    public MaintenanceScheduleResponse createSchedule(
            String currentEmail,
            MaintenanceScheduleCreateRequest request) {
        User currentUser = requireWriter(currentEmail);
        Vehicle vehicle = vehicleRepository.findById(request.vehicleId())
                .orElseThrow(() -> new EntityNotFoundException("Vehicle not found"));
        String maintenanceCode = normalizeCode(request.maintenanceCode());
        validateRecurrence(
                request.intervalDays(), request.intervalKm(),
                request.nextDueDate(), request.nextDueOdometerKm());
        if (scheduleRepository.existsByVehicleIdAndMaintenanceCodeIgnoreCase(vehicle.getId(), maintenanceCode)) {
            throw new ConflictException("Maintenance code already exists for this vehicle");
        }

        MaintenanceSchedule schedule = new MaintenanceSchedule();
        schedule.setVehicleId(vehicle.getId());
        schedule.setMaintenanceCode(maintenanceCode);
        schedule.setTitle(request.title().trim());
        schedule.setIntervalDays(request.intervalDays());
        schedule.setIntervalKm(decimal(request.intervalKm()));
        schedule.setNextDueDate(request.nextDueDate());
        schedule.setNextDueOdometerKm(decimal(request.nextDueOdometerKm()));
        schedule.setDueSoonDays(request.dueSoonDays() == null ? DEFAULT_DUE_SOON_DAYS : request.dueSoonDays());
        schedule.setDueSoonKm(request.dueSoonKm() == null ? DEFAULT_DUE_SOON_KM : decimal(request.dueSoonKm()));
        schedule.setActive(request.active() == null || request.active());
        schedule.setCreatedBy(currentUser.getId());
        try {
            schedule = scheduleRepository.saveAndFlush(schedule);
        } catch (DataIntegrityViolationException conflict) {
            throw new ConflictException("Maintenance schedule conflicts with existing data");
        }
        requestEvaluation(vehicle.getId());
        return toResponse(schedule, LocalDate.now(maintenanceClock));
    }

    @Transactional
    public MaintenanceScheduleResponse updateSchedule(
            String currentEmail,
            UUID scheduleId,
            MaintenanceScheduleUpdateRequest request) {
        requireWriter(currentEmail);
        MaintenanceSchedule schedule = requireSchedule(scheduleId);
        requireVersion(schedule, request.version());
        validateRecurrence(
                request.intervalDays(), request.intervalKm(),
                request.nextDueDate(), request.nextDueOdometerKm());

        boolean cycleChanged = !Objects.equals(schedule.getNextDueDate(), request.nextDueDate())
                || !Objects.equals(schedule.getNextDueOdometerKm(), decimal(request.nextDueOdometerKm()));
        schedule.setTitle(request.title().trim());
        schedule.setIntervalDays(request.intervalDays());
        schedule.setIntervalKm(decimal(request.intervalKm()));
        schedule.setNextDueDate(request.nextDueDate());
        schedule.setNextDueOdometerKm(decimal(request.nextDueOdometerKm()));
        schedule.setDueSoonDays(request.dueSoonDays());
        schedule.setDueSoonKm(decimal(request.dueSoonKm()));
        schedule = scheduleRepository.saveAndFlush(schedule);
        if (cycleChanged) {
            alertService.archiveOpenAlertsForCycleChange(schedule.getId());
        }
        requestEvaluation(schedule.getVehicleId());
        return toResponse(schedule, LocalDate.now(maintenanceClock));
    }

    @Transactional
    public MaintenanceScheduleResponse setActive(
            String currentEmail,
            UUID scheduleId,
            MaintenanceActivationRequest request) {
        requireWriter(currentEmail);
        MaintenanceSchedule schedule = requireSchedule(scheduleId);
        requireVersion(schedule, request.version());
        schedule.setActive(request.active());
        schedule = scheduleRepository.saveAndFlush(schedule);
        if (request.active()) {
            requestEvaluation(schedule.getVehicleId());
        } else {
            alertService.archiveOpenAlertsForDeactivation(schedule.getId());
        }
        return toResponse(schedule, LocalDate.now(maintenanceClock));
    }

    @Transactional
    public MaintenanceCompletionResponse completeSchedule(
            String currentEmail,
            UUID scheduleId,
            MaintenanceCompletionRequest request) {
        User currentUser = requireWriter(currentEmail);
        MaintenanceSchedule schedule = requireSchedule(scheduleId);
        requireVersion(schedule, request.version());
        validateCompletion(schedule, request);

        MaintenanceServiceRecord record = new MaintenanceServiceRecord();
        record.setScheduleId(schedule.getId());
        record.setServiceDate(request.serviceDate());
        record.setOdometerKm(decimal(request.odometerKm()));
        record.setServiceCost(decimal(request.serviceCost()));
        record.setProvider(trimToNull(request.provider()));
        record.setNotes(trimToNull(request.notes()));
        record.setCompletedBy(currentUser.getId());

        if (schedule.getIntervalDays() != null) {
            schedule.setNextDueDate(request.serviceDate().plusDays(schedule.getIntervalDays()));
        }
        if (schedule.getIntervalKm() != null) {
            schedule.setNextDueOdometerKm(record.getOdometerKm().add(schedule.getIntervalKm()));
        }

        try {
            record = serviceRecordRepository.saveAndFlush(record);
            schedule = scheduleRepository.saveAndFlush(schedule);
        } catch (DataIntegrityViolationException conflict) {
            throw new ConflictException("Maintenance completion conflicts with existing history");
        }
        alertService.archiveOpenAlertsForCycleChange(schedule.getId());
        requestEvaluation(schedule.getVehicleId());
        return new MaintenanceCompletionResponse(
                toResponse(schedule, LocalDate.now(maintenanceClock)),
                toHistoryResponse(record));
    }

    private void validateCompletion(MaintenanceSchedule schedule, MaintenanceCompletionRequest request) {
        LocalDate today = LocalDate.now(maintenanceClock);
        if (!Boolean.TRUE.equals(schedule.getActive())) {
            throw new IllegalArgumentException("Inactive maintenance schedules cannot be completed");
        }
        if (request.serviceDate().isAfter(today)) {
            throw new IllegalArgumentException("serviceDate cannot be in the future");
        }
        serviceRecordRepository.findAllByScheduleIdOrderByServiceDateDescCreatedAtDesc(schedule.getId()).stream()
                .findFirst()
                .filter(existing -> !request.serviceDate().isAfter(existing.getServiceDate()))
                .ifPresent(existing -> {
                    throw new IllegalArgumentException("serviceDate must be after the latest service record");
                });
        if (schedule.getIntervalKm() != null && request.odometerKm() == null) {
            throw new IllegalArgumentException("odometerKm is required for mileage-based maintenance");
        }
        if (request.odometerKm() != null) {
            BigDecimal completedOdometer = decimal(request.odometerKm());
            OdometerSnapshot snapshot = odometerSnapshotResolver.resolve(schedule.getVehicleId(), request.serviceDate());
            if (snapshot.highestObservedKm() != null
                    && completedOdometer.compareTo(snapshot.highestObservedKm()) < 0) {
                throw new IllegalArgumentException("odometerKm cannot regress below an existing observation");
            }
        }
    }

    private void validateRecurrence(
            Integer intervalDays,
            Double intervalKm,
            LocalDate nextDueDate,
            Double nextDueOdometerKm) {
        boolean dateConfigured = intervalDays != null;
        boolean mileageConfigured = intervalKm != null;
        if (!dateConfigured && !mileageConfigured) {
            throw new IllegalArgumentException("At least one recurrence dimension is required");
        }
        if (dateConfigured != (nextDueDate != null)) {
            throw new IllegalArgumentException("intervalDays and nextDueDate must be configured together");
        }
        if (mileageConfigured != (nextDueOdometerKm != null)) {
            throw new IllegalArgumentException("intervalKm and nextDueOdometerKm must be configured together");
        }
    }

    private MaintenanceSchedule requireReadableSchedule(User currentUser, UUID scheduleId) {
        MaintenanceSchedule schedule = requireSchedule(scheduleId);
        if (currentUser.getRole() == UserRole.DRIVER) {
            Vehicle vehicle = vehicleRepository.findById(schedule.getVehicleId())
                    .orElseThrow(() -> new EntityNotFoundException("Maintenance schedule not found"));
            if (!currentUser.getId().equals(vehicle.getAssignedDriverId())) {
                throw new EntityNotFoundException("Maintenance schedule not found");
            }
        }
        return schedule;
    }

    private User requireWriter(String currentEmail) {
        User currentUser = authorizationService.requireCurrentUser(currentEmail);
        if (currentUser.getRole() == UserRole.DRIVER) {
            throw new AccessDeniedException("Access denied");
        }
        return currentUser;
    }

    private MaintenanceSchedule requireSchedule(UUID scheduleId) {
        return scheduleRepository.findById(scheduleId)
                .orElseThrow(() -> new EntityNotFoundException("Maintenance schedule not found"));
    }

    private void requireVersion(MaintenanceSchedule schedule, Long expectedVersion) {
        if (!Objects.equals(schedule.getVersion(), expectedVersion)) {
            throw new ConflictException("Maintenance schedule was modified concurrently");
        }
    }

    private MaintenanceScheduleResponse toResponse(MaintenanceSchedule schedule, LocalDate evaluationDate) {
        OdometerSnapshot snapshot = odometerSnapshotResolver.resolve(schedule.getVehicleId(), evaluationDate);
        MaintenanceStatusResult status = statusCalculator.calculate(schedule, snapshot, evaluationDate);
        return new MaintenanceScheduleResponse(
                schedule.getId(), schedule.getVehicleId(), schedule.getMaintenanceCode(), schedule.getTitle(),
                schedule.getIntervalDays(), value(schedule.getIntervalKm()), schedule.getNextDueDate(),
                value(schedule.getNextDueOdometerKm()), schedule.getDueSoonDays(), value(schedule.getDueSoonKm()),
                Boolean.TRUE.equals(schedule.getActive()), schedule.getVersion(), schedule.getCreatedBy(),
                schedule.getCreatedAt(), schedule.getUpdatedAt(), status.status(), status.dateStatus(),
                status.mileageStatus(), new OdometerSnapshotResponse(
                        value(snapshot.valueKm()), snapshot.observationDate(), snapshot.source(), snapshot.dataQuality()));
    }

    private MaintenanceServiceRecordResponse toHistoryResponse(MaintenanceServiceRecord record) {
        return new MaintenanceServiceRecordResponse(
                record.getId(), record.getScheduleId(), record.getServiceDate(), value(record.getOdometerKm()),
                value(record.getServiceCost()), record.getProvider(), record.getNotes(), record.getCompletedBy(),
                record.getCreatedAt());
    }

    private void requestEvaluation(UUID vehicleId) {
        eventPublisher.publishEvent(new MaintenanceEvaluationRequested(vehicleId));
    }

    private String normalizeCode(String code) {
        return code.trim().toUpperCase(java.util.Locale.ROOT);
    }

    private BigDecimal decimal(Double value) {
        return value == null ? null : BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP);
    }

    private Double value(BigDecimal value) {
        return value == null ? null : value.doubleValue();
    }

    private String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
