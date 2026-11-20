package com.fleetwise.auth;

import com.fleetwise.user.User;
import com.fleetwise.user.UserRepository;
import com.fleetwise.user.UserRole;
import com.fleetwise.vehicle.Vehicle;
import com.fleetwise.vehicle.VehicleRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class FleetAuthorizationServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private VehicleRepository vehicleRepository;

    @InjectMocks
    private FleetAuthorizationService fleetAuthorizationService;

    @Test
    void shouldDeriveDriverIdentityFromAuthenticatedUser() {
        User driver = user(UserRole.DRIVER);

        UUID resolvedDriverId = fleetAuthorizationService.resolveDriverForRecordCreation(driver, null);

        assertThat(resolvedDriverId).isEqualTo(driver.getId());
    }

    @Test
    void shouldDenyDriverAttemptToSupplyAnotherDriverIdentity() {
        User driver = user(UserRole.DRIVER);

        assertThatThrownBy(() -> fleetAuthorizationService.resolveDriverForRecordCreation(driver, UUID.randomUUID()))
                .isInstanceOf(AccessDeniedException.class)
                .hasMessage("Access denied");
    }

    @Test
    void shouldRequirePrivilegedCreationToReferenceDriverRole() {
        User manager = user(UserRole.FLEET_MANAGER);
        User nonDriver = user(UserRole.ADMIN);
        when(userRepository.findById(nonDriver.getId())).thenReturn(Optional.of(nonDriver));

        assertThatThrownBy(() -> fleetAuthorizationService.resolveDriverForRecordCreation(manager, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("driverId is required for manager or administrator creation");
        assertThatThrownBy(() -> fleetAuthorizationService.resolveDriverForRecordCreation(
                manager,
                nonDriver.getId()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("driverId must reference a DRIVER account");
    }

    @Test
    void shouldDenyDriverAccessToVehicleAssignedElsewhere() {
        User driver = user(UserRole.DRIVER);
        Vehicle vehicle = new Vehicle();
        vehicle.setAssignedDriverId(UUID.randomUUID());

        assertThatThrownBy(() -> fleetAuthorizationService.requireAssignedVehicleAccess(driver, vehicle))
                .isInstanceOf(AccessDeniedException.class)
                .hasMessage("Access denied");
    }

    private User user(UserRole role) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setRole(role);
        return user;
    }
}
