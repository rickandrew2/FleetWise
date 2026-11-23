package com.fleetwise.maintenance;

import com.fleetwise.auth.FleetAuthorizationService;
import com.fleetwise.common.ConflictException;
import com.fleetwise.maintenance.dto.MaintenanceScheduleUpdateRequest;
import com.fleetwise.user.User;
import com.fleetwise.user.UserRole;
import com.fleetwise.vehicle.VehicleRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;

import java.time.Clock;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MaintenanceServiceTest {

    @Mock
    private MaintenanceScheduleRepository scheduleRepository;
    @Mock
    private MaintenanceServiceRecordRepository serviceRecordRepository;
    @Mock
    private VehicleRepository vehicleRepository;
    @Mock
    private FleetAuthorizationService authorizationService;
    @Mock
    private OdometerSnapshotResolver odometerSnapshotResolver;
    @Mock
    private MaintenanceStatusCalculator statusCalculator;
    @Mock
    private MaintenanceAlertService alertService;
    @Mock
    private ApplicationEventPublisher eventPublisher;
    @Mock
    private Clock maintenanceClock;

    @InjectMocks
    private MaintenanceService maintenanceService;

    @Test
    void rejectsDriverWritesAtTheServiceBoundary() {
        User driver = user(UserRole.DRIVER);
        when(authorizationService.requireCurrentUser("driver@fleetwise.test")).thenReturn(driver);

        assertThatThrownBy(() -> maintenanceService.updateSchedule(
                "driver@fleetwise.test",
                UUID.randomUUID(),
                updateRequest(0L)))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void rejectsStaleClientVersionBeforeApplyingAnUpdate() {
        User manager = user(UserRole.FLEET_MANAGER);
        UUID scheduleId = UUID.randomUUID();
        MaintenanceSchedule schedule = new MaintenanceSchedule();
        schedule.setId(scheduleId);
        schedule.setVersion(2L);
        when(authorizationService.requireCurrentUser("manager@fleetwise.test")).thenReturn(manager);
        when(scheduleRepository.findById(scheduleId)).thenReturn(Optional.of(schedule));

        assertThatThrownBy(() -> maintenanceService.updateSchedule(
                "manager@fleetwise.test",
                scheduleId,
                updateRequest(1L)))
                .isInstanceOf(ConflictException.class)
                .hasMessage("Maintenance schedule was modified concurrently");
    }

    private User user(UserRole role) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setRole(role);
        return user;
    }

    private MaintenanceScheduleUpdateRequest updateRequest(long version) {
        return new MaintenanceScheduleUpdateRequest(
                version,
                "Oil change",
                180,
                null,
                LocalDate.of(2027, 5, 20),
                null,
                30,
                1000.0);
    }
}
